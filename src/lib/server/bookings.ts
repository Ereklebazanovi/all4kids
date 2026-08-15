import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { contactLinks } from "@/lib/contact-links";
import { monthKey } from "@/lib/format";
import { notify } from "@/lib/server/notify";
import type { BookingRequest, BookingStatus, Service, Vendor } from "@/types";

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

  /* მრიცხველი იმავე მომენტში და არა ცალკე სამუშაოთი: ეს ერთადერთი ადგილია,
     სადაც ჯავშანი ჩნდება. ცალკე `update` და არა `batch`, რადგან მისი
     ჩავარდნა ჯავშანს არ უნდა აუქმებდეს: სტატისტიკა მოთხოვნაზე ნაკლებად
     მნიშვნელოვანია. ვენდორის დოკუმენტი შეიძლება წაშლილი იყოს, ამიტომაც
     კატჩი და არა შემოწმება. */
  const month = monthKey(now);
  const vendorRef = adminDb.collection(COLLECTIONS.vendors).doc(service.vendorId);
  const vendorSnap = await vendorRef.get().catch(() => null);
  const vendor = vendorSnap?.exists ? (vendorSnap.data() as Vendor) : null;
  await vendorRef
    .update({
      bookingsTotal: FieldValue.increment(1),
      [`bookingsByMonth.${month}`]: FieldValue.increment(1),
      updatedAt: now,
    })
    .catch(() => {});

  /* ჯერ ჩაწერა, მერე შეტყობინება. შეტყობინების ჩავარდნამ მოთხოვნა უკან არ
     უნდა დააბრუნოს: ვენდორს ის პანელშიც ხვდება. */
  await notify([
    {
      uid: service.vendorId,
      type: "booking.created",
      title: "ახალი ჯავშნის მოთხოვნა",
      body: `„${service.name}": ${input.customerName}, ${input.customerPhone}`,
      href: "/vendor/bookings",
      ...(booking.note ? { lines: [`კომენტარი: ${booking.note}`] } : {}),
    },
    /* მშობელს დასტური (დანართი 2.2). ჯავშანი გადახდა არ არის, ანუ საიტზე
       მას კვალი თითქმის არ რჩება: შემდეგი ნაბიჯი ვენდორის ზარია და ის
       შეიძლება ხვალ იყოს. წერილი სწორედ ის ერთადერთი ქაღალდია, რომელზეც
       წერია, რას დაელოდოს და ვისგან.

       შემსრულებლის კონტაქტიც შიგნითაა: მშობელს ხშირად ერთი კითხვა აქვს და
       ლოდინის ნაცვლად თავად დარეკავს. ეს ჯავშანს არ ცვლის, ის მაინც
       ვენდორის პანელშია. */
    {
      uid: customerUid,
      type: "booking.status",
      title: STATUS_NOTICE.new.title,
      body: `„${service.name}": ${STATUS_NOTICE.new.body}`,
      href: `/services/${service.slug}`,
      lines: bookingReceipt(service, vendor, booking),
    },
  ]);

  return ref.id;
}

/**
 * რა წერია მშობლის დასტურში.
 *
 * მხოლოდ ის, რაც ამ მოთხოვნას ეხება: რას დაჯავშნა, ვისთან, რა ნომერი
 * დატოვა და როგორ დაუკავშირდეს თავად. ფასი „საორიენტაციო" წარწერით მოდის
 * იმავე მიზეზით, რითაც სერვისის გვერდზე: თანხა ადგილზე თანხმდება და
 * წერილში დაწერილი ციფრი დაპირებად აღიქმება.
 */
function bookingReceipt(
  service: Service,
  vendor: Vendor | null,
  booking: Omit<BookingRequest, "id">
): string[] {
  const lines = [`სერვისი: ${service.name}`];
  if (vendor?.businessName) lines.push(`შემსრულებელი: ${vendor.businessName}`);
  if (service.priceInfo) {
    lines.push(`საორიენტაციო ფასი: ${service.priceInfo}`);
  }
  lines.push(`თქვენი ნომერი: ${booking.customerPhone}`);
  if (booking.note) lines.push(`კომენტარი: ${booking.note}`);

  /* შემსრულებლის არხები იმავე წესით, რითაც სერვისის გვერდზე ღილაკები.
     წერილში ბმული ზედმეტია: ნომერი ტელეფონში ისედაც აიკრიფება, სახელი კი
     იმას ამბობს, სად ეძებოს. */
  if (vendor) {
    const channels = contactLinks(vendor.contacts)
      .map((link) => (link.channel === "phone" ? `ტელეფონი ${link.label}` : link.label))
      .join(", ");
    if (channels) lines.push(`შემსრულებლის კონტაქტი: ${channels}`);
  }
  return lines;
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
