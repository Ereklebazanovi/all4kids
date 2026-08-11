import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { makeSlug } from "@/lib/slug";
import { buildSearchTokens } from "@/lib/search-tokens.mjs";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type { AgeGroup, Category, Service } from "@/types";

/* ==========================================================================
   სერვისები.

   პროდუქტის სარკეა, სამი განსხვავებით, და სამივე იმიტომ, რომ სერვისს ონლაინ
   არავინ ყიდულობს: ფასი ტექსტია და არა რიცხვი (თანხა ადგილზე იხდება), მარაგი
   არ არსებობს, ხოლო ქალაქი სავალდებულოა, რადგან სერვისი ლოკალურია და
   ბათუმელ მშობელს თბილისის დარბაზი არ სჭირდება.
   ========================================================================== */

/** ფორმიდან მიღებული ველები */
export interface ServiceInput {
  name: string;
  description: string;
  /** საორიენტაციო ფასი თავისუფალი ტექსტით: „50₾ საათი", „30-დან 80₾-მდე" */
  priceInfo: string;
  images: string[];
  categoryId: string;
  cities: string[];
  ageGroups: AgeGroup[];
  tags?: string[];
}

/**
 * Firestore undefined-ს არ იღებს, ამიტომ არჩევითი ველები ყოველთვის ივსება.
 *
 * აქვე ითვლება ფილტრაციის დუბლირებული ველები, ზუსტად იმავე მიზეზით, რაც
 * `products.ts`-ში წერია: სხვა გზით ჩაწერილი სერვისი კატალოგში უბრალოდ არ
 * გამოჩნდება და ეს შეცდომა მდუმარეა.
 */
async function normalize(input: ServiceInput) {
  const categorySnap = await getDoc(
    doc(db, COLLECTIONS.categories, input.categoryId)
  );
  const category = categorySnap.exists()
    ? (categorySnap.data() as Category)
    : null;

  const tags = input.tags ?? [];

  return {
    ...input,
    tags,
    parentCategoryId: category?.parentId ?? null,
    /* კატეგორიის სახელიც შედის, რომ „ფოტოსესია" განყოფილების სერვისები
       მაშინაც მოიძებნოს, როცა ეს სიტყვა თვით სახელში არ წერია. ბრენდი
       სერვისს არ აქვს, ამიტომ ველი ცარიელი მიდის. */
    searchTokens: buildSearchTokens({
      name: input.name,
      tags,
      categoryName: category?.name,
    }),
  };
}

export async function createService(
  vendorId: string,
  input: ServiceInput
): Promise<string> {
  const now = Date.now();
  const ref = await addDoc(collection(db, COLLECTIONS.services), {
    ...(await normalize(input)),
    vendorId,
    slug: makeSlug(input.name),
    status: "pending",
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

/**
 * ის ველები, რომელთა შეცვლაც დამტკიცებულ სერვისს მოდერაციაზე აბრუნებს.
 *
 * იგივე წესია, რაც პროდუქტზე: სახელი, აღწერა და ფოტოები არის ზუსტად ის, რასაც
 * ადმინი ამოწმებდა. ფასის ტექსტი განზრახ არ ითვლება, თორემ სეზონური ფასის
 * შესწორება ვენდორს ერთ კვირით საიტიდან მოხსნიდა.
 */
function contentChanged(before: Service, after: ServiceInput): boolean {
  return (
    before.name !== after.name ||
    before.description !== after.description ||
    before.images.length !== after.images.length ||
    before.images.some((image, index) => image !== after.images[index])
  );
}

/**
 * სერვისის შენახვა.
 *
 * აბრუნებს `true`-ს, თუ ცვლილებამ სერვისი ხელახლა მოდერაციაზე გაუშვა.
 * იმავე წესს `firestore.rules` დამოუკიდებლად ამოწმებს: ეს ფუნქცია
 * მოხერხებულობაა, წესები კი რეალური ბარიერი.
 */
export async function updateService(
  serviceId: string,
  input: ServiceInput
): Promise<boolean> {
  const ref = doc(db, COLLECTIONS.services, serviceId);
  const snap = await getDoc(ref);
  const before = snap.exists() ? (snap.data() as Service) : null;

  const backToModeration =
    before?.status === "approved" && contentChanged(before, input);

  await updateDoc(ref, {
    ...(await normalize(input)),
    ...(backToModeration
      ? // ძველი უარყოფის მიზეზი ახალ განხილვას არ უნდა ერეოდეს
        { status: "pending", rejectionReason: deleteField() }
      : {}),
    updatedAt: Date.now(),
  });

  return backToModeration;
}

export async function deleteService(serviceId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.services, serviceId));
}

export async function getService(serviceId: string): Promise<Service | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.services, serviceId));
  return snap.exists() ? ({ id: snap.id, ...snap.data() } as Service) : null;
}

/**
 * ვენდორის სერვისები, ახლებით.
 *
 * დალაგებაც და ჭერიც ბაზის მხარესაა, პროდუქტების სიის ანალოგიით. ინდექსი
 * (`vendorId`, `createdAt`) სერვისებზეც ცალკე უნდა არსებობდეს.
 */
export async function getVendorServices(vendorId: string): Promise<Service[]> {
  const q = query(
    collection(db, COLLECTIONS.services),
    where("vendorId", "==", vendorId),
    orderBy("createdAt", "desc"),
    limit(PANEL_LIMIT)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Service);
}
