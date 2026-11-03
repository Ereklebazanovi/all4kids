import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type { ListingContent, ServiceInput, ServiceUpdateResult } from "@/lib/listing-input";
import type { Service } from "@/types";

export type { ServiceInput };

/* ==========================================================================
   სერვისები.

   პროდუქტის სარკეა, სამი განსხვავებით, და სამივე იმიტომ, რომ სერვისს ონლაინ
   არავინ ყიდულობს: ფასი ტექსტია და არა რიცხვი (თანხა ადგილზე იხდება), მარაგი
   არ არსებობს, ხოლო ქალაქი სავალდებულოა, რადგან სერვისი ლოკალურია და
   ბათუმელ მშობელს თბილისის დარბაზი არ სჭირდება.

   შენახვა აქ არ არის: მას სერვერი აკეთებს (`/api/vendor/services`), ზუსტად
   იმავე მიზეზით, რაც `products.ts`-ში წერია.
   ========================================================================== */

async function save(path: string, input: ServiceInput) {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "სერვისის შენახვა ვერ მოხერხდა");
  }
  return data as { id?: string; backToModeration?: boolean; changesPending?: boolean };
}

/** ახალი სერვისი. მაღაზია ტოკენიდან იკითხება, ამიტომ `vendorId` არ მიდის. */
export async function createService(input: ServiceInput): Promise<string> {
  const data = await save("/api/vendor/services", input);
  return data.id ?? "";
}

/**
 * სერვისის შენახვა.
 *
 * აბრუნებს, დადგა თუ არა უარყოფილი სერვისი ხელახლა რიგში და ელოდება თუ არა
 * შიგთავსის ცვლილება შემოწმებას.
 */
export async function updateService(
  serviceId: string,
  input: ServiceInput
): Promise<ServiceUpdateResult> {
  const data = await save(`/api/vendor/services/${serviceId}`, input);
  return { backToModeration: data.backToModeration === true, changesPending: data.changesPending === true };
}

/**
 * შემოწმების მომლოდინე ცვლილება, ან `null`.
 *
 * რედაქტირების ფორმა ამით იხსნება და არა საიტის ვერსიით, თორემ ფასის
 * შესწორება მომლოდინე ცვლილებას ჩუმად წაშლიდა. ცვლილებების კოლექცია
 * ბრაუზერისთვის დახურულია, ამიტომ წაკითხვა სერვერის გავლითაა.
 */
export async function getServiceChanges(id: string): Promise<ListingContent | null> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(`/api/vendor/services/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "ცვლილება ვერ ჩაიტვირთა. განაახლეთ გვერდი.");
  return (data.changes as ListingContent | null) ?? null;
}

export async function deleteService(serviceId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.services, serviceId));
}

export async function getService(serviceId: string): Promise<Service | null> {
  const snap = await getDocFromServer(doc(db, COLLECTIONS.services, serviceId));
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
  const snap = await getDocsFromServer(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Service);
}
