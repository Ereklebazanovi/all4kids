import { NextResponse } from "next/server";
import { releaseExpiredOrders } from "@/lib/server/orders";

/**
 * ვადაგასული ჯავშნების გასუფთავება განრიგით.
 *
 * მთავარი დაცვა checkout-ის შიგნითაა: ვადაგასული შეკვეთები ყოველი ახალი
 * შეკვეთის წინ თავისუფლდება, ანუ დაკავებული მარაგი მაშინ ბრუნდება, როცა ის
 * მართლა ვინმეს სჭირდება. ეს მარშრუტი დამატებაა: მისი წყალობით ადმინის
 * სიაში „მოლოდინში" სამუდამოდ არ ეკიდება ის, რაც უკვე მიტოვებულია.
 *
 * `CRON_SECRET` სავალდებულოა. მისი გარეშე მარშრუტი მუშაობს, მაგრამ
 * ყოველთვის 401-ს აბრუნებს: ღია endpoint, რომელიც ბაზას წერს, არ გვინდა.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");

  if (!secret || header !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 401 });
  }

  try {
    const released = await releaseExpiredOrders();
    return NextResponse.json({ released });
  } catch (error) {
    console.error("release-expired failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
