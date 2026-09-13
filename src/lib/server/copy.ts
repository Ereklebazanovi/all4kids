import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { cached, COPY_SECONDS, COPY_TAG, refreshCopy } from "@/lib/server/cache";
import {
  MAX_MARQUEE_BADGE,
  MAX_MARQUEE_HREF,
  MAX_MARQUEE_ITEMS,
  MAX_MARQUEE_TEXT,
  normalizeHref,
  normalizeMarqueeItems,
} from "@/lib/marquee-input";
import { DEFAULT_SITE_COPY } from "@/lib/site-copy-defaults";
import type { MarqueeItem, SiteCopy } from "@/types";

export class CopyError extends Error {}

/** სათაურის ველების ჭერი: ეს ტექსტები h1/h2-ში ჯდება და არა აბზაცში */
const MAX_TITLE = 120;
/** ქვესათაურის და აღწერის ჭერი */
const MAX_TEXT = 300;
/* მორბენალი სტრიქონის ზღვრები `src/lib/marquee-input.ts`-შია: იმავე
   რიცხვებს ადმინის ფორმა `maxLength`-ად აყენებს, ანუ ორი ასლი პირველივე
   ცვლილებაზე დაშორდებოდა ერთმანეთს. */

/* ==========================================================================
   დინამიური ქოფირაითინგი (ROADMAP C3).

   ხაფანგი, რომლის თავიდან არიდებას ეს ფაილი ცდილობს: „ყველაფერი
   რედაქტირებადი" ნახევრად შევსებული ფორმების ბაღია. სლოტების სია დათვლადია
   და დასახელებული (`SiteCopy`), თითოეულს აქვს კოდში ჩაწერილი ნაგულისხმევი,
   და ბაზაში ცარიელი ველი ნიშნავს „გამოიყენე ნაგულისხმევი" და არა ცარიელ
   ეკრანს. `resolve()` ზუსტად ეს წესი აღასრულებს ველ-ველზე.
   ========================================================================== */

export const COPY_DOC_ID = "copy";

/** ცარიელი ან არარსებული სტრიქონული ველი ნაგულისხმევით ივსება */
function resolveText(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function resolve(data: Partial<SiteCopy> | undefined): SiteCopy {
  /* ჩანაწერებს ნაგულისხმევი არ აქვს და არც შეიძლება ჰქონდეს: ცარიელი სია
     ნიშნავს „სტრიქონი არ ჩანს", ტექსტური ველებისგან განსხვავებით. */
  const marqueeItems = normalizeMarqueeItems(data?.marqueeItems);

  return {
    heroTitleLine1: resolveText(data?.heroTitleLine1, DEFAULT_SITE_COPY.heroTitleLine1),
    heroTitleLine2: resolveText(data?.heroTitleLine2, DEFAULT_SITE_COPY.heroTitleLine2),
    heroSubtitle: resolveText(data?.heroSubtitle, DEFAULT_SITE_COPY.heroSubtitle),
    communityTitle: resolveText(data?.communityTitle, DEFAULT_SITE_COPY.communityTitle),
    communityDescription: resolveText(
      data?.communityDescription,
      DEFAULT_SITE_COPY.communityDescription
    ),
    categoriesSectionTitle: resolveText(
      data?.categoriesSectionTitle,
      DEFAULT_SITE_COPY.categoriesSectionTitle
    ),
    latestProductsSectionTitle: resolveText(
      data?.latestProductsSectionTitle,
      DEFAULT_SITE_COPY.latestProductsSectionTitle
    ),
    catalogDefaultTitle: resolveText(
      data?.catalogDefaultTitle,
      DEFAULT_SITE_COPY.catalogDefaultTitle
    ),
    marqueeItems,
    updatedAt: typeof data?.updatedAt === "number" ? data.updatedAt : 0,
  };
}

async function loadSiteCopy(): Promise<SiteCopy> {
  const snap = await adminDb.collection(COLLECTIONS.settings).doc(COPY_DOC_ID).get();
  if (!snap.exists) return DEFAULT_SITE_COPY;
  return resolve(snap.data() as Partial<SiteCopy>);
}

/** გვერდებისთვის: ყოველთვის სრული, ნაგულისხმევებით შევსებული ობიექტი */
export function getSiteCopy(): Promise<SiteCopy> {
  return cached("site-copy", COPY_SECONDS, loadSiteCopy, COPY_TAG);
}

function checkTitle(value: unknown, field: string): string {
  if (typeof value !== "string") throw new CopyError(`${field} სტრიქონი უნდა იყოს`);
  if (value.length > MAX_TITLE) {
    throw new CopyError(`${field} ${MAX_TITLE} სიმბოლოზე მეტი ვერ იქნება`);
  }
  return value.trim();
}

function checkText(value: unknown, field: string): string {
  if (typeof value !== "string") throw new CopyError(`${field} სტრიქონი უნდა იყოს`);
  if (value.length > MAX_TEXT) {
    throw new CopyError(`${field} ${MAX_TEXT} სიმბოლოზე მეტი ვერ იქნება`);
  }
  return value.trim();
}

export interface SiteCopyInput {
  heroTitleLine1: string;
  heroTitleLine2: string;
  heroSubtitle: string;
  communityTitle: string;
  communityDescription: string;
  categoriesSectionTitle: string;
  latestProductsSectionTitle: string;
  catalogDefaultTitle: string;
  marqueeItems: MarqueeItem[];
}

/**
 * ერთი ჩიპის შემოწმება.
 *
 * ცარიელტექსტიანი ჩანაწერი ჩუმად ქრება და შეცდომას არ იძლევა: ადმინის
 * ფორმაში „დამატება" ცარიელ რიგს ამატებს, ანუ შეუვსებელი რიგი ნორმალური
 * მდგომარეობაა და არა შეცდომა. ზღვრის გადაცილება კი ხმამაღლა ვარდება,
 * თორემ ადმინი შეინახავს და ვერ გაიგებს, რომ ტექსტი შეიკვეცა.
 */
function checkMarqueeItem(raw: unknown, index: number): MarqueeItem | null {
  const where = `მორბენალი სტრიქონის ${index + 1}-ე ჩანაწერი`;
  // ძველი ფორმატი (`string[]`) აქაც გაივლის, ანუ მიგრაცია არ სჭირდება
  const source: Partial<MarqueeItem> | null =
    typeof raw === "string"
      ? { text: raw }
      : raw && typeof raw === "object"
        ? (raw as Partial<MarqueeItem>)
        : null;
  if (!source) return null;

  const text = typeof source.text === "string" ? source.text.trim() : "";
  if (!text) return null;
  if (text.length > MAX_MARQUEE_TEXT) {
    throw new CopyError(`${where}: ტექსტი ${MAX_MARQUEE_TEXT} სიმბოლოზე მეტი ვერ იქნება`);
  }

  const badge = typeof source.badge === "string" ? source.badge.trim() : "";
  if (badge.length > MAX_MARQUEE_BADGE) {
    throw new CopyError(`${where}: ბეიჯი ${MAX_MARQUEE_BADGE} სიმბოლოზე მეტი ვერ იქნება`);
  }

  /* ბმული ჯერ სწორდება და მერე მოწმდება. „https://all4kids.ge/products"
     და „products" ორივე სწორი პასუხია კითხვაზე „სად მიდის", უბრალოდ
     სხვადასხვა ენით დაწერილი. შეცდომა მხოლოდ მაშინ რჩება, როცა ბმული
     სხვა საიტზე მიდის. */
  const href = typeof source.href === "string" ? normalizeHref(source.href) : "";
  if (href === null) {
    throw new CopyError(
      `${where}: ბმული all4kids.ge-ის გვერდზე უნდა მიდიოდეს. ჩასვით მისამართი ბრაუზერიდან, მაგალითად https://all4kids.ge/products`
    );
  }
  if (href.length > MAX_MARQUEE_HREF) {
    throw new CopyError(`${where}: ბმული ${MAX_MARQUEE_HREF} სიმბოლოზე მეტი ვერ იქნება`);
  }

  return {
    text,
    ...(badge ? { badge } : {}),
    ...(href ? { href } : {}),
  };
}

/**
 * ტექსტების შენახვა.
 *
 * ველების სია დათვლადია და კოდში ჩაწერილი, ანუ მოთხოვნა ვერ „გამოიგონებს"
 * ახალ სლოტს: ვალიდაცია სახელობითაც ამოწმებს და არა მხოლოდ ტიპს.
 */
export async function saveSiteCopy(input: unknown): Promise<void> {
  if (!input || typeof input !== "object") {
    throw new CopyError("მოთხოვნა არასრულია");
  }
  const raw = input as Partial<SiteCopyInput>;

  if (!Array.isArray(raw.marqueeItems)) {
    throw new CopyError("მორბენალი სტრიქონის ჩანაწერები მასივი უნდა იყოს");
  }
  /* შენახვა მკაცრია, წაკითხვა ტოლერანტული. `normalizeMarqueeItems` აქ
     განზრახ არ დგას: ის არასწორ ბმულს ჩუმად აგდებს, ანუ ადმინი შეცდომას
     ვერასდროს დაინახავდა და ბმული უბრალოდ „არ მუშაობდა". */
  const marqueeItems = raw.marqueeItems
    .map((item, index) => checkMarqueeItem(item, index))
    .filter((item): item is MarqueeItem => item !== null)
    .slice(0, MAX_MARQUEE_ITEMS);

  const value: SiteCopyInput = {
    heroTitleLine1: checkTitle(raw.heroTitleLine1, "ვიტრინის სათაურის პირველი სტრიქონი"),
    heroTitleLine2: checkTitle(raw.heroTitleLine2, "ვიტრინის სათაურის მეორე სტრიქონი"),
    heroSubtitle: checkText(raw.heroSubtitle, "ვიტრინის ქვესათაური"),
    communityTitle: checkTitle(raw.communityTitle, "გაზიარების სივრცის სათაური"),
    communityDescription: checkText(raw.communityDescription, "გაზიარების სივრცის აღწერა"),
    categoriesSectionTitle: checkTitle(
      raw.categoriesSectionTitle,
      "კატეგორიების სექციის სათაური"
    ),
    latestProductsSectionTitle: checkTitle(
      raw.latestProductsSectionTitle,
      "ბოლო პროდუქტების სექციის სათაური"
    ),
    catalogDefaultTitle: checkTitle(raw.catalogDefaultTitle, "კატალოგის ნაგულისხმევი სათაური"),
    marqueeItems,
  };

  await adminDb
    .collection(COLLECTIONS.settings)
    .doc(COPY_DOC_ID)
    .set({ ...value, updatedAt: Date.now() });

  refreshCopy();
}
