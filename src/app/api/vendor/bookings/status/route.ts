import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { BookingError, setBookingStatus } from "@/lib/server/bookings";
import type { BookingStatus } from "@/types";

const STATUSES: BookingStatus[] = ["new", "contacted", "completed", "cancelled"];

/**
 * ჯავშნის სტატუსის შეცვლა ვენდორის მიერ.
 *
 * სერვერზეა იმავე მიზეზით, რაც შექმნა: მშობელს შეტყობინება უნდა მიუვიდეს.
 * მფლობელობას `setBookingStatus` ამოწმებს, რადგან Admin SDK წესებს გვერდს
 * უვლის.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  const { bookingId, status } = (await request.json().catch(() => ({}))) as {
    bookingId?: string;
    status?: string;
  };

  if (!bookingId || !status || !STATUSES.includes(status as BookingStatus)) {
    return NextResponse.json(
      { error: "მოთხოვნა ან სტატუსი მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    await setBookingStatus(bookingId, uid, status as BookingStatus);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof BookingError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("setBookingStatus failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
