import "server-only";

import { absoluteUrl } from "@/lib/site";

/* ==========================================================================
   ფოსტა.

   მეორე არხი შეტყობინებისთვის. აპლიკაციის შიგნით შეტყობინება მხოლოდ მაშინ
   მუშაობს, როცა ადამიანი საიტზეა, ვენდორი კი პანელს დღეში ერთხელ თუ ხსნის.
   სწორედ ეს იყო მიზეზი, რის გამოც „ახალი შეკვეთა" ან „თანხა გადმოგერიცხათ"
   შეიძლებოდა დღეებით შეუმჩნეველი დარჩენილიყო.

   Resend არჩეულია იმიტომ, რომ ის ერთი HTTP მოთხოვნაა: არც SDK, არც SMTP,
   არც ახალი დამოკიდებულება `package.json`-ში. გასაღების გარეშე ეს მოდული
   ჩუმად ისვენებს, ანუ კოდი დღესვე დგება და წერილები მაშინ წავა, როცა
   `RESEND_API_KEY` შეივსება.

   რატომ არ არის აქ შაბლონები: ტექსტი უკვე დაწერილია შეტყობინებაში და ორივე
   არხმა ერთი და იგივე უნდა თქვას. ორი ტექსტი ერთსა და იმავე მოვლენაზე
   დროთა განმავლობაში აუცილებლად დაშორდება.
   ========================================================================== */

/**
 * ვისგან.
 *
 * `noreply@all4kids.ge` ყუთი არ არსებობს და არც არის საჭირო: გაგზავნა და
 * მიღება ერთმანეთისგან დამოუკიდებელია, დომენის დადასტურება კი სწორედ
 * გაგზავნის უფლებას აძლევს. ერთადერთი შედეგი ისაა, რომ ამ მისამართზე
 * პასუხი არსად მიდის.
 */
const FROM = process.env.EMAIL_FROM?.trim() || "all4kids.ge <noreply@all4kids.ge>";

/**
 * ვის უპასუხოს.
 *
 * მშობელი წერილზე პასუხს მაინც ცდილობს, რაც არ უნდა ეწეროს გამგზავნში: ეს
 * ყველაზე ბუნებრივი ნაბიჯია, როცა შეკითხვა აქვს. თუ ეს ცვლადი შევსებულია,
 * პასუხი ნამდვილ ყუთში ჩავარდება და არა სიცარიელეში. თუ არა, წერილი ისევ
 * გადის: არარსებული პასუხის მისამართი გაგზავნას არ აჩერებს.
 */
const REPLY_TO = process.env.EMAIL_REPLY_TO?.trim();

/* პასუხის ლოდინის ჭერი. წერილი პასუხს არ აჩერებს (`after`), მაგრამ ჩამოკიდებულ
   მოთხოვნას მაინც სჭირდება დასასრული. */
const TIMEOUT_MS = 8000;

let warned = false;

/**
 * სატესტო მისამართები, რომლებზეც წერილი არ იგზავნება.
 *
 * ეს არ არის სისუფთავე, ეს დომენის რეპუტაციაა. e2e სკრიპტები ნამდვილ ბაზაზე
 * მუშაობს და ყოველ გაშვებაზე ათეულობით მომხმარებელს ქმნის
 * `e2e-...@example.com` მისამართით. ნამდვილი გასაღებით ყოველი მათგანი
 * გაგზავნის მცდელობა და შემდეგ bounce იქნებოდა, მაღალი bounce კი ზუსტად ის
 * მაჩვენებელია, რომლის გამოც Gmail წერილებს სპამში აგდებს ან დომენს ბლოკავს.
 *
 * `example.com`, `.test` და `.invalid` სტანდარტით (RFC 2606) სწორედ
 * ტესტირებისთვისაა დაცული, ანუ ნამდვილი ადამიანი ასეთ მისამართს ვერ ატარებს.
 */
const TEST_DOMAINS = ["@example.com", "@example.org", "@example.net", ".test", ".invalid", ".localhost"];

function isTestAddress(to: string): boolean {
  const address = to.trim().toLowerCase();
  return TEST_DOMAINS.some((suffix) => address.endsWith(suffix));
}

/**
 * სატესტო შიგთავსი.
 *
 * მისამართის გაფილტვრა საკმარისი არ აღმოჩნდა და ეს ცოცხლად გამოჩნდა.
 * e2e სკრიპტები სატესტო მაღაზიებსა და შეკვეთებს ქმნის, ადმინისთვის
 * განკუთვნილი შეტყობინება კი **ყველა** ადმინთან მიდის, მათ შორის ნამდვილთან.
 * შედეგად ნამდვილ ყუთში ცვიოდა „ახალი პროდუქტი მოდერაციაზე [e2e] მაღაზია 1".
 * შეტყობინებას სასუფთავებელი შლის, გაგზავნილ წერილს კი ვერავინ დააბრუნებს.
 *
 * `[e2e]` მთელ პროექტში სატესტო მონაცემის ნიშანია: სწორედ მას ეძებს
 * სასუფთავებელიც. ანუ ეს არ არის ცალკე შეთანხმება, არამედ იმავე ნიშნის
 * გამოყენება იმ არხებზე, რომლებსაც უკან დაბრუნება არ აქვს.
 *
 * ექსპორტირებულია, რადგან push-ს იგივე ხვრელი ჰქონდა: e2e-ის სატესტო
 * შეკვეთები ადმინის ტელეფონზე „ახალ შეკვეთად" ჩნდებოდა. ფილტრი ერთია და
 * ორივე არხი მას იზიარებს, რომ ორი ასლი ერთმანეთს არ ჩამორჩეს.
 */
export function isTestContent({
  subject,
  body,
  lines,
}: Pick<EmailMessage, "subject" | "body" | "lines">): boolean {
  // ჩამონათვალიც მოწმდება: სატესტო შეკვეთის ქვითარში ნივთების სახელები დგას
  return [subject, body, ...(lines ?? [])].some((part) => part.includes("[e2e]"));
}

export interface EmailMessage {
  to: string;
  /** სათაური. იგივე, რაც შეტყობინების სათაური */
  subject: string;
  body: string;
  /** ფარდობითი გზა საიტზე. წერილში ის აბსოლუტური ხდება */
  href?: string;
  /**
   * ბმულის წარწერა.
   *
   * ნაგულისხმევი „გახსენით საიტზე" შეტყობინებებს ეხება, სადაც ბმული
   * დამატებითი ნაბიჯია. პაროლის აღდგენაში ის თავად საქმეა და ზოგადი
   * წარწერა ადამიანს არ ეუბნება, რას აკეთებს დაჭერით.
   */
  linkLabel?: string;
  /** ჩამონათვალი ტექსტის ქვემოთ: შეკვეთის ნივთები და ჯამი */
  lines?: string[];
}

/** `&`, `<` და ბრჭყალი, რომ სახელმა თეგი არ გატეხოს */
function escape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * მარტივი HTML.
 *
 * ცხრილებით აწყობილი „ლამაზი" წერილი აქ არ არის და არც არის საჭირო: ერთი
 * აბზაცი და ერთი ბმული ყველა კლიენტში ერთნაირად იხატება, მათ შორის ტელეფონზე
 * და ბნელ თემაზე. ფერი მხოლოდ ბმულზეა, დანარჩენი ტექსტია.
 */
function html({ subject, body, href, lines, linkLabel }: EmailMessage): string {
  const link = href
    /* მისამართიც `escape`-ში გადის, თუმცა დღეს ყველა გზა ჩვენია. ერთადერთი
       ატრიბუტი იყო, რომელიც უფილტრავად იწერებოდა, და ატრიბუტში მოხვედრილი
       ბრჭყალი ზუსტად ისე ტეხს თეგს, როგორც ტექსტში მოხვედრილი `<`. */
    ? `<p style="margin:24px 0 0"><a href="${escape(absoluteUrl(href))}" style="color:#5c24bc;font-weight:600">${escape(linkLabel ?? "გახსენით საიტზე")}</a></p>`
    : "";

  /* ჩამონათვალი ჩარჩოში: წერილში სწორედ ეს არის ის ნაწილი, რომელსაც ადამიანი
     მოგვიანებით უბრუნდება, ანუ ის ტექსტისგან უნდა გამოირჩეოდეს. */
  const list = lines?.length
    ? `<div style="margin:20px 0 0;padding:14px 16px;background:#f8fafc;border-radius:8px">${lines
        .map(
          (line) =>
            `<div style="padding:3px 0;font-size:14px">${escape(line)}</div>`
        )
        .join("")}</div>`
    : "";

  return [
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;line-height:1.6;max-width:520px">`,
    `<h1 style="font-size:18px;margin:0 0 12px">${escape(subject)}</h1>`,
    `<p style="margin:0">${escape(body)}</p>`,
    list,
    link,
    `<p style="margin:32px 0 0;font-size:13px;color:#64748b">all4kids.ge</p>`,
    `</div>`,
  ].join("");
}

function text({ subject, body, href, lines }: EmailMessage): string {
  return [
    subject,
    "",
    body,
    ...(lines?.length ? ["", ...lines] : []),
    ...(href ? ["", absoluteUrl(href)] : []),
    "",
    "all4kids.ge",
  ].join("\n");
}

/**
 * ერთი წერილი.
 *
 * არასდროს აგდებს შეცდომას. ფოსტა დამხმარე არხია და მისი ჩავარდნა ვერაფერს
 * გააუქმებს: შეკვეთა უკვე გადახდილია, თანხა უკვე გაგზავნილია.
 */
export async function sendEmail(message: EmailMessage): Promise<boolean> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    if (!warned) {
      console.info("RESEND_API_KEY არ არის, ფოსტა გამორთულია");
      warned = true;
    }
    return false;
  }

  if (isTestAddress(message.to)) return false;
  /* ჟურნალში ჩანს განზრახ: „წერილი რატომ არ მოვიდა" ყველაზე ძნელი
     გასარკვევია მაშინ, როცა სისტემა ჩუმად ტოვებს. პროდაქშენში ეს ხაზი
     ვერასდროს გაჩნდება, რადგან იქ `[e2e]` ტექსტი არ არსებობს. */
  if (isTestContent(message)) {
    console.info("email skipped (test content):", message.subject);
    return false;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        from: FROM,
        to: [message.to],
        ...(REPLY_TO ? { reply_to: REPLY_TO } : {}),
        subject: message.subject,
        html: html(message),
        text: text(message),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      console.error("email failed", response.status, await response.text());
      return false;
    }
    return true;
  } catch (error) {
    console.error("email failed", error);
    return false;
  }
}
