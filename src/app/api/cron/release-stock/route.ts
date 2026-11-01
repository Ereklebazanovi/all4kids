import { NextResponse } from "next/server";
import { releaseExpiredOrders } from "@/lib/server/orders";

/**
 * მიტოვებული გადახდების მარაგის გათავისუფლება, ხშირად.
 *
 * შეკვეთის შექმნისას მარაგი იჭრება, ბანკი კი მიტოვებულ გადახდაზე
 * არაფერს გვატყობინებს (შემოწმებულია ცოცხალზე, 01.11.2026). ვადაგასული
 * შეკვეთა მარაგს მხოლოდ შემდეგი checkout-ისას ან დილის განრიგით
 * აბრუნებდა, ანუ მიტოვებულ გადახდაში მოხვედრილი ბოლო ცალი ნაკლები
 * ტრაფიკისას დილამდე „ამოიწურა"-დ ჩანდა.
 *
 * Vercel-ის განრიგი ჩვენს გეგმაზე დღეში ერთხელ ეშვება, ამიტომ ამ მარშრუტს
 * GitHub-ის დაგეგმილი გაშვება იძახებს (`.github/workflows/release-stock.yml`).
 * აქ მხოლოდ ეს ერთი საქმეა: იაფია, და ცარიელ დღეს ერთ წაკითხვას ხარჯავს.
 * საიდუმლო იგივეა, რაც დილის განრიგისა (`CRON_SECRET`).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 401 });
  }
  try {
    return NextResponse.json({ released: await releaseExpiredOrders() });
  } catch (error) {
    console.error("release-stock failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
