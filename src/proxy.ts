import { NextResponse } from "next/server";

/* ==========================================================================
   AI-ბოტები კარშივე ჩერდება, ბაზამდე.

   4 ოქტომბერს 14:33-იდან Meta-ს AI-ბოტი (`meta-externalagent`) საიტს
   უწყვეტად დადიოდა: ნამდვილი Chrome-ით ხატავდა გვერდებს, ამიტომ Next.js
   მის „ბრაუზერში" ყველა ბმულს წინასწარ ტვირთავდა (წამში 10-20 მოთხოვნა),
   ხოლო ფილტრების ყოველი ახალი კომბინაცია (`brand=Barbie,Fisher-Price`)
   კეშს გვერდს უვლიდა და ბაზაში ასობით დოკუმენტს კითხულობდა. ერთ დღეში
   80 000 წაკითხვა, და Spark-ის ლიმიტი ამოიწურა. `robots.txt` ყველას
   „Disallow: /"-ს ეუბნება და ის ამას არ დაემორჩილა.

   **მთავარი სიმძიმე `matcher`-შია და არა ფუნქციაში.** `has` პირობა
   User-Agent-ს ამოწმებს მარშრუტიზაციის დონეზე, ანუ ეს ფაილი მხოლოდ ბოტის
   მოთხოვნაზე ეშვება. ჩვეულებრივ სტუმარს ის არ ეხება: არც დროით და არც
   ფულით. სწორედ ამიტომ წერია სია აქ ორჯერ და არა ერთ ცვლადში: Next.js-ს
   `config` სტატიკურად უნდა წაიკითხოს, ანუ მასში ცვლადი არ ჩაჯდება.

   **ვინ არ არის სიაში და რატომ.** `facebookexternalhit` (ბმულის
   გაზიარებისას სურათს და სათაურს იღებს: ის გვჭირდება), Googlebot და
   Bingbot (`robots.txt`-ს ემორჩილებიან, და ინდექსაციის ჩართვისას საიტი
   მათ სწორედ უნდა დაინახონ). `robots.txt` თავად ღიაა ყველასთვის: ბოტმა
   აკრძალვა მაინც უნდა წაიკითხოს.

   ახალი ბოტის დამატება: მისი User-Agent-ის ნაწილი ორივე სიაში. Vercel-ის
   Firewall-ის „AI Bots: Deny" ამას გარე დონეზე ავსებს.
   ========================================================================== */

const BLOCKED =
  /meta-externalagent|meta-externalfetcher|FacebookBot|GPTBot|OAI-SearchBot|ClaudeBot|Claude-Web|anthropic-ai|CCBot|Bytespider|PerplexityBot|Amazonbot|cohere-ai|Diffbot|ImagesiftBot|Timpibot|YouBot|omgili|PetalBot|Scrapy|AhrefsBot|SemrushBot|MJ12bot|DotBot|DataForSeoBot/i;

export function proxy(request: Request) {
  /* matcher ისედაც ფილტრავს. მეორე შემოწმება იმისთვისაა, რომ სხვა
     პირობით აქ მოხვედრილი მოთხოვნა შემთხვევით არ დაიბლოკოს. */
  if (!BLOCKED.test(request.headers.get("user-agent") ?? "")) {
    return NextResponse.next();
  }
  /* `robots.txt`-ის გამონაკლისი matcher-შიც წერია, აქ კი მეორედ, რომ არ
     იყოს დამოკიდებული იმაზე, როგორ თარგმნის პლატფორმა matcher-ს.

     თუ ცოცხალზე ბოტი `robots.txt`-ზე 403-ს იღებს და პასუხში
     `X-Vercel-Mitigated: deny` წერია, ეს ჩვენი კოდი არ არის: ეს Vercel
     Firewall-ის „AI Bots: Deny"-ა, რომელიც ბოტს ჩვენამდე აჩერებს. 5 ოქტომბერს
     ეს ჯერ ჩვენს ხარვეზად ჩაითვალა, სანამ სათაური არ შემოწმდა. */
  if (new URL(request.url).pathname === "/robots.txt") {
    return NextResponse.next();
  }
  return new NextResponse("Automated crawling is not permitted.", {
    status: 403,
    headers: { "X-Robots-Tag": "noindex", "Cache-Control": "no-store" },
  });
}

export const config = {
  matcher: [
    {
      source: "/((?!robots\\.txt).*)",
      has: [
        {
          type: "header",
          key: "user-agent",
          value:
            ".*(meta-externalagent|meta-externalfetcher|FacebookBot|GPTBot|OAI-SearchBot|ClaudeBot|Claude-Web|anthropic-ai|CCBot|Bytespider|PerplexityBot|Amazonbot|cohere-ai|Diffbot|ImagesiftBot|Timpibot|YouBot|omgili|PetalBot|Scrapy|AhrefsBot|SemrushBot|MJ12bot|DotBot|DataForSeoBot).*",
        },
      ],
    },
  ],
};
