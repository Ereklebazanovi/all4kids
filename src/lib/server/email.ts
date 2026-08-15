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

/** ვისგან. Resend მოითხოვს, რომ დომენი მასთან იყოს დადასტურებული. */
const FROM = process.env.EMAIL_FROM?.trim() || "all4kids.ge <noreply@all4kids.ge>";

/* პასუხის ლოდინის ჭერი. წერილი პასუხს არ აჩერებს (`after`), მაგრამ ჩამოკიდებულ
   მოთხოვნას მაინც სჭირდება დასასრული. */
const TIMEOUT_MS = 8000;

let warned = false;

export interface EmailMessage {
  to: string;
  /** სათაური. იგივე, რაც შეტყობინების სათაური */
  subject: string;
  body: string;
  /** ფარდობითი გზა საიტზე. წერილში ის აბსოლუტური ხდება */
  href?: string;
}

/**
 * მარტივი HTML.
 *
 * ცხრილებით აწყობილი „ლამაზი" წერილი აქ არ არის და არც არის საჭირო: ერთი
 * აბზაცი და ერთი ბმული ყველა კლიენტში ერთნაირად იხატება, მათ შორის ტელეფონზე
 * და ბნელ თემაზე. ფერი მხოლოდ ბმულზეა, დანარჩენი ტექსტია.
 */
function html({ subject, body, href }: EmailMessage): string {
  const link = href
    ? `<p style="margin:24px 0 0"><a href="${absoluteUrl(href)}" style="color:#5c24bc;font-weight:600">გახსენით საიტზე</a></p>`
    : "";

  return [
    `<div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:15px;line-height:1.6;max-width:520px">`,
    `<h1 style="font-size:18px;margin:0 0 12px">${subject}</h1>`,
    `<p style="margin:0">${body}</p>`,
    link,
    `<p style="margin:32px 0 0;font-size:13px;color:#64748b">all4kids.ge</p>`,
    `</div>`,
  ].join("");
}

function text({ subject, body, href }: EmailMessage): string {
  return href
    ? `${subject}\n\n${body}\n\n${absoluteUrl(href)}\n\nall4kids.ge`
    : `${subject}\n\n${body}\n\nall4kids.ge`;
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
