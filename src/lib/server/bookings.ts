import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { notify } from "@/lib/server/notify";
import type { BookingRequest, BookingStatus, Service } from "@/types";

export class BookingError extends Error {}

/* ==========================================================================
   ჯავშნის მოთხოვნა.

   ფული აქ არ მოძრაობს: მშობელი ტოვებს კონტაქტს, ვენდორი უკავშირდება და
   თანხას ადგილზე იღებს. ამიტომ არც ტრანზაქციაა და არც საკომისიო.

   მაგრამ სერვერზეა და არა კლიენტზე, ერთი მიზეზით: შექმნა ვენდორს უნდა
   შეატყობინოს, სტატუსის შეცვლა კი მშობელს. სხვისთვის შეტყობინების ჩაწერა
   ბრაუზერს არ შეუძლია და არც უნდა შეეძლოს.
   ========================================================================== */

/** კომენტარის ჭერი: ვენდორი მას სიაში კითხულობს */
const MAX_NOTE = 500;

export interface BookingInput {
  serviceId: string;
  customerName: string;
  customerPhone: string;
  note?: string;
}

export async function createBooking(
  customerUid: string,
  input: BookingInput
): Promise<string> {
  const serviceSnap = await adminDb
    .collection(COLLECTIONS.services)
    .doc(input.serviceId)
    .get();
  if (!serviceSnap.exists) throw new BookingError("სერვისი ვერ მოიძებნა");

  const service = serviceSnap.data() as Service;
  /* გამოქვეყნებული სერვისის შემოწმება მოთხოვნის მომენტში ხდება და არა
     მხოლოდ გვერდის ხატვისას: მოდერაციამ შეიძლება ის ამასობაში მოხსნას. */
  if (service.status !== "approved") {
    throw new BookingError("ეს სერვისი ამჟამად ხელმისაწვდომი არ არის");
  }

  const now = Date.now();
  const ref = adminDb.collection(COLLECTIONS.bookingRequests).doc();
  const booking: Omit<BookingRequest, "id"> = {
    serviceId: input.serviceId,
    serviceName: service.name,
    vendorId: service.vendorId,
    customerUid,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    ...(input.note ? { note: input.note.slice(0, MAX_NOTE) } : {}),
    status: "new",
    createdAt: now,
    updatedAt: now,
  };
  await ref.set({ id: ref.id, ...booking });

  /* ჯერ ჩაწერა, მერე შეტყობინება. შეტყობინების ჩავარდნამ მოთხოვნა უკან არ
     უნდა დააბრუნოს: ვენდორს ის პანელშიც ხვდება. */
  await notify([
    {
      uid: service.vendorId,
      type: "booking.created",
      title: "ახალი ჯავშნის მოთხოვნა",
      body: `„${service.name}": ${input.customerName}, ${input.customerPhone}`,
      href: "/vendor/bookings",
    },
  ]);

  return ref.id;
}

/** რას ხედავს მშობელი, როცა ვენდორი სტატუსს შეცვლის */
const STATUS_NOTICE: Record<BookingStatus, { title: string; body: string }> = {
  new: {
    title: "ჯავშნის მოთხოვნა მიღებულია",
    body: "ვენდორი მალე დაგიკავშირდებათ.",
  },
  contacted: {
    title: "ვენდორმა მოთხოვნა ნახა",
    body: "ვენდორი თქვენს მიერ დატოვებულ ნომერზე დაგიკავშირდებათ.",
  },
  completed: {
    title: "ჯავშანი დასრულებულად აღინიშნა",
    body: "თუ რამე არ შედგა, დაუკავშირდით ვენდორს პირდაპირ.",
  },
  cancelled: {
    title: "ჯავშნის მოთხოვნა გაუქმდა",
    body: "სცადეთ სხვა სერვისი ან სხვა თარიღი.",
  },
};

/**
 * სტატუსის შეცვლა ვენდორის მიერ.
 *
 * `vendorId` მოწმდება აქ და არა მხოლოდ წესებში: ეს ჩაწერა Admin SDK-ით
 * ხდება, ანუ წესებს გვერდს უვლის და ერთადერთი ბარიერი სწორედ ეს შემოწმებაა.
 */
export async function setBookingStatus(
  bookingId: string,
  vendorId: string,
  status: BookingStatus
): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.bookingRequests).doc(bookingId);
  const snap = await ref.get();
  if (!snap.exists) throw new BookingError("მოთხოვნა ვერ მოიძებნა");

  const booking = snap.data() as BookingRequest;
  if (booking.vendorId !== vendorId) {
    throw new BookingError("ეს მოთხოვნა თქვენი არ არის");
  }
  if (booking.status === status) return;

  await ref.update({ status, updatedAt: Date.now() });

  const notice = STATUS_NOTICE[status];
  await notify([
    {
      uid: booking.customerUid,
      type: "booking.status",
      title: notice.title,
      body: `„${booking.serviceName}": ${notice.body}`,
      href: "/services",
    },
  ]);
}
