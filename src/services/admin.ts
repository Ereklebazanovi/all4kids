import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type {
  ModerationStatus,
  Product,
  Vendor,
  VendorStatus,
} from "@/types";

/**
 * ვენდორები, pending-ები პირველ ადგილას.
 *
 * ბაზა ახლებით ჭრის, სტატუსით დალაგება კი კოდში ხდება უკვე ამ ფანჯარაზე.
 * რატომ ასე და არა პირიქით: სტატუსზე დალაგება ბაზაში ცალკე ინდექსს
 * მოითხოვდა, ხოლო ახალი განაცხადი ისედაც ახალია, ანუ „უახლესი ორასი"
 * სწორედ ის ფანჯარაა, სადაც მოსაგვარებელი ვენდორები სხედან.
 */
export async function getAllVendors(): Promise<Vendor[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.vendors),
      orderBy("createdAt", "desc"),
      limit(PANEL_LIMIT)
    )
  );
  const order: Record<VendorStatus, number> = {
    pending: 0,
    approved: 1,
    suspended: 2,
    rejected: 3,
  };
  return snap.docs
    .map((d) => ({ ...d.data(), id: d.id }) as Vendor)
    .sort((a, b) => order[a.status] - order[b.status] || b.createdAt - a.createdAt);
}

/* --- ვენდორის სტატუსი და მისი პროდუქტების ხილვადობა ---

   ეს ორი ერთად უნდა მოძრაობდეს. ადრე შეჩერება მხოლოდ ვენდორის დოკუმენტს
   ეხებოდა: პროდუქტები `approved` რჩებოდა, კატალოგში ჩანდა და კალათაშიც
   ემატებოდა. მყიდველი მშვიდად ავსებდა კალათას და მხოლოდ ბოლო ღილაკზე იღებდა
   „ერთ-ერთი გამყიდველი დროებით მიუწვდომელია", ისე რომ ვერ ხვდებოდა, რომელი.

   Firestore-ის ჩაწერის ჭერი 500-ია, ამიტომ პარტიები ინაწილება. */
const BATCH_LIMIT = 450;

/** პროდუქტების სტატუსის ჯგუფური შეცვლა, ჭერზე გაყოფით */
async function moveProducts(
  vendorId: string,
  from: ModerationStatus,
  to: ModerationStatus
): Promise<number> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.products),
      where("vendorId", "==", vendorId),
      where("status", "==", from)
    )
  );
  if (snap.empty) return 0;

  const now = Date.now();
  for (let i = 0; i < snap.docs.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const d of snap.docs.slice(i, i + BATCH_LIMIT)) {
      batch.update(d.ref, { status: to, updatedAt: now });
    }
    await batch.commit();
  }
  return snap.size;
}

/**
 * დამტკიცება ან აღდგენა.
 *
 * ვენდორის სტატუსი და მფლობელის როლი ატომურად იცვლება, რომ შუალედური
 * მდგომარეობა არ დარჩეს. შეჩერების შემდეგ აღდგენისას ისიც ბრუნდება, რაც
 * ავტომატურად დაიმალა: მხოლოდ `suspended` პროდუქტები, ანუ ზუსტად ის, რაც
 * შეჩერებამდე გამოქვეყნებული იყო. მოდერაციაზე მდგარი ან უარყოფილი არ ირევა.
 */
export async function approveVendor(vendorId: string, ownerUid: string): Promise<void> {
  const now = Date.now();
  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.vendors, vendorId), {
    status: "approved",
    updatedAt: now,
  });
  batch.update(doc(db, COLLECTIONS.users, ownerUid), {
    role: "vendor",
    updatedAt: now,
  });
  await batch.commit();

  await moveProducts(vendorId, "suspended", "approved");
}

/**
 * შეჩერება ან უარყოფა.
 *
 * გამოქვეყნებული პროდუქტები კატალოგიდან ქრება. `suspended` ცალკე
 * მნიშვნელობაა და არა `rejected`: პროდუქტს არაფერი სჭირს და აღდგენისას
 * ზუსტად ის უნდა დაბრუნდეს, რაც დაიმალა.
 *
 * აბრუნებს იმას, რამდენი პროდუქტი დაიმალა, რომ ადმინმა შედეგი დაინახოს.
 */
export async function setVendorStatus(
  vendorId: string,
  status: Exclude<VendorStatus, "approved">
): Promise<number> {
  await updateDoc(doc(db, COLLECTIONS.vendors, vendorId), {
    status,
    updatedAt: Date.now(),
  });
  return moveProducts(vendorId, "approved", "suspended");
}

/** მოდერაციის რიგი */
export async function getPendingProducts(): Promise<Product[]> {
  /* რიგი ძველიდან ლაგდება და ეს არჩევანი აქ პრინციპულია. ჭერს რომ
     ახლებიდან დაედო, სწორედ ის პროდუქტები დაიმალებოდა, რომლებიც ყველაზე
     დიდხანს ელოდებიან, ანუ ვენდორი, რომელსაც უკვე დაავიწყდა, რომ რაღაც
     დადო, სამუდამოდ რიგში დარჩებოდა. რიგი ისე უნდა იჭრებოდეს, რომ
     დაუმუშავებელი ბოლოში დარჩეს და არა თავში.

     ინდექსი (`status`, `createdAt ASC`) ამისთვის ცალკე გამოქვეყნდა:
     კატალოგის არსებული ინდექსი `createdAt DESC`-ია და ამ მოთხოვნას
     არ ემსახურება. */
  const q = query(
    collection(db, COLLECTIONS.products),
    where("status", "==", "pending"),
    orderBy("createdAt", "asc"),
    limit(PANEL_LIMIT)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Product);
}

/**
 * პროდუქტის დამტკიცება.
 *
 * იღებს მთელ პროდუქტს და არა id-ს, რადგან დამტკიცებისას ბრენდიც უნდა
 * ჩაიწეროს ფილტრის სიაში. ადმინის ეკრანს ეს ობიექტი ისედაც ხელთ აქვს, ანუ
 * ცალკე წაკითხვა არ სჭირდება.
 *
 * რიგი მნიშვნელოვანია: ჯერ სტატუსი, მერე ბრენდი. თუ მეორე ჩავარდა,
 * პროდუქტი მაინც დამტკიცებულია (ესაა მთავარი შედეგი), ბრენდი კი მომდევნო
 * დამტკიცებაზე ან სკრიპტით დაბრუნდება. საპირისპირო რიგი პროდუქტს
 * მოდერაციაში დატოვებდა უცნობი მიზეზით.
 */
async function moderate(
  productId: string,
  action: "approve" | "reject",
  reason?: string
): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/products/moderate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ productId, action, reason }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "ოპერაცია ვერ შესრულდა");
  }
}

export async function approveProduct(product: Product): Promise<void> {
  await moderate(product.id, "approve");
}

export async function rejectProduct(productId: string, reason: string): Promise<void> {
  await moderate(productId, "reject", reason);
}

/**
 * ინდივიდუალური პირობები ერთი ვენდორისთვის.
 *
 * `null` ნიშნავს „პლატფორმის ნაგულისხმევი" და არა ნულს. ეს განსხვავება
 * მნიშვნელოვანია: ნულოვანი საკომისიო რეალური შეთანხმებაა (მაგალითად
 * საპრომოციო პერიოდი), ნაგულისხმევი კი იმას ნიშნავს, რომ ვენდორი
 * `/admin/settings`-ის ცვლილებას ავტომატურად მიჰყვება.
 *
 * უკვე გაფორმებულ შეკვეთებს ეს არ ეხება: იქ პირობები ჩაწერის მომენტში
 * დაფიქსირდა და უკან აღარ იცვლება.
 */
export async function setVendorTerms(
  vendorId: string,
  terms: { commissionPercent: number | null; deliveryFee: number | null }
): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.vendors, vendorId), {
    ...terms,
    updatedAt: Date.now(),
  });
}

export async function getVendor(vendorId: string): Promise<Vendor | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.vendors, vendorId));
  return snap.exists() ? ({ ...snap.data(), id: snap.id } as Vendor) : null;
}
