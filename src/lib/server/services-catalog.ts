import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { FACET_SECONDS, LIST_SECONDS, cached } from "@/lib/server/cache";
import { queryTerms, searchCandidates, termMatches } from "@/lib/search-tokens.mjs";
import type { AgeGroup, Category, Service } from "@/types";

/* ==========================================================================
   სერვისების კატალოგი.

   იგივე ხარჯის დისციპლინა, რაც პროდუქტების კატალოგში: ფილტრი მოთხოვნაშია,
   გვერდი `limit`-ით მოდის, რიცხვი `count()` აგრეგაციით ითვლება.

   ერთი განსხვავება არსებითია. Firestore ერთ მოთხოვნაში მხოლოდ ერთ
   `array-contains` ან `array-contains-any` პირობას იღებს, სერვისს კი ორი
   მასივი აქვს: `cities` და `ageGroups`. ეს ადგილი ქალაქს ეთმობა, რადგან
   ქალაქი უფრო შემკვეცავია (მშობელი თითქმის ყოველთვის თავისას ირჩევს), ასაკი
   კი შემოსაზღვრულ მეხსიერების გავლაზე მოწმდება. ძებნისას ადგილს საძიებო
   თოკენები იკავებენ და ქალაქიც მეხსიერებაში გადადის.
   ========================================================================== */

function toService(d: FirebaseFirestore.QueryDocumentSnapshot): Service {
  return { ...(d.data() as Omit<Service, "id">), id: d.id };
}

/**
 * მეხსიერების გავლის ჭერი.
 *
 * პროდუქტებზე ეს 400-ია. აქ ნაკლებია განზრახ: სერვისი ვენდორს ერთეულობით
 * აქვს და არა ასეულობით, ანუ ამ ფანჯარაში მთელი კატალოგი ეტევა. თუ ოდესმე
 * აღარ დაეტევა, ჯერ ქალაქი უნდა გახდეს სავალდებულო ფილტრი და მერე ჭერი
 * აიწიოს: ჭერის აწევა ხარჯს ზრდის, ფილტრი კი პასუხს აუმჯობესებს.
 */
const MEMORY_PASS_CAP = 200;

export interface ServiceFilters {
  /** კატეგორია. მთავარზე ფილტრაცია ავტომატურად მოიცავს ქვე-კატეგორიებს */
  category?: Category;
  city?: string;
  ageGroups?: AgeGroup[];
  query?: string;
}

export interface ServicePage {
  services: Service[];
  total: number;
  /** ჭერს მივაღწიეთ და რიცხვი შესაძლოა არასრული იყოს */
  approximate: boolean;
}

/**
 * მოთხოვნის აწყობა.
 *
 * აბრუნებს იმასაც, დარჩა თუ არა ფილტრი მეხსიერებისთვის: სწორედ ეს წყვეტს,
 * გვერდს ბაზა ჭრის თუ კოდი.
 */
function buildQuery(filters: ServiceFilters) {
  let q: FirebaseFirestore.Query = adminDb
    .collection(COLLECTIONS.services)
    .where("status", "==", "approved");

  const term = filters.query?.trim();
  /* `searchCandidates` `null`-ს აბრუნებს მაშინაც, როცა მოთხოვნა სამ ასოზე
     მოკლეა: ასეთი ტექსტი ვერცერთ პრეფიქსს ვერ დაემთხვევა და ბაზას ვერ
     ვაწუხებთ. */
  const candidates: string[] | null = term ? searchCandidates(term) : null;

  if (term && !candidates) {
    return { q, needsMemoryPass: false, emptyQuery: true };
  }

  if (filters.category) {
    q = filters.category.parentId
      ? q.where("categoryId", "==", filters.category.id)
      : q.where("parentCategoryId", "==", filters.category.id);
  }

  /* მასივის ერთადერთი ადგილი. ძებნისას ის თოკენებს ეკუთვნის, სხვა დროს
     ქალაქს. ასაკი ორივე შემთხვევაში მეხსიერებაში მოწმდება. */
  let searching = false;
  if (candidates) {
    q = q.where("searchTokens", "array-contains-any", candidates);
    searching = true;
  } else if (filters.city) {
    q = q.where("cities", "array-contains", filters.city);
  }

  q = q.orderBy("createdAt", "desc");

  return {
    q,
    needsMemoryPass:
      searching || Boolean(filters.ageGroups?.length),
    emptyQuery: false,
  };
}

function filterKey(filters: ServiceFilters): string {
  return JSON.stringify({
    c: filters.category?.id ?? null,
    city: filters.city ?? null,
    a: [...(filters.ageGroups ?? [])].sort(),
    q: filters.query?.trim() ?? "",
  });
}

/**
 * სერვისების გვერდი.
 *
 * ძებნა აქაც არ ქეშირდება, იმავე მიზეზით რაც პროდუქტებზე: საძიებო ტექსტების
 * სივრცე უსასრულოა და ასეთი ჩანაწერი მეორედ თითქმის არასდროს მოითხოვება.
 */
export function getServicePage(
  filters: ServiceFilters,
  page: number,
  pageSize: number
): Promise<ServicePage> {
  if (filters.query?.trim()) return loadServicePage(filters, page, pageSize);

  return cached(
    `services:page:${filterKey(filters)}:${page}:${pageSize}`,
    LIST_SECONDS,
    () => loadServicePage(filters, page, pageSize)
  );
}

async function loadServicePage(
  filters: ServiceFilters,
  page: number,
  pageSize: number
): Promise<ServicePage> {
  const { q, needsMemoryPass, emptyQuery } = buildQuery(filters);

  if (emptyQuery) return { services: [], total: 0, approximate: false };

  if (!needsMemoryPass) {
    const [snap, countSnap] = await Promise.all([
      q
        .offset((page - 1) * pageSize)
        .limit(pageSize)
        .get(),
      q.count().get(),
    ]);

    return {
      services: snap.docs.map(toService),
      total: countSnap.data().count,
      approximate: false,
    };
  }

  /* ნელი გზა. ბაზის ფილტრები უკვე გამოყენებულია, ანუ ფანჯარა მცირეა. */
  const snap = await q.limit(MEMORY_PASS_CAP).get();
  let list = snap.docs.map(toService);

  /* ბაზა მხოლოდ ყველაზე გრძელ სიტყვაზე ფილტრავს (ერთი `array-contains-any`),
     დანარჩენი სიტყვები აქ მოწმდება. ამის გარეშე „საბავშვო ფოტოსესია" ყველა
     ფოტოსესიას დააბრუნებდა. */
  const term = filters.query?.trim();
  if (term) {
    const terms = queryTerms(term);
    list = list.filter((service) =>
      terms.every((item) => termMatches(service.searchTokens, item))
    );
  }

  if (filters.city) {
    list = list.filter((service) => service.cities.includes(filters.city!));
  }

  if (filters.ageGroups?.length) {
    list = list.filter((service) =>
      service.ageGroups.some((age) => filters.ageGroups!.includes(age))
    );
  }

  return {
    services: list.slice((page - 1) * pageSize, page * pageSize),
    total: list.length,
    approximate: snap.size === MEMORY_PASS_CAP,
  };
}

/** სერვისების კატეგორიები. ცალკე ხეა და პროდუქტების სიაში არასდროს ერევა. */
export function getServiceCategories(): Promise<Category[]> {
  return cached("categories:service", FACET_SECONDS, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.categories)
      .where("kind", "==", "service")
      .get();
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<Category, "id">), id: d.id }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  });
}

export async function getServiceBySlug(slug: string): Promise<Service | null> {
  // URL-იდან მოსული პარამეტრი შეიძლება კოდირებული იყოს
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    /* არასწორი კოდირება, ვიყენებთ თავდაპირველს */
  }

  const snap = await adminDb
    .collection(COLLECTIONS.services)
    .where("slug", "==", decoded)
    .where("status", "==", "approved")
    .limit(1)
    .get();
  return snap.empty ? null : toService(snap.docs[0]);
}

/** რუკის ჭერი. სერვისები პროდუქტებზე გაცილებით ნაკლებია, ამიტომ უფრო დაბალია */
export const SITEMAP_SERVICE_CAP = 500;

/** ერთი დღე: კრაულერი უფრო ხშირად არ მოდის, წაკითხვა კი ფულია */
const SITEMAP_SECONDS = 86_400;

export interface SitemapService {
  slug: string;
  updatedAt: number;
}

export function getSitemapServices(): Promise<SitemapService[]> {
  return cached("services:sitemap", SITEMAP_SECONDS, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.services)
      .where("status", "==", "approved")
      .orderBy("createdAt", "desc")
      .limit(SITEMAP_SERVICE_CAP)
      .select("slug", "updatedAt")
      .get();

    return snap.docs
      .map((d) => d.data() as Partial<Service>)
      .filter((data): data is Service => Boolean(data.slug))
      .map((data) => ({
        slug: data.slug,
        updatedAt: data.updatedAt ?? data.createdAt ?? Date.now(),
      }));
  });
}

/**
 * რამდენი გამოქვეყნებული სერვისია სულ.
 *
 * მთავარ გვერდზე შესასვლელი მხოლოდ მაშინ ჩანს, როცა შიგნით რამე დახვდება:
 * ცარიელ განყოფილებაში შეყვანა უარესია, ვიდრე მისი არარსებობა.
 */
export function getServiceCount(): Promise<number> {
  return cached("services:count", FACET_SECONDS, async () => {
    const snap = await adminDb
      .collection(COLLECTIONS.services)
      .where("status", "==", "approved")
      .count()
      .get();
    return snap.data().count;
  });
}
