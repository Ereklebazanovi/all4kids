import { NextResponse } from "next/server";
import { releaseExpiredOrders } from "@/lib/server/orders";
import { sweepCommunityPosts } from "@/lib/server/community";
import { sweepSearchMisses } from "@/lib/server/search-misses";
import { checkSmsBalance } from "@/lib/server/sms";

/**
 * ვადაგასულის გასუფთავება განრიგით.
 *
 * სამ საქმეს აკეთებს: ათავისუფლებს მიტოვებული შეკვეთების მარაგს, ხურავს
 * ვადაგასულ განცხადებებს დაფაზე და შლის დაძველებულ ძებნის ჩიხებს. ცალკე
 * განრიგი თითოეულისთვის განზრახ არ დაემატა: Hobby გეგმაზე cron-ების
 * რაოდენობა შეზღუდულია, სამივე სამუშაო კი ერთი და იგივე ჯიშისაა და
 * ერთმანეთს არ უშლის.
 *
 * 03:00 UTC თბილისში დილის შვიდია. ეს შემთხვევითი დამთხვევაა, მაგრამ
 * მნიშვნელოვანი: დაფის შეხსენება ფოსტითაც მიდის და push-ითაც, ანუ ღამის
 * სამზე გაშვებული განრიგი ავტორს ძილში გააღვიძებდა.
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
    /* თანმიმდევრობით და არა პარალელურად: ორივე ერთსა და იმავე ბაზას წერს
       და ღამის სამუშაოს სიჩქარე არავის აინტერესებს. */
    const released = await releaseExpiredOrders();
    const community = await sweepCommunityPosts();
    const searchMisses = await sweepSearchMisses();
    /* SMS-ის ბალანსი: თუ ამოწურვას უახლოვდება, Sentry ადმინს აფრთხილებს,
       სანამ მყიდველებს ბმული აღარ მიუვათ. ბაზას არ ეხება. */
    const smsBalance = await checkSmsBalance();

    /* რიცხვები პასუხში ჩანს განზრახ: ჩუმად მომუშავე განრიგი, რომელიც ერთ
       დღეს შეწყვეტს მუშაობას, არავის შეუმჩნევია. */
    return NextResponse.json({ released, community, searchMisses, smsBalance });
  } catch (error) {
    console.error("release-expired failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
