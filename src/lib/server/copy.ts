import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { cached, COPY_SECONDS, COPY_TAG, refreshCopy } from "@/lib/server/cache";
import { DEFAULT_SITE_COPY } from "@/lib/site-copy-defaults";
import type { SiteCopy } from "@/types";

export class CopyError extends Error {}

/** სათაურის ველების ჭერი: ეს ტექსტები h1/h2-ში ჯდება და არა აბზაცში */
const MAX_TITLE = 120;
/** ქვესათაურის და აღწერის ჭერი */
const MAX_TEXT = 300;
/** მორბენალი სტრიქონი ერთ ხაზზეა, ჩანაწერი ხანგრძლივი ვერ იქნება */
const MAX_MARQUEE_ITEM = 100;
/** ROADMAP C4-ის წესი: მაქსიმუმ ხუთი ჩანაწერი */
const MAX_MARQUEE_ITEMS = 5;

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
  const marqueeItems = Array.isArray(data?.marqueeItems)
    ? data.marqueeItems.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : DEFAULT_SITE_COPY.marqueeItems;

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
  marqueeItems: string[];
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
  const marqueeItems = raw.marqueeItems
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .slice(0, MAX_MARQUEE_ITEMS)
    .map((item) => {
      if (item.length > MAX_MARQUEE_ITEM) {
        throw new CopyError(
          `მორბენალი სტრიქონის ჩანაწერი ${MAX_MARQUEE_ITEM} სიმბოლოზე მეტი ვერ იქნება`
        );
      }
      return item.trim();
    });

  const value: SiteCopyInput = {
    heroTitleLine1: checkTitle(raw.heroTitleLine1, "ვიტრინის სათაურის პირველი სტრიქონი"),
    heroTitleLine2: checkTitle(raw.heroTitleLine2, "ვიტრინის სათაურის მეორე სტრიქონი"),
    heroSubtitle: checkText(raw.heroSubtitle, "ვიტრინის ქვესათაური"),
    communityTitle: checkTitle(raw.communityTitle, "დაფის სექციის სათაური"),
    communityDescription: checkText(raw.communityDescription, "დაფის სექციის აღწერა"),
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
