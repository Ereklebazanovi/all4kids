import {
  collection,
  count,
  doc,
  documentId,
  getAggregateFromServer,
  getCountFromServer,
  getDocFromServer,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  sum,
  where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type { ListingCounts } from "@/lib/listing-count";
import type { VendorOverview } from "@/lib/server/vendor-overview";
import type { AdminGrantInput } from "@/lib/admin-input";
import type {
  Product,
  Service,
  User,
  Vendor,
  VendorStatus,
} from "@/types";

export interface OrderStats {
  /** ყველა შეკვეთა, გადაუხდელის ჩათვლით */
  total: number;
  /** გადახდილი შეკვეთები, ნაწილობრივ დაბრუნებულის ჩათვლით */
  paid: number;
  /** ბრუნვა: გადახდილს გამოკლებული დაბრუნებული */
  revenue: number;
}

/**
 * შეკვეთების ჯამები ადმინის ორივე გვერდისთვის. ერთადერთი ადგილი, სადაც
 * ბრუნვა ითვლება.
 *
 * ადრე ორი გვერდი ორი ფორმულით ითვლიდა, და მთავარი გვერდი მთელ `orders`
 * კოლექციას კითხულობდა ყოველ გახსნაზე. ახლა სამივე რიცხვი აგრეგაციაა:
 * ათას შეკვეთამდე თითო წაკითხვა.
 *
 * დაბრუნებულის ჯამი ცალკე მოთხოვნაა და არა იმავეში: Firestore-ის ინდექსში
 * მხოლოდ ის დოკუმენტი ხვდება, რომელსაც ყველა ველი აქვს, ანუ ერთად დათვლისას
 * `refundedAmount`-ის გარეშე შეკვეთები `totalAmount`-ის ჯამიდანაც გავარდებოდა.
 * მთლიანად დაბრუნებული შეკვეთა `refunded` სტატუსშია და აქ საერთოდ არ ითვლება.
 */
export async function getOrderStats(): Promise<OrderStats> {
  const orders = collection(db, COLLECTIONS.orders);
  const paidOrders = query(orders, where("paymentStatus", "==", "paid"));
  const [totalSnap, paidSnap, refundSnap] = await Promise.all([
    getCountFromServer(orders),
    getAggregateFromServer(paidOrders, { paid: count(), gross: sum("totalAmount") }),
    getAggregateFromServer(paidOrders, { refunded: sum("refundedAmount") }),
  ]);
  const gross = paidSnap.data().gross ?? 0;
  const refunded = refundSnap.data().refunded ?? 0;
  return {
    total: totalSnap.data().count,
    paid: paidSnap.data().paid,
    revenue: Math.round((gross - refunded) * 100) / 100,
  };
}

/**
 * ვენდორები, pending-ები პირველ ადგილას.
 *
 * ბაზა ახლებით ჭრის, სტატუსით დალაგება კი კოდში ხდება უკვე ამ ფანჯარაზე.
 * რატომ ასე და არა პირიქით: სტატუსზე დალაგება ბაზაში ცალკე ინდექსს
 * მოითხოვდა, ხოლო ახალი განაცხადი ისედაც ახალია, ანუ „უახლესი ორასი"
 * სწორედ ის ფანჯარაა, სადაც მოსაგვარებელი ვენდორები სხედან.
 */
export async function getAllVendors(): Promise<Vendor[]> {
  const snap = await getDocsFromServer(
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

/**
 * ვენდორების მფლობელების ელფოსტები, `uid` → `email`.
 *
 * ცალკე წაკითხვა და არა ველი `vendors/{id}`-ზე. დენორმალიზაცია აქ
 * უფრო იაფი იქნებოდა, მაგრამ არასწორი: ამ სვეტის აზრი ისაა, რომ ადმინმა
 * დამტკიცებამდე **ის** მისამართი დაინახოს, რომელზეც წერილი ნამდვილად
 * წავა. `notify()` მას გაგზავნის წამს `users/{uid}`-იდან კითხულობს, ანუ
 * ვენდორის დოკუმენტზე გაყინული ასლი დროთა განმავლობაში სხვას აჩვენებდა,
 * ვიდრე სისტემა იყენებს. სვეტი, რომელიც ამ კითხვაზე არასწორ პასუხს
 * გასცემს, იმაზე უარესია, ვიდრე მისი არარსებობა.
 *
 * `documentId() in` ერთ მოთხოვნაში ოცდაათ id-ს იღებს, ამიტომ სია
 * ნაწილდება. გვერდი ადმინისაა და იშვიათად იხსნება, ანუ ეს ხარჯი
 * შემოსაზღვრულია `PANEL_LIMIT`-ით.
 */
export async function getVendorEmails(uids: string[]): Promise<Map<string, string>> {
  const emails = new Map<string, string>();
  const unique = [...new Set(uids)].filter(Boolean);

  for (let from = 0; from < unique.length; from += 30) {
    const chunk = unique.slice(from, from + 30);
    const snap = await getDocsFromServer(
      query(collection(db, COLLECTIONS.users), where(documentId(), "in", chunk))
    );
    for (const d of snap.docs) {
      const email = (d.data() as { email?: string }).email?.trim();
      if (email) emails.set(d.id, email);
    }
  }
  return emails;
}

/* --- ვენდორის სტატუსი და მისი პროდუქტების ხილვადობა ---

   ეს ორი ერთად უნდა მოძრაობდეს. ადრე შეჩერება მხოლოდ ვენდორის დოკუმენტს
   ეხებოდა: პროდუქტები `approved` რჩებოდა, კატალოგში ჩანდა და კალათაშიც
   ემატებოდა. მყიდველი მშვიდად ავსებდა კალათას და მხოლოდ ბოლო ღილაკზე იღებდა
   „ერთ-ერთი გამყიდველი დროებით მიუწვდომელია", ისე რომ ვერ ხვდებოდა, რომელი.

   ორივე ახლა სერვერზეა (`src/lib/server/vendors.ts`): დამტკიცება ვენდორს
   შეტყობინებას უტოვებს, ეს კი კლიენტიდან შეუძლებელია. */
async function callVendorStatus(
  vendorId: string,
  status: VendorStatus,
  reason?: string
): Promise<ListingCounts> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/vendors/status", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ vendorId, status, reason }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "ოპერაცია ვერ შესრულდა");
  return data.affected ?? { products: 0, services: 0 };
}

/**
 * დამტკიცება ან აღდგენა.
 *
 * ვენდორის სტატუსი და მფლობელის როლი ატომურად იცვლება, რომ შუალედური
 * მდგომარეობა არ დარჩეს. შეჩერების შემდეგ აღდგენისას ისიც ბრუნდება, რაც
 * ავტომატურად დაიმალა: მხოლოდ `suspended` პროდუქტები, ანუ ზუსტად ის, რაც
 * შეჩერებამდე გამოქვეყნებული იყო. მოდერაციაზე მდგარი ან უარყოფილი არ ირევა.
 */
export async function approveVendor(vendorId: string): Promise<void> {
  await callVendorStatus(vendorId, "approved");
}

/**
 * შეჩერება ან უარყოფა.
 *
 * გამოქვეყნებული პროდუქტები და სერვისები საიტიდან ქრება. `suspended` ცალკე
 * მნიშვნელობაა და არა `rejected`: მათ არაფერი სჭირს და აღდგენისას ზუსტად ის
 * უნდა დაბრუნდეს, რაც დაიმალა.
 *
 * აბრუნებს იმას, რამდენი და რა დაიმალა, რომ ადმინმა შედეგი დაინახოს.
 */
export async function setVendorStatus(
  vendorId: string,
  status: Exclude<VendorStatus, "approved">,
  reason?: string
): Promise<ListingCounts> {
  return callVendorStatus(vendorId, status, reason);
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
  const snap = await getDocsFromServer(q);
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
): Promise<boolean> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/products/moderate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ productId, action, reason }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "ოპერაცია ვერ შესრულდა");
  }
  return data.status === "suspended";
}

/**
 * აბრუნებს `true`-ს, თუ მაღაზია შეჩერებულია: ნივთი დადასტურდა, მაგრამ
 * საიტზე მხოლოდ მაღაზიის აღდგენის შემდეგ გამოჩნდება.
 */
export async function approveProduct(product: Product): Promise<boolean> {
  return moderate(product.id, "approve");
}

export async function rejectProduct(productId: string, reason: string): Promise<void> {
  await moderate(productId, "reject", reason);
}

/** მოდერაციაზე მდგარი სერვისები, ძველიდან. რიგის წესი პროდუქტების იგივეა. */
export async function getPendingServices(): Promise<Service[]> {
  const q = query(
    collection(db, COLLECTIONS.services),
    where("status", "==", "pending"),
    orderBy("createdAt", "asc"),
    limit(PANEL_LIMIT)
  );
  const snap = await getDocsFromServer(q);
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Service);
}

async function moderateServiceCall(
  serviceId: string,
  action: "approve" | "reject",
  reason?: string
): Promise<boolean> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/services/moderate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ serviceId, action, reason }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "ოპერაცია ვერ შესრულდა");
  }
  return data.status === "suspended";
}

/** `true`: მაღაზია შეჩერებულია, სერვისი აღდგენის შემდეგ გამოჩნდება */
export async function approveService(serviceId: string): Promise<boolean> {
  return moderateServiceCall(serviceId, "approve");
}

export async function rejectService(
  serviceId: string,
  reason: string
): Promise<void> {
  await moderateServiceCall(serviceId, "reject", reason);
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
  terms: {
    commissionPercent: number | null;
    /** მხოლოდ მაშინ, როცა ადმინმა მიტანა შეცვალა */
    delivery?: { tbilisi: number | null; regions: number | null };
  }
): Promise<Pick<Vendor, "commissionPercent" | "delivery" | "deliveryFee">> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/vendors/terms", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ vendorId, ...terms }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.terms) {
    throw new Error(data.error ?? "პირობები ვერ შეინახა");
  }
  return data.terms;
}

/**
 * ადმინისტრატორების სია.
 *
 * `orderBy` განზრახ არ არის: ის კომპოზიციურ ინდექსს მოითხოვდა სიისთვის,
 * რომელშიც რამდენიმე ადამიანია. დალაგება კოდში ხდება.
 */
export async function getAdmins(): Promise<User[]> {
  const snap = await getDocsFromServer(
    query(
      collection(db, COLLECTIONS.users),
      where("role", "==", "superadmin" satisfies User["role"]),
      limit(50)
    )
  );
  return snap.docs
    .map((d) => ({ ...d.data(), uid: d.id }) as User)
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** აბრუნებს, შეიქმნა თუ არა ახალი ანგარიში (თუ არა, როლი არსებულს მიენიჭა) */
export async function addAdmin(input: AdminGrantInput): Promise<{ created: boolean }> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/admins", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(input),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "ოპერაცია ვერ შესრულდა");
  return { created: Boolean(data.created) };
}

export async function removeAdmin(uid: string): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/admins", {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ uid }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "ოპერაცია ვერ შესრულდა");
  }
}

/**
 * ერთი მაღაზიის სრული სურათი ადმინის მაღაზიის გვერდისთვის: ჩანაწერი,
 * ფული, ნივთები სტატუსებით, ბოლო შეკვეთები და გადარიცხვები. სერვერიდან,
 * რომ ფულის ციფრი გადარიცხვების სიის იმავე ფუნქციით დაითვალოს.
 */
export async function getVendorOverview(vendorId: string): Promise<VendorOverview> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(`/api/admin/vendors/${vendorId}/overview`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "მაღაზიის მონაცემები ვერ ჩაიტვირთა. სცადეთ ხელახლა.");
  }
  return data as VendorOverview;
}

export async function getVendor(vendorId: string): Promise<Vendor | null> {
  const snap = await getDocFromServer(doc(db, COLLECTIONS.vendors, vendorId));
  return snap.exists() ? ({ ...snap.data(), id: snap.id } as Vendor) : null;
}
