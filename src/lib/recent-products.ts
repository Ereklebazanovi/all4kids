"use client";

/* ==========================================================================
   ბოლოს ნანახი ნივთები.

   მთლიანად ბრაუზერში, ნული წაკითხვით Firestore-ში. სწორედ ეს განსაზღვრავს
   მთელ დიზაინს: სერვერს რომ ვეკითხოთ „რა ნახა ამ ადამიანმა", ყოველი
   პროდუქტის გვერდი ექვსი დამატებითი დოკუმენტის წაკითხვა იქნებოდა და
   მშობელს ანგარიშიც დასჭირდებოდა. ამიტომ ბარათის ასაწყობად საჭირო
   მინიმუმი თავად ჩანაწერშივე ინახება.

   რა ინახება და რა არა.

   ფასი ინახება, მარაგი და შეფასება არა. სამივე შეიძლება დაძველდეს, მაგრამ
   მათი ფასი სხვადასხვაა: ძველი ფასი ბარათზე მხოლოდ ეკრანზეა და ნივთის
   გვერდზე მაშინვე სწორდება, ხოლო ყიდვისას ის საერთოდ არ მონაწილეობს,
   რადგან კალათა და შეკვეთა ფასს ბაზიდან კითხულობს. „მარაგშია" ან
   „დარჩა 2" კი დაპირებაა, რომლის შესრულებაც ამ ჩანაწერს არ შეუძლია.

   გასაღებში ვერსია წერია. ფორმის შეცვლისას ძველი ჩანაწერი უბრალოდ აღარ
   წაიკითხება და არა გატეხავს ბადეს იმ ადამიანთან, ვისაც ის ბრაუზერში აქვს.

   კომპონენტი მას `useSyncExternalStore`-ით კითხულობს და არა ეფექტში
   `setState`-ით. ეს იგივე ხერხია, რასაც `install-state.ts` და
   `cookie-consent.ts` იყენებენ, და იმავე მიზეზით: ეს ბრაუზერის
   მდგომარეობაა და არა ჩვენი. თანაც ორ ღია ჩანართს შორის სია თავისით
   სინქრონდება.
   ========================================================================== */

/** ერთი ჩანაწერი: ზუსტად ის, რაც ბარათს სჭირდება */
export interface RecentProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
  /** ფასდაკლებული ფასი (null → ფასდაკლება არაა) */
  salePrice: number | null;
  /** Cloudinary public ID */
  image?: string;
}

const KEY = "all4kids:recent-products:v1";

/** რამდენს ვინახავთ. სია თავისით ბრუნავს, ანუ ვადა ცალკე არ სჭირდება */
const KEEP = 12;

/** რამდენი ჩანს ეკრანზე. ერთი რიგი ექვსსვეტიან ბადეზე */
export const RECENT_SHOW = 6;

/** სერვერზე ისტორია არ არსებობს. მუდმივი მასივი, რომ სნეპშოტი მდგრადი იყოს */
const EMPTY: RecentProduct[] = [];

const listeners = new Set<() => void>();

function announce() {
  for (const listener of listeners) listener();
}

function isRecent(value: unknown): value is RecentProduct {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.slug === "string" &&
    typeof item.name === "string" &&
    typeof item.price === "number" &&
    (item.salePrice === null || typeof item.salePrice === "number") &&
    (item.image === undefined || typeof item.image === "string")
  );
}

function parse(raw: string | null): RecentProduct[] {
  if (!raw) return EMPTY;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    const list = parsed.filter(isRecent).slice(0, KEEP);
    return list.length > 0 ? list : EMPTY;
  } catch {
    // გატეხილი JSON აქ ჩვეულებრივი შემთხვევაა და არა შეცდომა
    return EMPTY;
  }
}

function raw(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    // პირად რეჟიმში `localStorage` შეიძლება საერთოდ არ არსებობდეს
    return null;
  }
}

/* სნეპშოტი ქეშირდება ნედლ ტექსტზე და ეს სავალდებულოა, არა ოპტიმიზაცია:
   `useSyncExternalStore` შედეგებს იგივეობით ადარებს, ანუ ყოველ გამოძახებაზე
   ახალი მასივი უსასრულო რენდერს იწვევდა. */
let cachedRaw: string | null = null;
let cachedList: RecentProduct[] = EMPTY;

export function subscribeToRecent(onChange: () => void) {
  listeners.add(onChange);

  /* სხვა ჩანართში ნანახი ნივთიც ჩვენს სიაშია. `storage` მხოლოდ სხვა
     ჩანართებში ისვრება, ამიტომ `announce()` მის გვერდით არსებობს. */
  window.addEventListener("storage", onChange);

  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** სია, ახლიდან ძველისკენ */
export function readRecent(): RecentProduct[] {
  const current = raw();
  if (current !== cachedRaw) {
    cachedRaw = current;
    cachedList = parse(current);
  }
  return cachedList;
}

/** სერვერზე ისტორია არ არსებობს, ანუ პირველი დახატვა ორივე მხარეს ცარიელია */
export function serverRecent(): RecentProduct[] {
  return EMPTY;
}

/** ნივთი სიის თავში. იმავე ნივთის ძველი ჩანაწერი იშლება, დუბლიკატის გარეშე */
export function rememberRecent(item: RecentProduct): void {
  try {
    const next = [item, ...readRecent().filter((old) => old.id !== item.id)];
    window.localStorage.setItem(KEY, JSON.stringify(next.slice(0, KEEP)));
  } catch {
    /* დამახსოვრება ერთადერთია, რაც იკარგება. გვერდი ამის გამო არ უნდა
       გაფუჭდეს: ეს მოხერხებულობაა და არა ფუნქცია. */
  }
  announce();
}
