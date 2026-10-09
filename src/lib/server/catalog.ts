import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { FACET_SECONDS, LIST_SECONDS, cached } from "@/lib/server/cache";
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
  Service,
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

/* ქეშის მექანიზმი `src/lib/server/cache.ts`-შია: იმავეს სერვისების კატალოგიც
   იყენებს. ფასი და მარაგი აქედან არასდროს იკითხება: შეკვეთა მათ
   ტრანზაქციაში, პირდაპირ ბაზიდან ამოწმებს. */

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
  onSale?: boolean;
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

  if (filters.onSale) q = q.where("onSale", "==", true);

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

/**
 * ფილტრების სრული აღწერა ერთ სტრიქონად.
 *
 * ქეშის გასაღები ზუსტად იმას უნდა აღწერდეს, რაც პასუხზე მოქმედებს, არც
 * მეტს და არც ნაკლებს. ნაკლები ნიშნავს, რომ ორი სხვადასხვა ფილტრი
 * ერთმანეთის პასუხს დაიბრუნებს, მეტი კი იმას, რომ ერთი და იგივე ეკრანი
 * ორ ცალკე ჩანაწერად ჩაიწერება და ქეში აზრს კარგავს.
 *
 * სიები ლაგდება: „ასაკი 3-6 და 1-3" და „1-3 და 3-6" ერთი და იგივე ეკრანია.
 */
function filterKey(filters: CatalogFilters): string {
  return JSON.stringify({
    c: filters.category?.id ?? null,
    a: [...(filters.ageGroups ?? [])].sort(),
    g: filters.gender ?? null,
    b: [...(filters.brands ?? [])].sort(),
    min: filters.minPrice ?? null,
    max: filters.maxPrice ?? null,
    s: filters.inStock ?? false,
    sale: filters.onSale ?? false,
    q: filters.query?.trim() ?? "",
    sort: filters.sort ?? "new",
  });
}

/**
 * კატალოგის გვერდი.
 *
 * ძებნა განზრახ არ ქეშირდება. საძიებო ტექსტი უსასრულოდ ბევრია და ყოველი
 * მათგანი ცალკე ჩანაწერი იქნებოდა: ქეში აივსებოდა ისეთი პასუხებით,
 * რომლებსაც მეორედ ვერავინ მოითხოვს. ამასთან ძებნა ისედაც ყველაზე იაფი
 * გზაა (ერთი მიზნობრივი მოთხოვნა, საშუალოდ ექვსი დოკუმენტი), ხოლო ძვირი
 * სწორედ ის ეკრანებია, რომლებსაც ყველა ერთნაირად ხედავს.
 */
export function getCatalogPage(
  filters: CatalogFilters,
  page: number,
  pageSize: number
): Promise<CatalogPage> {
  if (filters.query?.trim()) return loadCatalogPage(filters, page, pageSize);

  return cached(
    `catalog:page:${filterKey(filters)}:${page}:${pageSize}`,
    LIST_SECONDS,
    () => loadCatalogPage(filters, page, pageSize)
  );
}

async function loadCatalogPage(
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
  const key = `facets:${filterKey(filters)}:${visibleCategories
    .map((item) => item.id)
    .join(",")}`;

  /* ქეშში წყვილების მასივი ინახება და არა `Map`: შენახვა JSON-ით ხდება და
     `Map` იქ ცარიელ ობიექტად გადაიქცეოდა. `Map` ქეშის გარეთ იწყობა. */
  const data = await cached(key, FACET_SECONDS, async () => {
    /* თუ რომელიმე ფილტრი კოდში მუშავდება (ძებნა, ბრენდი, ფასი), ბაზას
       ზუსტი რიცხვის დათვლა არ შეუძლია. ასეთ დროს რიცხვებს საერთოდ არ
       ვაჩვენებთ: ნულების ჩვენება ან მიახლოება ტყუილი იქნებოდა და
       მომხმარებელს არარსებულ ცარიელ კატეგორიებს დაანახებდა. */
    if (buildQuery(filters).needsMemoryPass) {
      return {
        categories: [] as [string, number][],
        ages: [] as [AgeGroup, number][],
        genders: [] as [Gender, number][],
        available: false,
      };
    }

    // თითოეული ღერძი საკუთარი თავის გარეშე ითვლება, რომ სხვა ვარიანტებიც ჩანდეს
    const [categories, ageCounts, genderCounts] = await Promise.all([
      Promise.all(
        visibleCategories.map((category) =>
          countFor({ ...filters, category }).then(
            (count) => [category.id, count] as [string, number]
          )
        )
      ),
      Promise.all(
        ages.map((age) =>
          countFor({ ...filters, ageGroups: [age] }).then(
            (count) => [age, count] as [AgeGroup, number]
          )
        )
      ),
      Promise.all(
        genders.map((gender) =>
          countFor({ ...filters, gender }).then(
            (count) => [gender, count] as [Gender, number]
          )
        )
      ),
    ]);

    return { categories, ages: ageCounts, genders: genderCounts, available: true };
  });

  return {
    categories: new Map(data.categories),
    ages: new Map(data.ages),
    genders: new Map(data.genders),
    available: data.available,
  };
}

/**
 * ბრენდების სია. ცალკე დოკუმენტიდან იკითხება და არა პროდუქტების სკანირებით,
 * თორემ სწორედ ის მთელი კოლექციის წაკითხვა დაბრუნდებოდა, რაც ავიცილეთ.
 *
 * სიას ავსებს `rememberBrand` (`src/services/catalog-facets.ts`) პროდუქტის
 * დამტკიცებისას.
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
    filters.onSale ? "1" : "-",
  ].join(":");

  return cached(key, FACET_SECONDS, async () => {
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

/**
 * რამდენი პროდუქტი დარჩება, თუ ძებნის სიტყვას მოვხსნით.
 *
 * მხოლოდ ჩიხში იძახება: ძებნამ ნული დააბრუნა და ვთავაზობთ, რომ სიტყვა
 * მოიხსნას და ფილტრები დარჩეს. ხელით ტესტირებაზე ზუსტად ეს გზა გამოჩნდა
 * მკვდარი: მომხმარებელმა გაუგებარი სიტყვა აკრიფა, მერე ასაკი მონიშნა და
 * კვლავ ცარიელი ეკრანი ნახა, რადგან ტექსტი ისევ მოთხოვნაში იდგა.
 *
 * ნული ორ სხვადასხვა რამეს ნიშნავს, აქ განზრახ გაუმიჯნავად: ან მართლა
 * არაფერია, ან რიცხვი ვერ დაითვალა (ფასის ან ბრენდის ფილტრი მეხსიერების
 * გავლაზე გადადის). ორივე შემთხვევაში ეკრანზე ღილაკი რიცხვის გარეშე
 * გამოჩნდება, ანუ ტყუილს არ ვწერთ.
 */
export async function countWithoutQuery(
  filters: CatalogFilters
): Promise<number> {
  const key = [
    "catalog:noquery",
    filters.category?.id ?? "-",
    filters.ageGroups?.join("|") ?? "-",
    filters.gender ?? "-",
    filters.brands?.join("|") ?? "-",
    filters.minPrice ?? "-",
    filters.maxPrice ?? "-",
    filters.inStock ? "1" : "-",
    filters.onSale ? "1" : "-",
  ].join(":");

  return cached(key, FACET_SECONDS, () =>
    countFor({ ...filters, query: undefined })
  );
}

export async function getBrandOptions(parentCategoryId?: string): Promise<string[]> {
  /* ხარაჩოს ვადა აქ არ გამოდგება. ბრენდების სია ერთი დოკუმენტია, ანუ ერთი
     წაკითხვა: ნახევარი საათი აქ თითქმის არაფერს ზოგავს, სამაგიეროდ ახლად
     დამტკიცებული ბრენდი ფილტრში ნახევარ საათს იგვიანებდა. */
  return cached(`catalog:brands:${parentCategoryId ?? "all"}`, LIST_SECONDS, async () => {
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
  return cached(`products:latest:${count}`, LIST_SECONDS, async () => {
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
export async function getCategoryCounts(
  categories: Category[]
): Promise<Map<string, number>> {
  const ids = categories.map((item) => item.id).join(",");

  const entries = await cached(
    `counts:categories:${ids}`,
    FACET_SECONDS,
    async () =>
      Promise.all(
        categories.map(async (category) => {
          const field =
            category.parentId === null ? "parentCategoryId" : "categoryId";
          const snap = await adminDb
            .collection(COLLECTIONS.products)
            .where("status", "==", "approved")
            .where(field, "==", category.id)
            .count()
            .get();
          return [category.id, snap.data().count] as [string, number];
        })
      )
  );

  return new Map(entries);
}

/**
 * განყოფილების გარეკანი.
 *
 * ორი წყარო, მკაცრი რიგით: ჯერ ადმინის ატვირთული `imageUrl`, და მხოლოდ
 * მისი არარსებობისას ბოლოს დამატებული პროდუქტის ფოტო.
 *
 * თავდაპირველად მხოლოდ მეორე იყო და ეს ცოცხალ ტესტზე გამოჩნდა: ვენდორმა
 * ერთი პაზლი ატვირთა და „სათამაშოების" სახე იმავე წამს მისი ფოტო გახდა.
 * სამი პრობლემაა და არც ერთი ესთეტიკური. **ლატარიაა**: განყოფილების სახეს
 * ის ფლობს, ვინც ბოლოს ატვირთა. **ვენდორებს შორის უსამართლოა**: მთავარ
 * გვერდზე მოხვედრა დროის საკითხია და არა დამსახურების. და **თავისით
 * იცვლება**: მთავარი გვერდი ყოველ დღე სხვანაირია და ამას არავინ წყვეტს.
 *
 * პროდუქტის ფოტო მაინც რჩება და არ იშლება, რადგან ის ერთ ნამდვილ საქმეს
 * აკეთებს: ახალ განყოფილებას ცარიელ ბარათად არ ტოვებს, სანამ ადმინი
 * ფოტოს დადგამს. ანუ ეს არის fallback და არა წყარო.
 *
 * ხარჯი: `limit(1)` მხოლოდ იმ განყოფილებებზე, რომლებსაც გარეკანი არ აქვს.
 * რაც უფრო მეტს დადგამს ადმინი, მით ნაკლები წაკითხვაა. ქეში ისევ
 * `FACET_SECONDS`-ია და კოლექციის სკანირება არსად არ ხდება.
 */
export async function getCategoryCovers(
  categories: Category[]
): Promise<Map<string, string>> {
  /* ქეშის გასაღებში `imageUrl`-იც შედის და არა მხოლოდ id-ები.
     `unstable_cache` დახურულ ცვლადებს ვერ ხედავს, ანუ ამის გარეშე ადმინის
     ახალი ფოტო ნახევარი საათი არ გამოჩნდებოდა და ის იფიქრებდა, რომ
     ატვირთვა არ მუშაობს. */
  const key = categories
    .map((item) => `${item.id}:${item.imageUrl ?? ""}`)
    .join(",");

  const entries = await cached(
    `covers:${key}`,
    FACET_SECONDS,
    async () => {
      const found = await Promise.all(
        categories.map(async (category) => {
          // ადმინის არჩევანი ყოველთვის იმარჯვებს და წაკითხვას არ ითხოვს
          if (category.imageUrl) {
            return [category.id, category.imageUrl] as [string, string];
          }

          const field =
            category.parentId === null ? "parentCategoryId" : "categoryId";
          const snap = await adminDb
            .collection(COLLECTIONS.products)
            .where("status", "==", "approved")
            .where(field, "==", category.id)
            .orderBy("createdAt", "desc")
            .limit(1)
            .get();
          const image = (snap.docs[0]?.data() as Product | undefined)
            ?.images?.[0];
          return [category.id, image] as [string, string | undefined];
        })
      );

      // ფოტოს გარეშე განყოფილება რუკაში საერთოდ არ ხვდება
      return found.filter((entry): entry is [string, string] =>
        Boolean(entry[1])
      );
    }
  );

  return new Map(entries);
}

/** რამდენი პროდუქტი ჩადგება რუკაში */
export const SITEMAP_PRODUCT_CAP = 2000;

/** ერთი დღე. რუკას მეტი სიახლე არ სჭირდება, კრაულერი ისედაც იშვიათად მოდის */
const SITEMAP_SECONDS = 86_400;

export interface SitemapProduct {
  slug: string;
  updatedAt: number;
}

/**
 * პროდუქტები საიტის რუკისთვის.
 *
 * მხოლოდ ორი ველი: მისამართი და როდის შეიცვალა. `select()` დანარჩენს არ
 * ჩამოტვირთავს, თუმცა **წაკითხვა მაინც დოკუმენტებზე ითვლება**: ეს ტრაფიკს
 * ზოგავს და არა ფულს. სწორედ ამიტომ არის აქ ჭერიც და დღიური ქეშიც.
 *
 * ჭერი გულწრფელი შეზღუდვაა და არა გადაწყვეტა: ორ ათასზე მეტი პროდუქტისას
 * რუკა უნდა დაიშალოს რამდენიმე ფაილად (`generateSitemaps`). იმ დღეს ეს
 * რიცხვი გაფრთხილებაა და არა მდუმარე დანაკარგი.
 */
export function getSitemapProducts(): Promise<SitemapProduct[]> {
  return cached("sitemap:products", SITEMAP_SECONDS, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.products)
      .where("status", "==", "approved")
      .orderBy("createdAt", "desc")
      .limit(SITEMAP_PRODUCT_CAP)
      .select("slug", "updatedAt")
      .get();

    return snap.docs
      .map((d) => d.data() as Partial<Product>)
      .filter((data): data is Product => Boolean(data.slug))
      .map((data) => ({
        slug: data.slug,
        updatedAt: data.updatedAt ?? data.createdAt ?? Date.now(),
      }));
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

/**
 * იგივე პროდუქტი, ოღონდ ქეშირებული, გაზიარების ბარათისთვის.
 *
 * `getProductBySlug` განზრახ არ ქეშირდება: პროდუქტის გვერდს მარაგი და ფასი
 * ახალი სჭირდება. გაზიარების ბარათს კი პირიქით: ის მარაგს საერთოდ არ ხატავს
 * (იხ. `opengraph-image.tsx`), სამაგიეროდ მას ერთსა და იმავე ბმულზე
 * კრაულერები რამდენჯერმე ითხოვენ, ხოლო ერთი გაზიარებული ბმული ათეულ
 * მოთხოვნას იწვევს. ანუ ეს ზუსტად ის შემთხვევაა, რომელზეც წესი ამბობს:
 * წაკითხვა, რომელსაც ყველა იზიარებს, უნდა დაიქეშოს და არა გამეორდეს.
 *
 * მარშრუტის `revalidate` აქ არ გამოდგებოდა და ეს ერთხელ უკვე იყო სცადილი:
 * `firebase-admin` Next-ისთვის „არაქეშირებული მონაცემია", ანუ მარშრუტი
 * მაინც დინამიური რჩება და ექსპორტი უბრალოდ ჩუმად უქმდება. ქეში მონაცემის
 * დონეზე მუშაობს, ყველა ინსტანციისთვის საერთოა და კატალოგის ჭდეს ატარებს,
 * ანუ `refreshCatalog()` მას მოდერაციაზე და რედაქტირებაზე ისედაც აგდებს.
 */
export function getProductCardBySlug(slug: string): Promise<Product | null> {
  return cached(`product:card:${slug}`, FACET_SECONDS, () =>
    getProductBySlug(slug)
  );
}

/* --- მსგავსი ნივთები ---------------------------------------------------- */

/** რამდენი ნივთი დგას პროდუქტის გვერდის ბოლოში. ბადე 2, 3 და 4 სვეტიანია */
export const RELATED_LIMIT = 8;

/** რა სჭირდება მსგავსების ასაწყობად. მთელი პროდუქტი აქ ზედმეტია */
export type RelatedSeed = Pick<
  Product,
  "id" | "categoryId" | "parentCategoryId" | "ageGroups"
>;

/**
 * მსგავსი ნივთები პროდუქტის გვერდისთვის.
 *
 * **არცერთ ახალ ინდექსს არ ითხოვს და ეს შემთხვევითი არ არის.** სამივე
 * მოთხოვნა განზრახ იმეორებს კატალოგის უკვე არსებულ ფორმებს
 * (`ageGroups` + `categoryId`, `categoryId`, `parentCategoryId`, ყველა
 * `status`-თან და `createdAt`-თან ერთად), რადგან `firestore.indexes.json`-ში
 * უკვე 85 ინდექსია პროდუქტებზე და Firestore-ის ჭერი 200-ია. ახალი ფორმის
 * მოგონება აქ ერთ ბლოკს ემსახურებოდა და ბიუჯეტს კატალოგს აჭმევდა.
 *
 * საფეხურები თანმიმდევრობითია და არა პარალელური: ეს ხარჯია და არა სისწრაფე.
 * თუ პირველმა საკმარისი იპოვა, დანარჩენი ორი საერთოდ არ იგზავნება. სამივეს
 * გაშვება ყოველ ჯერზე 27 წაკითხვა იქნებოდა იმის ნაცვლად, რაც ჩვეულებრივ 9-ია.
 *
 * **დეგრადაცია ვიწროდან განიერისკენ სავალდებულოა.** ქვე-კატეგორია დღეს ხშირად
 * თხელია და მხოლოდ პირველი საფეხური ბლოკს ცარიელს დატოვებდა. ცარიელი
 * „მსგავსი ნივთები" კი უარესია, ვიდრე მისი არარსებობა: ის მშობელს ეუბნება,
 * რომ მაღაზია ცარიელია. ამიტომაც არაფერს ვხატავთ, როცა სამივე საფეხურის
 * შემდეგაც ცარიელია.
 *
 * ქეშის გასაღებში კატეგორიაც წერია და არა მარტო id: კატეგორიის შეცვლის
 * შემდეგ პასუხი მაშინვე ახალია და არა ხუთი წუთის შემდეგ.
 */
export function getRelatedProducts(
  product: RelatedSeed,
  max: number = RELATED_LIMIT
): Promise<Product[]> {
  return cached(
    `products:related:${product.id}:${product.categoryId}:${max}`,
    LIST_SECONDS,
    () => loadRelated(product, max)
  );
}

async function loadRelated(
  product: RelatedSeed,
  max: number
): Promise<Product[]> {
  const approved = adminDb
    .collection(COLLECTIONS.products)
    .where("status", "==", "approved");

  const found = new Map<string, Product>();

  /* ერთი საფეხური. `max + 1` იმიტომ, რომ თავად ეს ნივთიც შედეგშია: მისი
     გამორიცხვა მოთხოვნაში ცალკე ინდექსს მოითხოვდა, აქ კი ერთი ზედმეტი
     დოკუმენტი ჯდება. */
  async function collect(q: FirebaseFirestore.Query): Promise<void> {
    const snap = await q.orderBy("createdAt", "desc").limit(max + 1).get();
    for (const doc of snap.docs) {
      if (doc.id === product.id || found.has(doc.id)) continue;
      found.set(doc.id, toProduct(doc));
      if (found.size >= max) return;
    }
  }

  const ages = product.ageGroups ?? [];

  /* 1. იგივე ქვე-კატეგორია და გადამკვეთი ასაკი: ყველაზე ახლო მსგავსება.
        ასაკი აქ პირველია, რადგან საბავშვო კატალოგში სწორედ ის განსაზღვრავს,
        გამოადგება თუ არა ნივთი ამ ბავშვს. ასაკები მაქსიმუმ ექვსია, ანუ
        დიზიუნქციების ბიუჯეტს (30) არ ეხება. */
  if (ages.length > 0) {
    await collect(
      approved
        .where("categoryId", "==", product.categoryId)
        .where("ageGroups", "array-contains-any", ages)
    );
  }

  // 2. იგივე ქვე-კატეგორია, ასაკის გარეშე
  if (found.size < max) {
    await collect(approved.where("categoryId", "==", product.categoryId));
  }

  // 3. მთელი განყოფილება. ძველ პროდუქტებს ეს ველი არ აქვთ
  if (found.size < max && product.parentCategoryId) {
    await collect(
      approved.where("parentCategoryId", "==", product.parentCategoryId)
    );
  }

  return [...found.values()];
}

export function getProductCategories(): Promise<Category[]> {
  return cached("categories:product", FACET_SECONDS, async () => {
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
export async function getVendorNames(): Promise<Map<string, string>> {
  const entries = await cached("vendors:names", FACET_SECONDS, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.vendors)
      .where("status", "==", "approved")
      .get();
    return snap.docs.map(
      (d) => [d.id, (d.data() as Vendor).businessName] as [string, string]
    );
  });

  return new Map(entries);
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

  return toVendorPublic(snap.id, snap.data() as Vendor);
}

function toVendorPublic(id: string, vendor: Vendor): VendorPublic {
  return {
    id,
    slug: vendor.slug,
    businessName: vendor.businessName,
    description: vendor.description,
    logoUrl: vendor.logoUrl,
    contacts: vendor.contacts ?? {},
    legalType: vendor.legalType,
    legalName: vendor.legalName,
    // ფიზიკური პირისთვის ეს პირადი ნომერია, ანუ საჯარო ვერ იქნება
    taxId: vendor.legalType === "individual" ? undefined : vendor.taxId,
    address: vendor.address,
    delivery: vendor.delivery,
    deliveryFee: vendor.deliveryFee ?? null,
  };
}

/* ==========================================================================
   მაღაზიის საჯარო გვერდი.

   ხელშეკრულებაში არ წერია და მაინც საჭიროა: დღეს ვენდორს ბმული არ აქვს.
   მისი ნივთები კატალოგში იფანტება და მაღაზია არსად ჩანს მთლიანობაში, ანუ
   მას საკუთარი აუდიტორიის მოყვანა არ შეუძლია. სწორედ ეს ბმული დგება
   ინსტაგრამის პროფილში და სწორედ ის აქცევს ვენდორს ტრაფიკის წყაროდ და არა
   მხოლოდ მიმღებად. დანართის მე-4 თავიც ამას ითხოვს: გაშვების დღეს
   პლატფორმაზე 10-15 ვენდორის რეალური პროდუქცია უნდა იდოს.
   ========================================================================== */

/**
 * მაღაზია მისამართით. `null` თუ არ არსებობს ან შეჩერებულია.
 *
 * მხოლოდ `approved`: შეჩერებული მაღაზიის გვერდი მისი ნივთების გარეშე
 * დარჩებოდა (ისინი `suspended`-ში გადადის), ანუ ვიზიტორი ცარიელ ვიტრინას
 * ნახავდა და იფიქრებდა, რომ მაღაზია გაკოტრდა.
 */
export function getVendorBySlug(slug: string): Promise<VendorPublic | null> {
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    /* არასწორი კოდირება, ვიყენებთ თავდაპირველს */
  }

  return cached(`shop:${decoded}`, FACET_SECONDS, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.vendors)
      .where("slug", "==", decoded)
      .where("status", "==", "approved")
      .limit(1)
      .get();

    if (snap.empty) return null;
    return toVendorPublic(snap.docs[0].id, snap.docs[0].data() as Vendor);
  });
}

export interface ShopPage {
  products: Product[];
  total: number;
}

/**
 * მაღაზიის ვიტრინა.
 *
 * იგივე დისციპლინა, რაც კატალოგში: ფილტრი მოთხოვნაშია, გვერდი `limit`-ით
 * მოდის, რიცხვი `count()`-ით ითვლება და ყველაფერი ქეშირდება, რადგან ეს
 * გვერდი ყველა ვიზიტორისთვის ერთი და იგივეა.
 */
export function getShopProducts(
  vendorId: string,
  page: number,
  pageSize: number
): Promise<ShopPage> {
  return cached(`shop:products:${vendorId}:${page}:${pageSize}`, LIST_SECONDS, async () => {
    const base = adminDb
      .collection(COLLECTIONS.products)
      .where("vendorId", "==", vendorId)
      .where("status", "==", "approved");

    const [snap, countSnap] = await Promise.all([
      base
        .orderBy("createdAt", "desc")
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .get(),
      base.count().get(),
    ]);

    return { products: snap.docs.map(toProduct), total: countSnap.data().count };
  });
}

/** მაღაზიის სერვისები. ჭერით: ისინი ერთეულია და გვერდები არ სჭირდება */
export function getShopServices(vendorId: string, max = 6): Promise<Service[]> {
  return cached(`shop:services:${vendorId}:${max}`, LIST_SECONDS, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.services)
      .where("vendorId", "==", vendorId)
      .where("status", "==", "approved")
      .orderBy("createdAt", "desc")
      .limit(max)
      .get();

    return snap.docs.map(
      (d) => ({ ...(d.data() as Omit<Service, "id">), id: d.id }) as Service
    );
  });
}

/** რუკისთვის: ყველა დამტკიცებული მაღაზია, ჭერით */
export function getSitemapShops(): Promise<{ slug: string; updatedAt: number }[]> {
  return cached("shop:sitemap", FACET_SECONDS, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.vendors)
      .where("status", "==", "approved")
      .limit(300)
      .select("slug", "updatedAt")
      .get();

    return snap.docs
      .map((doc) => doc.data() as Partial<Vendor>)
      .filter((data): data is Vendor => Boolean(data.slug))
      .map((data) => ({ slug: data.slug as string, updatedAt: data.updatedAt ?? Date.now() }));
  });
}
