"use client";

/* ==========================================================================
   ინსტალაციის მდგომარეობა, ერთ ადგილას.

   ორი კომპონენტი ერთსა და იმავე კითხვას სვამს: ავტომატური ბანერი და
   `/app` გვერდი. თუ ორივე თავად დაიჭერს `beforeinstallprompt`-ს, მეორე
   ვერაფერს დაიჭერს: ბრაუზერი ამ მოვლენას **ერთხელ** უშვებს და დაკარგული
   მოვლენა დაკარგული ღილაკია.

   ამიტომ მოვლენა მოდულის დონეზე იჭერს და ინახება, კომპონენტები კი მას
   `useSyncExternalStore`-ით უსმენენ. ეფექტი და `setState` განზრახ არ
   არის: ეს ბრაუზერის მდგომარეობაა და არა ჩვენი.
   ========================================================================== */

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();

function announce() {
  for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    /* ნაგულისხმევი ბანერი ჩერდება, რომ ჩვენი ჩანაცვლდეს: სხვა შემთხვევაში
       Chrome საკუთარსაც აჩვენებს და ორი ერთდროულად ჩნდება. */
    event.preventDefault();
    offer = event as InstallEvent;
    announce();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    announce();
  });
}

export function subscribeToOffer(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function readOffer(): boolean {
  return offer !== null;
}

/**
 * ბრაუზერის საკუთარი ფანჯრის გამოძახება.
 *
 * აბრუნებს, დაეთანხმა თუ არა მომხმარებელი. `null` ნიშნავს, რომ
 * შეთავაზება აღარ არსებობს: ბრაუზერი მას ერთხელ იძლევა და გამოყენების
 * შემდეგ ის ქრება.
 */
export async function promptInstall(): Promise<boolean | null> {
  if (!offer) return null;
  const current = offer;
  await current.prompt();
  const choice = await current.userChoice;
  offer = null;
  announce();
  return choice.outcome === "accepted";
}

/* ---------- დაყენებულია თუ არა ---------- */

export function subscribeToDisplayMode(onChange: () => void) {
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function readStandalone(): boolean {
  /* iOS Safari `display-mode`-ს არ იყენებს და საკუთარ, სტანდარტს გარეთ
     დარჩენილ ველს წერს, რომელიც TypeScript-ის ტიპებში არ არსებობს. მის
     გარეშე დაინსტალირებულ iPhone-ზე შეთავაზება აპლიკაციის შიგნით
     გამოჩნდებოდა. */
  const iosInstalled =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return window.matchMedia("(display-mode: standalone)").matches || iosInstalled;
}

/* ---------- რომელი მოწყობილობაა ---------- */

export type Platform = "ios" | "android" | "desktop";

export function readPlatform(): Platform {
  const agent = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(agent)) return "ios";
  /* iPad-ი iPadOS 13-იდან თავს Mac-ად აცხადებს. სენსორული ეკრანი ის
     ერთადერთი ნიშანია, რომლითაც ისინი განსხვავდებიან. */
  if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) {
    return "ios";
  }
  if (/Android/.test(agent)) return "android";
  return "desktop";
}

/**
 * ვსხედვართ თუ არა სოციალური ქსელის შიდა ბრაუზერში.
 *
 * ეს არ არის წვრილმანი, არამედ ყველაზე ხშირი შემთხვევა: ქართული ტრაფიკის
 * დიდი ნაწილი Instagram-იდან და Facebook-იდან მოდის, მათი შიდა ბრაუზერი
 * კი აპლიკაციის დაყენებას **საერთოდ** არ იძლევა. იქ არც
 * `beforeinstallprompt` ისვრება და არც „ეკრანზე დამატება" არსებობს.
 *
 * თუ ამას არ ვცნობთ, მომხმარებელი ინსტრუქციას კითხულობს, ვერ პოულობს
 * ნახსენებ ღილაკს და ასკვნის, რომ საიტი გატეხილია. ამიტომ იქ სულ სხვა
 * რჩევა სჭირდება: ჯერ ჩვეულებრივ ბრაუზერში გახსნა.
 */
export function readInAppBrowser(): boolean {
  const agent = navigator.userAgent;
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|TikTok|Twitter|Snapchat|OKApp|VKAndroid/i.test(
    agent
  );
}

/** სუბსკრიფცია, რომელსაც არაფერი ცვლის: სააგენტოს სტრიქონი არ იცვლება */
export const stable = () => () => {};
