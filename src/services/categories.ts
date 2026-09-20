import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { makeSlug } from "@/lib/slug";
import type { Category, CategoryRequest } from "@/types";

/** ყველა კატეგორია ორივე დონიდან */
export async function getAllCategories(): Promise<Category[]> {
  const snap = await getDocs(collection(db, COLLECTIONS.categories));
  return snap.docs.map((d) => ({ ...(d.data() as Omit<Category, "id">), id: d.id }));
}

/**
 * ორივე დონის კატეგორიები მითითებული ტიპისთვის.
 *
 * `kind` სწორედ ის ზღვარია, რომელიც პროდუქტების და სერვისების ხეებს ერთმანეთში
 * არ ურევს: ვენდორის ორივე ფორმა აქედან იღებს სიას და თითოეული მხოლოდ თავისას
 * ხედავს.
 */
export async function getCategories(
  kind: "product" | "service"
): Promise<Category[]> {
  const q = query(
    collection(db, COLLECTIONS.categories),
    where("kind", "==", kind)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ ...d.data(), id: d.id }) as Category)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export interface CategoryInput {
  name: string;
  parentId: string | null;
  kind: "product" | "service";
  description?: string;
}

export async function createCategory(input: CategoryInput): Promise<string> {
  // ახალი ბოლოში ჩადგება, თანმიმდევრობა ადმინს ხელით შეუძლია შეცვალოს
  const siblings = await getDocs(
    query(
      collection(db, COLLECTIONS.categories),
      where("parentId", "==", input.parentId)
    )
  );

  const ref = await addDoc(collection(db, COLLECTIONS.categories), {
    name: input.name,
    slug: makeSlug(input.name),
    parentId: input.parentId,
    kind: input.kind,
    sortOrder: siblings.size,
    ...(input.description ? { description: input.description } : {}),
  });
  return ref.id;
}

export async function renameCategory(
  categoryId: string,
  name: string
): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.categories, categoryId), { name });
}

/**
 * განყოფილების გარეკანი.
 *
 * სერვერზე გადის და არა პირდაპირ Firestore-ში, თუმცა წესები ადმინს
 * ჩაწერას უშვებდა: მთავარი გვერდი ქეშირებულია და ჩაწერას
 * `refreshCatalog()` უნდა მოჰყვეს, რომელიც მხოლოდ სერვერზე მუშაობს.
 * ამის გარეშე ადმინი ფოტოს ატვირთავდა და გვერდზე ძველს დაინახავდა.
 *
 * ცარიელი მნიშვნელობა ველს შლის, ანუ გარეკანი ისევ ბოლოს დამატებული
 * პროდუქტის ფოტოზე გადადის (იხ. `getCategoryCovers`).
 */
export async function setCategoryImage(
  categoryId: string,
  imageUrl: string
): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/categories/cover", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ categoryId, imageUrl }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "გარეკანი ვერ შეინახა");
  }
}

export async function deleteCategory(categoryId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.categories, categoryId));
}

/** რამდენი პროდუქტი ეყრდნობა ამ კატეგორიას, წაშლამდე შესამოწმებლად */
export async function countProductsInCategories(
  categoryIds: string[]
): Promise<number> {
  const snap = await getDocs(collection(db, COLLECTIONS.products));
  return snap.docs.filter((d) =>
    categoryIds.includes((d.data() as { categoryId: string }).categoryId)
  ).length;
}

/* ---------- კატეგორიის მოთხოვნები ---------- */

export async function requestCategory(input: {
  vendorId: string;
  vendorName: string;
  /** რომელი ხისთვის: მშობლის გარეშე ადმინი ამას სხვაგვარად ვერ გაიგებს */
  kind: "product" | "service";
  suggestedName: string;
  parentCategoryId: string | null;
  note?: string;
}): Promise<void> {
  await addDoc(collection(db, COLLECTIONS.categoryRequests), {
    ...input,
    status: "pending",
    createdAt: Date.now(),
  });
}

export async function getCategoryRequests(): Promise<CategoryRequest[]> {
  const snap = await getDocs(collection(db, COLLECTIONS.categoryRequests));
  return snap.docs
    .map((d) => ({ ...(d.data() as Omit<CategoryRequest, "id">), id: d.id }))
    .sort((a, b) => {
      const order = { pending: 0, approved: 1, rejected: 2 } as const;
      return order[a.status] - order[b.status] || b.createdAt - a.createdAt;
    });
}

export async function getVendorCategoryRequests(
  vendorId: string
): Promise<CategoryRequest[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.categoryRequests),
      where("vendorId", "==", vendorId)
    )
  );
  return snap.docs
    .map((d) => ({ ...(d.data() as Omit<CategoryRequest, "id">), id: d.id }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * მოთხოვნის დახურვა.
 *
 * სერვერზე გადავიდა, რომ ვენდორმა პასუხი გაიგოს: სტატუსის ჩუმად შეცვლა
 * ნიშნავდა, რომ ის ან ყოველდღე ამოწმებდა, ან ივიწყებდა და ნივთს არ დებდა.
 */
export async function setCategoryRequestStatus(
  requestId: string,
  status: "approved" | "rejected"
): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/categories/requests", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ requestId, status }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "ოპერაცია ვერ შესრულდა");
  }
}
