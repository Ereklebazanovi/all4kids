import { auth } from "@/lib/firebase/clientApp";

/* ==========================================================================
   ტელეფონის შეტყობინებების ჩართვა ბრაუზერიდან.

   სამი ნაბიჯი, რომელთაგან ორი ბრაუზერისაა და ერთი ჩვენი: ნებართვის
   კითხვა, გამოწერის შექმნა push სერვისთან, და მისი გაგზავნა ჩვენს
   სერვერზე.

   ნებართვას მხოლოდ ღილაკზე დაჭერით ვითხოვთ და არასდროს გვერდის
   ჩატვირთვისას. ეს არ არის თავაზიანობა: ბრაუზერები დაუკითხავად ამოსულ
   ფანჯარას სასჯელით პასუხობენ და საიტს ხანდახან სამუდამოდ ურთავენ ამ
   შესაძლებლობას, ხოლო ადამიანი, რომელსაც ნებართვას პირველივე წამში
   სთხოვენ, თითქმის ყოველთვის უარს ამბობს.
   ========================================================================== */

/** ბრაუზერს საერთოდ შეუძლია თუ არა */
export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function pushPermission(): NotificationPermission | "unsupported" {
  if (!pushSupported()) return "unsupported";
  return Notification.permission;
}

/** უკვე ჩართულია თუ არა ამ მოწყობილობაზე */
export async function pushSubscribed(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration) return false;
  return (await registration.pushManager.getSubscription()) !== null;
}

/**
 * base64url გასაღები იმ ფორმაში, რომელსაც `pushManager` ითხოვს.
 *
 * `ArrayBuffer`-ს აბრუნებს და არა `Uint8Array`-ს: ტიპებში `BufferSource`
 * ზუსტად ამას ითხოვს, ხოლო `Uint8Array` თეორიულად `SharedArrayBuffer`-ზეც
 * შეიძლება იჯდეს და ტიპების შემოწმება ამაზე ვარდება.
 */
function decodeKey(value: string): ArrayBuffer {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return buffer;
}

export class PushError extends Error {}

/**
 * ჩართვა. აბრუნებს `true`-ს, თუ ყველაფერი გამოვიდა.
 *
 * უარყოფილი ნებართვა ცალკე შეცდომაა და ეს არსებითია: მას ჩვენ ვეღარაფერს
 * ვუშველით, რადგან ხელახლა კითხვის უფლება ბრაუზერს აღარ აქვს. ამიტომ
 * ინტერფეისმა ამ შემთხვევაში სხვა რამ უნდა თქვას და არა „სცადეთ ხელახლა".
 */
export async function enablePush(): Promise<void> {
  if (!pushSupported()) {
    throw new PushError("ეს ბრაუზერი შეტყობინებებს არ უჭერს მხარს");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new PushError(
      "შეტყობინებები დაბლოკილია. ჩართეთ ბრაუზერის პარამეტრებში, მისამართის გვერდით მდებარე ხატულადან."
    );
  }

  const registration = await navigator.serviceWorker.ready;
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) throw new PushError("შეტყობინებები დროებით მიუწვდომელია. სცადეთ მოგვიანებით.");

  /* არსებული გამოწერა ხელახლა გამოიყენება: ბრაუზერი მას თავად ინახავს და
     ახლის შექმნა იმავე მოწყობილობაზე ორ ჩანაწერს დაბადებდა. */
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      // `false` ბრაუზერებმა აღარ მიიღეს: შეტყობინება ხილული უნდა იყოს
      userVisibleOnly: true,
      applicationServerKey: decodeKey(key),
    }));

  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/push", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(subscription.toJSON()),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new PushError(data.error ?? "შეტყობინებების ჩართვა ვერ მოხერხდა");
  }
}

/**
 * გამორთვა ამ მოწყობილობაზე.
 *
 * ჯერ სერვერზე ვშლით და მერე ბრაუზერში: საპირისპირო რიგში მისამართი
 * უკვე გაუქმებული იქნებოდა და სერვერზე ჩანაწერი სამუდამოდ დარჩებოდა.
 */
export async function disablePush(): Promise<void> {
  if (!pushSupported()) return;

  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;

  const token = await auth.currentUser?.getIdToken();
  await fetch("/api/push", {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  }).catch(() => {});

  await subscription.unsubscribe();
}
