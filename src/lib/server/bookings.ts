import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { contactLinks } from "@/lib/contact-links";
import { dayKey, monthKey } from "@/lib/format";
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

/* ==========================================================================
   ორი ჭერი და ორი სხვადასხვა საფრთხე.

   ჯავშანი ერთადერთი SMS-ის ღირსი მოვლენაა, რომელსაც გადახდა წინ არ უძღვის.
   შეკვეთაზე ბოტს ბარათით 150 ლარის გადახდა მოუწევს, ჯავშანი კი უფასოა, ანუ
   აქ ონკანი პრინციპში ღიაა.

   **პირველი ჭერი ვენდორზე დგას და არა მომთხოვნზე, და ეს არსებითია.**
   ანონიმური სესია ამ საიტზე ჩართულია და სწორად (`startGuestSession`,
   სტუმრად ყიდვა მასზე დგას), ანუ ანგარიში უფასოა: ბოტი ქმნის ანგარიშს,
   ტოვებს ჯავშანს, აგდებს და თავიდან იწყებს. მომთხოვნზე დადებული ლიმიტი მას
   ერთხელაც არ შეეხება. ჭერი იმაზე უნდა იდგეს, რასაც ვიცავთ: შემსრულებლის
   ტელეფონზე.

   **მეორე ჭერი მომთხოვნზეა და ის ბოტს არ იჭერს, პატიოსან შეცდომას იჭერს:**
   ორმაგ დაწკაპუნებას და იმავე ფორმის ხელახლა გაგზავნას. ათი იმიტომ, რომ
   დაბადების დღის დაგეგმვისას მშობელი ერთ საღამოს ანიმატორს, ფოტოგრაფსა და
   ტორტს ეძებს: სამი მცირეა.

   რატომ არ არის საკმარისი მხოლოდ `SMS_DAILY_CAP`: ის მთელ ბალანსს იცავს და
   არა ამ არხს. სანამ ის ჩაირთვება, დღის ბიუჯეტი უკვე დახარჯულია და
   ნამდვილი შეკვეთის SMS `capped`-ად წავა. ანუ გლობალური ჭერი დაცვას
   შეკვეთის ხარჯზე ყიდულობს.
   ========================================================================== */

/** რამდენ ჯავშანს ტოვებს ერთი ანგარიში დღეში */
export const DAILY_BOOKINGS = 10;

/** რამდენ ჯავშნის SMS-ს იღებს ერთი შემსრულებელი დღეში */
export const DAILY_BOOKING_SMS = 10;

/** ვინ რამდენი ჯავშანი დატოვა დღეს. სერვერისაა, წესებში დახურული */
const LIMITS = "bookingLimits";

/** ვის რამდენი ჯავშნის SMS მივიდა დღეს. სერვერისაა, წესებში დახურული */
const SMS_QUOTA = "bookingSmsQuota";

export class BookingLimitError extends BookingError {}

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

  /* მაღაზიაც ახლავე მოწმდება და არა მხოლოდ სერვისი: შეჩერება სერვისს
     მალავს, მაგრამ შეჩერებასა და მოთხოვნას შორის წამები გადის, და ჯავშანი
     იმას არ უნდა მივიდეს, ვისაც მუშაობა შეჩერებული აქვს (j6-admin AD2).
     იგივე წაკითხვა ქვემოთ მრიცხველსა და ნომერსაც ემსახურება. */
  const vendorRef = adminDb.collection(COLLECTIONS.vendors).doc(service.vendorId);
  const vendorSnap = await vendorRef.get();
  const vendor = vendorSnap.exists ? (vendorSnap.data() as Vendor) : null;
  if (vendor?.status !== "approved") {
    throw new BookingError("ეს სერვისი ამჟამად ხელმისაწვდომი არ არის");
  }

  /* ჯერ ჭერი, მერე ჩაწერა. პირიქით რომ იყოს, პარალელური მოთხოვნები
     ერთდროულად წაიკითხავდნენ ერთსა და იმავე ძველ რიცხვს და ჭერს გვერდს
     აუვლიდნენ, რაც სწორედ ის შემთხვევაა, რომლისთვისაც ის არსებობს. */
  const smsAllowed = await chargeBookingLimits(customerUid, service.vendorId);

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
      /* ნომერი იმავე წაკითხვიდან, რომელიც მრიცხველისთვის ისედაც გაკეთდა.
         `notify()` მას თავადაც იპოვიდა, ოღონდ მეორე წაკითხვის ფასად. */
      ...(vendor?.contacts?.phone ? { phone: vendor.contacts.phone } : {}),
      /* ჭერის ზემოთ SMS ჩერდება და ჯავშანი არა: ზარი, ფოსტა და push
         ისევ მიდის, ანუ მეთერთმეტე მოთხოვნა არ იკარგება, უბრალოდ
         ტელეფონს აღარ არხევს. */
      ...(smsAllowed
        ? {
            sms: {
              event: "booking_created" as const,
              contact: input.customerPhone,
              service: service.name,
            },
          }
        : {}),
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
      href: `/orders#booking-${ref.id}`,
      lines: bookingReceipt(service, vendor, booking),
    },
  ]);

  return ref.id;
}

/**
 * ორივე ჭერი ერთ ტრანზაქციაში.
 *
 * ერთი და არა ორი: ისინი ერთსა და იმავე მოვლენას ზომავენ ორი მხრიდან და
 * ცალკე ტრანზაქციები იმას ნიშნავდა, რომ მეორის ჩავარდნისას პირველი უკვე
 * დახარჯულია. ორი წაკითხვა და ორი ჩაწერა ჯავშანზე, რომელიც დღეში ერთეულებია.
 *
 * დღე დოკუმენტში ველად წერია და არა მის სახელში, ზუსტად როგორც
 * `contactViews`-ში: ასე კოლექცია ერთ დოკუმენტზე რჩება თითო ანგარიშზე და
 * ძველი დღეები არ გროვდება. სხვა დღე ცარიელ ფურცელს ნიშნავს, ანუ განულება
 * არავის მოეთხოვება. სარტყელი თბილისისაა (`dayKey`), თორემ ქართული
 * შუაღამის შემდეგ დატოვებული ჯავშანი გუშინდელ ჭერს ჭამდა.
 *
 * ჩავარდნისას მომთხოვნის ჭერი უშვებს და SMS ჩერდება: მრიცხველის
 * მიუწვდომლობა ჯავშნის უარყოფის საფუძველი არ არის (მშობელი უდანაშაულოა),
 * ფასიანი შეტყობინების გაშვების საფუძველი კი მით უმეტეს არა.
 *
 * @returns გადის თუ არა SMS ამ ჯავშანზე
 */
async function chargeBookingLimits(
  customerUid: string,
  vendorId: string
): Promise<boolean> {
  const today = dayKey();
  const mine = adminDb.collection(LIMITS).doc(customerUid);
  const theirs = adminDb.collection(SMS_QUOTA).doc(vendorId);

  try {
    return await adminDb.runTransaction(async (tx) => {
      const [mineSnap, theirsSnap] = await tx.getAll(mine, theirs);

      const made = countToday(mineSnap, today);
      if (made >= DAILY_BOOKINGS) {
        throw new BookingLimitError(
          `დღეში ${DAILY_BOOKINGS} ჯავშნის დატოვება შეიძლება. ლიმიტი შუაღამისას განახლდება.`
        );
      }
      tx.set(mine, { day: today, count: made + 1, updatedAt: Date.now() });

      const sent = countToday(theirsSnap, today);
      // ჭერს მიღწეული შემსრულებელი ჯავშანს იღებს, SMS-ს კი აღარ
      if (sent >= DAILY_BOOKING_SMS) return false;

      tx.set(theirs, { day: today, count: sent + 1, updatedAt: Date.now() });
      return true;
    });
  } catch (error) {
    if (error instanceof BookingLimitError) throw error;
    console.error("chargeBookingLimits failed", error);
    return false;
  }
}

/** დღევანდელი რიცხვი, სხვა დღეზე ნული */
function countToday(
  snap: FirebaseFirestore.DocumentSnapshot,
  today: string
): number {
  if (!snap.exists) return 0;
  const data = snap.data() as { day?: string; count?: number };
  return data.day === today ? Number(data.count ?? 0) : 0;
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
    body: "შემსრულებელი მალე დაგიკავშირდებათ.",
  },
  contacted: {
    title: "შემსრულებელი დაგიკავშირდათ",
    body: "აღნიშნავს, რომ დაგიკავშირდათ. თუ ზარი არ მიგიღიათ, დაუკავშირდით სერვისის გვერდზე მითითებული ნომრით.",
  },
  completed: {
    title: "ჯავშანი დასრულებულად აღინიშნა",
    body: "თუ რამე არ შედგა, დაუკავშირდით შემსრულებელს პირდაპირ.",
  },
  cancelled: {
    title: "ჯავშნის მოთხოვნა გაუქმდა",
    body: "სცადეთ სხვა სერვისი ან სხვა თარიღი.",
  },
};

/**
 * სად შეიძლება გადავიდეს ჯავშანი. იგივე სიაა, რასაც ვენდორის ეკრანი
 * ღილაკებად ხატავს; დასრულებული და გაუქმებული საბოლოოა.
 */
const NEXT_STATUS: Record<BookingStatus, BookingStatus[]> = {
  new: ["contacted", "cancelled"],
  contacted: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

/**
 * სტატუსის შეცვლა ვენდორის მიერ.
 *
 * `vendorId` მოწმდება აქ და არა მხოლოდ წესებში: ეს ჩაწერა Admin SDK-ით
 * ხდება, ანუ წესებს გვერდს უვლის და ერთადერთი ბარიერი სწორედ ეს შემოწმებაა.
 *
 * გადასვლის წესიც აქაა და არა მხოლოდ ეკრანზე: ადრე პირდაპირი მოთხოვნა
 * დასრულებულ ჯავშანს უკან აბრუნებდა, ორი ერთდროული დაჭერა კი მშობელს ორ
 * შეტყობინებას უგზავნიდა (j6-vendor V9). ამიტომ შემოწმება ტრანზაქციაშია,
 * და იგივე სტატუსზე განმეორებული დაჭერა არაფერს წერს და არავის ატყობინებს.
 */
export async function setBookingStatus(
  bookingId: string,
  vendorId: string,
  status: BookingStatus
): Promise<void> {
  const ref = adminDb.collection(COLLECTIONS.bookingRequests).doc(bookingId);

  const booking = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new BookingError("მოთხოვნა ვერ მოიძებნა");

    const current = snap.data() as BookingRequest;
    if (current.vendorId !== vendorId) {
      throw new BookingError("ეს მოთხოვნა თქვენი არ არის");
    }
    if (current.status === status) return null;
    if (!NEXT_STATUS[current.status]?.includes(status)) {
      throw new BookingError(
        current.status === "completed" || current.status === "cancelled"
          ? "ეს ჯავშანი უკვე დახურულია და მისი სტატუსი აღარ იცვლება. განაახლეთ გვერდი."
          : "ჯავშანი ამ სტატუსზე პირდაპირ ვერ გადავა. განაახლეთ გვერდი."
      );
    }

    tx.update(ref, { status, updatedAt: Date.now() });
    return current;
  });
  if (!booking) return;

  const notice = STATUS_NOTICE[status];
  await notify([
    {
      uid: booking.customerUid,
      type: "booking.status",
      title: notice.title,
      body: status === "contacted"
        ? `„${booking.serviceName}“ ${notice.body}`
        : `„${booking.serviceName}": ${notice.body}`,
      href: `/orders#booking-${bookingId}`,
    },
  ]);
}
