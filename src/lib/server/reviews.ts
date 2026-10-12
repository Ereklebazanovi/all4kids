import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { LIST_SECONDS, cached } from "@/lib/server/cache";
import { notify } from "@/lib/server/notify";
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

/** რამდენი ეტევა შეტყობინების ტექსტში. სრული კომენტარი გვერდზეა */
const NOTE_COMMENT = 120;

interface RatingFields {
  ratingAvg?: number;
  ratingCount?: number;
  ratingSum?: number;
}

/**
 * მიმდინარე ჯამი და რაოდენობა.
 *
 * ჯამი ველიდან მოდის, ხოლო თუ ის ჯერ არ არსებობს (ამ ველის დამატებამდე
 * დაწერილი შეფასებები), საშუალოსა და რაოდენობის ნამრავლიდან აღდგება.
 * მიახლოებაა, მაგრამ ერთხელ: პირველივე ჩაწერის შემდეგ ველი უკვე ზუსტია.
 */
function ratingState(data: RatingFields): { count: number; sum: number } {
  const count = data.ratingCount ?? 0;
  const sum = data.ratingSum ?? Math.round((data.ratingAvg ?? 0) * count);
  return { count, sum };
}

/**
 * რეიტინგის ველები ჩასაწერად.
 *
 * საშუალო ერთ ათწილადამდე მრგვალდება ჩაწერისას და არა ხატვისას: ასე ყველა
 * ადგილი ერთსა და იმავე რიცხვს აჩვენებს. ბოლო შეფასების წაშლისას ორივე
 * ნულდება და არა „0.0 ერთი ხმიდან".
 */
function writeRating(sum: number, count: number, now: number) {
  return {
    ratingAvg: count > 0 ? Math.round((sum / count) * 10) / 10 : 0,
    ratingCount: count,
    ratingSum: count > 0 ? sum : 0,
    updatedAt: now,
  };
}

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
    "შეფასების დატოვება ჩაბარების შემდეგ შეგიძლიათ. როცა ნივთს მიიღებთ, ღილაკი გამოჩნდება."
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
      "შეფასების დატოვება სერვისის შესრულების შემდეგ შეგიძლიათ, როცა შემსრულებელი მას დასრულებულად მონიშნავს."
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
     ხუთჯერ მყიდველს ხუთი ხმა აქვს და საშუალო მასზეა დამოკიდებული.

     ეს მოთხოვნა მხოლოდ ძველ, შემთხვევითი id-ის მქონე შეფასებებს პოულობს.
     ახლებს id ავტორიდან და ნივთიდან აქვთ და ტრანზაქციაში მოწმდება (ქვემოთ). */
  const already = await adminDb
    .collection(COLLECTIONS.reviews)
    .where("authorUid", "==", uid)
    .where("targetId", "==", input.targetId)
    .limit(1)
    .get();
  if (!already.empty) {
    throw new ReviewError("ეს ნივთი უკვე შეაფასეთ");
  }

  const userSnap = await adminDb.collection(COLLECTIONS.users).doc(uid).get();
  const authorName =
    (userSnap.exists ? (userSnap.data() as User).displayName : "") || "მყიდველი";

  const targetRef = adminDb.collection(targetCollection).doc(input.targetId);
  /* id ავტორიდან და ნივთიდან და არა შემთხვევითი. ადრე ზემოთა შემოწმება
     ტრანზაქციის გარეთ იდგა: ორი ერთდროული მოთხოვნა ორივე „ჯერ არ
     შეუფასებია"-ს ხედავდა და ორივე ხმა ითვლებოდა (j6-account A5). ახლა
     მეორე იმავე დოკუმენტს ეჯახება ტრანზაქციაში. */
  const reviewRef = adminDb
    .collection(COLLECTIONS.reviews)
    .doc(`${uid}_${input.targetId}`);
  const now = Date.now();

  /* სახელი ტრანზაქციიდან გამოაქვს, რომ შეტყობინებამ იგივე დოკუმენტი მეორედ
     არ წაიკითხოს. ტრანზაქცია შეიძლება რამდენჯერმე გაირბინოს, ბოლო გარბენის
     მნიშვნელობა კი ზუსტად ის არის, რაც ჩაიწერა. */
  let targetName = "";

  await adminDb.runTransaction(async (tx) => {
    const [targetSnap, existing] = await Promise.all([
      tx.get(targetRef),
      tx.get(reviewRef),
    ]);
    if (existing.exists) throw new ReviewError("ეს ნივთი უკვე შეაფასეთ");
    if (!targetSnap.exists) throw new ReviewError("ნივთი ვერ მოიძებნა");

    const target = targetSnap.data() as RatingFields & { name?: string };
    targetName = target.name ?? "";
    const { count, sum } = ratingState(target);
    const nextSum = sum + rating;
    const nextCount = count + 1;

    const review: Omit<Review, "id"> = {
      targetType: input.targetType,
      targetId: input.targetId,
      targetName: target.name ?? "",
      vendorId,
      sourceId: input.sourceId,
      authorUid: uid,
      authorName,
      rating,
      comment: (input.comment ?? "").trim().slice(0, MAX_COMMENT),
      createdAt: now,
    };

    tx.create(reviewRef, { id: reviewRef.id, ...review });
    tx.update(targetRef, writeRating(nextSum, nextCount, now));
  }).catch((error: unknown) => {
    /* ორი ერთდროული გაგზავნიდან მეორე შეიძლება `create`-ზე დაეჯახოს
       (ALREADY_EXISTS, კოდი 6) და არა წაკითხვაზე: მომხმარებლისთვის ესეც
       იგივე ამბავია. */
    if ((error as { code?: number }).code === 6) {
      throw new ReviewError("ეს ნივთი უკვე შეაფასეთ");
    }
    throw error;
  });

  /* შეფასება ვენდორისთვის ამბავია და დღემდე ჩუმად იწერებოდა: ვარსკვლავები
     იცვლებოდა, მაღაზია კი ვერ იგებდა. ცუდი შეფასება განსაკუთრებით: მასზე
     პასუხის გაცემა მაშინ შეიძლება, როცა ის ახალია, და არა მაშინ, როცა
     ვენდორი შეფასებების გვერდს შემთხვევით გახსნის.

     ტექსტში კომენტარიც შედის და არა მხოლოდ ვარსკვლავი: ვენდორისთვის
     სწორედ ის სიტყვებია მნიშვნელოვანი, ხოლო ცალკე გვერდზე გადასვლა ერთი
     ნაბიჯით მეტია. */
  const comment = (input.comment ?? "").trim();
  await notify([
    {
      uid: vendorId,
      type: "review.received",
      title: `ახალი შეფასება: ${rating} ვარსკვლავი`,
      body: comment
        ? `„${targetName}", ${authorName}: ${comment.slice(0, NOTE_COMMENT)}`
        : `„${targetName}" შეაფასა ${authorName}.`,
      href: "/vendor/reviews",
    },
  ]);

  return reviewRef.id;
}

/**
 * შეფასების წაშლა ადმინის მიერ.
 *
 * წაშლა სერვერზეა და არა წესებში, ერთი მიზეზით: შეფასების გაქრობა
 * საშუალოსაც უნდა შეეხოს. წესებით გატარებული წაშლა დოკუმენტს წაშლიდა და
 * `ratingCount`-ს ისევ ძველს დატოვებდა, ანუ პროდუქტს ექნებოდა ხუთი ხმა და
 * ოთხი შეფასება. ეს ჩუმი შეცდომაა და სწორედ ჩუმი შეცდომაა საშიში.
 */
export async function deleteReview(reviewId: string): Promise<void> {
  const reviewRef = adminDb.collection(COLLECTIONS.reviews).doc(reviewId);
  const snap = await reviewRef.get();
  if (!snap.exists) throw new ReviewError("შეფასება ვერ მოიძებნა");

  const review = snap.data() as Review;
  const targetRef = adminDb
    .collection(
      review.targetType === "product" ? COLLECTIONS.products : COLLECTIONS.services
    )
    .doc(review.targetId);
  const now = Date.now();

  await adminDb.runTransaction(async (tx) => {
    const targetSnap = await tx.get(targetRef);

    tx.delete(reviewRef);

    /* ნივთი შეიძლება ამასობაში წაშლილიყო. შეფასების წაშლა მაინც უნდა
       მოხდეს: ის ისედაც აღარსად ჩანს და ბაზაში მისი დატოვება მხოლოდ
       ნაგავია. */
    if (!targetSnap.exists) return;

    const { count, sum } = ratingState(targetSnap.data() as RatingFields);
    const nextCount = Math.max(0, count - 1);
    const nextSum = Math.max(0, sum - review.rating);
    tx.update(targetRef, writeRating(nextSum, nextCount, now));
  });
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
