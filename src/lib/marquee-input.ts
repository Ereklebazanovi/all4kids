import { SITE_URL } from "@/lib/site";
import type { MarqueeItem } from "@/types";

/* ==========================================================================
   მორბენალი სტრიქონის ჩანაწერის კონტრაქტი (ROADMAP C4).

   ერთი ფაილი და სამი მომხმარებელი: სერვერი ინახავს (`src/lib/server/copy.ts`),
   ადმინის ფორმა კითხულობს და ავსებს (`src/services/copy.ts`), ჩვენება კი
   იმავე ზღვრებს ეყრდნობა. ცალკეა და არა `server/copy.ts`-ში, რადგან ის
   `server-only`-ს იმპორტავს, ფორმა კი ბრაუზერშია.
   ========================================================================== */

/** ROADMAP C4-ის წესი: მაქსიმუმ ხუთი ჩანაწერი */
export const MAX_MARQUEE_ITEMS = 5;

/** ჩანაწერი ერთ ხაზზე დგას, ანუ წინადადება და არა აბზაცი */
export const MAX_MARQUEE_TEXT = 80;

/** ბეიჯი ერთი სიტყვაა. ორი სიტყვა ჩიპს ტექსტზე განიერს ხდის */
export const MAX_MARQUEE_BADGE = 15;

/** მისამართი: საკუთარი გვერდები ამაზე გრძელი არსად გვაქვს */
export const MAX_MARQUEE_HREF = 120;

/* --- ვის ვცნობთ საკუთარ სახლად ---

   `SITE_URL` გარემოდან მოდის, ანუ Vercel-ის მისამართიც ავტომატურად ჯდება.
   `all4kids.ge` მაინც ცხადად წერია, რადგან ადმინი ბმულს ცოცხალი საიტიდან
   აკოპირებს მაშინაც, როცა `NEXT_PUBLIC_SITE_URL` ჯერ შევსებული არ არის.
   `localhost` და `127.0.0.1` ლოკალური ბილდისთვისაა. */
const OWN_HOSTS = new Set(
  [
    (() => {
      try {
        return new URL(SITE_URL).hostname;
      } catch {
        return "";
      }
    })(),
    "all4kids.ge",
    "www.all4kids.ge",
    "localhost",
    "127.0.0.1",
  ].filter(Boolean)
);

/**
 * მისამართის გასწორება ადამიანის ნაწერიდან.
 *
 * ეს ველი პირდაპირ `href`-ში ჯდება, ანუ ერთი წესი აუცილებელია:
 * `javascript:`-ით დაწყებული სტრიქონი მთავარ გვერდზე შესრულებადი კოდია,
 * `//example.com` კი სხვისი საიტი ჩვენი სახელით.
 *
 * მკაცრი წესი კი მარტო არ კმარა. ჩანაწერს ფაუნდერი წერს და არა
 * დეველოპერი: ის ბრაუზერიდან სრულ ბმულს აკოპირებს
 * („https://all4kids.ge/products"), ხოლო „მისამართი „/"-ით უნდა
 * იწყებოდეს" მისთვის შეცდომაა და არა მინიშნება. ამიტომ ის, რაც ჩვენს
 * საიტზე მიდის, ჩუმად სწორდება, და შეცდომა მხოლოდ მაშინ ჩნდება, როცა
 * ბმული სხვაგან მიდის.
 *
 * აბრუნებს გასწორებულ შიდა გზას, ცარიელ სტრიქონს (ბმული არ არის) ან
 * `null`-ს (ეს მისამართი ჩვენი არ არის).
 */
export function normalizeHref(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "";

  /** URL-ის გზა, თუ ჰოსტი ჩვენია */
  const pathOf = (candidate: string): string | null => {
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      return null;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!OWN_HOSTS.has(url.hostname)) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  };

  // სრული მისამართი სქემით: https://all4kids.ge/products, javascript:...
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return pathOf(value);

  // სქემის გარეშე, ჰოსტით: //all4kids.ge/products
  if (value.startsWith("//")) return pathOf(`https:${value}`);

  // უკვე შიდა გზა
  if (value.startsWith("/")) return value;

  /* პირველი მონაკვეთი წერტილით ან ორწერტილით ჰოსტია და არა საქაღალდე:
     „all4kids.ge/products" და „localhost:3000/products" ერთ მხარესაა,
     „products" კი მეორეზე. ამ განსხვავების გარეშე „google.com/x"
     „/google.com/x"-ად იქცეოდა, ანუ გატეხილ შიდა ბმულად და არა შეცდომად. */
  const firstSegment = value.split(/[/?#]/)[0];
  if (firstSegment.includes(".") || firstSegment.includes(":")) {
    return pathOf(`https://${value}`);
  }

  return `/${value}`;
}

/**
 * ბაზიდან წაკითხულის გასწორება.
 *
 * ძველი ფორმატი (`string[]`) ავტომატურად ახალში გადადის. მიგრაცია ამიტომ
 * არ დაწერილა: ორი შესაძლო ფორმა ისედაც ერთ ფუნქციაში იკითხება, ხოლო
 * მიგრაცია, რომელიც ერთხელ გაირბენს, მაინც ტოვებს იმ დოკუმენტს, რომელიც
 * მისი გაშვების შემდეგ ძველი კოდიდან ჩაიწერა.
 *
 * ცარიელტექსტიანი ჩანაწერი ქრება: ჩიპი, რომელსაც სათქმელი არ აქვს,
 * ეკრანზე ცარიელი ბუშტია.
 */
export function normalizeMarqueeItems(value: unknown): MarqueeItem[] {
  if (!Array.isArray(value)) return [];

  const items: MarqueeItem[] = [];
  for (const raw of value) {
    // ძველი ფორმატი: უბრალო სტრიქონი
    if (typeof raw === "string") {
      const text = raw.trim();
      if (text) items.push({ text });
      continue;
    }
    if (!raw || typeof raw !== "object") continue;

    const source = raw as Partial<MarqueeItem>;
    const text = typeof source.text === "string" ? source.text.trim() : "";
    if (!text) continue;

    const badge = typeof source.badge === "string" ? source.badge.trim() : "";
    /* წაკითხვა ტოლერანტულია: უცხო ან გატეხილი ბმული ჩუმად ქრება და ჩიპი
       ტექსტად რჩება. შეცდომას შენახვა ამბობს, სადაც ადამიანი დგას. */
    const href = typeof source.href === "string" ? normalizeHref(source.href) : "";
    items.push({
      text,
      ...(badge ? { badge } : {}),
      ...(href ? { href } : {}),
    });
  }
  return items;
}
