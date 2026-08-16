import "server-only";

import { deliverPush } from "@/lib/push-protocol.mjs";

/* ==========================================================================
   Web push, აპლიკაციის მხარე.

   მესამე არხი შეტყობინებისთვის, ფოსტისა და აპლიკაციის შიგნით ზარის
   გვერდით. აზრი ერთია: ვენდორმა ახალი შეკვეთა და ჯავშანი მაშინ უნდა
   გაიგოს, როცა ის მოვიდა, და არა მაშინ, როცა პანელს შემთხვევით გახსნის.
   ფოსტა ამას ნაწილობრივ აგვარებს, მაგრამ ფოსტას ადამიანი დღეში ერთხელ
   თუ ხსნის, ტელეფონის შეტყობინებას კი მაშინვე ხედავს.

   თავად ოქმი `src/lib/push-protocol.mjs`-შია და ეს განზრახაა: იმ ფაილს
   Node-ის სკრიპტიც იმპორტავს, ანუ `push-check.mjs` ნამდვილ ბრაუზერზე
   სწორედ იმ კოდს ამოწმებს, რომელიც პროდაქშენში მუშაობს. აქ მხოლოდ
   გასაღებები ემატება, რომლებიც სერვერზე უნდა დარჩეს.
   ========================================================================== */

/** ბრაუზერისგან მიღებული გამოწერა, ისე როგორც ის ჩვენთან ინახება */
export interface PushSubscription {
  endpoint: string;
  /** მიმღების საჯარო გასაღები, base64url (65 ბაიტი) */
  p256dh: string;
  /** მიმღების საიდუმლო, base64url (16 ბაიტი) */
  auth: string;
}

/** რა მიდის ბრაუზერში. worker სწორედ ამ ველებს კითხულობს */
export interface PushPayload {
  title: string;
  body: string;
  href?: string;
  /** ერთი და იმავე ტიპის შეტყობინება ერთმანეთს ანაცვლებს და არ გროვდება */
  tag?: string;
}

/**
 * გაგზავნის შედეგი.
 *
 * `gone` ნიშნავს, რომ გამოწერა გაუქმებულია და ჩანაწერი უნდა წაიშალოს.
 */
export type PushResult = "ok" | "gone" | "failed";

/** გასაღებები ჩასმულია თუ არა. მათ გარეშე მოდული ჩუმად ისვენებს */
export function pushEnabled(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
      process.env.VAPID_PRIVATE_KEY?.trim()
  );
}

export async function sendPush(
  subscription: PushSubscription,
  payload: PushPayload
): Promise<PushResult> {
  if (!pushEnabled()) return "failed";

  return deliverPush(subscription, payload, {
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.trim(),
    privateKey: process.env.VAPID_PRIVATE_KEY!.trim(),
    /* საკონტაქტო მისამართი სტანდარტის მოთხოვნაა: push სერვისი მას
       იყენებს, როცა გამგზავნთან დაკავშირება სჭირდება. */
    subject: process.env.VAPID_SUBJECT?.trim() || "mailto:info@all4kids.ge",
  }) as Promise<PushResult>;
}
