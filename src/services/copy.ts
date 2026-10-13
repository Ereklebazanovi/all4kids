import { doc, getDocFromServer as getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { normalizeMarqueeItems } from "@/lib/marquee-input";
import type { SiteCopy } from "@/types";

const COPY_DOC_ID = "copy";

/** ცარიელი ფორმის საწყისი */
export const EMPTY_SITE_COPY: Omit<SiteCopy, "updatedAt"> = {
  heroTitleLine1: "",
  heroTitleLine2: "",
  heroSubtitle: "",
  communityTitle: "",
  communityDescription: "",
  categoriesSectionTitle: "",
  latestProductsSectionTitle: "",
  catalogDefaultTitle: "",
  marqueeItems: [],
};

/**
 * ადმინის ფორმისთვის: რაც ბაზაშია, ის და მხოლოდ ის.
 *
 * განზრახ არ ვხმარობთ ნაგულისხმევებით შევსებულ `getSiteCopy()`-ს (სერვერზე):
 * ცარიელი ველი ფორმაში ცარიელი უნდა ჩანდეს, თორემ ადმინს ეგონება, რომ
 * ტექსტი შენახულია, როცა ის უბრალოდ ნაგულისხმევს ხედავს.
 */
export async function getSiteCopyForAdmin(): Promise<Omit<SiteCopy, "updatedAt">> {
  const snap = await getDoc(doc(db, COLLECTIONS.settings, COPY_DOC_ID));
  if (!snap.exists()) return EMPTY_SITE_COPY;
  const data = snap.data() as Partial<SiteCopy>;
  return {
    heroTitleLine1: data.heroTitleLine1 ?? "",
    heroTitleLine2: data.heroTitleLine2 ?? "",
    heroSubtitle: data.heroSubtitle ?? "",
    communityTitle: data.communityTitle ?? "",
    communityDescription: data.communityDescription ?? "",
    categoriesSectionTitle: data.categoriesSectionTitle ?? "",
    latestProductsSectionTitle: data.latestProductsSectionTitle ?? "",
    catalogDefaultTitle: data.catalogDefaultTitle ?? "",
    /* ძველი `string[]` ფორმატიც ჩვეულებრივ იკითხება: ფორმა მას ობიექტებად
       ხედავს და პირველივე შენახვა ახალ ფორმატში ჩაწერს. */
    marqueeItems: normalizeMarqueeItems(data.marqueeItems),
  };
}

export async function saveSiteCopy(
  values: Omit<SiteCopy, "updatedAt">
): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/copy", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(values),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.error ?? "ტექსტები ვერ შეინახა");
  }
}
