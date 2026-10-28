import "server-only";

import * as Sentry from "@sentry/nextjs";
import { adminDb } from "@/lib/firebase/adminApp";
import { dayKey } from "@/lib/format";
import { explainCode, plan, readConfig } from "@/lib/sms/wire.mjs";

/* ==========================================================================
   SMS, smsoffice.ge v2.

   მეოთხე არხი შეტყობინებისთვის, აპლიკაციის შიგნით ზარის, ფოსტისა და
   push-ის გვერდით. ის არც ერთს არ ცვლის, ავსებს: ფოსტას ადამიანი დღეში
   ერთხელ თუ ხსნის, push მხოლოდ იმას მიდის, ვინც ნებართვა თავად დართო,
   SMS კი ყველა ტელეფონზე ჩნდება, ინტერნეტის გარეშეც.

   პროვაიდერი არჩეულია იმავე ლოგიკით, რითაც Resend: ის ერთი HTTP
   მოთხოვნაა. არც SDK, არც ახალი დამოკიდებულება `package.json`-ში, ანუ
   ხელშეკრულების 4.3-ის (ჩაბარებას არაფერი უნდა ზღუდავდეს) კითხვაც არ დგება.

   ამ ფაილში მხოლოდ ის წერია, რაც სერვერს ეკუთვნის: გარემოს ცვლადები,
   დღიური მრიცხველი და თავად მოთხოვნა. გადაწყვეტილება „გადის თუ არა"
   `src/lib/sms/wire.mjs`-შია და იქ მიზეზითაა: მას `sms-check.mjs` ამოწმებს
   ქსელისა და ბაზის გარეშე.

   ორი რამ, რაც აქ ყველაზე მნიშვნელოვანია.

   **HTTP სტატუსი არაფერს ამბობს.** smsoffice.ge თითქმის ყოველთვის 200-ს
   აბრუნებს, მათ შორის მაშინაც, როცა ბალანსი ამოიწურა ან გასაღები არასწორია.
   წარმატება მხოლოდ ერთია: `Success === true && ErrorCode === 0`. `response.ok`
   აქ ტყუილია და მასზე დაყრდნობა ნიშნავს, რომ არხი დაბლოკილ ანგარიშზე
   თვეობით „მუშაობს".

   **გაგზავნა არასდროს ფატალურია.** ის ტრანზაქციის commit-ის შემდეგ ხდება,
   `after()`-ის შიგნით, და ეს ფუნქცია შეცდომას არ აგდებს. შეტყობინების
   ჩავარდნამ შეკვეთა უკან არ უნდა დააბრუნოს.
   ========================================================================== */

/**
 * სამი რეჟიმი.
 *
 * `dry` შუალედური საფეხურია და ის ყველაზე მეტს ღირს: კოდი ბოლომდე მიდის,
 * ნომერი ნორმალიზდება, ტექსტი იზომება, ჟურნალში ზუსტად ის სტრიქონი ჩნდება,
 * რაც გაიგზავნებოდა, ოღონდ ქსელში არაფერი გადის. სწორედ ასე მოწმდება
 * ტრიგერები ისე, რომ ბალანსი არ დაიხარჯოს.
 */
export type SmsMode = "off" | "dry" | "live";

/**
 * რა მოხდა.
 *
 * `rehearsed` ცალკეა და ეს განზრახაა: სატესტო სიის გარეთ დარჩენილი ნომერი
 * ჩავარდნა არ არის. თუ ის `failed`-ად ჩაიწერებოდა, ჟურნალი სატესტო პერიოდში
 * წითლად გაივსებოდა და ნამდვილი შეცდომა მასში დაიკარგებოდა.
 */
export type SmsResult =
  | "sent"
  | "dry"
  | "rehearsed"
  | "capped"
  | "off"
  | "failed";

export interface SmsMessage {
  /** მიმღები ნებისმიერი ფორმით. ნორმალიზება `plan()`-ში ხდება */
  to: string;
  text: string;
}

const ENDPOINT = "https://smsoffice.ge/api/v2/send/";

/* პასუხის ლოდინის ჭერი. SMS პასუხს არ აჩერებს (`after`), მაგრამ ჩამოკიდებულ
   მოთხოვნას მაინც სჭირდება დასასრული. */
const TIMEOUT_MS = 8000;

/** დღიური მრიცხველის კოლექცია. სერვერისაა, წესებში დახურულია */
const USAGE = "smsUsage";

const BALANCE_ENDPOINT = "https://smsoffice.ge/api/getBalance/";

/** ამაზე ნაკლები დარჩენილი SMS ადმინს ყვითლად ეჩვენება და Sentry-ს ეგზავნება */
export const SMS_LOW_BALANCE = 50;

/* მყიდველის ნომრის შეცდომა (დაბლოკილი, არასწორი, ვერ მოიძებნა) ერთი
   ადამიანის პრობლემაა და არა სისტემის: Sentry-ში მას ადგილი არ აქვს, თორემ
   ყოველი შეცდომით აკრეფილი ნომერი ადმინს გაფრთხილებას გაუგზავნიდა. */
const NUMBER_CODES = new Set([75, 76, 77]);

/**
 * SMS-ის სისტემური პრობლემა Sentry-ში, ადმინის ელფოსტაზე გაფრთხილებით.
 *
 * ადრე ბალანსის ამოწურვა (კოდი 20) მხოლოდ სერვერის ლოგში იწერებოდა: მყიდველს
 * შეკვეთის ბმული აღარ მიდიოდა და ამას ვერავინ ამჩნევდა. ტექსტში არც ნომერი
 * წერია და არც SMS-ის შიგთავსი, მხოლოდ რა მოხდა.
 */
function reportSmsProblem(message: string, level: "error" | "warning", code: number | string) {
  Sentry.captureMessage(message, { level, tags: { area: "sms", sms_code: String(code) } });
}

let warned = false;

/**
 * გარემოს ცვლადები.
 *
 * ყოველ გაგზავნაზე იკითხება და არა ერთხელ მოდულის ჩატვირთვისას: ლოკალურად
 * `.env.local`-ის რედაქტირება მაშინვე უნდა მოქმედებდეს, თორემ სატესტო
 * პერიოდში ყოველი ცვლილება სერვერის გადატვირთვას მოითხოვს. ეს წაკითხვა
 * უფასოა, `process.env` მეხსიერებაშია.
 */
function config() {
  return readConfig(process.env);
}

/** არხი ჩართულია თუ არა. `pushEnabled()`-ის ანალოგი */
export function smsEnabled(): boolean {
  const cfg = config();
  if (cfg.mode === "off") return false;
  return cfg.mode === "dry" || cfg.key.length > 0;
}

/**
 * ერთი შეტყობინება.
 *
 * არასდროს აგდებს შეცდომას და ყოველთვის ამბობს, რა მოხდა. დაბრუნებული
 * მნიშვნელობა ჟურნალისთვისაა და გამომძახებელს მისი შემოწმება არ მოეთხოვება:
 * გადახდა უკვე დასრულებულია, შეკვეთა უკვე დგას.
 */
export async function sendSms({ to, text }: SmsMessage): Promise<SmsResult> {
  const cfg = config();
  for (const warning of cfg.warnings) console.error(warning);

  const decision = plan(cfg, { to, text });

  if (decision.action === "off") {
    if (!warned) {
      console.info("SMS_MODE დაყენებული არ არის, SMS გამორთულია");
      warned = true;
    }
    return "off";
  }

  if (decision.action === "blocked") {
    /* ქალაქის ნომერი შეცდომა არ არის, ის უბრალოდ SMS-ს არ იღებს. ჟურნალში
       ის მაინც ჩანს, თორემ „რატომ არ მივიდა" ვერასდროს გაირკვევა. */
    console.error(`SMS გამოტოვდა: ${decision.reason}`);
    return "failed";
  }

  if (decision.action === "rehearsed") {
    console.info(
      `SMS სარეპეტიციოდ (${decision.reason}) ${decision.phone}: ${text}`
    );
    return "rehearsed";
  }

  if (decision.action === "dry") {
    console.info(`SMS სარეპეტიციოდ (dry) ${decision.phone}: ${text}`);
    return "dry";
  }

  /* ჭერი გაგზავნამდე იხარჯება და არა შემდეგ. თუ პასუხი ჩავარდება, ერთი
     ადგილი მაინც დაიხარჯება, და ეს უსაფრთხო მიმართულებაა: ჭერი იმისთვისაა,
     რომ შემთხვევითმა ციკლმა ბალანსი ღამით არ გადაწვას, ანუ ის ოდნავ მკაცრი
     უნდა იყოს და არა ოდნავ ლმობიერი. */
  if (!(await chargeDailyCap(cfg.cap))) {
    console.error(
      `SMS დღიური ჭერი (${cfg.cap}) ამოიწურა, ${decision.phone} გამოტოვდა`
    );
    reportSmsProblem(
      `SMS-ის დღიური ჭერი (${cfg.cap}) ამოიწურა: დღეს დარჩენილი SMS აღარ გაიგზავნება`,
      "warning",
      "cap"
    );
    return "capped";
  }

  return deliver(cfg.key, cfg.sender, decision.phone ?? "", text);
}

/**
 * თავად მოთხოვნა.
 *
 * `URLSearchParams` სხეულად და არა JSON: smsoffice.ge ფორმის კოდირებას
 * ელოდება, ხოლო `URLSearchParams` ქართულ ტექსტს თავად აქცევს სწორ UTF-8
 * percent-encoding-ად. ხელით აწყობილი სტრიქონი სწორედ აქ იტეხება.
 *
 * ბოლო დახრილი ხაზი მისამართში სავალდებულოა. მის გარეშე მოთხოვნა
 * გადამისამართდება, გადამისამართება კი POST-ს GET-ად აქცევს და სხეული
 * გზაში იკარგება.
 */
async function deliver(
  key: string,
  sender: string,
  phone: string,
  text: string
): Promise<SmsResult> {
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        key,
        destination: phone,
        sender,
        content: text,
        /* სასწრაფო რიგი: ტრანზაქციული შეტყობინება წუთებში უნდა მივიდეს,
           თორემ „შეკვეთა მიღებულია" ორი საათის შემდეგ აღარაფერს ამბობს. */
        urgent: "true",
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    /* პასუხი ჯერ ტექსტად და მერე JSON: შეფერხებისას პროვაიდერი HTML-ს
       აბრუნებს 200-ით, და `response.json()` მაშინ გაუგებარი პარსერის
       შეცდომით ჩავარდება, ნამდვილი მიზეზი კი უხილავი დარჩება. */
    const raw = await response.text();
    let reply: { Success?: boolean; ErrorCode?: number; Message?: string };
    try {
      reply = JSON.parse(raw);
    } catch {
      console.error(
        "SMS: პასუხი JSON არ არის",
        response.status,
        raw.slice(0, 200)
      );
      reportSmsProblem(`SMS: პროვაიდერის პასუხი გაუგებარია (HTTP ${response.status})`, "warning", "unreadable");
      return "failed";
    }

    /* ერთადერთი წარმატება. `response.ok` აქ არაფერს ნიშნავს: smsoffice.ge
       დაბლოკილ ანგარიშსაც 200-ით პასუხობს. */
    if (reply.Success === true && reply.ErrorCode === 0) return "sent";

    console.error(
      `SMS ვერ გაიგზავნა (კოდი ${reply.ErrorCode ?? "არ მოვიდა"}): ${explainCode(
        reply.ErrorCode
      )}` + (reply.Message ? `. პროვაიდერი ამბობს: ${reply.Message}` : "")
    );
    const code = reply.ErrorCode;
    if (code === undefined || !NUMBER_CODES.has(code)) {
      reportSmsProblem(
        `SMS ვერ გაიგზავნა: ${explainCode(code)} (კოდი ${code ?? "არ მოვიდა"})`,
        // -100: პროვაიდერის შეფერხება, შეტყობინება მოგვიანებით გავა
        code === -100 ? "warning" : "error",
        code ?? "none"
      );
    }
    return "failed";
  } catch (error) {
    console.error("SMS ვერ გაიგზავნა", error);
    reportSmsProblem("SMS: პროვაიდერი არ პასუხობს", "warning", "network");
    return "failed";
  }
}

/**
 * დარჩენილი SMS-ების რაოდენობა smsoffice.ge-ზე.
 *
 * პროვაიდერი რიცხვს უბრალო ტექსტად აბრუნებს (მაგალითად `77`). ეს მოთხოვნა
 * SMS-ს არ აგზავნის და ბალანსს არ ხარჯავს. `null` ნიშნავს, რომ ვერ გაირკვა:
 * გასაღები არ არის, პროვაიდერი არ პასუხობს ან პასუხი რიცხვი არ არის.
 */
export async function getSmsBalance(): Promise<number | null> {
  const { key } = config();
  if (!key) return null;
  try {
    const response = await fetch(`${BALANCE_ENDPOINT}?key=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    const text = (await response.text()).trim();
    const value = Number(text);
    return response.ok && text !== "" && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** SMS-ის რეჟიმი ადმინის ეკრანისთვის: off, dry ან live */
export function smsMode(): string {
  return config().mode;
}

/**
 * ღამის შემოწმება: ბალანსი მალე ხომ არ ამოიწურება.
 *
 * კოდი 20-ის გაფრთხილება მხოლოდ მაშინ მოდის, როცა SMS უკვე ვეღარ გავიდა.
 * ეს ორი დღით ადრე აფრთხილებს, როცა ჯერ კიდევ შეიძლება შევსება. მხოლოდ
 * `live` რეჟიმში: სატესტოში ბალანსი არ იხარჯება.
 */
export async function checkSmsBalance(): Promise<number | null> {
  if (config().mode !== "live") return null;
  const balance = await getSmsBalance();
  if (balance === null) {
    reportSmsProblem("SMS-ის ბალანსი ვერ წავიკითხე smsoffice.ge-დან", "warning", "balance_unknown");
  } else if (balance < SMS_LOW_BALANCE) {
    reportSmsProblem(
      `SMS-ის ბალანსი დაბალია: დარჩა ${balance}, შეავსეთ smsoffice.ge-ზე`,
      "warning",
      "low_balance"
    );
  }
  return balance;
}

/**
 * დღიური ჭერი.
 *
 * ტრანზაქციაში, იმავე მიზეზით, რის გამოც დაფის ნომრების მრიცხველი
 * (`chargeContactView`): პარალელური მოთხოვნები ზუსტად ის შემთხვევაა,
 * რომლისთვისაც ჭერი არსებობს, ტრანზაქციის გარეშე კი ყველა მათგანი ერთსა და
 * იმავე ძველ რიცხვს წაიკითხავს და ჭერს გვერდს აუვლის.
 *
 * ცალკე კოლექციაა და დღე დოკუმენტის სახელია: ძველი დღეები თავისით რჩება
 * ისტორიად, ახალი დღე კი ცარიელი ფურცლით იწყება, ანუ განულება არავის
 * მოეთხოვება. დღე თბილისის სარტყელზეა (`dayKey`), თორემ ქართული შუაღამის
 * შემდეგ გაგზავნილი შეტყობინება გუშინდელ ჭერს ჭამდა.
 *
 * ჩავარდნისას `true` ბრუნდება და ეს განზრახაა: მრიცხველის მიუწვდომლობა
 * შეტყობინების შეჩერების საფუძველი არ არის. ჭერი ბალანსს იცავს გაქცეული
 * ციკლისგან და არა ერთი შეკვეთისგან.
 */
async function chargeDailyCap(cap: number): Promise<boolean> {
  // ნული ნიშნავს სრულ დახურვას და არა ჭერის არარსებობას
  if (cap <= 0) return false;

  const ref = adminDb.collection(USAGE).doc(dayKey());

  try {
    return await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const sent = snap.exists
        ? Number((snap.data() as { sent?: number }).sent ?? 0)
        : 0;

      if (sent >= cap) return false;

      tx.set(ref, { sent: sent + 1, cap, updatedAt: Date.now() });
      return true;
    });
  } catch (error) {
    console.error("SMS დღიური მრიცხველი ვერ განახლდა", error);
    return true;
  }
}
