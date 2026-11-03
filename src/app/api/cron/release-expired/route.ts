import { NextResponse } from "next/server";
import { releaseExpiredOrders } from "@/lib/server/orders";
import { sweepCommunityPosts } from "@/lib/server/community";
import { sweepSearchMisses } from "@/lib/server/search-misses";
import { checkSmsBalance } from "@/lib/server/sms";
import { nudgeStaleOrders } from "@/lib/server/order-nudges";
import { nudgeModeration } from "@/lib/server/listing-revisions";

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
 *
 * მეოთხე საქმე გაჭედილი შეკვეთებია (`nudgeStaleOrders`): მაღაზიას
 * შეხსენება, ადმინს დილის სია. სწორედ ამიტომ არის დილით და დღეში ერთხელ.
 * მიტოვებული გადახდის მარაგი კი უფრო ხშირად თავისუფლდება, ცალკე მარშრუტით
 * (`/api/cron/release-stock`), რადგან Vercel-ის ეს განრიგი დღეში ერთხელ ეშვება.
 *
 * `?vendors=a,b` მხოლოდ ამ მაღაზიების შეხსენებას ამოწმებს და სხვას არაფერს
 * აკეთებს. ეს ტესტისთვისაა: ის ცოცხალ ბაზაზე ეშვება და ნამდვილ მაღაზიებს
 * არ უნდა შეეხოს. იგივე საიდუმლოს ითხოვს.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization");

  if (!secret || header !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 401 });
  }

  try {
    const scoped = new URL(request.url).searchParams.get("vendors");
    if (scoped) {
      const vendorIds = scoped.split(",").map((id) => id.trim()).filter(Boolean).slice(0, 10);
      return NextResponse.json({
        nudges: await nudgeStaleOrders({ vendorIds }),
        moderation: await nudgeModeration({ vendorIds }),
      });
    }

    /* თანმიმდევრობით და არა პარალელურად: ორივე ერთსა და იმავე ბაზას წერს
       და ღამის სამუშაოს სიჩქარე არავის აინტერესებს. */
    const released = await releaseExpiredOrders();
    const community = await sweepCommunityPosts();
    const searchMisses = await sweepSearchMisses();
    /* SMS-ის ბალანსი: თუ ამოწურვას უახლოვდება, Sentry ადმინს აფრთხილებს,
       სანამ მყიდველებს ბმული აღარ მიუვათ. ბაზას არ ეხება. */
    const smsBalance = await checkSmsBalance();
    const nudges = await nudgeStaleOrders();
    /* მოდერაციის რიგი, რომელიც ერთ დღეზე მეტხანს ელოდება: ადმინის
       უმოქმედობაც ჩუმად არ უნდა გაიჭედოს */
    const moderation = await nudgeModeration();

    /* რიცხვები პასუხში ჩანს განზრახ: ჩუმად მომუშავე განრიგი, რომელიც ერთ
       დღეს შეწყვეტს მუშაობას, არავის შეუმჩნევია. */
    return NextResponse.json({ released, community, searchMisses, smsBalance, nudges, moderation });
  } catch (error) {
    console.error("release-expired failed", error);
    return NextResponse.json({ error: "ოპერაცია ვერ შესრულდა" }, { status: 500 });
  }
}
