import {
  collection,
  getDocsFromServer as getDocs,
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type { BookingRequest, BookingStatus } from "@/types";

/* ჩაწერა აქ არ არის და ეს განზრახაა: ჯავშნის შექმნაც და სტატუსის შეცვლაც
   მეორე მხარეს შეტყობინებას უგზავნის, ანუ სერვერზე ხდება. კლიენტს მხოლოდ
   წაკითხვა და API-ს გამოძახება რჩება. */

export async function requestBooking(input: {
  serviceId: string;
  customerName: string;
  customerPhone: string;
  note?: string;
}): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/bookings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "მოთხოვნის გაგზავნა ვერ მოხერხდა");
  }
}

export async function setBookingStatus(
  bookingId: string,
  status: BookingStatus
): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/vendor/bookings/status", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ bookingId, status }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "ოპერაცია ვერ შესრულდა");
  }
}

/**
 * მყიდველის ჯავშნები, ახლებით.
 *
 * მოთხოვნა ატარებს იმ ფილტრს, რომელზეც წესი დგას (`customerUid == uid`).
 * ეს გვერდი მხოლოდ ინფორმაციისთვის არ არსებობს: სერვისის შეფასების
 * ერთადერთი შესასვლელი სწორედ აქ არის, რადგან „შესრულდა" ჯავშანზე წერია
 * და არა სერვისზე.
 */
export async function getCustomerBookings(
  customerUid: string
): Promise<BookingRequest[]> {
  const q = query(
    collection(db, COLLECTIONS.bookingRequests),
    where("customerUid", "==", customerUid),
    orderBy("createdAt", "desc"),
    limit(PANEL_LIMIT)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as BookingRequest);
}

/**
 * ვენდორის ჯავშნები, ახლებით.
 *
 * მოთხოვნა თავად ატარებს იმ ფილტრს, რომელზეც წესი დგას (`vendorId == uid`):
 * Firestore-მა მხოლოდ მოთხოვნიდან უნდა დაამტკიცოს, რომ ყველა შედეგი
 * გამომძახებელს ეკუთვნის.
 */
export async function getVendorBookings(
  vendorId: string
): Promise<BookingRequest[]> {
  const q = query(
    collection(db, COLLECTIONS.bookingRequests),
    where("vendorId", "==", vendorId),
    orderBy("createdAt", "desc"),
    limit(PANEL_LIMIT)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as BookingRequest);
}
