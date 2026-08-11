import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { LIST_SECONDS, cached } from "@/lib/server/cache";
import type {
  BookingRequest,
  Order,
  Review,
  SubOrder,
  User,
} from "@/types";

export class ReviewError extends Error {}

/* ==========================================================================
   შეფასებები.

   ერთი წესი განსაზღვრავს მთელ მოდულს: **შეფასება შესყიდვას მოსდევს.**
   ვარსკვლავი კატალოგში რეიტინგად იქცევა, ანუ ის ფასზე მოქმედებს, და თუ მისი
   დაწერა ნებისმიერს შეუძლია, ის კონკურენტის იარაღია და არა მშობლის ხმა.

   ამიტომ ჩაწერა მხოლოდ აქ ხდება, Admin SDK-ით, ხოლო `firestore.rules`
   კლიენტს ამ კოლექციაზე ჩაწერას საერთოდ არ აძლევს. უფლების შემოწმება
   კოდშია და არა წესებში, რადგან ის ორ სხვა დოკუმენტს ეკითხება (შეკვეთას და
   ქვე-შეკვეთას), წესებს კი ასეთი გადამოწმება ძვირი უჯდებათ და ვერც
   გამოხატავენ.
   ========================================================================== */

/** კომენტარის ჭერი. გრძელი ტექსტი ბარათს ტეხს და ისედაც არავინ კითხულობს */
const MAX_COMMENT = 1000;

export interface ReviewInput {
  targetType: "product" | "service";
  targetId: string;
  /** შეკვეთის id პროდუქტზე, ჯავშნის id სერვისზე */
  sourceId: string;
  rating: number;
  comment?: string;
}

/**
 * პროდუქტის შეფასების უფლება.
 *
 * ორი პირობა: შეკვეთა ამ მომხმარებლისაა და გადახდილია, ხოლო ის ქვე-შეკვეთა,
 * რომელშიც ეს პროდუქტი ზის, ჩაბარებულია. სწორედ ჩაბარება და არა გადახდა:
 * გადახდილი, მაგრამ ჯერ გზაში მყოფი ნივთი მყიდველს არ უნახავს.
 *
 * ქვე-შეკვეთები ბაზაში ფილტრით იკითხება და არა ყველა: ერთ შეკვეთაში
 * ვენდორები ერთეულია, მაგრამ სამი დოკუმენტის ნაცვლად ერთის წაკითხვა
 * უფასოა და თანაც უფრო ნათლად კითხულობს განზრახვას.
 */
async function checkProductPurchase(
  uid: string,
  orderId: string,
  productId: string
): Promise<string> {
  const orderRef = adminDb.collection(COLLECTIONS.orders).doc(orderId);
  const orderSnap = await orderRef.get();
  if (!orderSnap.exists) throw new ReviewError("შეკვეთა ვერ მოიძებნა");

  const order = orderSnap.data() as Order;
  if (order.customerUid !== uid) {
    throw new ReviewError("ეს შეკვეთა თქვენი არ არის");
  }
  if (order.paymentStatus !== "paid") {
    throw new ReviewError("შეფასება მხოლოდ გადახდილ შეკვეთაზეა შესაძლებელი");
  }

  const subs = await orderRef
    .collection(COLLECTIONS.subOrders)
    .where("status", "==", "delivered")
    .get();

  for (const doc of subs.docs) {
    const sub = doc.data() as SubOrder;
    if (sub.items.some((item) => item.productId === productId)) {
      return sub.vendorId;
    }
  }

  throw new ReviewError(
    "შეფასება ჩაბარების შემდეგ შეგიძლიათ. როცა ნივთს მიიღებთ, ღილაკი გამოჩნდება."
  );
}

/**
 * სერვისის შეფასების უფლება.
 *
 * ჯავშანი ამ მომხმარებლისაა, ეხება ამ სერვისს და დასრულებულია. „დასრულებული"
 * ვენდორმა უნდა მონიშნოს, ანუ იგივე ლოგიკაა, რაც ჩაბარებაზე: მშობელი აფასებს
 * იმას, რაც მართლა მოხდა.
 */
async function checkBooking(
  uid: string,
  bookingId: string,
  serviceId: string
): Promise<string> {
  const snap = await adminDb
    .collection(COLLECTIONS.bookingRequests)
    .doc(bookingId)
    .get();
  if (!snap.exists) throw new ReviewError("ჯავშანი ვერ მოიძებნა");

  const booking = snap.data() as BookingRequest;
  if (booking.customerUid !== uid) {
    throw new ReviewError("ეს ჯავშანი თქვენი არ არის");
  }
  if (booking.serviceId !== serviceId) {
    throw new ReviewError("ჯავშანი სხვა სერვისს ეხება");
  }
  if (booking.status !== "completed") {
    throw new ReviewError(
      "შეფასება სერვისის შესრულების შემდეგ შეგიძლიათ. ვენდორი მას დასრულებულად მონიშნავს."
    );
  }

  return booking.vendorId;
}

/**
 * შეფასების ჩაწერა.
 *
 * საშუალო ტრანზაქციაში ითვლება და არა შემდეგ: ორი შეფასება ერთდროულად რომ
 * მოვიდეს, ტრანზაქციის გარეშე მეორე პირველს გადააფარებდა და ერთი ხმა
 * დაიკარგებოდა. სწორედ ამიტომ იკითხება სამიზნე დოკუმენტი ტრანზაქციის
 * შიგნით და არა მის გარეთ.
 */
export async function createReview(
  uid: string,
  input: ReviewInput
): Promise<string> {
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ReviewError("შეფასება 1-დან 5 ვარსკვლავამდეა");
  }

  const targetCollection =
    input.targetType === "product" ? COLLECTIONS.products : COLLECTIONS.services;

  const vendorId =
    input.targetType === "product"
      ? await checkProductPurchase(uid, input.sourceId, input.targetId)
      : await checkBooking(uid, input.sourceId, input.targetId);

  /* ერთი შეფასება ერთ ნივთზე, მიუხედავად იმისა, რამდენჯერ იყიდა.
     ალტერნატივა „თითო შესყიდვაზე თითო" იქნებოდა, ის კი იმას ნიშნავს, რომ
     ხუთჯერ მყიდველს ხუთი ხმა აქვს და საშუალო მასზეა დამოკიდებული. */
  const already = await adminDb
    .collection(COLLECTIONS.reviews)
    .where("authorUid", "==", uid)
    .where("targetId", "==", input.targetId)
    .limit(1)
    .get();
  if (!already.empty) {
    throw new ReviewError("ამ ნივთს უკვე შეაფასეთ");
  }

  const userSnap = await adminDb.collection(COLLECTIONS.users).doc(uid).get();
  const authorName =
    (userSnap.exists ? (userSnap.data() as User).displayName : "") || "მყიდველი";

  const targetRef = adminDb.collection(targetCollection).doc(input.targetId);
  const reviewRef = adminDb.collection(COLLECTIONS.reviews).doc();
  const now = Date.now();

  await adminDb.runTransaction(async (tx) => {
    const targetSnap = await tx.get(targetRef);
    if (!targetSnap.exists) throw new ReviewError("ნივთი ვერ მოიძებნა");

    const data = targetSnap.data() as { ratingAvg?: number; ratingCount?: number };
    const count = data.ratingCount ?? 0;
    const sum = (data.ratingAvg ?? 0) * count + rating;
    const nextCount = count + 1;

    const review: Omit<Review, "id"> = {
      targetType: input.targetType,
      targetId: input.targetId,
      vendorId,
      sourceId: input.sourceId,
      authorUid: uid,
      authorName,
      rating,
      comment: (input.comment ?? "").trim().slice(0, MAX_COMMENT),
      createdAt: now,
    };

    tx.set(reviewRef, { id: reviewRef.id, ...review });
    tx.update(targetRef, {
      /* ერთი ათწილადი: მეტი სიზუსტე ეკრანზე მაინც არ ჩანს, ხოლო მრგვალება
         ჩაწერისას და არა ხატვისას ნიშნავს, რომ ყველა ადგილი ერთსა და იმავე
         რიცხვს აჩვენებს. */
      ratingAvg: Math.round((sum / nextCount) * 10) / 10,
      ratingCount: nextCount,
      updatedAt: now,
    });
  });

  return reviewRef.id;
}

/**
 * ნივთის შეფასებები, ახლებით.
 *
 * ქეშირდება, რადგან ეს ყველასთვის ერთი და იგივე ეკრანია: ერთ პროდუქტზე
 * შემოსული ასი ვიზიტორი ერთ წაკითხვას იყოფს. ჭერი იმისთვისაა, რომ
 * პოპულარულმა ნივთმა გვერდი არ გააჭიანუროს, საშუალო კი ისედაც თვით
 * პროდუქტზე წერია და მთელი სიის წაკითხვას არ საჭიროებს.
 */
export function getReviews(targetId: string, max = 20): Promise<Review[]> {
  return cached(`reviews:${targetId}:${max}`, LIST_SECONDS, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.reviews)
      .where("targetId", "==", targetId)
      .orderBy("createdAt", "desc")
      .limit(max)
      .get();
    return snap.docs.map((d) => ({ ...(d.data() as Omit<Review, "id">), id: d.id }));
  });
}
