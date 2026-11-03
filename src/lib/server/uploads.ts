import "server-only";

import { createHash, randomBytes } from "node:crypto";
import cloudinary from "@/lib/cloudinary";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { resolveOrderLink } from "@/lib/server/order-links";
import { EVIDENCE_FOLDER, isThreadOpen } from "@/lib/server/request-threads";
import type { SubOrder } from "@/types";

/* ==========================================================================
   ფოტოს ატვირთვის ხელმოწერა.

   ბრაუზერი ფოტოს პირდაპირ Cloudinary-ზე ტვირთავს, და აქამდე ამისთვის ღია
   (unsigned) პარამეტრი გამოიყენებოდა, რომლის სახელი საიტის კოდში ჩანს.
   ვინც მას იპოვიდა, ჩვენს ანგარიშზე ატვირთავდა რასაც და რამდენსაც
   მოინდომებდა, და უფასო პაკეტის ამოწურვა საიტზე ყველა ფოტოს გააქრობდა,
   პროდუქტებისასაც (შემოწმება, 03.11.2026).

   ახლა ყოველი ფაილი ჯერ აქ იღებს ხელმოწერას. სერვერი ამოწმებს, ვინ
   ტვირთავს (ანგარიშის მქონე, ან მყიდველი თავისი შეკვეთის ბმულით ღია
   მოთხოვნაზე), ითვლის დღიურ რაოდენობას და ხელს აწერს ერთ კონკრეტულ
   `public_id`-ს `overwrite: false`-ით. ამიტომ ერთი ხელმოწერა ერთ ფაილს
   ნიშნავს: მეორედ გამოყენება ახალს ვეღარ ტვირთავს. Cloudinary-ის
   პარამეტრი მერე ხელმოწერილ რეჟიმზე გადადის და ღია კარი იკეტება.

   მიმოწერის ფოტო `evidence/` საქაღალდეში ჯდება, დანარჩენი `uploads/`-ში.
   მიმოწერა მხოლოდ `evidence/`-ს იღებს, ანუ იქ მხოლოდ ამ გზით ატვირთული
   ფოტო ხვდება და არა, მაგალითად, კატალოგის სურათი.
   ========================================================================== */

/* ჭერი ბოტს ზღუდავს და არა ნამდვილ ადამიანს, ამიტომ ყოველი რიცხვი იმ
   დღით არის გაზომილი, როცა ადამიანს ყველაზე მეტი სჭირდება. ჩავარდნილი ცდაც
   ითვლება, რადგან ხელმოწერა ატვირთვამდე იხარჯება. */

/** ჩვეულებრივ ანგარიშს დღეში: დაფის სამ განცხადებას და განაცხადს ბევრჯერ ჰყოფნის */
export const UPLOADS_PER_DAY_ACCOUNT = 150;
/**
 * დამტკიცებულ მაღაზიასა და ადმინს დღეში. მაღაზია პირველ დღეს მთელ კატალოგს
 * დებს, პროდუქტზე 5 ფოტომდე, ანუ 40 პროდუქტი უკვე 200 ფოტოა. ორივე როლს
 * ადმინი ანიჭებს, ამიტომ ეს ჭერი ბოტისთვის მიუწვდომელია.
 */
export const UPLOADS_PER_DAY_SHOP = 1000;
/** შეკვეთის ბმულით დღეში: წერილზე 3 ფოტოა, დაზიანებას კი რამდენიმე კუთხიდან იღებენ */
export const UPLOADS_PER_DAY_LINK = 30;

export class UploadSignError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 404 | 409 | 429
  ) {
    super(message);
  }
}

/** რასაც ბრაუზერი Cloudinary-ს ფაილთან ერთად უგზავნის */
export interface UploadTicket {
  cloudName: string;
  apiKey: string;
  uploadPreset: string;
  publicId: string;
  timestamp: number;
  overwrite: false;
  signature: string;
}

/** თბილისის თარიღი: დღიური ლიმიტი შუაღამისას ახლდება */
function tbilisiDay(now: number): string {
  return new Date(now + 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * დღიური მრიცხველი ტრანზაქციაში, ხელმოწერამდე. კოლექცია ბრაუზერისთვის
 * დახურულია, იმავე მიზეზით, რაც `contactViews`: კლიენტის ჩასაწერი ჭერი
 * ერთი `delete`-ით ქრება. ბმულის კოდი ჰეშად ინახება, რადგან ის შეკვეთის
 * გასაღებია.
 */
async function charge(key: string, limit: number): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.uploadQuota).doc(key);
  const now = Date.now();
  const today = tbilisiDay(now);
  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.exists ? (snap.data() as { day?: string; count?: number }) : {};
    const count = data.day === today ? (data.count ?? 0) : 0;
    if (count >= limit) {
      throw new UploadSignError(
        `დღეს ${limit} ფოტო უკვე ატვირთეთ. ლიმიტი შუაღამისას განახლდება.`,
        429
      );
    }
    tx.set(ref, { day: today, count: count + 1, updatedAt: now });
  });
}

/**
 * ერთი ფაილის ატვირთვის ხელმოწერა.
 *
 * @param uid მომთხოვნის uid, თუ შესულია; ბმულით მოსულ მყიდველს არ სჭირდება
 * @param code შეკვეთის პირადი ბმულის კოდი: მყიდველი მიმოწერაში ამით ტვირთავს
 */
export async function signUpload(input: {
  uid: string | null;
  purpose: "general" | "thread";
  code?: string | null;
}): Promise<UploadTicket> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !uploadPreset || !apiKey || !apiSecret) {
    throw new Error("Cloudinary is not configured for signed uploads");
  }

  if (input.code) {
    if (input.purpose !== "thread") {
      throw new UploadSignError("ბმულით მხოლოდ მიმოწერაში შეიძლება ფოტოს დართვა.", 400);
    }
    const orderId = await resolveOrderLink(input.code);
    if (!orderId) {
      throw new UploadSignError(
        "ბმული არასწორია. გახსენით ის ზუსტად ისე, როგორც SMS-ში ან წერილში წერია.",
        404
      );
    }
    const subs = await adminDb
      .collection(COLLECTIONS.orders)
      .doc(orderId)
      .collection(COLLECTIONS.subOrders)
      .get();
    if (!subs.docs.some((doc) => isThreadOpen(doc.data() as SubOrder))) {
      throw new UploadSignError("ფოტოს დართვა მხოლოდ ღია მოთხოვნის მიმოწერაში შეიძლება.", 409);
    }
    const hashed = createHash("sha256").update(input.code).digest("hex");
    await charge(`link:${hashed}`, UPLOADS_PER_DAY_LINK);
  } else {
    /* სტუმრის ანონიმური სესია ბოტისთვის უფასოა, ანუ მასზე დათვლილი ლიმიტი
       ახალი სესიით იშლება: ანგარიში სავალდებულოა. ანგარიში `users/{uid}`
       დოკუმენტია, იგივე, რასაც `hasAccount` ამოწმებს; აქ ის პირდაპირ
       იკითხება, რადგან ჭერს როლიც სჭირდება. */
    const user = input.uid
      ? await adminDb.collection(COLLECTIONS.users).doc(input.uid).get()
      : null;
    if (!input.uid || !user?.exists) {
      throw new UploadSignError("ფოტოს ასატვირთად შედით ანგარიშში.", 401);
    }
    const role = user.get("role");
    await charge(
      `uid:${input.uid}`,
      role === "vendor" || role === "admin" ? UPLOADS_PER_DAY_SHOP : UPLOADS_PER_DAY_ACCOUNT
    );
  }

  const folder = input.purpose === "thread" ? EVIDENCE_FOLDER : "uploads";
  const publicId = `${folder}/${randomBytes(10).toString("hex")}`;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = cloudinary.utils.api_sign_request(
    { overwrite: false, public_id: publicId, timestamp, upload_preset: uploadPreset },
    apiSecret
  );
  return { cloudName, apiKey, uploadPreset, publicId, timestamp, overwrite: false, signature };
}
