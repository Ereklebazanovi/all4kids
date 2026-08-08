import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  normalizeSearchText,
  queryTerms,
  searchCandidates,
  termMatches,
} from "@/lib/search-tokens.mjs";
import type {
  AgeGroup,
  Category,
  Gender,
  Product,
  Vendor,
  VendorPublic,
} from "@/types";

/* ==========================================================================
   კატალოგის წაკითხვა.

   წესი, რომელიც ერთხელ უკვე დავარღვიე და ძვირი დაგვიჯდა:
   Firestore ითვლის წაკითხულ დოკუმენტებს და არა მოთხოვნებს. ყოველი პროდუქტი,
   რომელსაც ვკითხულობთ, ფულია. ამიტომ ფილტრაცია ბაზის მხარეს ხდება, გვერდი
   `limit`-ით მოდის და რიცხვები `count()` აგრეგაციით ითვლება, რომელიც ათას
   დოკუმენტს ერთ წაკითხვად ითვლის.

   რაც აქ არასდროს უნდა გაჩნდეს: მთელი კოლექციის წაკითხვა და მერე JS-ში
   გაფილტვრა. სწორედ ამან დაწვა დღიური ლიმიტი ას პროდუქტზე.
   ========================================================================== */

function toProduct(d: FirebaseFirestore.QueryDocumentSnapshot): Product {
  return { ...(d.data() as Omit<Product, "id">), id: d.id };
}

/* --- მოკლევადიანი ქეში ---
   კატეგორიები და ვენდორები იშვიათად იცვლება, ფასეტების რიცხვები კი ერთ
   გვერდზე მრავალჯერ სჭირდება. წუთიანი ქეში ამ განმეორებებს ხსნის.
   ფასი და მარაგი აქედან არასდროს იკითხება: შეკვეთა მათ ტრანზაქციაში,
   პირდაპირ ბაზიდან ამოწმებს. */
const CACHE_TTL_MS = 60_000;
const store = new Map<string, { at: number; value: unknown }>();

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as T;
  const value = await load();
  store.set(key, { at: Date.now(), value });
  return value;
}

/** ვენდორმა ან ადმინმა კატალოგი შეცვალა, შემდეგი კითხვა ბაზას მიაკითხოს */
export function invalidateCatalogCache(): void {
  store.clear();
}

export type ProductSort = "new" | "price-asc" | "price-desc";

export interface CatalogFilters {
  /** ერთი კატეგორია. მთავარზე ფილტრაცია ავტომატურად მოიცავს ქვე-კატეგორიებს */
  category?: Category;
  ageGroups?: AgeGroup[];
  gender?: Gender;
  brands?: string[];
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  query?: string;
  sort?: ProductSort;
}

/**
 * მოთხოვნის აწყობა ფილტრებიდან. აბრუნებს იმასაც, რა დარჩა კოდისთვის.
 *
 * რატომ არ არის აქ ფასი და ბრენდი:
 * Firestore-ს ყოველი ფილტრის კომბინაცია ცალკე კომპოზიციური ინდექსი სჭირდება
 * და მათი რაოდენობა ნამრავლივით იზრდება. კატეგორია, ასაკი, სქესი, მარაგი და
 * სამი დალაგება უკვე 73 ინდექსია. ფასის დიაპაზონისა და ბრენდის დამატება ამ
 * რიცხვს ოთხჯერ გაზრდიდა და Firestore-ის ლიმიტს (200) გადააჭარბებდა.
 *
 * ამიტომ ბაზაში რჩება ის, რითაც მშობელი მართლა ათვალიერებს კატალოგს, ხოლო
 * ფასი, ბრენდი და ტექსტი შემოსაზღვრულ ფანჯარაში, კოდში მუშავდება.
 */
function buildQuery(filters: CatalogFilters) {
  let q: FirebaseFirestore.Query = adminDb
    .collection(COLLECTIONS.products)
    .where("status", "==", "approved");

  // --- კატეგორია: ტოლობა და არა `in`, რადგან მშობელი ველად წერია პროდუქტში ---
  if (filters.category) {
    q =
      filters.category.parentId === null
        ? q.where("parentCategoryId", "==", filters.category.id)
        : q.where("categoryId", "==", filters.category.id);
  }

  /* --- ძებნა ---
     ტექსტი ახლა ინდექსზე მიდის და არა კოდში. `array-contains` ერთ
     მოთხოვნაში მხოლოდ ერთხელ შეიძლება და `array-contains-any`-სთან ერთად
     საერთოდ არ დაიშვება, ამიტომ ძებნისას ასაკი, სქესი და მარაგი კოდის
     მხარეს გადადის. ეს იაფი დათმობაა: ტექსტი ისედაც ბევრად მეტს ჭრის,
     ვიდრე ეს სამი ერთად, ანუ ფანჯარა მცირე რჩება.

     ამავე დროს ეს ინდექსების რაოდენობასაც ზღუდავს: ძებნას სამი დალაგება
     და კატეგორიის ორი ფორმა სჭირდება და არა ყველა ფილტრის ნამრავლი.

     ორი მნიშვნელობა და არა ერთი: სიტყვა ღეროდაც იძებნება და ისეც, როგორც
     აკრიფეს. ღერო ბრუნვას ხიდავს („ბოტასები" პოულობს „ბოტასს"), მთელი
     სიტყვა კი კატეგორიასა და თეგებს, რომლებიც პრეფიქსებს არ იძლევიან.
     ინდექსისთვის ეს იგივე მოთხოვნაა: `CONTAINS` ორივეს ემსახურება. */
  const candidates = filters.query?.trim()
    ? searchCandidates(filters.query)
    : null;

  if (candidates) {
    q = q.where("searchTokens", "array-contains-any", candidates);
  } else {
    if (filters.ageGroups?.length) {
      q = q.where("ageGroups", "array-contains-any", filters.ageGroups);
    }

    // უნისექსი ორივე არჩევანში ჩანს, ამიტომ ორივე მნიშვნელობას ვთხოვთ
    if (filters.gender) {
      q = q.where("gender", "in", [filters.gender, "unisex"]);
    }

    if (filters.inStock) {
      q = q.where("inStock", "==", true);
    }
  }

  const needsMemoryPass =
    Boolean(candidates) ||
    (filters.brands?.length ?? 0) > 0 ||
    filters.minPrice != null ||
    filters.maxPrice != null;

  /* ძებნის ტექსტი მოკლეა ან მხოლოდ სასვენი ნიშნებია: ვერცერთ თეგს ვერ
     დაემთხვევა და შედეგიც ცარიელია. ამას ცალკე ვნიშნავთ, რომ მოთხოვნა
     საერთოდ არ გაიგზავნოს. */
  const emptyQuery = Boolean(filters.query?.trim()) && !candidates;

  return { q, needsMemoryPass, candidates, emptyQuery };
}

function applySort(
  q: FirebaseFirestore.Query,
  filters: CatalogFilters
): FirebaseFirestore.Query {
  if (filters.sort === "price-asc") return q.orderBy("effectivePrice", "asc");
  if (filters.sort === "price-desc") return q.orderBy("effectivePrice", "desc");
  return q.orderBy("createdAt", "desc");
}

/**
 * დარჩენილი სიტყვები.
 *
 * ბაზა ერთი, ყველაზე გრძელი სიტყვით ჭრის. „ლურჯი კაბა" ორი სიტყვაა და
 * მეორეც უნდა დაემთხვეს, თორემ ძებნა უფრო ფართო შედეგს დააბრუნებდა,
 * ვიდრე მომხმარებელმა ითხოვა. ეს უკვე მცირე ნაკრებზე მოწმდება.
 */
function matchesRemainingWords(product: Product, term: string): boolean {
  const terms = queryTerms(term);
  const tokens = product.searchTokens;

  // ძველი პროდუქტი თეგების გარეშე: სახელზე ვბრუნდებით, რომ არ დაიკარგოს
  if (!tokens?.length) {
    const text = normalizeSearchText(
      `${product.name} ${product.brand ?? ""} ${(product.tags ?? []).join(" ")}`
    );
    // ღერო თავად სიტყვის დასაწყისია, ანუ ერთი შემოწმება ორივე ფორმას ფარავს
    return terms.every((item) => text.includes(item.stem));
  }

  return terms.every((item) => termMatches(tokens, item));
}

/**
 * რამდენად კარგად ერგება პროდუქტი ძებნას. მცირე რიცხვი ჯობია.
 *
 * 0 სახელი ზუსტად იწყება ამ სიტყვით („ბურთი თამაშისთვის" ← „ბურთი")
 * 1 სიტყვა სახელშია, მაგრამ არა თავში
 * 2 სახელი ღეროთი იწყება: აკრეფილი ფორმა სხვა ბრუნვაშია („ბოტასები" ← „ბოტასი")
 * 3 ღერო სახელშია, მაგრამ არა თავში
 * 4 სახელში საერთოდ არ არის: ბრენდით, კატეგორიით ან თეგით დაემთხვა
 *
 * ზუსტი ფორმა ღეროზე მაღლა დგას განზრახ: თუ მშობელმა „ბოტასი" აკრიფა,
 * ჯერ ბოტასი უნდა დაინახოს და მერე ბოტასები.
 */
function relevanceRanker(term: string): (product: Product) => number {
  const terms = queryTerms(term);
  const full = terms.map((item) => item.full);
  const stems = terms.map((item) => item.stem);

  return (product: Product) => {
    const name = normalizeSearchText(product.name);
    if (full.every((word) => name.startsWith(word))) return 0;
    if (full.every((word) => name.includes(word))) return 1;
    if (stems.every((word) => name.startsWith(word))) return 2;
    if (stems.every((word) => name.includes(word))) return 3;
    return 4;
  };
}

/** კოდის მხარეს დამუშავებული პროდუქტების ჭერი, რომ ხარჯი შემოსაზღვრული იყოს */
const MEMORY_PASS_CAP = 400;

export interface CatalogPage {
  products: Product[];
  /** სულ რამდენი ერთეული აკმაყოფილებს მიმდინარე ფილტრს */
  total: number;
  /** ჭერს მივაღწიეთ და რიცხვი შესაძლოა არასრული იყოს (მხოლოდ ძებნისას) */
  approximate: boolean;
}

export async function getCatalogPage(
  filters: CatalogFilters,
  page: number,
  pageSize: number
): Promise<CatalogPage> {
  const { q, needsMemoryPass, emptyQuery } = buildQuery(filters);

  // ძებნის ტექსტი ვერცერთ თეგს ვერ დაემთხვევა: ბაზას ვერ ვაწუხებთ
  if (emptyQuery) return { products: [], total: 0, approximate: false };

  const sorted = applySort(q, filters);

  if (!needsMemoryPass) {
    /* სწრაფი გზა: ბაზა თავად ჭრის გვერდს.
       `offset` გამოტოვებულ დოკუმენტებსაც ითვლის, ამიტომ ღირებულება
       გვერდის ნომერზეა დამოკიდებული და არა კატალოგის ზომაზე. */
    const [snap, countSnap] = await Promise.all([
      sorted
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .get(),
      sorted.count().get(),
    ]);

    return {
      products: snap.docs.map(toProduct),
      total: countSnap.data().count,
      approximate: false,
    };
  }

  /* ნელი გზა: ძებნა, ბრენდი ან ფასის დიაპაზონი.
     ჭერამდე ვკითხულობთ, ვფილტრავთ და კოდში ვჭრით გვერდს.
     ბაზის ფილტრები უკვე გამოყენებულია, ანუ ეს ფანჯარა მცირეა. */
  const snap = await sorted.limit(MEMORY_PASS_CAP).get();
  let list = snap.docs.map(toProduct);

  const term = filters.query?.trim();
  if (term) {
    list = list.filter((product) => matchesRemainingWords(product, term));

    /* შესაბამისობით დალაგება.
       ერთი და იგივე სიტყვა შეიძლება პროდუქტს სახელით შეხვდეს ან მხოლოდ
       კატეგორიით. „ბურთი" ჯერ ბურთებს უნდა აჩვენებდეს და მერე დანარჩენ
       სათამაშოებს, თორემ პირველ რიგში შემთხვევითი ნივთი დგება და ძებნა
       გატეხილად გამოიყურება.

       მხოლოდ ნაგულისხმევ დალაგებაზე: თუ მომხმარებელმა ფასი აირჩია,
       ის ფასს ითხოვს და არა შესაბამისობას. */
    if ((filters.sort ?? "new") === "new") {
      const rank = relevanceRanker(term);
      list = [...list].sort((a, b) => rank(a) - rank(b) || b.createdAt - a.createdAt);
    }

    /* ძებნისას ეს სამი ბაზაში ვერ მოხვდა (იხ. `buildQuery`), ამიტომ აქ
       მოწმდება. ფანჯარა უკვე ტექსტითაა შემოსაზღვრული, ანუ იაფია. */
    if (filters.ageGroups?.length) {
      list = list.filter((product) =>
        (product.ageGroups ?? []).some((age) =>
          filters.ageGroups!.includes(age)
        )
      );
    }
    if (filters.gender) {
      list = list.filter(
        (product) =>
          product.gender === filters.gender || product.gender === "unisex"
      );
    }
    if (filters.inStock) {
      list = list.filter((product) => product.inStock ?? product.stock > 0);
    }
  }

  const brands = filters.brands ?? [];
  if (brands.length > 0) {
    list = list.filter((product) => brands.includes(product.brand ?? ""));
  }

  if (filters.minPrice != null || filters.maxPrice != null) {
    list = list.filter((product) => {
      const price = product.effectivePrice ?? product.salePrice ?? product.price;
      if (filters.minPrice != null && price < filters.minPrice) return false;
      if (filters.maxPrice != null && price > filters.maxPrice) return false;
      return true;
    });
  }

  return {
    products: list.slice((page - 1) * pageSize, page * pageSize),
    total: list.length,
    approximate: snap.size === MEMORY_PASS_CAP,
  };
}

/* --- ფასეტების რიცხვები ---
   თითოეული ვარიანტისთვის ერთი `count()`. ერთი აგრეგაცია ათას დოკუმენტამდე
   ერთ წაკითხვად ითვლება, ანუ მთელი სვეტი რამდენიმე წაკითხვად გვიჯდება.
   ყველა ერთდროულად მიდის, რომ დაყოვნება არ დაგროვდეს. */

async function countFor(filters: CatalogFilters): Promise<number> {
  const { q, needsMemoryPass } = buildQuery(filters);
  // ძებნისას ზუსტი რიცხვი ბაზას არ შეუძლია, ასეთ დროს ფასეტები არ ჩანს
  if (needsMemoryPass) return 0;
  const snap = await q.count().get();
  return snap.data().count;
}

export interface CatalogFacets {
  categories: Map<string, number>;
  ages: Map<AgeGroup, number>;
  genders: Map<Gender, number>;
  /** ძებნისას რიცხვები არ ითვლება და ფილტრი უბრალოდ რიცხვების გარეშე ჩანს */
  available: boolean;
}

export async function getCatalogFacets(
  filters: CatalogFilters,
  /** რომელი კატეგორიების დათვლა ღირს: ეკრანზე ჩანს მხოლოდ ეს */
  visibleCategories: Category[],
  ages: AgeGroup[],
  genders: Gender[]
): Promise<CatalogFacets> {
  const key = JSON.stringify({
    c: filters.category?.id ?? null,
    a: filters.ageGroups ?? [],
    g: filters.gender ?? null,
    b: filters.brands ?? [],
    min: filters.minPrice ?? null,
    max: filters.maxPrice ?? null,
    s: filters.inStock ?? false,
    q: filters.query ?? "",
    v: visibleCategories.map((item) => item.id),
  });

  return cached(`facets:${key}`, async () => {
    /* თუ რომელიმე ფილტრი კოდში მუშავდება (ძებნა, ბრენდი, ფასი), ბაზას
       ზუსტი რიცხვის დათვლა არ შეუძლია. ასეთ დროს რიცხვებს საერთოდ არ
       ვაჩვენებთ: ნულების ჩვენება ან მიახლოება ტყუილი იქნებოდა და
       მომხმარებელს არარსებულ ცარიელ კატეგორიებს დაანახებდა. */
    if (buildQuery(filters).needsMemoryPass) {
      return {
        categories: new Map<string, number>(),
        ages: new Map<AgeGroup, number>(),
        genders: new Map<Gender, number>(),
        available: false,
      };
    }

    // თითოეული ღერძი საკუთარი თავის გარეშე ითვლება, რომ სხვა ვარიანტებიც ჩანდეს
    const [categoryCounts, ageCounts, genderCounts] = await Promise.all([
      Promise.all(
        visibleCategories.map((category) =>
          countFor({ ...filters, category }).then(
            (count) => [category.id, count] as const
          )
        )
      ),
      Promise.all(
        ages.map((age) =>
          countFor({ ...filters, ageGroups: [age] }).then(
            (count) => [age, count] as const
          )
        )
      ),
      Promise.all(
        genders.map((gender) =>
          countFor({ ...filters, gender }).then(
            (count) => [gender, count] as const
          )
        )
      ),
    ]);

    return {
      categories: new Map(categoryCounts),
      ages: new Map(ageCounts),
      genders: new Map(genderCounts),
      available: true,
    };
  });
}

/**
 * ბრენდების სია. ცალკე დოკუმენტიდან იკითხება და არა პროდუქტების სკანირებით,
 * თორემ სწორედ ის მთელი კოლექციის წაკითხვა დაბრუნდებოდა, რაც ავიცილეთ.
 */
export interface PriceRange {
  min: number;
  max: number;
}

/**
 * ხელმისაწვდომი ფასის დიაპაზონი მიმდინარე არჩევანში.
 *
 * ფასის ველები მუშაობდნენ, მაგრამ არაფერს ამბობდნენ: მშობელს არ ჰქონდა
 * წარმოდგენა, რა დიაპაზონშია ეს განყოფილება და შემთხვევით რიცხვს წერდა.
 * კატალოგის მედიანა 55 ლარია, ეტლებში კი 400-ს აჭარბებს, ანუ ერთი საერთო
 * მინიშნება ორივე ადგილას მცდარია.
 *
 * ორი მოთხოვნა, თითო ერთი დოკუმენტი. ინდექსი ახალი არ სჭირდება: ფასზე
 * დალაგება კატალოგში ისედაც არსებული შესაძლებლობაა და იმავე ფორმისაა.
 *
 * საზღვრები თავად ფასის ფილტრის გარეშე ითვლება, თორემ ველი მხოლოდ იმას
 * გაიმეორებდა, რაც მომხმარებელმა უკვე აკრიფა. ბრენდი და ძებნის ტექსტიც არ
 * მონაწილეობს: დიაპაზონი აღწერს განყოფილებას და ასაკს, და სწორედ ესაა ის,
 * რაც კითხვამდე უნდა იცოდე.
 *
 * ტექსტი პირდაპირ ჩამოიხსნება და არა ქეშის გასაღებზე დაყრდნობით. გასაღები
 * მას ისედაც არ ითვალისწინებდა, ხოლო `buildQuery` მოთხოვნაში ამატებდა: ერთი
 * მაძებარი წუთით აფუჭებდა მინიშნებას ყველა დანარჩენისთვის, ვინც იმავე
 * განყოფილებაში იდგა.
 */
export async function getPriceRange(
  filters: CatalogFilters
): Promise<PriceRange | null> {
  const key = [
    "catalog:price",
    filters.category?.id ?? "-",
    filters.ageGroups?.join("|") ?? "-",
    filters.gender ?? "-",
    filters.inStock ? "1" : "-",
  ].join(":");

  return cached(key, async () => {
    // `buildQuery` ფასს ისედაც არ ამატებს მოთხოვნაში, ის კოდის მხარეს იჭრება
    const { q } = buildQuery({ ...filters, query: undefined, brands: undefined });

    const [low, high] = await Promise.all([
      q.orderBy("effectivePrice", "asc").limit(1).get(),
      q.orderBy("effectivePrice", "desc").limit(1).get(),
    ]);

    if (low.empty || high.empty) return null;

    const min = (low.docs[0].data() as Product).effectivePrice;
    const max = (high.docs[0].data() as Product).effectivePrice;
    if (min == null || max == null || max <= min) return null;

    return { min: Math.floor(min), max: Math.ceil(max) };
  });
}

export async function getBrandOptions(parentCategoryId?: string): Promise<string[]> {
  return cached(`catalog:brands:${parentCategoryId ?? "all"}`, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.settings)
      .doc("catalogFacets")
      .get();
    if (!snap.exists) return [];

    const data = snap.data() ?? {};
    /* განყოფილების შიგნით მხოლოდ იქ არსებული ბრენდები. ბრტყელი სია
       სათამაშოებშიც Pampers-ს სთავაზობდა: ათობით ვარიანტი, რომელთაგან
       თითოეული ცარიელ შედეგს აბრუნებდა. თუ დაჯგუფება ჯერ არ ჩაწერილა
       (`node seed-catalog.mjs backfill`), საერთო სიაზე ვბრუნდებით. */
    const scoped = parentCategoryId
      ? ((data.brandsByParent as Record<string, string[]> | undefined)?.[
          parentCategoryId
        ] ?? null)
      : null;

    const brands = scoped ?? ((data.brands as string[] | undefined) ?? []);
    return [...brands].sort((a, b) => a.localeCompare(b));
  });
}

/** მთავარი გვერდის ვიტრინა: მხოლოდ ის, რაც ეკრანზე ჩანს */
export function getLatestProducts(count: number): Promise<Product[]> {
  return cached(`products:latest:${count}`, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.products)
      .where("status", "==", "approved")
      .orderBy("createdAt", "desc")
      .limit(count)
      .get();
    return snap.docs.map(toProduct);
  });
}

/** მთავარი გვერდის ფილებზე რიცხვები, თითო განყოფილებაზე ერთი აგრეგაცია */
export function getCategoryCounts(
  categories: Category[]
): Promise<Map<string, number>> {
  const ids = categories.map((item) => item.id).join(",");
  return cached(`counts:categories:${ids}`, async () => {
    const entries = await Promise.all(
      categories.map(async (category) => {
        const field =
          category.parentId === null ? "parentCategoryId" : "categoryId";
        const snap = await adminDb
          .collection(COLLECTIONS.products)
          .where("status", "==", "approved")
          .where(field, "==", category.id)
          .count()
          .get();
        return [category.id, snap.data().count] as const;
      })
    );
    return new Map(entries);
  });
}

/**
 * განყოფილების გარეკანი: თითოეულში ბოლოს დამატებული პროდუქტის ფოტო.
 *
 * რატომ ბაზიდან და არა ცალკე ატვირთული სურათიდან: ვიტრინა ასე თავად
 * განახლდება, როცა ვენდორი ახალ ნივთს დადებს, და ადმინს არაფრის მოვლა
 * არ სჭირდება. `Category`-ს აქვს `imageUrl` ველი, მაგრამ ის არსად ივსება
 * და ცარიელი მექანიზმი ცარიელ ბარათებს დატოვებდა.
 *
 * ხარჯი: თითო განყოფილებაზე ერთი `limit(1)`, ანუ რვა კითხვა მთელ სექციაზე,
 * და წუთიანი ქეშით. კოლექციის სკანირება არსად არ ხდება. ინდექსი უკვე
 * არსებობს, იგივე, რასაც კატალოგი იყენებს.
 */
export function getCategoryCovers(
  categories: Category[]
): Promise<Map<string, string>> {
  const ids = categories.map((item) => item.id).join(",");
  return cached(`covers:${ids}`, async () => {
    const entries = await Promise.all(
      categories.map(async (category) => {
        const field =
          category.parentId === null ? "parentCategoryId" : "categoryId";
        const snap = await adminDb
          .collection(COLLECTIONS.products)
          .where("status", "==", "approved")
          .where(field, "==", category.id)
          .orderBy("createdAt", "desc")
          .limit(1)
          .get();
        const image = (snap.docs[0]?.data() as Product | undefined)?.images?.[0];
        return [category.id, image] as const;
      })
    );

    // ფოტოს გარეშე განყოფილება რუკაში საერთოდ არ ხვდება
    return new Map(
      entries.filter((entry): entry is readonly [string, string] =>
        Boolean(entry[1])
      )
    );
  });
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  // URL-იდან მოსული პარამეტრი შეიძლება კოდირებული იყოს (ძველი ქართული slug-ები)
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    /* არასწორი კოდირება, ვიყენებთ თავდაპირველს */
  }

  const snap = await adminDb
    .collection(COLLECTIONS.products)
    .where("slug", "==", decoded)
    .where("status", "==", "approved")
    .limit(1)
    .get();
  return snap.empty ? null : toProduct(snap.docs[0]);
}

export function getProductCategories(): Promise<Category[]> {
  return cached("categories:product", async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.categories)
      .where("kind", "==", "product")
      .get();
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<Category, "id">), id: d.id }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  });
}

/**
 * ვენდორის სახელები id-ის მიხედვით.
 * მრავალვენდორიან მარკეტპლეისში მყიდველს უნდა ესმოდეს, ვისგან ყიდულობს.
 */
export function getVendorNames(): Promise<Map<string, string>> {
  return cached("vendors:names", async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.vendors)
      .where("status", "==", "approved")
      .get();
    return new Map(
      snap.docs.map((d) => [d.id, (d.data() as Vendor).businessName])
    );
  });
}

/**
 * ვენდორის საჯარო ბარათი პროდუქტის გვერდისთვის.
 *
 * ველები ხელით ირჩევა და მთელი დოკუმენტი არ ბრუნდება: `vendors/{id}`
 * საბანკო რეკვიზიტებსაც ინახავს და ბალანსსაც.
 */
export async function getVendorPublic(
  vendorId: string
): Promise<VendorPublic | null> {
  const snap = await adminDb.collection(COLLECTIONS.vendors).doc(vendorId).get();
  if (!snap.exists) return null;

  const vendor = snap.data() as Vendor;
  return {
    id: snap.id,
    businessName: vendor.businessName,
    logoUrl: vendor.logoUrl,
    contacts: vendor.contacts ?? {},
    legalType: vendor.legalType,
    legalName: vendor.legalName,
    // ფიზიკური პირისთვის ეს პირადი ნომერია, ანუ საჯარო ვერ იქნება
    taxId: vendor.legalType === "individual" ? undefined : vendor.taxId,
    address: vendor.address,
  };
}
