/**
 * End-to-end შემოწმება შეკვეთის ნაკადზე.
 *
 * ეს დროებითი სკრიპტია: ის ამოწმებს იმ ხუთ ხარვეზს, რომელიც `AUDIT.md`-ში
 * კრიტიკულად იყო მონიშნული, და ბოლოს ყველა სატესტო მონაცემს შლის.
 *
 * რას ამოწმებს:
 *   1. `inStock` მარაგთან ერთად მოძრაობს (გაყიდვისას და დაბრუნებისას)
 *   2. ვადაგასული შეკვეთა მარაგს აბრუნებს
 *   3. გაუქმება ბალანსსაც და მარაგსაც აბრუნებს
 *   4. წაშლილი პროდუქტი შეკვეთას ჩიხში აღარ აგდებს
 *   5. ერთი პროდუქტი მოთხოვნაში ორჯერ მარაგს მინუსში ვერ აგდებს
 *   6. მიტანა ვენდორის ტარიფით ითვლება, ნაჩვენები ჩამოჭრილს ემთხვევა
 *   7. შეჩერებული ვენდორის პროდუქტები კატალოგიდან ქრება
 *   8. გადარიცხვა: მომწიფება, სია, ანგარიშის შემოწმება, გატარება, გამეორება
 *   9. დაბრუნება უკვე გატარებულ შეკვეთაზე: დავალიანება და მისი ჩამოჭრა
 *  10. ეტაპების რიგი: ვენდორი „ახლიდან" პირდაპირ „მიწოდებულზე" ვერ ხტება
 *  11. მყიდველის დაბრუნება: ვადა ორივე კიდეზე, მოთხოვნა, რიგი, გატარება
 *  12. შეტყობინებები: ვის რა მიდის, მრიცხველი, და რომ ფულს არ აფერხებს
 *
 * გაშვება (dev სერვერი უნდა მუშაობდეს):
 *   npm run dev
 *   node --env-file=.env.local e2e-orders.mjs
 *
 * მხოლოდ ნარჩენების წასაშლელად, სერვერის გარეშე:
 *   node --env-file=.env.local e2e-orders.mjs clean
 *
 * აქ ჩაწერილი მონაცემები ნამდვილ ბაზაშია, ამიტომ ყველა დოკუმენტს
 * `[e2e]` პრეფიქსი აქვს და `sweep` მათ ყოველთვის შლის: ჯერ გაშვების
 * დასაწყისში, შემდეგ ბოლოს.
 */

import { createHash } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
/* წესი ერთია და მისი ასლი აქ არ იწერება: იმავე ფაილს კითხულობს აპლიკაცია,
   `delivery-check.mjs` და შეკვეთის შექმნაც. ტიპებს Node თავად აცლის. */
import { PLATFORM_DELIVERY_DAYS } from "./src/lib/delivery.ts";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const TAG = "[e2e]";

/**
 * სატესტო ბრენდი.
 *
 * ცალკე მუდმივია, რადგან ის ერთადერთი კვალია, რომელიც ნამდვილ
 * `settings/catalogFacets` დოკუმენტში რჩება: დამტკიცება ბრენდს ფილტრის
 * სიაში წერს. სასუფთავებელი მას `arrayRemove`-ით შლის.
 */
const BRAND_TAG = "[e2e] ბრენდი";

if (!API_KEY) {
  console.error("NEXT_PUBLIC_FIREBASE_API_KEY აკლია. გაუშვი --env-file=.env.local");
  process.exit(1);
}

if (getApps().length === 0) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}

const db = getFirestore();
const auth = getAuth();

/* 1x1 PNG: ერთადერთი ნამდვილი ატვირთვა Cloudinary-ზე, რომელსაც ტესტი
   მაშინვე შლის (სცენარი 23) */
const TINY_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/* ---------- პატარა სატესტო ჩარჩო ---------- */

let passed = 0;
let failed = 0;

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    passed += 1;
    console.log(`  ✓ ${label}`);
  } else {
    failed += 1;
    console.log(`  ✗ ${label}`);
    console.log(`      მოველოდი: ${JSON.stringify(expected)}`);
    console.log(`      მივიღე:   ${JSON.stringify(actual)}`);
  }
}

/* ---------- დამხმარეები ---------- */

/** ID ტოკენი uid-ისთვის: custom token, შემდეგ გაცვლა REST-ით */
async function idTokenFor(uid) {
  const customToken = await auth.createCustomToken(uid);
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    }
  );
  const data = await response.json();
  if (!data.idToken) throw new Error(`ტოკენი ვერ მივიღე: ${JSON.stringify(data)}`);
  return data.idToken;
}

async function api(path, { token, method = "GET", body } = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

/** დამატებითი ვენდორი საკუთარი ტარიფებით */
/* `deliveryFee` ნაგულისხმევად შევსებულია და არა `null`.
   მიზეზი წესის ცვლილებაა: მაღაზია, რომელმაც მიტანაზე არაფერი თქვა, აღარსად
   ზიდავს (ადრე პლატფორმის ნაგულისხმევი ტარიფი ეწერებოდა ავტომატურად).
   ანუ ცარიელი ვენდორი ახლა ვერაფერს ყიდის, სატესტო ვენდორს კი გაყიდვა
   სჭირდება. ვისაც კონკრეტული ტარიფი სჭირდება, ისედაც თავად გადასცემს. */
async function makeVendor({
  deliveryFee = 5,
  commissionPercent = null,
  iban = "",
  delivery = null,
} = {}) {
  const stamp = Date.now() + Math.floor(Math.random() * 1000);
  const user = await auth.createUser({
    email: `e2e-vendor-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  await db.collection("users").doc(user.uid).set({
    uid: user.uid,
    email: user.email,
    displayName: `${TAG} ვენდორი`,
    role: "vendor",
    createdAt: stamp,
    updatedAt: stamp,
  });
  await db.collection("vendors").doc(user.uid).set({
    ownerUid: user.uid,
    businessName: `${TAG} მაღაზია ${stamp}`,
    contacts: {},
    status: "approved",
    deliveryFee,
    // ზონები ცალკე ველია: ძველი ერთტარიფიანი ვენდორი `deliveryFee`-ზე რჩება
    ...(delivery ? { delivery } : {}),
    commissionPercent,
    pendingBalance: 0,
    // ანგარიშის გარეშე გადარიცხვა არ ტარდება, ეს ცალკე მოწმდება
    ...(iban ? { payout: { iban, accountHolder: `${TAG} მფლობელი`, updatedAt: stamp } } : {}),
    createdAt: stamp,
    updatedAt: stamp,
  });
  return user.uid;
}

async function makeProduct(
  vendorId,
  { stock, price = 10, status = "approved", brand = "" }
) {
  const now = Date.now();
  const ref = await db.collection("products").add({
    vendorId,
    name: `${TAG} სატესტო ნივთი`,
    slug: `e2e-${now}-${Math.random().toString(36).slice(2, 8)}`,
    description: "სატესტო",
    price,
    salePrice: null,
    images: [],
    categoryId: "e2e",
    parentCategoryId: null,
    stock,
    effectivePrice: price,
    inStock: stock > 0,
    ageGroups: ["3-6"],
    gender: "unisex",
    brand,
    tags: [],
    status,
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

async function readProduct(productId) {
  const snap = await db.collection("products").doc(productId).get();
  return snap.exists ? snap.data() : null;
}

async function readVendorBalance(vendorId) {
  const snap = await db.collection("vendors").doc(vendorId).get();
  return snap.data().pendingBalance;
}

/** ნაგულისხმევად თბილისი. ზონების შემოწმება ცალკე სცენარშია. */
async function checkout(token, items, city = "თბილისი") {
  return api("/api/orders", {
    token,
    method: "POST",
    body: {
      items,
      customerName: `${TAG} მყიდველი`,
      customerPhone: "555000000",
      customerEmail: "e2e@example.com",
      city,
      deliveryAddress: "სატესტო ქუჩა 1",
      // პირობებზე თანხმობის გარეშე სერვერი შეკვეთას აღარ ქმნის
      termsAccepted: true,
    },
  });
}

async function pay(token, orderId, success) {
  return api(`/api/orders/${orderId}/payment-result`, {
    token,
    method: "POST",
    body: { success },
  });
}

/* ადმინი მოთხოვნის გარეშე ვეღარაფერს აუქმებს (AD1), ამიტომ ყველა
   სცენარი, რომელიც გაუქმებას ამოწმებს, ჯერ მაღაზიის მოთხოვნას აგზავნის. */
async function askCancel(orderId, vendorId) {
  return api("/api/vendor/orders/cancel-request", {
    token: await idTokenFor(vendorId),
    method: "POST",
    body: { orderId, vendorId, reason: `${TAG} მოთხოვნა` },
  });
}

/* ---------- გარემოს მომზადება ---------- */

async function setup() {
  const stamp = Date.now();

  const customer = await auth.createUser({
    email: `e2e-customer-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  await db.collection("users").doc(customer.uid).set({
    uid: customer.uid,
    email: customer.email,
    displayName: `${TAG} მყიდველი`,
    role: "customer",
    createdAt: stamp,
    updatedAt: stamp,
  });

  const admin = await auth.createUser({
    email: `e2e-admin-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  await db.collection("users").doc(admin.uid).set({
    uid: admin.uid,
    email: admin.email,
    displayName: `${TAG} ადმინი`,
    role: "superadmin",
    createdAt: stamp,
    updatedAt: stamp,
  });

  const vendorUser = await auth.createUser({
    email: `e2e-vendor-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  await db.collection("users").doc(vendorUser.uid).set({
    uid: vendorUser.uid,
    email: vendorUser.email,
    displayName: `${TAG} ვენდორი`,
    role: "vendor",
    createdAt: stamp,
    updatedAt: stamp,
  });
  await db.collection("vendors").doc(vendorUser.uid).set({
    ownerUid: vendorUser.uid,
    businessName: `${TAG} მაღაზია`,
    contacts: {},
    status: "approved",
    deliveryFee: 5,
    commissionPercent: 10,
    pendingBalance: 0,
    createdAt: stamp,
    updatedAt: stamp,
  });

  return {
    customerToken: await idTokenFor(customer.uid),
    adminToken: await idTokenFor(admin.uid),
    vendorId: vendorUser.uid,
    /* uid-ები შეტყობინებებისთვის: ისინი `users/{uid}/notifications`-ში
       იწერება, ანუ ტოკენი აქ არ კმარა. */
    customerUid: customer.uid,
    adminUid: admin.uid,
  };
}

/* ---------- გასუფთავება ----------

   გასუფთავება განზრახ არ ეყრდნობა იმას, რა შეიქმნა ამ გაშვებაზე.

   ადრე სწორედ ასე იყო: სია მეხსიერებაში ივსებოდა და `finally` მას შლიდა.
   ეს იმდენ ხანს მუშაობდა, სანამ სკრიპტი ბოლომდე მიდიოდა. ერთხელ გაშვება
   შუაში შეწყდა და `finally`-მ ვერ მოასწრო: ბაზაში დარჩა სატესტო ვენდორი
   და ორი პროდუქტი სტატუსით `approved`, ანუ ისინი ლაივ კატალოგში იდგნენ,
   ფოტოს გარეშე, 10 ლარად. მეხსიერების სია პროცესთან ერთად ქრება, ბაზაში
   ჩაწერილი კი რჩება.

   ამიტომ ერთადერთი წყარო `[e2e]` პრეფიქსია. ნებისმიერი გაშვების ნარჩენს
   შემდეგი გაშვება თავიდანვე ალაგებს, მაშინაც კი, თუ წინა ჩავარდა. */

/** დოკუმენტები, რომელთა ტექსტური ველი `[e2e]`-ით იწყება */
async function taggedDocs(collectionName, field) {
  // ￿ ზედა ზღვარია: „ყველაფერი, რაც `[e2e]`-ით იწყება"
  const snap = await db
    .collection(collectionName)
    .where(field, ">=", TAG)
    .where(field, "<", `${TAG}￿`)
    .get();
  return snap.docs;
}

async function deleteSubcollection(ref, name) {
  const snap = await ref.collection(name).get();
  for (const doc of snap.docs) await doc.ref.delete();
}

/** ყველა `[e2e]` ჩანაწერის წაშლა, მიუხედავად იმისა, რომელმა გაშვებამ დატოვა */
/**
 * სატესტო შეტყობინებები ნამდვილი ადმინის ფოსტიდან.
 *
 * ეს არ არის ზედმეტი სიფრთხილე: `adminUids()` ნამდვილ superadmin-ებს პოულობს,
 * ანუ ტესტის შექმნილი გაუქმებისა და დაბრუნების მოთხოვნები რეალურ ანგარიშს
 * მიდის. სხვა ნარჩენებისგან განსხვავებით ეს დოკუმენტები ჩვენს სატესტო
 * მომხმარებლებთან არ წევს და მათთან ერთად არ იშლება.
 */
async function sweepAdminNotifications() {
  const admins = await db
    .collection("users")
    .where("role", "==", "superadmin")
    .limit(5)
    .get();

  let removed = 0;
  for (const admin of admins.docs) {
    const notes = await admin.ref
      .collection("notifications")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();

    for (const note of notes.docs) {
      if (!String(note.data().body ?? "").includes(TAG)) continue;
      await note.ref.delete();
      if (note.data().read === false) {
        await admin.ref.update({
          unreadNotifications: FieldValue.increment(-1),
        });
      }
      removed += 1;
    }
  }
  return removed;
}

/**
 * სატესტო ბრენდი ფილტრის სიიდან.
 *
 * `settings/catalogFacets` ნამდვილი დოკუმენტია და სატესტო მონაცემებთან ერთად
 * არ იშლება. დამტკიცების შემოწმება მას ბრენდს უწერს, ანუ გასუფთავების
 * გარეშე ფილტრში „[e2e] ბრენდი" გამოჩნდებოდა და ნულოვან შედეგს დააბრუნებდა.
 */
async function sweepTestBrand() {
  const ref = db.collection("settings").doc("catalogFacets");
  const snap = await ref.get();
  if (!snap.exists) return 0;

  const brands = snap.data()?.brands ?? [];
  if (!brands.includes(BRAND_TAG)) return 0;

  await ref.update({ brands: FieldValue.arrayRemove(BRAND_TAG) });
  return 1;
}

async function sweep(title) {
  const orders = await taggedDocs("orders", "customerName");
  for (const doc of orders) {
    await deleteSubcollection(doc.ref, "subOrders");
    // ბმულის კოდი შეკვეთასთან ერთად: ობოლი კოდი არარსებულ შეკვეთაზე მიდის
    const linkCode = doc.data().linkCode;
    if (linkCode) await db.collection("orderLinks").doc(linkCode).delete();
    // მიმოწერა შეკვეთის გარეთ ინახება, ანუ თავად არ წაიშლება
    const threads = await db.collection("requestThreads").where("orderId", "==", doc.id).get();
    for (const thread of threads.docs) await thread.ref.delete();
    await doc.ref.delete();
  }

  const products = await taggedDocs("products", "name");
  for (const doc of products) await doc.ref.delete();

  const vendors = await taggedDocs("vendors", "businessName");
  for (const doc of vendors) {
    await deleteSubcollection(doc.ref, "payouts");
    await doc.ref.delete();
  }

  const users = await taggedDocs("users", "displayName");
  for (const doc of users) {
    // ქვეკოლექცია მშობელთან ერთად არ იშლება: Firestore-ს ეს არ შეუძლია
    await deleteSubcollection(doc.ref, "notifications");
    await doc.ref.delete();
  }

  /* Authentication-ის ანგარიშები ცალკე ცხოვრობს: `users` დოკუმენტის წაშლა
     მათ არ ეხება. მიტოვებული ანგარიში პაროლით შესვლის უფლებას ინარჩუნებს,
     ამიტომ ისინი ელფოსტის ფორმით იძებნება და ცალკე იშლება. */
  const staleAccounts = [];
  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const account of page.users) {
      const email = account.email ?? "";
      if (email.startsWith("e2e-") && email.endsWith("@example.com")) {
        staleAccounts.push(account.uid);
      }
    }
    pageToken = page.pageToken;
  } while (pageToken);
  for (const uid of staleAccounts) await auth.deleteUser(uid).catch(() => {});

  const notes = await sweepAdminNotifications();
  const brands = await sweepTestBrand();

  const total =
    orders.length +
    products.length +
    vendors.length +
    users.length +
    staleAccounts.length +
    notes +
    brands;

  if (total === 0) {
    console.log(`\n${title}: სუფთაა`);
    return;
  }
  console.log(
    `\n${title}: ${orders.length} შეკვეთა, ${products.length} პროდუქტი, ` +
      `${vendors.length} ვენდორი, ${users.length} მომხმარებელი, ` +
      `${staleAccounts.length} ანგარიში, ${notes} შეტყობინება, ` +
      `${brands} ბრენდი`
  );
}

/* ---------- სცენარები ---------- */

async function scenarioStockAndInStock({ customerToken, vendorId }) {
  console.log("\n1. მარაგი და `inStock` ერთად მოძრაობს");

  const productId = await makeProduct(vendorId, { stock: 1 });

  const { status, data } = await checkout(customerToken, [
    { productId, quantity: 1 },
  ]);
  check("checkout გავიდა", status, 200);

  let product = await readProduct(productId);
  check("მარაგი ნულია", product.stock, 0);
  check("`inStock` false გახდა", product.inStock, false);

  // ბოლო ერთეულის გაყიდვის შემდეგ კატალოგის ფილტრმა ის აღარ უნდა აჩვენოს
  const visible = await db
    .collection("products")
    .where("status", "==", "approved")
    .where("inStock", "==", true)
    .get();
  check(
    `კატალოგის „მარაგშია" ფილტრში აღარ ჩანს`,
    visible.docs.some((d) => d.id === productId),
    false
  );

  await pay(customerToken, data.orderId, false);
  product = await readProduct(productId);
  check("ჩავარდნის შემდეგ მარაგი დაბრუნდა", product.stock, 1);
  check("`inStock` ისევ true", product.inStock, true);
}

async function scenarioExpiry({ customerToken, vendorId }) {
  console.log("\n2. ვადაგასული შეკვეთა მარაგს აბრუნებს");

  const productId = await makeProduct(vendorId, { stock: 1 });

  const first = await checkout(customerToken, [{ productId, quantity: 1 }]);
  check("პირველი შეკვეთა გავიდა", first.status, 200);
  check("მარაგი დაიჭირა", (await readProduct(productId)).stock, 0);

  // მეორე მყიდველი ახლა უარს იღებს, ეს სწორია: ერთეული დაჯავშნილია
  const blocked = await checkout(customerToken, [{ productId, quantity: 1 }]);
  check("დაჯავშნილ ერთეულზე მეორე შეკვეთა ვერ გადის", blocked.status, 409);

  // ვადის ხელოვნური გაშვება, თითქოს მყიდველმა ბრაუზერი დახურა
  await db
    .collection("orders")
    .doc(first.data.orderId)
    .update({ expiresAt: Date.now() - 1000 });

  const productId2 = await makeProduct(vendorId, { stock: 1 });
  const second = await checkout(customerToken, [
    { productId: productId2, quantity: 1 },
  ]);
  check("მომდევნო checkout გავიდა", second.status, 200);

  const released = await db.collection("orders").doc(first.data.orderId).get();
  check("ვადაგასული შეკვეთა `expired` გახდა", released.data().paymentStatus, "expired");

  const product = await readProduct(productId);
  check("მარაგი გათავისუფლდა", product.stock, 1);
  check("`inStock` ისევ true", product.inStock, true);

  const retry = await checkout(customerToken, [{ productId, quantity: 1 }]);
  check("გათავისუფლებული ერთეული ისევ იყიდება", retry.status, 200);

  // ვადაგასულის გადახდა უკვე აღარ უნდა გავიდეს
  const latePay = await pay(customerToken, first.data.orderId, true);
  const stillExpired = await db
    .collection("orders")
    .doc(first.data.orderId)
    .get();
  check("დაგვიანებული გადახდა სტატუსს ვერ ცვლის", [
    latePay.status,
    stillExpired.data().paymentStatus,
  ], [200, "expired"]);
}

async function scenarioCancel({ customerToken, adminToken, vendorId }) {
  console.log("\n3. გაუქმება ბალანსსაც და მარაგსაც აბრუნებს");

  const productId = await makeProduct(vendorId, { stock: 3, price: 100 });

  const { data } = await checkout(customerToken, [
    { productId, quantity: 2 },
  ]);
  await pay(customerToken, data.orderId, true);

  // 2 × 100 = 200, საკომისიო 10% = 20, მიტანა 5 → 185
  const afterPayment = await readVendorBalance(vendorId);
  check("გადახდის შემდეგ ბალანსი გაიზარდა", afterPayment, 185);
  check("მარაგი ჩამოიჭრა", (await readProduct(productId)).stock, 1);

  const subRef = db
    .collection("orders")
    .doc(data.orderId)
    .collection("subOrders")
    .doc(vendorId);
  check(
    "გადახდილი ქვე-შეკვეთა გადარიცხვას ელოდება",
    (await subRef.get()).data().awaitingPayout,
    true
  );

  // ვენდორი მოთხოვნას ტოვებს. API-ზე გადის, რომ ადმინს შეტყობინება დარჩეს.
  const vendorAsks = await api("/api/vendor/orders/cancel-request", {
    token: await idTokenFor(vendorId),
    method: "POST",
    body: {
      orderId: data.orderId,
      vendorId,
      reason: `${TAG} ნივთი აღარ არის`,
    },
  });
  check("ვენდორმა გაუქმება მოითხოვა", vendorAsks.status, 200);

  const queue = await api("/api/admin/orders/cancellations", {
    token: adminToken,
  });
  check(
    "მოთხოვნა ადმინის რიგში ჩანს",
    queue.data.rows?.some(
      (row) => row.orderId === data.orderId && row.vendorId === vendorId
    ),
    true
  );
  check(
    "გადაურიცხავი წილი რიგში ბალანსად ჩანს",
    queue.data.rows?.find(
      (row) => row.orderId === data.orderId && row.vendorId === vendorId
    )?.paidOut,
    false
  );

  const done = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId },
  });
  check("ადმინმა გაატარა", done.status, 200);

  check("ბალანსი დაბრუნდა ნულზე", await readVendorBalance(vendorId), 0);
  check(
    "გაუქმებული აღარ ელოდება გადარიცხვას",
    (await subRef.get()).data().awaitingPayout,
    false
  );

  const product = await readProduct(productId);
  check("მარაგი დაბრუნდა", product.stock, 3);
  check("`inStock` true", product.inStock, true);

  const order = await db.collection("orders").doc(data.orderId).get();
  check("შეკვეთა `refunded` გახდა", order.data().paymentStatus, "refunded");
  // ბოლო მაღაზიის გაუქმებაც ითვლება: 200 + მიტანა 5
  check("შეკვეთაზე დაბრუნებულის ჯამი ჩაიწერა", order.data().refundedAmount, 205);
  check(
    "დაბრუნება ქვე-შეკვეთაზე ჩაიწერა",
    (await subRef.get()).data().refund?.method,
    "test"
  );

  const repeat = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId },
  });
  check("მეორედ გაუქმება აღარ გადის", repeat.status, 409);
}

async function scenarioDeletedProduct({ customerToken, vendorId }) {
  console.log("\n4. წაშლილი პროდუქტი შეკვეთას ჩიხში აღარ აგდებს");

  const productId = await makeProduct(vendorId, { stock: 2 });

  const { data } = await checkout(customerToken, [
    { productId, quantity: 1 },
  ]);

  // ვენდორმა პროდუქტი წაშალა, სანამ მყიდველი იხდიდა
  await db.collection("products").doc(productId).delete();

  const result = await pay(customerToken, data.orderId, false);
  check("ჩავარდნილი გადახდა დამუშავდა", result.status, 200);

  const order = await db.collection("orders").doc(data.orderId).get();
  check(
    "შეკვეთა `pending`-ად აღარ ეკიდება",
    order.data().paymentStatus,
    "failed"
  );
}

async function scenarioDuplicateItems({ customerToken, vendorId }) {
  console.log("\n5. ერთი პროდუქტი მოთხოვნაში ორჯერ");

  const productId = await makeProduct(vendorId, { stock: 1 });

  // კალათა ასეთს არ აგზავნის, endpoint კი საჯაროა
  const result = await checkout(customerToken, [
    { productId, quantity: 1 },
    { productId, quantity: 1 },
  ]);
  check("ჯამური რაოდენობა მარაგს აღემატება, უარი", result.status, 409);

  const product = await readProduct(productId);
  check("მარაგი მინუსში არ წასულა", product.stock, 1);
  check("`inStock` არ დაზიანდა", product.inStock, true);
}

async function scenarioDeliveryFees({ customerToken }) {
  console.log("\n6. მიტანის ტარიფი ვენდორების მიხედვით");

  /* პლატფორმის ნაგულისხმევი 5-ია. ორი ვენდორი საკუთარი ტარიფით: ადრე
     კალათა და checkout აჩვენებდნენ 5 × 2 = 10-ს, სერვერი კი 12 + 7 = 19-ს
     ჭრიდა. ანუ ნაჩვენები ფასი ჩამოჭრილს არ ემთხვეოდა. */
  const vendorA = await makeVendor({ deliveryFee: 12 });
  const vendorB = await makeVendor({ deliveryFee: 7 });
  const productA = await makeProduct(vendorA, { stock: 5, price: 50 });
  const productB = await makeProduct(vendorB, { stock: 5, price: 30 });

  const { status, data } = await checkout(customerToken, [
    { productId: productA, quantity: 1 },
    { productId: productB, quantity: 1 },
  ]);
  check("ორვენდორიანი checkout გავიდა", status, 200);

  // 50 + 30 = 80 პროდუქტი, 12 + 7 = 19 მიტანა
  check("სერვერი ინდივიდუალურ ტარიფებს ჭრის", data.totalAmount, 99);

  // ზუსტად ის, რასაც `getDeliveryTotal` კითხულობს კლიენტზე
  const fees = await Promise.all(
    [vendorA, vendorB].map(async (id) => {
      const snap = await db.collection("vendors").doc(id).get();
      return snap.data().deliveryFee;
    })
  );
  check("ვენდორის ტარიფი პროფილში დევს", fees, [12, 7]);
  check(
    "კლიენტის გამოთვლა სერვერს ემთხვევა",
    80 + fees.reduce((sum, fee) => sum + fee, 0),
    data.totalAmount
  );

  const sub = await db
    .collection("orders")
    .doc(data.orderId)
    .collection("subOrders")
    .doc(vendorA)
    .get();
  check("ქვე-შეკვეთაში ტარიფი დაფიქსირდა", sub.data().deliveryFee, 12);
  /* ვადაც ტარიფის გვერდით იყინება. ამ ვენდორს ვადა არ მიუთითებია, ანუ
     ჩაწერილი უნდა იყოს პლატფორმისა (ხელშეკრულების 8.5) და არა ცარიელი:
     ცარიელი ველი ნიშნავდა, რომ ხვალინდელი ცვლილება ძველ შეკვეთასაც
     გადაწერდა. */
  check(
    "ვადა ქვე-შეკვეთაში ჩაიწერა, პლატფორმისა",
    sub.data().deliveryDays,
    PLATFORM_DELIVERY_DAYS.tbilisi
  );

  /* ზონები და უფასო მიტანის ზღვარი.

     ხელით ტესტირებამ იპოვა: ვენდორი, რომელსაც რეგიონებში საერთოდ არ
     დაჰქონდა, დიდ შეკვეთაზე „უფასო მიტანას" აბრუნებდა გორში, რადგან
     `freeOver` ზონის შემოწმებაზე მაღლა იდგა. კალათა ჩუმად იყო და შეკვეთა
     ჩვეულებრივ იქმნებოდა. ორივე მხარე ერთსა და იმავე ფუნქციას იძახებს,
     ანუ შეცდომა ეკრანზეც ჩანდა და ბაზაშიც ჯდებოდა. */
  const zoned = await makeVendor({
    delivery: {
      tbilisi: 5,
      regions: null,
      freeOver: 150,
      // საკუთარი ვადა, რომ პლატფორმისგან განსხვავება გამოჩნდეს
      daysTbilisi: "2-4",
      daysRegions: null,
    },
  });
  const bigItem = await makeProduct(zoned, { stock: 5, price: 200 });

  const toRegion = await checkout(
    customerToken,
    [{ productId: bigItem, quantity: 1 }],
    "გორი"
  );
  // `CheckoutError` 409-ია და არა 400: მოთხოვნა გამართულია, პირობა არა
  check("რეგიონში შეკვეთა უარყოფილია", toRegion.status, 409);
  /* შეცდომამ უნდა თქვას, რომელი მაღაზიაა და სად. ადრე აქ მხოლოდ „გორი"
     მოწმდებოდა, თუმცა შემოწმების სახელი მაღაზიას ჰპირდებოდა: ორივე რომ
     დაკარგულიყო, ტესტი ერთს მაინც გაუშვებდა.

     ქალაქი ბრუნვაშია (`cityIn`), ანუ ტექსტში „გორში" წერია და არა „გორი".
     სწორედ ამიტომ ვეძებთ სრულ ფორმას: „გორი" ქვესტრიქონად აღარ არსებობს. */
  const zonedName = (await db.collection("vendors").doc(zoned).get()).data()
    .businessName;
  const regionError =
    typeof toRegion.data.error === "string" ? toRegion.data.error : "";
  check("შეცდომაში მაღაზიის სახელი წერია", regionError.includes(zonedName), true);
  check("შეცდომაში ქალაქი ბრუნვაშია", regionError.includes("გორში"), true);

  const toTbilisi = await checkout(
    customerToken,
    [{ productId: bigItem, quantity: 1 }],
    "თბილისი"
  );
  check("თბილისში იმავე შეკვეთამ გაიარა", toTbilisi.status, 200);

  /* მაღაზიის საკუთარი ვადა ისე უნდა ჩაიწეროს, როგორც მან თქვა. ეს ის
     ველია, რომელსაც მყიდველი checkout-ზე დაეთანხმა, ანუ მისი მოგვიანებითი
     რედაქტირება ამ შეკვეთას აღარ უნდა ეხებოდეს. */
  const zonedSub = await db
    .collection("orders")
    .doc(toTbilisi.data.orderId)
    .collection("subOrders")
    .doc(zoned)
    .get();
  check("მაღაზიის საკუთარი ვადა დაფიქსირდა", zonedSub.data().deliveryDays, "2-4");

  await db.collection("vendors").doc(zoned).update({
    "delivery.daysTbilisi": "7-10",
  });
  const frozen = await db
    .collection("orders")
    .doc(toTbilisi.data.orderId)
    .collection("subOrders")
    .doc(zoned)
    .get();
  check("ვენდორის რედაქტირებამ ისტორია არ გადაწერა", frozen.data().deliveryDays, "2-4");
  await db.collection("vendors").doc(zoned).update({
    "delivery.daysTbilisi": "2-4",
  });
  // 200 ლარი > 150 ზღვარი, ანუ მიტანა უფასოა
  check("უფასო მიტანის ზღვარი მუშაობს", toTbilisi.data.totalAmount, 200);

  const small = await makeProduct(zoned, { stock: 5, price: 40 });
  const belowThreshold = await checkout(
    customerToken,
    [{ productId: small, quantity: 1 }],
    "თბილისი"
  );
  check("ზღვარს ქვემოთ ტარიფი ერიცხება", belowThreshold.data.totalAmount, 45);
}

/* ==========================================================================
   კონტაქტი: ტელეფონი და ელფოსტა.

   ეს ორი ველი ერთადერთი გზაა, რომლითაც ვენდორი მყიდველს მიწვდება. ველი
   კლიენტზე ისედაც ფილტრავს, მაგრამ ის თავაზიანობაა: მოთხოვნა პირდაპირაც
   იგზავნება, ანუ ბარიერი სერვერზე უნდა იდგეს. აქ სწორედ ეს მოწმდება.
   ========================================================================== */
async function scenarioContact({ customerToken, vendorId }) {
  console.log("\n7. ტელეფონი და ელფოსტა");

  const productId = await makeProduct(vendorId, { stock: 3, price: 20 });
  const items = [{ productId, quantity: 1 }];

  async function attempt(phone, email) {
    return api("/api/orders", {
      token: customerToken,
      method: "POST",
      body: {
        items,
        customerName: `${TAG} მყიდველი`,
        customerPhone: phone,
        customerEmail: email,
        city: "თბილისი",
        deliveryAddress: "სატესტო ქუჩა 1",
        termsAccepted: true,
      },
    });
  }

  const short = await attempt("5550001", "e2e@example.com");
  check("ნაკლები ციფრი არ გადის", short.status, 400);

  const long = await attempt("5550000001", "e2e@example.com");
  check("ზედმეტი ციფრი არ გადის", long.status, 400);

  /* ქალაქის ნომერი განზრახ არ გადის: კურიერი სტაციონარულ ნომერზე
     ვერაფერს გააკეთებს, მიტანა კი მობილურზე დარეკვას ნიშნავს. */
  const landline = await attempt("322123456", "e2e@example.com");
  check("არა-მობილური არ გადის", landline.status, 400);

  const badEmail = await attempt("555000000", "vinme@meili");
  check("დომენი წერტილის გარეშე არ გადის", badEmail.status, 400);

  /* ელფოსტა არჩევითია: ბევრ მშობელს ის არ აქვს, ქვითარი და ბმული კი
     SMS-ით მიდის. ცარიელი ველი შეკვეთას არ უნდა აჩერებდეს. */
  const noEmail = await attempt("555000000", "");
  check("ელფოსტის გარეშე შეკვეთა გადის", noEmail.status, 200);

  /* პრეფიქსიანი და ჰარებიანი ნომერი უნდა გავიდეს: ადამიანი მას სწორედ ასე
     აკოპირებს, და ეს შეცდომა არ არის. */
  const pretty = await attempt("+995 555 00 00 00", "e2e@example.com");
  check("პრეფიქსი და ჰარები მიიღება", pretty.status, 200);

  if (pretty.status === 200) {
    const snap = await db.collection("orders").doc(pretty.data.orderId).get();
    check("ბაზაში ციფრები ინახება", snap.data().customerPhone, "555000000");
  }
}

async function scenarioSuspendedVendor({ customerToken }) {
  console.log("\n8. შეჩერებული ვენდორის პროდუქტები");

  const vendorId = await makeVendor();
  const productId = await makeProduct(vendorId, { stock: 4 });

  const visible = async () => {
    const snap = await db
      .collection("products")
      .where("status", "==", "approved")
      .where("vendorId", "==", vendorId)
      .get();
    return snap.size;
  };

  check("პროდუქტი კატალოგში ჩანს", await visible(), 1);

  /* ადმინის „შეჩერება" ორ რამეს აკეთებს: ვენდორის სტატუსს ცვლის და
     გამოქვეყნებულ პროდუქტებს მალავს. აქ იმავე ორ ჩაწერას ვიმეორებთ,
     რასაც `setVendorStatus` აკეთებს კლიენტზე. */
  await db.collection("vendors").doc(vendorId).update({ status: "suspended" });
  const approved = await db
    .collection("products")
    .where("vendorId", "==", vendorId)
    .where("status", "==", "approved")
    .get();
  for (const d of approved.docs) await d.ref.update({ status: "suspended" });

  check("შეჩერების შემდეგ კატალოგში აღარ ჩანს", await visible(), 0);

  // ბოლო ბარიერიც ადგილზეა: მისამართით მისულს უარს ეუბნება
  const blocked = await checkout(customerToken, [
    { productId, quantity: 1 },
  ]);
  check("checkout უარს ამბობს", blocked.status, 409);
  check(
    "შეტყობინება პროდუქტს ასახელებს",
    blocked.data.error?.includes("აღარ იყიდება"),
    true
  );
  check("მარაგი ხელუხლებელია", (await readProduct(productId)).stock, 4);

  // აღდგენა: მხოლოდ დამალული ბრუნდება
  await db.collection("vendors").doc(vendorId).update({ status: "approved" });
  const hidden = await db
    .collection("products")
    .where("vendorId", "==", vendorId)
    .where("status", "==", "suspended")
    .get();
  for (const d of hidden.docs) await d.ref.update({ status: "approved" });

  check("აღდგენის შემდეგ ისევ ჩანს", await visible(), 1);

  const back = await checkout(customerToken, [{ productId, quantity: 1 }]);
  check("ისევ იყიდება", back.status, 200);
}

async function scenarioPayout({ customerToken, adminToken }) {
  console.log("\n8. გადარიცხვა: სია, გატარება, გამეორება");

  /* მიტანა 0-ზე, რომ ჯამი ერთმნიშვნელოვანი იყოს:
     100 − 10% საკომისიო + 0 მიტანა = 90. */
  const vendorId = await makeVendor({
    deliveryFee: 0,
    iban: "GE29TB7777777777777777",
  });
  const productId = await makeProduct(vendorId, { stock: 2, price: 100 });

  const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);

  const previews = async () => {
    const response = await api("/api/admin/payouts", { token: adminToken });
    return response.data;
  };

  const before = await previews();
  check(
    "გადაუხდელი შეკვეთა სიაში არ ჩანს",
    (before.previews ?? []).some((row) => row.vendorId === vendorId),
    false
  );

  await pay(customerToken, data.orderId, true);

  const subRef = db
    .collection("orders")
    .doc(data.orderId)
    .collection("subOrders")
    .doc(vendorId);

  /* გადახდა თანხას ვენდორს აკუთვნებს, მაგრამ ჯერ არ ამწიფებს: მყიდველს
     14 დღე აქვს დასაბრუნებლად. სიაში ჯერ არ უნდა ჩანდეს. */
  const afterPay = (await subRef.get()).data();
  check("გადახდის შემდეგ თანხა ეკუთვნის", afterPay.awaitingPayout, true);
  /* ჩაბარება ჯერ არ მოუნიშნავთ, ანუ ჩაბარებად ითვლება მიტანის ბოლო ვადა
     (გადახდიდან 30 დღე) და მასზე ემატება დაბრუნების 14 დღე. */
  check(
    "მონიშვნის გარეშე მომწიფება 44-ე დღეზეა",
    Math.round((afterPay.payoutEligibleAt - Date.now()) / 86400000),
    44
  );
  const immature = await previews();
  check(
    "მოუმწიფებელი თანხა სიაში არ ჩანს",
    (immature.previews ?? []).some((item) => item.vendorId === vendorId),
    false
  );

  /* ჩაბარების მონიშვნა ვადას წინ სწევს: ჩაბარებიდან 14 დღე უფრო ადრეა,
     ვიდრე გადახდიდან 30. თარიღს სერვერი წერს, ამიტომ API-ზე გადის. */
  const vendorToken = await idTokenFor(vendorId);

  /* ეტაპების რიგი: „ახლიდან" პირდაპირ „მიწოდებულზე" გადახტომა იმას
     ნიშნავდა, რომ ვენდორი ნივთს არსად აგზავნის, თანხა ორი კვირით ადრე
     მწიფდება და მყიდველის დაბრუნების ვადა ჩაბარებამდე იწურება. */
  const jumped = await api("/api/vendor/orders/status", {
    token: vendorToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, status: "delivered" },
  });
  check("ეტაპის გადახტომა არ გადის", jumped.status, 409);
  check(
    "გადახტომამ ჩაბარების თარიღი არ დაწერა",
    (await subRef.get()).data().deliveredAt ?? null,
    null
  );

  for (const step of ["confirmed", "shipped", "delivered"]) {
    const moved = await api("/api/vendor/orders/status", {
      token: vendorToken,
      method: "POST",
      body: { orderId: data.orderId, vendorId, status: step },
    });
    check(`ეტაპი რიგით გადის: ${step}`, moved.status, 200);
  }

  const afterDelivery = (await subRef.get()).data();
  check("ჩაბარების თარიღი დაფიქსირდა", typeof afterDelivery.deliveredAt, "number");
  check(
    "მომწიფება ჩაბარებიდან 14 დღეზე გადმოვიდა",
    afterDelivery.payoutEligibleAt,
    afterDelivery.deliveredAt + 14 * 24 * 60 * 60 * 1000
  );
  /* მთავარი უცვლელი დებულება: გადარიცხვა არასდროს მწიფდება მყიდველის
     დაბრუნების ვადის დახურვამდე. ადრე `min`-ის გამო გვიან ჩაბარებულ
     შეკვეთაზე ეს ირღვეოდა. */
  check(
    "მონიშვნა გადარიცხვას აჩქარებს, არ აყოვნებს",
    afterDelivery.payoutEligibleAt < afterPay.payoutEligibleAt,
    true
  );

  // 14 დღის ხელოვნური გაშვება
  await subRef.update({ payoutEligibleAt: Date.now() - 1000 });

  const listed = await previews();
  const row = (listed.previews ?? []).find((item) => item.vendorId === vendorId);
  check("მომწიფების შემდეგ სიაში ჩნდება სწორი თანხით", row?.amount, 90);
  check("დავალიანება ჯერ არ არის", row?.debt, 0);
  check("გასაგზავნი თანხა სრულია", row?.payable, 90);
  check("სია არ შეკვეცილა", listed.truncated, false);

  /* ანგარიშის გარეშე გატარება არ უნდა გავიდეს: ჟურნალში ჩანაწერი ნიშნავს
     „ფული გაგზავნილია", ხოლო თუ ანგარიში არ ვიცით, ის არსად გაგზავნილა. */
  const noIban = await makeVendor({ deliveryFee: 0 });
  const noIbanProduct = await makeProduct(noIban, { stock: 1, price: 50 });
  const second = await checkout(customerToken, [
    { productId: noIbanProduct, quantity: 1 },
  ]);
  await pay(customerToken, second.data.orderId, true);
  /* მომწიფება აქაც ხელოვნურად ვრცელდება, თორემ გატარება ვადის გამო
     ჩავარდებოდა და ეს შემოწმება ანგარიშს კი აღარ ამოწმებდა. */
  await db
    .collection("orders")
    .doc(second.data.orderId)
    .collection("subOrders")
    .doc(noIban)
    .update({ payoutEligibleAt: Date.now() - 1000 });
  const refused = await api("/api/admin/payouts", {
    token: adminToken,
    method: "POST",
    body: { vendorId: noIban },
  });
  check("ანგარიშის გარეშე გატარება არ გადის", refused.status, 409);
  check("ბალანსი ხელუხლებელია", await readVendorBalance(noIban), 45);

  const done = await api("/api/admin/payouts", {
    token: adminToken,
    method: "POST",
    body: { vendorId },
  });
  check("გატარება გავიდა", done.status, 200);
  check("ჟურნალში სწორი თანხა ჩაიწერა", done.data.payout?.amount, 90);
  /* ამონაწერისთვის (დანართი 2.3): თანხის გვერდით უნდა ეწეროს, რამდენი
     შეკვეთა დაიხურა. ვენდორი წერილს სწორედ ამ რიცხვით ადარებს თავის
     ჟურნალს. */
  check("დახურული შეკვეთების რიცხვი ჩაიწერა", done.data.payout?.orderCount, 1);
  check("ბალანსი დაბრუნდა ნულზე", await readVendorBalance(vendorId), 0);

  /* ფული გაგზავნილია და ვენდორმა ეს უნდა გაიგოს. ადრე ბალანსი უბრალოდ
     მცირდებოდა და მიზეზი მხოლოდ ფინანსების გვერდზე ჩანდა. */
  const payoutNote = (
    await db
      .collection("users")
      .doc(vendorId)
      .collection("notifications")
      .orderBy("createdAt", "desc")
      .limit(1)
      .get()
  ).docs[0]?.data();
  check("გადარიცხვა ვენდორს შეატყობინა", payoutNote?.type, "payout.sent");
  check("თანხა ტექსტშივე წერია", payoutNote?.body.includes("90.00 ₾"), true);
  check("ბმული ფინანსებზეა", payoutNote?.href, "/vendor/finance");

  const sub = await db
    .collection("orders")
    .doc(data.orderId)
    .collection("subOrders")
    .doc(vendorId)
    .get();
  check("გატარებული აღარ ელოდება გადარიცხვას", sub.data().awaitingPayout, false);
  check("გატარების დრო დაფიქსირდა", typeof sub.data().paidOutAt, "number");

  // იდემპოტენტურობა: ერთი და იგივე თანხა ორჯერ ვერ გაიგზავნება
  const repeat = await api("/api/admin/payouts", {
    token: adminToken,
    method: "POST",
    body: { vendorId },
  });
  check("მეორედ გატარება აღარ გადის", repeat.status, 409);

  const after = await previews();
  check(
    "გატარებული სიიდან გაქრა",
    (after.previews ?? []).some((item) => item.vendorId === vendorId),
    false
  );
}

/**
 * უკვე გადარიცხულ შეკვეთაზე დაბრუნება.
 *
 * ეს ის შემთხვევაა, რომელზეც კოდი ადრე უბრალოდ უარს ამბობდა: ფული ვენდორთან
 * გასულია, მყიდველს კი უნდა დაუბრუნდეს. ვენდორის წესების 11.6 ამბობს, რომ
 * სხვაობა მომდევნო გადარიცხვას გამოაკლდება, და აქ სწორედ ეს მოწმდება.
 */
async function scenarioPayoutDebt({ customerToken, adminToken }) {
  console.log("\n9. დაბრუნება გადარიცხვის შემდეგ: დავალიანება და ჩამოჭრა");

  const vendorId = await makeVendor({
    deliveryFee: 0,
    iban: "GE29TB7777777777777777",
  });
  const productId = await makeProduct(vendorId, { stock: 5, price: 100 });

  const mature = async (orderId) =>
    db
      .collection("orders")
      .doc(orderId)
      .collection("subOrders")
      .doc(vendorId)
      .update({ payoutEligibleAt: Date.now() - 1000 });

  // 1. პირველი შეკვეთა: გადახდა, მომწიფება, გატარება
  const first = await checkout(customerToken, [{ productId, quantity: 1 }]);
  await pay(customerToken, first.data.orderId, true);
  await mature(first.data.orderId);
  const paidOut = await api("/api/admin/payouts", {
    token: adminToken,
    method: "POST",
    body: { vendorId },
  });
  check("პირველი გატარება გავიდა", paidOut.data.payout?.amount, 90);
  check("ბალანსი ნულია", await readVendorBalance(vendorId), 0);

  // 2. მყიდველი აბრუნებს: ადმინი აუქმებს უკვე გატარებულ ქვე-შეკვეთას
  check(
    "გაუქმების მოთხოვნა რიგშია",
    (await askCancel(first.data.orderId, vendorId)).status,
    200
  );
  /* AD13: რიგმა უნდა იცოდეს, რომ წილი უკვე გადაირიცხა, თორემ ადმინს
     ბალანსის შემცირებას ჰპირდება, მაშინ როცა ვალი იწერება. */
  const debtQueue = await api("/api/admin/orders/cancellations", { token: adminToken });
  const debtRow = debtQueue.data.rows?.find(
    (r) => r.orderId === first.data.orderId && r.vendorId === vendorId
  );
  check("რიგი გადარიცხულს ცნობს", debtRow?.paidOut, true);
  const cancelled = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: {
      orderId: first.data.orderId,
      vendorId,
      reason: `${TAG} დაბრუნება`,
    },
  });
  check("გატარებულის გაუქმება ახლა გადის", cancelled.status, 200);

  const vendorSnap = await db.collection("vendors").doc(vendorId).get();
  check("დავალიანება დაფიქსირდა", vendorSnap.data().payoutDebt, 90);
  check(
    "გატარებული შეკვეთის დაბრუნებაც შეკვეთაზე ჩაიწერა",
    (await db.collection("orders").doc(first.data.orderId).get()).data().refundedAmount,
    100
  );

  /* ვენდორის პანელი იმავე ფუნქციით ითვლის, რითაც ადმინის სია. ადრე
     ვენდორი აქ `pendingBalance`-ს ხედავდა: მოუმწიფებელს, ვალის გარეშე. */
  const vendorToken = await idTokenFor(vendorId);
  const summary = async () =>
    (await api("/api/vendor/payout-summary", { token: vendorToken })).data;
  const afterCancel = await summary();
  check("ვენდორი ვალს ხედავს", afterCancel.debt, 90);
  check("ვენდორს შემდეგი გადარიცხვა ნული აქვს", afterCancel.nextPayout, 0);
  check("ბალანსი მინუსში არ წასულა", vendorSnap.data().pendingBalance, 0);
  check("მარაგი დაბრუნდა", (await readProduct(productId)).stock, 5);

  // 3. მეორე შეკვეთა: დავალიანება გატარებას უნდა გამოაკლდეს
  const second = await checkout(customerToken, [{ productId, quantity: 2 }]);
  await pay(customerToken, second.data.orderId, true);

  const unripe = await summary();
  check("მოუმწიფებელი ცალკე ჩანს", unripe.maturing, 180);
  check("მოუმწიფებელი გადარიცხვაში არ ითვლება", unripe.nextPayout, 0);

  await mature(second.data.orderId);

  const ripe = await summary();
  check("ვენდორი ვადადამდგარს ხედავს", ripe.matured, 180);
  check("ვენდორისთვის ვალი გამოაკლდა", ripe.debtApplied, 90);
  check("ვენდორის შემდეგი გადარიცხვა 90-ია", ripe.nextPayout, 90);
  check("ვენდორის მოლოდინში აღარაფერია", ripe.maturing, 0);

  const listed = await api("/api/admin/payouts", { token: adminToken });
  const row = (listed.data.previews ?? []).find(
    (item) => item.vendorId === vendorId
  );
  check("სიაში მომწიფებული თანხა ჩანს", row?.amount, 180);
  check("დავალიანება სიაშივე ჩანს", row?.debt, 90);
  check("გასაგზავნი თანხა შემცირებულია", row?.payable, 90);
  check("ვენდორი და ადმინი ერთსა და იმავეს ხედავენ", ripe.nextPayout, row?.payable);

  const settled = await api("/api/admin/payouts", {
    token: adminToken,
    method: "POST",
    body: { vendorId },
  });
  check("მეორე გატარება გავიდა", settled.status, 200);
  check("გაიგზავნა მხოლოდ ნაშთი", settled.data.payout?.amount, 90);
  check("ჟურნალში ჩამოჭრაც წერია", settled.data.payout?.debtApplied, 90);

  const afterAll = await db.collection("vendors").doc(vendorId).get();
  check("დავალიანება დაიფარა", afterAll.data().payoutDebt, 0);
  check("ბალანსი ისევ ნულია", afterAll.data().pendingBalance, 0);
  const cleared = await summary();
  check("გატარების შემდეგ ვენდორს ვალი აღარ აქვს", cleared.debt, 0);
  check("გატარების შემდეგ გადასარიცხი ნულია", cleared.nextPayout, 0);
}

/**
 * შეჩერება ახალ გაყიდვას აჩერებს და არა უკვე აღებულ ვალდებულებას.
 *
 * ადრე შეჩერება ვენდორის მთელ პანელს კეტავდა: მყიდველის გადახდილი შეკვეთა
 * გზაში იყო, ვენდორი კი მას ვეღარ ხედავდა (j6-flows F4). სერვერი გაგზავნას
 * მაშინაც უშვებდა; ეს შემოწმება იმას იცავს, რომ ასე დარჩეს.
 */
async function scenarioSuspendedFulfils({ customerToken, adminToken }) {
  console.log("\n15. შეჩერებული მაღაზია გადახდილ შეკვეთას ასრულებს");

  const vendorId = await makeVendor({ deliveryFee: 0 });
  const productId = await makeProduct(vendorId, { stock: 2, price: 100 });
  const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);
  await pay(customerToken, data.orderId, true);

  const reason = `${TAG} შემოწმება`;
  const suspended = await api("/api/admin/vendors/status", {
    token: adminToken,
    method: "POST",
    body: { vendorId, status: "suspended", reason },
  });
  check("ადმინმა შეაჩერა მიზეზით", suspended.status, 200);
  check(
    "მიზეზი მაღაზიაზე ინახება",
    (await db.collection("vendors").doc(vendorId).get()).data().statusReason,
    reason
  );

  const vendorToken = await idTokenFor(vendorId);
  for (const step of ["confirmed", "shipped", "delivered"]) {
    const moved = await api("/api/vendor/orders/status", {
      token: vendorToken,
      method: "POST",
      body: { orderId: data.orderId, vendorId, status: step },
    });
    check(`შეჩერებულს შეუძლია: ${step}`, moved.status, 200);
  }

  const money = await api("/api/vendor/payout-summary", { token: vendorToken });
  check("შეჩერებული ფინანსებს ხედავს", money.status, 200);
  check("ფული მას ისევ ეკუთვნის", money.data.maturing, 90);

  const restored = await api("/api/admin/vendors/status", {
    token: adminToken,
    method: "POST",
    body: { vendorId, status: "approved" },
  });
  check("აღდგა", restored.status, 200);
  check(
    "აღდგენისას მიზეზი წაიშალა",
    (await db.collection("vendors").doc(vendorId).get()).data().statusReason ?? null,
    null
  );
}

/**
 * ორი მაღაზიის შეკვეთა, ჯერ ერთის გაუქმება, მერე მეორის.
 *
 * შეკვეთაზე `refundedAmount` ყოველ გადახდილ გაუქმებაზე უნდა გაიზარდოს,
 * ბოლოზეც: ადმინის ბრუნვა „გადახდილს გამოკლებული დაბრუნებულია", და ადრე
 * ნაწილობრივი დაბრუნება ბრუნვიდან არ აკლდებოდა (j6-flows F1).
 */
async function scenarioPartialRefund({ customerToken, adminToken, customerUid }) {
  console.log("\n14. ნაწილობრივი დაბრუნება: შეკვეთაზე დაბრუნებულის ჯამი");

  const vendorA = await makeVendor({ deliveryFee: 5 });
  const vendorB = await makeVendor({ deliveryFee: 7 });
  const productA = await makeProduct(vendorA, { stock: 2, price: 100 });
  const productB = await makeProduct(vendorB, { stock: 2, price: 40 });

  const { data } = await checkout(customerToken, [
    { productId: productA, quantity: 1 },
    { productId: productB, quantity: 1 },
  ]);
  await pay(customerToken, data.orderId, true);
  const orderRef = db.collection("orders").doc(data.orderId);
  const cancelNotice = async () => {
    const linkCode = (await orderRef.get()).data().linkCode;
    const snap = await db.collection("users").doc(customerUid)
      .collection("notifications").where("type", "==", "order.cancelled").get();
    return snap.docs.map((doc) => doc.data())
      .filter((note) => note.href === `/o/${linkCode}`)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
  };
  check("ორი მაღაზია, 100 + 5 + 40 + 7", data.totalAmount, 152);
  check("პირველი მაღაზიის მოთხოვნა რიგშია", (await askCancel(data.orderId, vendorA)).status, 200);
  check("მეორე მაღაზიის მოთხოვნა რიგშია", (await askCancel(data.orderId, vendorB)).status, 200);

  const cancelA = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId: vendorA, reason: `${TAG} ნაწილობრივი` },
  });
  check("პირველი მაღაზიის გაუქმება გავიდა", cancelA.status, 200);
  const partial = (await orderRef.get()).data();
  check("შეკვეთა გადახდილი რჩება", partial.paymentStatus, "paid");
  check("თავდაპირველი ჯამი უცვლელია", partial.totalAmount, 152);
  check("დაბრუნებული 105 შეკვეთაზე ჩაიწერა", partial.refundedAmount, 105);
  const partialNotice = await cancelNotice();
  check("ნაწილობრივ გაუქმებას თავისი სათაური აქვს", partialNotice?.title, `შეკვეთის ნაწილი გაუქმდა #${data.orderId.slice(0, 8)}`);
  check("ნაწილობრივი გაუქმება მაღაზიას ასახელებს", partialNotice?.body.includes((await db.collection("vendors").doc(vendorA).get()).data().businessName), true);

  const cancelB = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId: vendorB, reason: `${TAG} დანარჩენი` },
  });
  check("მეორე მაღაზიის გაუქმება გავიდა", cancelB.status, 200);
  const full = (await orderRef.get()).data();
  check("ბოლო მაღაზიის შემდეგ შეკვეთა `refunded`-ია", full.paymentStatus, "refunded");
  check("დაბრუნებულის ჯამი მთელი თანხაა", full.refundedAmount, 152);
  check("ბოლო ნაწილის შემდეგ სრული გაუქმების სათაურია", (await cancelNotice())?.title, `შეკვეთა გაუქმდა #${data.orderId.slice(0, 8)}`);
}

/**
 * მყიდველის დაბრუნება: ვადა, მოთხოვნა, ადმინის რიგი, გატარება.
 *
 * ვადა აქ მთავარია. პირობების მე-10 მუხლი მყიდველს 14 დღეს აძლევს
 * ჩაბარებიდან, ანუ ჩაუბარებელზე დაბრუნება ჯერ არ ეხება, ვადაგასულზე კი
 * აღარ. ორივე კიდე სერვერზე მოწმდება და არა ღილაკის დამალვით.
 */
async function scenarioReturn({ customerToken, adminToken, vendorId, customerUid, adminUid }) {
  console.log("\n10. მყიდველის დაბრუნება");

  const productId = await makeProduct(vendorId, { stock: 3, price: 100 });
  const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);
  await pay(customerToken, data.orderId, true);

  const subRef = db
    .collection("orders")
    .doc(data.orderId)
    .collection("subOrders")
    .doc(vendorId);

  // ჩაბარებამდე დაბრუნება არ ეხება
  const early = await api(`/api/orders/${data.orderId}/return`, {
    token: customerToken,
    method: "POST",
    body: { vendorId, reason: `${TAG} ადრეული` },
  });
  check("ჩაბარებამდე დაბრუნება არ გადის", early.status, 409);

  const vendorToken = await idTokenFor(vendorId);
  for (const step of ["confirmed", "shipped", "delivered"]) {
    await api("/api/vendor/orders/status", {
      token: vendorToken,
      method: "POST",
      body: { orderId: data.orderId, vendorId, status: step },
    });
  }

  // მიზეზის გარეშე მოთხოვნა არ იგზავნება
  const noReason = await api(`/api/orders/${data.orderId}/return`, {
    token: customerToken,
    method: "POST",
    body: { vendorId, reason: "   " },
  });
  check("მიზეზის გარეშე არ გადის", noReason.status, 400);

  const asked = await api(`/api/orders/${data.orderId}/return`, {
    token: customerToken,
    method: "POST",
    body: { vendorId, reason: `${TAG} ზომა არ მოერგო` },
  });
  check("მყიდველმა დაბრუნება მოითხოვა", asked.status, 200);

  const requested = (await subRef.get()).data();
  check("მოთხოვნა ჩაიწერა", requested.returnRequested, true);
  check("მოთხოვნის დრო დაფიქსირდა", typeof requested.returnRequestedAt, "number");

  const repeat = await api(`/api/orders/${data.orderId}/return`, {
    token: customerToken,
    method: "POST",
    body: { vendorId, reason: `${TAG} ისევ` },
  });
  check("მეორედ მოთხოვნა აღარ გადის", repeat.status, 409);

  const queue = await api("/api/admin/orders/cancellations", {
    token: adminToken,
  });
  const row = (queue.data.rows ?? []).find(
    (item) => item.orderId === data.orderId && item.vendorId === vendorId
  );
  check("დაბრუნება ადმინის რიგში ჩანს", Boolean(row), true);
  check("რიგში დაბრუნებად არის მონიშნული", row?.kind, "return");
  // 1 × 100 პლუს მიტანა 5. ვენდორის წილი (85) აქ არასწორი ციფრია.
  check("მყიდველს დასაბრუნებელი თანხა სწორია", row?.refundAmount, 105);

  check("რიგში მაღაზიის დასტური ჯერ არ არის", row?.returnConfirmation, null);

  /* მაღაზიის დასტურის გარეშე დაბრუნება სერვერზეც უარდება, არა მხოლოდ
     ფანჯარაში: სხვაგვარად მყიდველი თანხასაც იღებდა და ნივთსაც იტოვებდა.
     ცარიელი მიზეზი გამონაკლისად არ ითვლება (დამკვეთის შენიშვნა, 30.10.2026). */
  const unconfirmed = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId },
  });
  check("მაღაზიის დასტურის გარეშე არ გადის", unconfirmed.status, 409);
  const blankReason = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, overrideReason: "   " },
  });
  check("ცარიელი მიზეზით გამონაკლისი არ გადის", blankReason.status, 409);
  /* ძველი ველი აღარაფერს ხსნის: ადრე ერთი ჩექბოქსი საკმარისი იყო */
  const legacyFlag = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, itemReturned: true },
  });
  check("ძველი itemReturned დასტურად აღარ ითვლება", legacyFlag.status, 409);
  const untouched = (await subRef.get()).data();
  check("უარის შემდეგ ჯერ ისევ რიგშია", untouched.returnRequested, true);
  check("უარის შემდეგ მარაგი არ შეცვლილა", (await readProduct(productId)).stock, 2);

  /* დასტური მხოლოდ თავად მაღაზიისგანაა: ადმინს თავისი გზა აქვს, მიზეზით */
  const receive = (token, body) =>
    api("/api/vendor/orders/return-received", { token, method: "POST", body });
  check(
    "ადმინი მაღაზიის სახელით ვერ ადასტურებს",
    (await receive(adminToken, { orderId: data.orderId, vendorId, verdict: "agree" })).status,
    403
  );
  check(
    "პასუხის გარეშე არ გადის",
    (await receive(vendorToken, { orderId: data.orderId, vendorId })).status,
    400
  );
  check(
    "უთანხმოება შენიშვნის გარეშე არ გადის",
    (await receive(vendorToken, { orderId: data.orderId, vendorId, verdict: "dispute", note: "  " })).status,
    409
  );
  const received = await receive(vendorToken, {
    orderId: data.orderId,
    vendorId,
    verdict: "agree",
    note: `${TAG} ყუთი გახსნილია, ნივთი ხელუხლებელია`,
  });
  check("მაღაზიამ ნივთის მიღება დაადასტურა", received.status, 200);
  const confirmed = (await subRef.get()).data();
  check("მაღაზიის თანხმობა ჩაიწერა", confirmed.returnConfirmation?.verdict, "agree");
  check("დასტურის შენიშვნა ჩაიწერა", confirmed.returnConfirmation?.note, `${TAG} ყუთი გახსნილია, ნივთი ხელუხლებელია`);
  check("დასტურის დრო ჩაიწერა", typeof confirmed.returnConfirmation?.at, "number");
  check("დასტური ფულს არ ამოძრავებს", confirmed.status, "delivered");
  check(
    "მეორედ დადასტურება არ გადის",
    (await receive(vendorToken, { orderId: data.orderId, vendorId, verdict: "agree" })).status,
    409
  );
  const adminConfirmNotes = (
    await db.collection("users").doc(adminUid).collection("notifications")
      .where("type", "==", "order.returnConfirmed").get()
  ).docs.map((doc) => doc.data()).filter((note) => note.title?.includes(data.orderId.slice(0, 8)));
  check(
    "ადმინს დასტურის შეტყობინება მიუვიდა",
    adminConfirmNotes.length > 0,
    true
  );
  check(
    "შეტყობინებაში მაღაზიის შენიშვნა ჩანს",
    adminConfirmNotes[0]?.body.includes("ყუთი გახსნილია"),
    true
  );
  check(
    "შეტყობინება თანხმობას ასახელებს",
    adminConfirmNotes[0]?.title.startsWith("მაღაზიამ ნივთი მიიღო, დაბრუნებას ეთანხმება"),
    true
  );
  const queueAfter = await api("/api/admin/orders/cancellations", { token: adminToken });
  const rowAfter = (queueAfter.data.rows ?? []).find(
    (item) => item.orderId === data.orderId && item.vendorId === vendorId
  );
  check("რიგში მაღაზიის თანხმობა ჩანს", rowAfter?.returnConfirmation?.verdict, "agree");

  const done = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId },
  });
  check("ადმინმა დაბრუნება გაატარა", done.status, 200);

  const settled = (await subRef.get()).data();
  check("ნივთის მიღება ჩაიწერა", typeof settled.returnReceivedAt, "number");
  check("დასტურით გატარებულზე გამონაკლისი არ ჩაიწერა", settled.returnOverride ?? null, null);
  check("მაღაზიის თანხმობა ისტორიაში რჩება", settled.returnConfirmation?.verdict, "agree");
  check("დაბრუნების ჩანაწერი სატესტოა", settled.refund?.method, "test");
  check("დაბრუნებული თანხა მიტანის ჩათვლითაა", settled.refund?.amount, 105);
  check("გატარებული რიგიდან ქრება", settled.returnRequested, false);
  check("სტატუსი გაუქმებულია", settled.status, "cancelled");
  /* დაბრუნებაზე მარაგი არ აღდგება: ნივთი მყიდველთან იყო და შეიძლება
     დაზიანებული დაბრუნდეს. ცოცხალ ტესტზე (20.10.2026) „დაზიანებული"
     მიზეზით დაბრუნებული ნივთი საიტზე ისევ გასაყიდად დადგა. */
  check("დაბრუნებაზე მარაგი არ აღდგა", (await readProduct(productId)).stock, 2);
  check("ბალანსი ნულია", await readVendorBalance(vendorId), 0);

  const latest = async (uid, type) =>
    (await db.collection("users").doc(uid).collection("notifications").where("type", "==", type).get())
      .docs.map((doc) => doc.data())
      .filter((note) => note.title?.includes(data.orderId.slice(0, 8)))
      .sort((a, b) => b.createdAt - a.createdAt)[0];
  const buyerNote = await latest(customerUid, "order.cancelled");
  check("მყიდველს „დაბრუნება დადასტურდა“ ეწერება", buyerNote?.title, `დაბრუნება დადასტურდა #${data.orderId.slice(0, 8)}`);
  const vendorNote = await latest(vendorId, "order.cancelled");
  check("ვენდორს „დაბრუნება დასრულდა“ ეწერება", vendorNote?.title, `დაბრუნება დასრულდა #${data.orderId.slice(0, 8)}`);
  check("ვენდორს ეწერება, რომ მარაგს თავად ზრდის", vendorNote?.body.includes("მარაგი თავად გაზარდეთ"), true);
  check("ვენდორს „მარაგი დაბრუნდა“ არ ეწერება", vendorNote?.body.includes("მარაგი დაბრუნდა"), false);
  check(
    "დახურულზე მაღაზიის დასტური აღარ გადის",
    (await receive(vendorToken, { orderId: data.orderId, vendorId, verdict: "agree" })).status,
    409
  );

  /* გამონაკლისი: მაღაზია არ პასუხობს, მყიდველს კი გაგზავნის ქვითარი აქვს.
     ადმინი მის გარეშე აბრუნებს, მაგრამ მიზეზი და მისი uid ინახება. */
  const silentProduct = await makeProduct(vendorId, { stock: 2, price: 40 });
  const silent = await checkout(customerToken, [{ productId: silentProduct, quantity: 1 }]);
  await pay(customerToken, silent.data.orderId, true);
  for (const step of ["confirmed", "shipped", "delivered"]) {
    await api("/api/vendor/orders/status", {
      token: vendorToken,
      method: "POST",
      body: { orderId: silent.data.orderId, vendorId, status: step },
    });
  }
  check(
    "მოთხოვნის გარეშე მაღაზიის დასტური არ გადის",
    (await receive(vendorToken, { orderId: silent.data.orderId, vendorId, verdict: "agree" })).status,
    409
  );
  await api(`/api/orders/${silent.data.orderId}/return`, {
    token: customerToken,
    method: "POST",
    body: { vendorId, reason: `${TAG} არ მოეწონა` },
  });
  const overridden = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: {
      orderId: silent.data.orderId,
      vendorId,
      overrideReason: `  ${TAG} მყიდველს გაგზავნის ქვითარი აქვს  `,
    },
  });
  check("ადმინმა მიზეზით გაატარა", overridden.status, 200);
  const silentSettled = (
    await db.collection("orders").doc(silent.data.orderId).collection("subOrders").doc(vendorId).get()
  ).data();
  check("გამონაკლისის მიზეზი ჩაიწერა", silentSettled.returnOverride?.reason, `${TAG} მყიდველს გაგზავნის ქვითარი აქვს`);
  check("გამონაკლისს ადმინის uid აწერია", silentSettled.returnOverride?.by, adminUid);
  check("გამონაკლისის დრო ჩაიწერა", typeof silentSettled.returnOverride?.at, "number");
  check("გამონაკლისით სტატუსი გაუქმებულია", silentSettled.status, "cancelled");
  check("გამონაკლისით თანხა დაბრუნდა", silentSettled.refund?.amount, 45);

  /* უთანხმოება: მაღაზიამ ნივთი მიიღო, მაგრამ ამბობს, რომ მყიდველთან
     დაზიანდა. ცოცხალ ტესტზე (01.11.2026) „დაზიანებული" მწვანედ ჩანდა და
     თანხა ჩვეულებრივ ბრუნდებოდა: ახლა ეს დავაა, და თანხა მხოლოდ ადმინის
     წერილობითი მიზეზით ბრუნდება. ცალკე მაღაზია, რომ მისი ბალანსი
     მომდევნო სცენარებს არ შეეხოს. */
  const disputeVendor = await makeVendor();
  const disputeToken = await idTokenFor(disputeVendor);
  const disputedOrder = async (price) => {
    const product = await makeProduct(disputeVendor, { stock: 2, price });
    const { data: placed } = await checkout(customerToken, [{ productId: product, quantity: 1 }]);
    await pay(customerToken, placed.orderId, true);
    for (const step of ["confirmed", "shipped", "delivered"]) {
      await api("/api/vendor/orders/status", {
        token: disputeToken,
        method: "POST",
        body: { orderId: placed.orderId, vendorId: disputeVendor, status: step },
      });
    }
    await api(`/api/orders/${placed.orderId}/return`, {
      token: customerToken,
      method: "POST",
      body: { vendorId: disputeVendor, reason: `${TAG} დაზიანებული მოვიდა` },
    });
    const said = await receive(disputeToken, {
      orderId: placed.orderId,
      vendorId: disputeVendor,
      verdict: "dispute",
      note: `${TAG} ეკრანი მყიდველთან გატყდა`,
    });
    return {
      orderId: placed.orderId,
      said,
      ref: db.collection("orders").doc(placed.orderId).collection("subOrders").doc(disputeVendor),
    };
  };
  const noteFor = async (uid, type, orderId) =>
    (await db.collection("users").doc(uid).collection("notifications").where("type", "==", type).get())
      .docs.map((doc) => doc.data())
      .find((note) => note.title?.includes(orderId.slice(0, 8)));
  const settle = (orderId, extra = {}) =>
    api("/api/admin/orders/cancellations", {
      token: adminToken,
      method: "POST",
      body: { orderId, vendorId: disputeVendor, ...extra },
    });

  const disputed = await disputedOrder(30);
  check("მაღაზიამ უთანხმოება დააფიქსირა", disputed.said.status, 200);
  check("უთანხმოება ჩაიწერა", (await disputed.ref.get()).data().returnConfirmation?.verdict, "dispute");
  check(
    "ადმინს უთანხმოების შეტყობინება მიუვიდა",
    (await noteFor(adminUid, "order.returnConfirmed", disputed.orderId))?.title.startsWith(
      "მაღაზია დაბრუნებას არ ეთანხმება"
    ),
    true
  );
  check("უთანხმოებაზე მიზეზის გარეშე არ გადის", (await settle(disputed.orderId)).status, 409);
  check(
    "უთანხმოებაზე ცარიელი მიზეზით არ გადის",
    (await settle(disputed.orderId, { overrideReason: "  " })).status,
    409
  );
  check("უარის შემდეგ ფული არ დაძრულა", (await disputed.ref.get()).data().status, "delivered");
  const decided = await settle(disputed.orderId, { overrideReason: `${TAG} ფოტოზე ჩანს, რომ ნაკლი თავიდანვე ჰქონდა` });
  check("ადმინმა უთანხმოებაზე მიზეზით გაატარა", decided.status, 200);
  const decidedSub = (await disputed.ref.get()).data();
  check("ადმინის მიზეზი ჩაიწერა", decidedSub.returnOverride?.reason, `${TAG} ფოტოზე ჩანს, რომ ნაკლი თავიდანვე ჰქონდა`);
  check("ადმინის uid ჩაიწერა", decidedSub.returnOverride?.by, adminUid);
  check("მაღაზიის უთანხმოება ისტორიაში რჩება", decidedSub.returnConfirmation?.verdict, "dispute");
  check("უთანხმოებაზე თანხა მიტანით დაბრუნდა", decidedSub.refund?.amount, 35);

  /* უარი უთანხმოებაზე: ნივთი უკვე მაღაზიაშია, ანუ ტექსტმა „მყიდველთან
     რჩება" აღარ უნდა თქვას, მაღაზიამ და მყიდველმა კი უნდა იცოდნენ, რომ ის
     უკან ბრუნდება. */
  const refused = await disputedOrder(25);
  const refusal = await settle(refused.orderId, {
    action: "reject",
    reason: `${TAG} ნივთი მყიდველთან დაზიანდა`,
  });
  check("ადმინმა უთანხმოებაზე უარი თქვა", refusal.status, 200);
  check(
    "მაღაზიას ეწერება, რომ ნივთი მყიდველს უკან გაუგზავნოს",
    (await noteFor(disputeVendor, "order.requestRejected", refused.orderId))?.body.includes(
      "მყიდველს უკან უნდა გაუგზავნოთ"
    ),
    true
  );
  check(
    "მყიდველს ეწერება, რომ ნივთი დაუბრუნდება",
    (await noteFor(customerUid, "order.requestRejected", refused.orderId))?.body.includes(
      "ნივთი მაღაზიიდან დაგიბრუნდებათ"
    ),
    true
  );
  check("უარზე ფული არ დაძრულა", (await refused.ref.get()).data().status, "delivered");

  /* ვადაგასული: ჩაბარების თარიღი 15 დღით უკან. ეს ერთადერთი ადგილია, სადაც
     თარიღს ხელით ვწერთ, რადგან 14 დღის ლოდინი ტესტში შეუძლებელია. */
  const second = await makeProduct(vendorId, { stock: 2, price: 50 });
  const late = await checkout(customerToken, [
    { productId: second, quantity: 1 },
  ]);
  await pay(customerToken, late.data.orderId, true);

  const lateSubRef = db
    .collection("orders")
    .doc(late.data.orderId)
    .collection("subOrders")
    .doc(vendorId);
  for (const step of ["confirmed", "shipped", "delivered"]) {
    await api("/api/vendor/orders/status", {
      token: vendorToken,
      method: "POST",
      body: { orderId: late.data.orderId, vendorId, status: step },
    });
  }
  await lateSubRef.update({
    deliveredAt: Date.now() - 15 * 24 * 60 * 60 * 1000,
  });

  const expired = await api(`/api/orders/${late.data.orderId}/return`, {
    token: customerToken,
    method: "POST",
    body: { vendorId, reason: `${TAG} დაგვიანებული` },
  });
  check("ვადის შემდეგ დაბრუნება არ გადის", expired.status, 409);

  // სხვისი შეკვეთის დაბრუნება არ გადის
  const stranger = await api(`/api/orders/${late.data.orderId}/return`, {
    token: adminToken,
    method: "POST",
    body: { vendorId, reason: `${TAG} სხვისი` },
  });
  check("სხვისი შეკვეთის დაბრუნება არ გადის", stranger.status, 409);
}

/**
 * შეტყობინებები: ვის რა მიუვიდა და მრიცხველი სწორად იზრდება თუ არა.
 *
 * მთავარი, რასაც აქ ვამოწმებ, არის ის, რომ შეტყობინება ფულს არ აფერხებს:
 * ის ტრანზაქციის შემდეგ იწერება, ანუ გადახდა და გაუქმება ისედაც გადის.
 * ამიტომ ყოველ ნაბიჯზე ჯერ ფულის შედეგი მოწმდება და მერე შეტყობინება.
 */
async function scenarioNotifications({
  customerToken,
  adminToken,
  vendorId,
  customerUid,
  adminUid,
}) {
  console.log("\n11. შეტყობინებები");

  const inbox = async (uid) => {
    const snap = await db
      .collection("users")
      .doc(uid)
      .collection("notifications")
      .orderBy("createdAt", "desc")
      .limit(20)
      .get();
    return snap.docs.map((d) => d.data());
  };
  const unread = async (uid) =>
    (await db.collection("users").doc(uid).get()).data()?.unreadNotifications ?? 0;

  const before = await unread(vendorId);

  const productId = await makeProduct(vendorId, { stock: 2, price: 40 });
  const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);

  // გადაუხდელ შეკვეთაზე ვენდორს შეტყობინება არ ეკუთვნის
  check(
    "გადახდამდე ვენდორს არაფერი მისვლია",
    (await unread(vendorId)) - before,
    0
  );

  await pay(customerToken, data.orderId, true);

  const vendorNotes = await inbox(vendorId);
  check("ვენდორს ახალი შეკვეთა შეატყობინა", vendorNotes[0]?.type, "order.paid");
  check("შეტყობინებას ბმული აქვს", vendorNotes[0]?.href, "/vendor/orders");
  check("ვენდორის შეტყობინებაში შეკვეთის ნომერია", vendorNotes[0]?.title, `ახალი შეკვეთა #${data.orderId.slice(0, 8)}`);
  check("ვენდორის შეტყობინება მყიდველს ასახელებს", vendorNotes[0]?.body.includes(`${TAG} მყიდველი`), true);
  check("წაუკითხავების მრიცხველი გაიზარდა", (await unread(vendorId)) - before, 1);
  check("წაუკითხავად იწერება", vendorNotes[0]?.read, false);

  /* მყიდველსაც უნდა მისვლოდეს ქვითარი. აქამდე გადახდის შემდეგ მას არაფერი
     მისდიოდა, ანუ სტუმარს ხელში არაფერი რჩებოდა. */
  const paidNotes = await inbox(customerUid);
  check("მყიდველს ქვითარი მისვლია", paidNotes[0]?.type, "order.paid");
  check("სათაური მყიდველის ენაზეა და ნომერი აქვს", paidNotes[0]?.title, `შეკვეთა მიღებულია #${data.orderId.slice(0, 8)}`);
  check("ქვითრის ტექსტი მაღაზიას ასახელებს", paidNotes[0]?.body.includes(`${TAG} მაღაზია`), true);
  /* შეკვეთის პირად გვერდზე და არა `/orders`-ზე: სია მხოლოდ იმ ბრაუზერში
     მუშაობს, სადაც შეკვეთა გაფორმდა (იხ. სცენარი 12). */
  check(
    "ბმული შეკვეთის პირად გვერდზეა",
    /^\/o\/[A-Za-z0-9]{8}$/.test(paidNotes[0]?.href ?? ""),
    true
  );
  /* ნივთების სია მხოლოდ წერილშია და ბაზაში არ იწერება: ზარის ჩამონათვალში
     ის უადგილოა და დოკუმენტსაც ტყუილად ბერავს. */
  check("ნივთების სია ბაზაში არ ჩაწერილა", paidNotes[0]?.lines, undefined);

  const vendorToken = await idTokenFor(vendorId);
  await api("/api/vendor/orders/status", {
    token: vendorToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, status: "confirmed" },
  });

  const customerNotes = await inbox(customerUid);
  check("მყიდველს სტატუსი შეატყობინა", customerNotes[0]?.type, "order.status");
  check(
    "ტექსტი მზა სახითაა და არა შაბლონად",
    customerNotes[0]?.title,
    `მაღაზიამ შეკვეთა დაადასტურა #${data.orderId.slice(0, 8)}`
  );
  check("სტატუსის ტექსტი მაღაზიას ასახელებს", customerNotes[0]?.body.includes(`${TAG} მაღაზია`), true);

  // ვენდორის გაუქმების მოთხოვნა ადმინს უნდა მისცეს ჩანაწერი
  const adminBefore = Date.now();
  await api("/api/vendor/orders/cancel-request", {
    token: vendorToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, reason: `${TAG} მარაგი გათავდა` },
  });
  const adminNotes = await inbox(adminUid);
  /* რაოდენობა არ გამოდგება: `inbox` ბოლო 20-ს კითხულობს, და სავსე ყუთში
     ახალი შეტყობინება რიცხვს აღარ ზრდის. ვამოწმებთ, რომ უახლესი სწორედ ესაა. */
  check(
    "ადმინს გაუქმების მოთხოვნა მისვლია",
    adminNotes[0]?.title?.includes(data.orderId.slice(0, 8)) && adminNotes[0]?.createdAt > adminBefore,
    true
  );
  check("ტიპი სწორია", adminNotes[0]?.type, "order.cancelRequested");
  check("ადმინის მოთხოვნის სათაურში ნომერია", adminNotes[0]?.title, `გაუქმების მოთხოვნა #${data.orderId.slice(0, 8)}`);
  check("ადმინის შეტყობინებაში მაღაზიის სატესტო ნიშანია", adminNotes[0]?.body.includes(`${TAG} მაღაზია`), true);

  // გატარებისას ორივე მხარეს ეუბნება
  const done = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId },
  });
  check("გაუქმება გატარდა", done.status, 200);
  check("მარაგი დაბრუნდა", (await readProduct(productId)).stock, 2);

  const afterCancel = await inbox(customerUid);
  check("მყიდველს გაუქმება შეატყობინა", afterCancel[0]?.type, "order.cancelled");
  check("ერთი მაღაზიის სრული გაუქმება ნაწილად არ იწოდება", afterCancel[0]?.title, `შეკვეთა გაუქმდა #${data.orderId.slice(0, 8)}`);
  check("გაუქმების ტექსტში მაღაზიაა", afterCancel[0]?.body.includes(`${TAG} მაღაზია`), true);
  const cancelledVendorNotice = (await inbox(vendorId))[0];
  check("ვენდორის გაუქმების სათაურში ნომერია", cancelledVendorNotice?.title, `შეკვეთა გაუქმდა #${data.orderId.slice(0, 8)}`);
  check("ვენდორის გაუქმების ტექსტში მყიდველია", cancelledVendorNotice?.body.includes(`${TAG} მყიდველი`), true);
  check(
    "თანხა ტექსტში წერია",
    afterCancel[0]?.body.includes("45"),
    true
  );

  /* მოდერაცია. ვენდორი აქამდე ვერ იგებდა, დაუმტკიცდა თუ უარი უთხრეს, და
     უარის მიზეზი მხოლოდ მაშინ უჩნდებოდა თვალში, თუ პანელში თავისით
     შევიდოდა. */
  const pending = await makeProduct(vendorId, {
    stock: 1,
    status: "pending",
    brand: BRAND_TAG,
  });

  const approved = await api("/api/admin/products/moderate", {
    token: adminToken,
    method: "POST",
    body: { productId: pending, action: "approve" },
  });
  check("ადმინმა პროდუქტი დაამტკიცა", approved.status, 200);
  check("სტატუსი შეიცვალა", (await readProduct(pending)).status, "approved");

  const afterApprove = await inbox(vendorId);
  check("ვენდორს დამტკიცება შეატყობინა", afterApprove[0]?.type, "product.approved");

  // ბრენდი ფილტრის სიაში სერვერიდან უნდა ჩაიწეროს
  const facets = (
    await db.collection("settings").doc("catalogFacets").get()
  ).data();
  check(
    "ბრენდი ფილტრის სიაში ჩაიწერა",
    (facets?.brands ?? []).includes(BRAND_TAG),
    true
  );

  const rejected = await makeProduct(vendorId, { stock: 1, status: "pending" });
  const noReason = await api("/api/admin/products/moderate", {
    token: adminToken,
    method: "POST",
    body: { productId: rejected, action: "reject" },
  });
  check("უარი მიზეზის გარეშე არ გადის", noReason.status, 400);

  await api("/api/admin/products/moderate", {
    token: adminToken,
    method: "POST",
    body: { productId: rejected, action: "reject", reason: `${TAG} ფოტო აკლია` },
  });
  const afterReject = await inbox(vendorId);
  check("ვენდორს უარი შეატყობინა", afterReject[0]?.type, "product.rejected");
  check(
    "მიზეზი შეტყობინებაშივე წერია",
    afterReject[0]?.body.includes("ფოტო აკლია"),
    true
  );

  /* ვენდორის შეჩერება და აღდგენა. დამტკიცება ვენდორისთვის ყველაზე
     მნიშვნელოვანი ამბავია და ის მას ვერსად იგებდა. */
  const suspended = await api("/api/admin/vendors/status", {
    token: adminToken,
    method: "POST",
    body: {
      vendorId,
      status: "suspended",
      reason: `${TAG} დოკუმენტები აკლია`,
    },
  });
  check("ადმინმა ვენდორი შეაჩერა", suspended.status, 200);
  check(
    "დამტკიცებული პროდუქტები დაიმალა",
    (await readProduct(pending)).status,
    "suspended"
  );

  const afterSuspend = await inbox(vendorId);
  check("ვენდორს შეჩერება შეატყობინა", afterSuspend[0]?.type, "vendor.suspended");
  check(
    "მიზეზი ტექსტში წერია",
    afterSuspend[0]?.body.includes("დოკუმენტები აკლია"),
    true
  );

  const restored = await api("/api/admin/vendors/status", {
    token: adminToken,
    method: "POST",
    body: { vendorId, status: "approved" },
  });
  check("ადმინმა ვენდორი აღადგინა", restored.status, 200);
  /* ზუსტად ის ბრუნდება, რაც დაიმალა. ფიქსირებული რიცხვი აქ არასწორი
     მტკიცება იქნებოდა: ვენდორს ამ წუთისთვის წინა სცენარების პროდუქტებიც
     აქვს, და მთავარი სწორედ ისაა, რომ ეს ორი რიცხვი ემთხვევა.

     `affected` სერვისების მოდულის შემდეგ ორ რიცხვს აბრუნებს
     (`{ products, services }`) და არა ერთს: შეჩერება ორივეს მალავს. */
  check("დამალული პროდუქტები დაბრუნდა", restored.data.affected, suspended.data.affected);
  check("დამალული იყო ერთი პროდუქტი მაინც", suspended.data.affected.products > 0, true);
  check(
    "პროდუქტი ისევ დამტკიცებულია",
    (await readProduct(pending)).status,
    "approved"
  );

  const afterApproveVendor = await inbox(vendorId);
  check(
    "ვენდორს დამტკიცება შეატყობინა",
    afterApproveVendor[0]?.type,
    "vendor.approved"
  );
  check(
    "მფლობელის როლი ვენდორია",
    (await db.collection("users").doc(vendorId).get()).data()?.role,
    "vendor"
  );
}

/* ---------- გაშვება ---------- */

async function scenarioOrderLink({ customerToken, customerUid, adminToken, vendorId }) {
  console.log("\n12. შეკვეთის პირადი ბმული");

  /* სტუმრად ნაყიდ შეკვეთამდე მყიდველს სხვა გზა არ აქვს: ბრაუზერის სესია
     იკარგება, `/orders` კი სხვა ანგარიშის შეკვეთებს აჩვენებს. ამიტომ
     ყველა შემოწმება აქ ტოკენის გარეშეა, ზუსტად ისე, როგორც ბმულს ხსნის
     ადამიანი, ვინც არსად არ არის შესული. */
  const productId = await makeProduct(vendorId, { stock: 3, price: 100 });
  const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);
  await pay(customerToken, data.orderId, true);

  const orderRef = db.collection("orders").doc(data.orderId);
  const subRef = orderRef.collection("subOrders").doc(vendorId);
  const order = (await orderRef.get()).data();
  const code = order.linkCode ?? "";
  check("გადახდისას ბმულის კოდი შეიქმნა", /^[A-Za-z0-9]{8}$/.test(code), true);
  check(
    "კოდი ამ შეკვეთაზე მიდის",
    (await db.collection("orderLinks").doc(code).get()).data()?.orderId,
    data.orderId
  );

  const notesOf = async (type) =>
    (
      await db
        .collection("users")
        .doc(customerUid)
        .collection("notifications")
        .where("type", "==", type)
        .get()
    ).docs.map((d) => d.data());

  const receipt = (await notesOf("order.paid")).find((note) => note.href?.includes(code));
  check("ქვითრის ბმული შეკვეთის გვერდზე მიდის", receipt?.href, `/o/${code}`);

  const page = await fetch(`${BASE_URL}/o/${code}`);
  const html = await page.text();
  check("გვერდი შესვლის გარეშე იხსნება", page.status, 200);
  check("გვერდზე შეკვეთის ნომერია", html.includes(data.orderId.slice(0, 8)), true);
  check("მყიდველის ტელეფონი გვერდზე არ ჩანს", html.includes(order.customerPhone), false);
  check("მისამართი გვერდზე არ ჩანს", html.includes(order.deliveryAddress), false);
  check("გვერდი საძიებოში არ ხვდება", html.includes("noindex"), true);
  /* თარიღი ბრაუზერზე და სერვერის სარტყელზე დამოუკიდებელი ფორმატით (J6, 8):
     ka-GE ყველა ბრაუზერს არ აქვს, Vercel კი UTC-ზე დგას. */
  check("თარიღი დდ.თთ.წწწწ, სს:წწ ფორმატშია", /\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/.test(html), true);
  check("გაუქმების ღილაკი ჩანს", html.includes("გადაიფიქრეთ?"), true);

  // შეკვეთის ნომერი ბმულად არ ვარგა: მას ვენდორიც და ბანკიც ხედავს
  for (const [label, path] of [
    ["არარსებული კოდი", "/o/AAAAAAAA"],
    ["შეკვეთის ნომერი", `/o/${data.orderId}`],
    ["ნაგავი", "/o/abc"],
  ]) {
    check(`${label}: 404`, (await fetch(`${BASE_URL}${path}`)).status, 404);
  }
  const unknown = await api("/api/o/AAAAAAAA", {
    method: "POST",
    body: { action: "cancel", vendorId, reason: "x" },
  });
  check("არარსებული კოდით მოთხოვნა არ გადის", unknown.status, 404);

  const noReason = await api(`/api/o/${code}`, {
    method: "POST",
    body: { action: "cancel", vendorId, reason: "  " },
  });
  check("მიზეზის გარეშე არ გადის", noReason.status, 400);

  const early = await api(`/api/o/${code}`, {
    method: "POST",
    body: { action: "return", vendorId, reason: `${TAG} ადრეული` },
  });
  check("ჩაბარებამდე დაბრუნება ბმულითაც არ გადის", early.status, 409);

  const asked = await api(`/api/o/${code}`, {
    method: "POST",
    body: { action: "cancel", vendorId, reason: `${TAG} გადავიფიქრე` },
  });
  check("ბმულით გაუქმება მოითხოვა, შესვლის გარეშე", asked.status, 200);
  const requested = (await subRef.get()).data();
  check("მოთხოვნა ჩაიწერა", requested.cancelRequested, true);
  check("მოთხოვნა მყიდველისაა", requested.cancelRequestedBy, "buyer");
  check("სტატუსი ჯერ არ შეცვლილა", requested.status, "new");

  const again = await api(`/api/o/${code}`, {
    method: "POST",
    body: { action: "cancel", vendorId, reason: `${TAG} მეორედ` },
  });
  check("მეორედ მოთხოვნა არ გადის", again.status, 409);

  /* ვენდორს დადასტურება შეუძლია, გაგზავნა კი არა: მოთხოვნის შემდეგ
     გაგზავნილი ამანათი მყიდველს მიუვიდოდა, ფული კი მაინც დაბრუნდებოდა. */
  const vendorToken = await idTokenFor(vendorId);
  const confirm = await api("/api/vendor/orders/status", {
    token: vendorToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, status: "confirmed" },
  });
  check("დადასტურება მოთხოვნის დროსაც გადის", confirm.status, 200);
  const ship = await api("/api/vendor/orders/status", {
    token: vendorToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, status: "shipped" },
  });
  check("გაგზავნა მოთხოვნის დროს არ გადის", ship.status, 409);
  check("ამანათი არ გასულა", (await subRef.get()).data().status, "confirmed");

  const queue = await api("/api/admin/orders/cancellations", { token: adminToken });
  const row = (queue.data.rows ?? []).find(
    (item) => item.orderId === data.orderId && item.vendorId === vendorId
  );
  check("მოთხოვნა ადმინის რიგშია", row?.kind, "cancel");
  check("რიგში მყიდველის მოთხოვნადაა", row?.requestedBy, "buyer");

  const done = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, reason: row?.reason },
  });
  check("ადმინმა გაატარა", done.status, 200);
  const settled = (await subRef.get()).data();
  check("ნაწილი გაუქმდა", settled.status, "cancelled");
  check("თანხის დაბრუნება ჩაიწერა", settled.refund?.method, "test");
  check("მარაგი დაბრუნდა", (await readProduct(productId)).stock, 3);

  const cancelNote = (await notesOf("order.cancelled")).find((note) => note.href === `/o/${code}`);
  check("გაუქმების შეტყობინებაც ბმულზე მიდის", Boolean(cancelNote), true);

  const after = await (await fetch(`${BASE_URL}/o/${code}`)).text();
  check("გვერდი ამბობს, რომ თანხა დაბრუნდა", after.includes("დაბრუნდა იმ ბარათზე"), true);
  // ჯამიც ამბობს: გადახდილი, დაბრუნებული, საბოლოოდ გადახდილი (j6-flows F7)
  check("ჯამში დაბრუნებული ცალკე ჩანს", after.includes("დაბრუნდა ბარათზე"), true);
  check("ჯამში დარჩენილი ჩანს", after.includes("საბოლოოდ გადახდილი"), true);
  check("გაუქმების ღილაკი აღარ ჩანს", after.includes("გადაიფიქრეთ?"), false);

  /* დაბრუნებაც ბმულით: მეორე შეკვეთა, ბოლომდე მიყვანილი. */
  const second = await checkout(customerToken, [{ productId, quantity: 1 }]);
  await pay(customerToken, second.data.orderId, true);
  const secondCode = (await db.collection("orders").doc(second.data.orderId).get()).data().linkCode;
  check("ყოველ შეკვეთას თავისი კოდი აქვს", Boolean(secondCode) && secondCode !== code, true);
  for (const step of ["confirmed", "shipped", "delivered"]) {
    await api("/api/vendor/orders/status", {
      token: vendorToken,
      method: "POST",
      body: { orderId: second.data.orderId, vendorId, status: step },
    });
  }
  const statusNote = (await notesOf("order.status")).find((note) => note.href === `/o/${secondCode}`);
  check("სტატუსის შეტყობინებაც ბმულზე მიდის", Boolean(statusNote), true);

  const returned = await api(`/api/o/${secondCode}`, {
    method: "POST",
    body: { action: "return", vendorId, reason: `${TAG} ზომა არ მოერგო` },
  });
  check("ბმულით დაბრუნება მოითხოვა", returned.status, 200);
  const secondSub = await db
    .collection("orders")
    .doc(second.data.orderId)
    .collection("subOrders")
    .doc(vendorId)
    .get();
  check("დაბრუნების მოთხოვნა ჩაიწერა", secondSub.data().returnRequested, true);

  /* კოდი შეკვეთას ეკუთვნის და არა მყიდველს: სხვა ნაწილი მისით არ იხსნება. */
  const foreign = await api(`/api/o/${code}`, {
    method: "POST",
    body: { action: "return", vendorId: "not-a-vendor", reason: `${TAG} სხვისი` },
  });
  check("კოდით სხვა ნაწილი არ იხსნება", foreign.status, 409);
}

async function scenarioReject({ customerToken, customerUid, adminToken, vendorId }) {
  console.log("\n13. მოთხოვნაზე უარი");

  /* აქამდე ადმინს მხოლოდ „დადასტურება" ჰქონდა, ანუ უსაფუძვლო მოთხოვნა
     რიგში სამუდამოდ რჩებოდა და ვენდორს გაგზავნა ებლოკებოდა. */
  const productId = await makeProduct(vendorId, { stock: 3, price: 100 });
  const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);
  await pay(customerToken, data.orderId, true);

  const orderRef = db.collection("orders").doc(data.orderId);
  const subRef = orderRef.collection("subOrders").doc(vendorId);
  const code = (await orderRef.get()).data().linkCode;
  const reject = (body, token = adminToken) =>
    api("/api/admin/orders/cancellations", {
      token,
      method: "POST",
      body: { action: "reject", orderId: data.orderId, vendorId, ...body },
    });

  check("მოთხოვნის გარეშე უარი არ გადის", (await reject({ reason: `${TAG} არაფერი` })).status, 409);

  const asked = await api(`/api/o/${code}`, {
    method: "POST",
    body: { action: "cancel", vendorId, reason: `${TAG} გადავიფიქრე` },
  });
  check("მყიდველმა გაუქმება მოითხოვა", asked.status, 200);

  check("მყიდველს უარის თქმა არ შეუძლია", (await reject({ reason: `${TAG} x` }, customerToken)).status, 403);
  check("მიზეზის გარეშე უარი არ გადის", (await reject({ reason: "  " })).status, 400);

  /* ბანკისთვის უკვე გაგზავნილ დაბრუნებაზე უარი რიგიდან ამოიღებდა ერთადერთ
     ჩანაწერს, რომელიც ამბობს, რომ ფული შეიძლება გზაშია. */
  await subRef.update({ refundStartedAt: Date.now() });
  check("ბანკში დაწყებულ დაბრუნებაზე უარი არ გადის", (await reject({ reason: `${TAG} გვიან` })).status, 409);
  await subRef.update({ refundStartedAt: null });

  const balanceBefore = await readVendorBalance(vendorId);
  const rejected = await reject({ reason: `${TAG} ამანათი უკვე შეფუთულია` });
  check("ადმინმა უარი თქვა", rejected.status, 200);

  const after = (await subRef.get()).data();
  check("მოთხოვნა დაიხურა", after.cancelRequested, false);
  check("უარი ჩანაწერზე დარჩა", after.rejectedRequest?.kind, "cancel");
  check("უარი მყიდველის მოთხოვნაზეა", after.rejectedRequest?.by, "buyer");
  check("მიზეზი შეინახა", after.rejectedRequest?.reason, `${TAG} ამანათი უკვე შეფუთულია`);
  check("შეკვეთა ცოცხალია", after.status, "new");
  check("ფული არ შეხებია", await readVendorBalance(vendorId), balanceBefore);
  check("მარაგი არ დაბრუნებულა", (await readProduct(productId)).stock, 2);

  const queue = await api("/api/admin/orders/cancellations", { token: adminToken });
  check(
    "რიგიდან გაქრა",
    (queue.data.rows ?? []).some((row) => row.orderId === data.orderId),
    false
  );

  const notes = (
    await db
      .collection("users")
      .doc(customerUid)
      .collection("notifications")
      .where("type", "==", "order.requestRejected")
      .get()
  ).docs.map((d) => d.data());
  check("მყიდველს უარი ეცნობა", notes.some((note) => note.href === `/o/${code}`), true);

  const page = await (await fetch(`${BASE_URL}/o/${code}`)).text();
  check("უარი შეკვეთის გვერდზე ჩანს", page.includes("გაუქმების მოთხოვნა არ დაკმაყოფილდა"), true);

  // ვენდორს გაგზავნა ისევ შეუძლია
  const vendorToken = await idTokenFor(vendorId);
  for (const step of ["confirmed", "shipped"]) {
    const moved = await api("/api/vendor/orders/status", {
      token: vendorToken,
      method: "POST",
      body: { orderId: data.orderId, vendorId, status: step },
    });
    check(`უარის შემდეგ „${step}" გადის`, moved.status, 200);
  }

  const late = await api(`/api/o/${code}`, {
    method: "POST",
    body: { action: "cancel", vendorId, reason: `${TAG} გვიან` },
  });
  check("გაგზავნის შემდეგ გაუქმება აღარ გადის", late.status, 409);

  await api("/api/vendor/orders/status", {
    token: vendorToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, status: "delivered" },
  });
  const returned = await api(`/api/o/${code}`, {
    method: "POST",
    body: { action: "return", vendorId, reason: `${TAG} ზომა` },
  });
  check("ახალი მოთხოვნა უარის შემდეგაც გადის", returned.status, 200);
  check("ახალი მოთხოვნა ძველ უარს ასუფთავებს", (await subRef.get()).data().rejectedRequest, null);
}

/**
 * მაღაზია გაუქმებას ითხოვს: მყიდველი მაშინვე იგებს, ადმინი უარს ვერ ამბობს,
 * გადაფიქრება კი ვენდორის ხელშია (j6-flows F5).
 *
 * ადრე მყიდველს მისი გაუქმების ღილაკი უბრალოდ უქრებოდა, ადმინს კი უარის
 * თქმა შეეძლო, თუმცა ნივთის გაგზავნას ვენდორს ვერ დააძალებდა.
 */
async function scenarioShopCancels({ customerToken, customerUid, adminToken }) {
  console.log("\n16. მაღაზიის გაუქმება: მყიდველი იგებს, გადაფიქრება ვენდორისაა");

  const vendorId = await makeVendor({ deliveryFee: 0 });
  const productId = await makeProduct(vendorId, { stock: 3, price: 100 });
  const vendorToken = await idTokenFor(vendorId);
  const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);
  await pay(customerToken, data.orderId, true);

  const orderRef = db.collection("orders").doc(data.orderId);
  const subRef = orderRef.collection("subOrders").doc(vendorId);
  const code = (await orderRef.get()).data().linkCode;
  const buyerNotes = async (type) =>
    (
      await db
        .collection("users")
        .doc(customerUid)
        .collection("notifications")
        .where("type", "==", type)
        .get()
    ).docs
      .map((d) => d.data())
      .filter((note) => note.href === `/o/${code}`);
  const ask = () =>
    api("/api/vendor/orders/cancel-request", {
      token: vendorToken,
      method: "POST",
      body: { orderId: data.orderId, vendorId, reason: `${TAG} შინაგანი მიზეზი` },
    });
  const takeBack = () =>
    api("/api/vendor/orders/cancel-request", {
      token: vendorToken,
      method: "DELETE",
      body: { orderId: data.orderId, vendorId },
    });

  check("მაღაზიამ გაუქმება მოითხოვა", (await ask()).status, 200);
  check("მყიდველს მაშინვე ეცნობა", (await buyerNotes("order.cancelRequested")).length, 1);

  const page = await (await fetch(`${BASE_URL}/o/${code}`)).text();
  check("შეკვეთის გვერდზე ჩანს", page.includes("მაღაზია ამ ნაწილს ვერ გამოგიგზავნით"), true);
  check("მაღაზიის მიზეზი მყიდველს არ უჩანს", page.includes("შინაგანი მიზეზი"), false);

  const rejected = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { action: "reject", orderId: data.orderId, vendorId, reason: `${TAG} არა` },
  });
  check("მაღაზიის მოთხოვნაზე უარი არ გადის", rejected.status, 409);
  check("მოთხოვნა ადგილზეა", (await subRef.get()).data().cancelRequested, true);

  check("სხვას მოხსნა არ შეუძლია", (
    await api("/api/vendor/orders/cancel-request", {
      token: customerToken,
      method: "DELETE",
      body: { orderId: data.orderId, vendorId },
    })
  ).status, 403);

  check("ვენდორმა მოთხოვნა მოხსნა", (await takeBack()).status, 200);
  const open = (await subRef.get()).data();
  check("მოთხოვნა დაიხურა", open.cancelRequested, false);
  check("ვინ ითხოვდა, წაიშალა", open.cancelRequestedBy ?? null, null);
  check(
    "მყიდველს ეცნობა, რომ შეკვეთა გრძელდება",
    (await buyerNotes("order.status")).some((note) => note.title === `შეკვეთა გრძელდება #${data.orderId.slice(0, 8)}`),
    true
  );
  check("მეორედ მოხსნა აღარ გადის", (await takeBack()).status, 409);

  /* AD1: ადმინის ფანჯარა მოხსნამდე გაიხსნა და ახლა აჭერს. მოთხოვნა აღარ
     არის, ანუ არც თანხა უნდა დაბრუნდეს და არც შეკვეთა გაუქმდეს. */
  const stale = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId },
  });
  check("მოხსნილ მოთხოვნაზე დადასტურება არ გადის", stale.status, 409);
  check("მიზეზი გვერდის განახლებას ითხოვს", stale.data.error?.includes("განაახლეთ გვერდი"), true);
  const kept = (await subRef.get()).data();
  check("შეკვეთა ცოცხალია", kept.status !== "cancelled", true);
  check("დაბრუნების ჩანაწერი არ გაჩენილა", kept.refund ?? null, null);
  check("მარაგი არ დაბრუნებულა", (await readProduct(productId)).stock, 2);
  check("შეკვეთაზე არაფერი დაბრუნებულა", (await orderRef.get()).data().refundedAmount ?? 0, 0);

  // მეორე მოთხოვნა, ამჯერად ადმინი ადასტურებს: მრიცხველი იზრდება
  check("ხელახლა მოითხოვა", (await ask()).status, 200);
  const done = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId },
  });
  check("ადმინმა დაადასტურა", done.status, 200);
  check(
    "მაღაზიის გაუქმება დაითვალა",
    (await db.collection("vendors").doc(vendorId).get()).data().cancelCount,
    1
  );
  check("გაუქმებულზე მოხსნა აღარ გადის", (await takeBack()).status, 409);
}

/**
 * ადმინის ინდივიდუალური პირობები checkout-ში მართლა მოქმედებს (j6-admin AD5).
 *
 * ადრე ადმინის ფორმა ძველ `deliveryFee`-ს წერდა, checkout კი ზონებს
 * კითხულობს: ადმინის 6 ლარი იგნორირდებოდა და მყიდველი 5-ს იხდიდა.
 */
async function scenarioAdminTerms({ customerToken, adminToken }) {
  console.log("\n17. ადმინის პირობები: ზონური ტარიფი checkout-ში");

  const vendorId = await makeVendor({
    deliveryFee: null,
    delivery: { tbilisi: 5, regions: 8, freeOver: 100 },
  });
  const productId = await makeProduct(vendorId, { stock: 3, price: 20 });
  const terms = (body) =>
    api("/api/admin/vendors/terms", { token: adminToken, method: "POST", body: { vendorId, ...body } });

  check("ტარიფის ჭერს ზემოთ არ გადის", (await terms({
    commissionPercent: null,
    delivery: { tbilisi: 999, regions: 8 },
  })).status, 400);
  check("სხვას პირობების შეცვლა არ შეუძლია", (await api("/api/admin/vendors/terms", {
    token: customerToken,
    method: "POST",
    body: { vendorId, commissionPercent: 0 },
  })).status, 403);

  const saved = await terms({ commissionPercent: 12, delivery: { tbilisi: 6, regions: 8 } });
  check("ადმინმა პირობები შეინახა", saved.status, 200);
  check("პასუხი ახალ ტარიფს აბრუნებს", saved.data.terms?.delivery?.tbilisi, 6);
  const vendor = (await db.collection("vendors").doc(vendorId).get()).data();
  check("თბილისი 6 ლარია", vendor.delivery.tbilisi, 6);
  check("უფასო მიტანის ზღვარი ხელუხლებელია", vendor.delivery.freeOver, 100);
  check("საკომისიო 12", vendor.commissionPercent, 12);
  const note = (await db.collection("users").doc(vendorId).collection("notifications")
    .where("type", "==", "vendor.terms").get()).docs[0]?.data();
  check("მაღაზიამ ცვლილება გაიგო", note?.body.includes("მიტანა თბილისში: 6 ₾"), true);

  const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);
  const sub = (await db.collection("orders").doc(data.orderId)
    .collection("subOrders").doc(vendorId).get()).data();
  check("checkout ადმინის 6 ლარს იყენებს", sub.deliveryFee, 6);
  check("შეკვეთის ჯამი 20 + 6", data.totalAmount, 26);

  /* მაღაზიის გვერდი ადმინისთვის: ნივთები სტატუსებით და ბოლო შეკვეთები.
     შეკვეთა გადახდამდე სიაში არ ჩანს, ამიტომ ჯერ გადახდა. */
  await pay(customerToken, data.orderId, true);
  check("მაღაზიის გვერდი სხვას არ ეხსნება", (await api(`/api/admin/vendors/${vendorId}/overview`, {
    token: customerToken,
  })).status, 403);
  const overview = await api(`/api/admin/vendors/${vendorId}/overview`, { token: adminToken });
  check("მაღაზიის გვერდი იხსნება", overview.status, 200);
  check("საიტზე მდგარი პროდუქტი დაითვალა", overview.data.listings?.products.approved, 1);
  check("ბოლო შეკვეთებში ეს შეკვეთაა", overview.data.recentOrders?.[0]?.orderId, data.orderId);
  check("ფული გადარიცხვების ფუნქციით ითვლება", typeof overview.data.money?.nextPayout, "number");
  check("უცნობი მაღაზია 404", (await api("/api/admin/vendors/no-such-vendor/overview", {
    token: adminToken,
  })).status, 404);

  /* მიტანის გარეშე შენახვა ზონებს არ ეხება: შეუვსებელ ძველ ვენდორზე
     ცარიელი ჩაწერა თბილისში მიტანას ჩართავდა. */
  const legacyId = await makeVendor({ deliveryFee: 5 });
  check("მხოლოდ საკომისიო ინახება", (await api("/api/admin/vendors/terms", {
    token: adminToken,
    method: "POST",
    body: { vendorId: legacyId, commissionPercent: 9 },
  })).status, 200);
  const legacy = (await db.collection("vendors").doc(legacyId).get()).data();
  check("ზონები არ გაჩენილა", legacy.delivery ?? null, null);
  check("ძველი ტარიფი ადგილზეა", legacy.deliveryFee, 5);
}

/**
 * ფულის ველები თეთრამდე ზუსტია, თეთრიან ფასებზეც.
 *
 * ყველა სხვა სცენარი მთელ ლარებს იყენებს, და სწორედ ამიტომ ვერცერთმა ვერ
 * დაიჭირა, რომ `FieldValue.increment` ჯამს არ ამრგვალებს: ცოცხალ ტესტზე
 * ბალანსში 0.10-ის ნაცვლად 0.0999… ჩაიწერა. ფასები შერჩეულია ისე, რომ
 * ძველ კოდზე ყოველი შემოწმება ჩავარდეს (გაზომილია): სამი გადახდის შემდეგ
 * ბალანსი 0.8999999999999999 იქნებოდა, ორი მაღაზიის დაბრუნება
 * 0.30000000000000004, გატარების შემდეგ ბალანსი -1.1e-16, ვალის ნაშთი კი
 * 0.08999999999999997. ექვსივე ადგილი, სადაც ფულის ველი იცვლება, აქ გადის.
 * `check` რიცხვს `JSON.stringify`-ით ადარებს, ანუ ნარჩენი ჩავარდნაა და
 * არა „თითქმის სწორი".
 */
async function scenarioMoneyRounding({ customerToken, adminToken }) {
  console.log("\n18. ფულის ველები თეთრამდე ზუსტია");

  const vendorA = await makeVendor({
    deliveryFee: 0,
    commissionPercent: 10,
    iban: "GE29TB8888888888888888",
  });
  const vendorB = await makeVendor({ deliveryFee: 0, commissionPercent: 10 });
  const cheapA = await makeProduct(vendorA, { stock: 5, price: 0.1 });
  const dearA = await makeProduct(vendorA, { stock: 5, price: 0.8 });
  const cheapB = await makeProduct(vendorB, { stock: 5, price: 0.2 });

  const vendorDoc = async (id) => (await db.collection("vendors").doc(id).get()).data();
  const mature = (orderId) =>
    db.collection("orders").doc(orderId).collection("subOrders").doc(vendorA)
      .update({ payoutEligibleAt: Date.now() - 1000 });
  const cancel = async (orderId, vendorId) => {
    await askCancel(orderId, vendorId);
    return api("/api/admin/orders/cancellations", {
      token: adminToken,
      method: "POST",
      body: { orderId, vendorId, reason: `${TAG} თეთრები` },
    });
  };
  const payout = () =>
    api("/api/admin/payouts", { token: adminToken, method: "POST", body: { vendorId: vendorA } });

  // 1. სამი გადახდა: 0.09 + 0.09 + 0.72
  const mixed = await checkout(customerToken, [
    { productId: cheapA, quantity: 1 },
    { productId: cheapB, quantity: 1 },
  ]);
  const second = await checkout(customerToken, [{ productId: cheapA, quantity: 1 }]);
  const third = await checkout(customerToken, [{ productId: dearA, quantity: 1 }]);
  check("ორი მაღაზია, 0.10 + 0.20", mixed.data.totalAmount, 0.3);
  for (const order of [mixed, second, third]) {
    await pay(customerToken, order.data.orderId, true);
  }
  check("სამი გადახდის შემდეგ ბალანსი 0.9", (await vendorDoc(vendorA)).pendingBalance, 0.9);
  check("მეორე მაღაზიის ბალანსი 0.18", (await vendorDoc(vendorB)).pendingBalance, 0.18);

  // 2. ორი მაღაზიის შეკვეთის გაუქმება გადარიცხვამდე
  check("პირველი წილი გაუქმდა", (await cancel(mixed.data.orderId, vendorA)).status, 200);
  check("მეორე წილი გაუქმდა", (await cancel(mixed.data.orderId, vendorB)).status, 200);
  check(
    "შეკვეთაზე დაბრუნდა 0.3",
    (await db.collection("orders").doc(mixed.data.orderId).get()).data().refundedAmount,
    0.3
  );
  check("გაუქმების შემდეგ ბალანსი 0.81", (await vendorDoc(vendorA)).pendingBalance, 0.81);
  check("მეორე მაღაზიის ბალანსი ნულია", (await vendorDoc(vendorB)).pendingBalance, 0);

  // 3. გატარება
  await mature(second.data.orderId);
  await mature(third.data.orderId);
  const firstPayout = await payout();
  check("გატარდა 0.81", firstPayout.data.payout?.amount, 0.81);
  check("გატარების შემდეგ ბალანსი ზუსტად ნულია", (await vendorDoc(vendorA)).pendingBalance, 0);

  // 4. გატარებულის გაუქმება: ვალი 0.09 + 0.72
  check("გატარებულის პირველი გაუქმება", (await cancel(second.data.orderId, vendorA)).status, 200);
  check("გატარებულის მეორე გაუქმება", (await cancel(third.data.orderId, vendorA)).status, 200);
  check("ვალი 0.81", (await vendorDoc(vendorA)).payoutDebt, 0.81);

  // 5. ახალი გაყიდვა ვალს ფარავს: 0.81 - 0.72
  const fourth = await checkout(customerToken, [{ productId: dearA, quantity: 1 }]);
  await pay(customerToken, fourth.data.orderId, true);
  check("ახალი გაყიდვის შემდეგ ბალანსი 0.72", (await vendorDoc(vendorA)).pendingBalance, 0.72);
  await mature(fourth.data.orderId);
  const covered = await payout();
  check("ვალმა მთელი გაყიდვა შთანთქა", covered.data.payout?.amount, 0);
  check("ჟურნალში ჩამოჭრა 0.72", covered.data.payout?.debtApplied, 0.72);
  const after = await vendorDoc(vendorA);
  check("ვალის ნაშთი ზუსტად 0.09", after.payoutDebt, 0.09);
  check("ბოლოს ბალანსი ზუსტად ნულია", after.pendingBalance, 0);
}

/** ყველა სატესტო შეკვეთის მოვლენას ნომერი და მონაწილე უნდა მიჰყვებოდეს. */
async function scenarioNoticeContext() {
  console.log("\n17. შეკვეთის შეტყობინებების კონტექსტი ყველა როლისთვის");
  const users = await taggedDocs("users", "displayName");
  const notes = [];
  for (const user of users) {
    const snap = await user.ref.collection("notifications").get();
    notes.push(...snap.docs.map((doc) => doc.data())
      .filter((note) => note.type.startsWith("order.")));
  }
  check("შეკვეთის მოვლენები შემოწმდა", notes.length > 0, true);
  check("ყველა მოვლენის სათაურში მოკლე ნომერია", notes.every((note) => /#[A-Za-z0-9]{8}$/.test(note.title)), true);
  check("ყველა მოვლენა მონაწილეს ასახელებს", notes.every((note) => note.body.includes(TAG)), true);
}

async function main() {
  console.log(`შეკვეთის ნაკადის შემოწმება: ${BASE_URL}`);

  const health = await fetch(BASE_URL).catch(() => null);
  if (!health) {
    console.error(
      `\n${BASE_URL} არ პასუხობს. ჯერ გაუშვი \`npm run dev\` ცალკე ტერმინალში.`
    );
    process.exit(1);
  }

  /* წინა გაშვების ნარჩენი ჯერ ილაგება. ეს არ არის ზედმეტი სიფრთხილე:
     ნარჩენი პროდუქტი `approved` სტატუსით ლაივ კატალოგში დგას. */
  await sweep("წინა გაშვების ნარჩენები");

  const context = await setup();

  await scenarioStockAndInStock(context);
  await scenarioExpiry(context);
  await scenarioCancel(context);
  await scenarioDeletedProduct(context);
  await scenarioDuplicateItems(context);
  await scenarioDeliveryFees(context);
  await scenarioContact(context);
  await scenarioSuspendedVendor(context);
  await scenarioPayout(context);
  await scenarioPayoutDebt(context);
  await scenarioReturn(context);
  await scenarioNotifications(context);
  await scenarioOrderLink(context);
  await scenarioReject(context);
  await scenarioPartialRefund(context);
  await scenarioSuspendedFulfils(context);
  await scenarioShopCancels(context);
  await scenarioAdminTerms(context);
  await scenarioMoneyRounding(context);
  await scenarioNoticeContext();
  await scenarioThread(context);
  await scenarioPayoutAccount(context);
  await scenarioStaleOrders(context);
  await scenarioThreadPhotos(context);
  await scenarioUploadSigning(context);
}

/**
 * მოთხოვნის მიმოწერა: მყიდველი ბმულიდან, მაღაზია პანელიდან, ადმინი რიგიდან.
 *
 * დამკვეთის შენიშვნიდან (30.10.2026): დეტალები ტელეფონით თანხმდებოდა და
 * დავის დროს კვალი არ რჩებოდა. აქ მოწმდება ის, რაზეც მტკიცებულება დგას:
 * წერილი მხოლოდ ღია მოთხოვნაზე იწერება, მხოლოდ თავისი მხრიდან, ბრაუზერიდან
 * ვერავინ კითხულობს, და დახურვის შემდეგ ის რჩება.
 */
async function scenarioThread({ customerToken, adminToken, vendorId, customerUid, adminUid }) {
  console.log("\n19. მოთხოვნის მიმოწერა");

  const productId = await makeProduct(vendorId, { stock: 2, price: 20 });
  const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);
  await pay(customerToken, data.orderId, true);

  const orderRef = db.collection("orders").doc(data.orderId);
  const subRef = orderRef.collection("subOrders").doc(vendorId);
  const threadId = `${data.orderId}__${vendorId}`;
  const vendorToken = await idTokenFor(vendorId);
  const code = (await orderRef.get()).data().linkCode;
  check("შეკვეთას პირადი ბმული აქვს", typeof code, "string");

  const buyerSay = (text, link = code) =>
    api(`/api/o/${link}/messages`, { method: "POST", body: { vendorId, text } });
  const vendorSay = (text, token = vendorToken) =>
    api("/api/vendor/orders/messages", { token, method: "POST", body: { orderId: data.orderId, vendorId, text } });
  const adminSay = (text, token = adminToken) =>
    api("/api/admin/orders/messages", { token, method: "POST", body: { orderId: data.orderId, vendorId, text } });
  const query = new URLSearchParams({ orderId: data.orderId, vendorId });

  // მოთხოვნის გარეშე მიმოწერა არ იწყება: ეს ზოგადი ჩატი არ არის
  check("მოთხოვნის გარეშე მყიდველი ვერ წერს", (await buyerSay(`${TAG} გამარჯობა`)).status, 409);
  check("მოთხოვნის გარეშე მაღაზია ვერ წერს", (await vendorSay(`${TAG} გამარჯობა`)).status, 409);
  check("მოთხოვნის გარეშე ადმინიც ვერ წერს", (await adminSay(`${TAG} გამარჯობა`)).status, 409);
  check("არარსებული ბმული უარდება", (await buyerSay(`${TAG} x`, "ZZZZZZZZ")).status, 404);

  const asked = await api(`/api/o/${code}`, {
    method: "POST",
    body: { action: "cancel", vendorId, reason: `${TAG} გადავიფიქრე` },
  });
  check("მყიდველმა გაუქმება ბმულიდან მოითხოვა", asked.status, 200);

  check("ცარიელი წერილი არ გადის", (await buyerSay("   \n  ")).status, 400);
  const first = await buyerSay(`${TAG} როდის დამიბრუნდება თანხა?`);
  check("მყიდველის წერილი გავიდა", first.status, 200);
  check("პასუხში ერთი წერილია", first.data.messages?.length, 1);
  check("წერილი მყიდველისაა", first.data.messages?.[0]?.from, "buyer");
  check("მყიდველს ფოსტის ნიშანი არ უბრუნდება", first.data.buyerHasEmail, undefined);
  const repeat = await buyerSay(`${TAG} როდის დამიბრუნდება თანხა?`);
  check("ორჯერ დაჭერა მეორე წერილს არ წერს", repeat.data.messages?.length, 1);

  // ყველა მხარე მხოლოდ თავისი გზით
  const otherVendor = await makeVendor();
  const otherToken = await idTokenFor(otherVendor);
  check(
    "სხვა მაღაზია მიმოწერას ვერ კითხულობს",
    (await api(`/api/vendor/orders/messages?${query}`, { token: otherToken })).status,
    403
  );
  check("მყიდველი მაღაზიის სახელით ვერ წერს", (await vendorSay(`${TAG} x`, customerToken)).status, 403);
  check("მაღაზია ადმინის სახელით ვერ წერს", (await adminSay(`${TAG} x`, vendorToken)).status, 403);
  check(
    "შესვლის გარეშე მაღაზიის გზა დაკეტილია",
    (await api("/api/vendor/orders/messages", { method: "POST", body: { orderId: data.orderId, vendorId, text: "x" } })).status,
    401
  );

  const vendorRead = await api(`/api/vendor/orders/messages?${query}`, { token: vendorToken });
  check("მაღაზია მიმოწერას კითხულობს", vendorRead.data.messages?.length, 1);
  check("მაღაზიისთვის მიმოწერა ღიაა", vendorRead.data.open, true);
  check("მაღაზიამ იცის, აქვს თუ არა მყიდველს ფოსტა", typeof vendorRead.data.buyerHasEmail, "boolean");

  const vendorReply = await vendorSay(`${TAG} ${"ა".repeat(1500)}`);
  check("მაღაზიის პასუხი გავიდა", vendorReply.status, 200);
  check("გრძელი წერილი 1000 სიმბოლოზე იჭრება", vendorReply.data.messages?.[1]?.text.length, 1000);
  const adminReply = await adminSay(`${TAG} თანხა 3 დღეში დაბრუნდება`);
  check("ადმინის პასუხი გავიდა", adminReply.status, 200);
  check(
    "წერილების რიგი შენარჩუნებულია",
    adminReply.data.messages?.map((message) => message.from).join(","),
    "buyer,vendor,admin"
  );

  const stored = (await db.collection("requestThreads").doc(threadId).get()).data();
  check("ავტორების uid ინახება", JSON.stringify(stored?.authors), JSON.stringify([null, vendorId, adminUid]));
  check("ნაწილზე წერილების რაოდენობა ჩაიწერა", (await subRef.get()).data().messageCount, 3);

  const queue = await api("/api/admin/orders/cancellations", { token: adminToken });
  const row = (queue.data.rows ?? []).find(
    (item) => item.orderId === data.orderId && item.vendorId === vendorId
  );
  check("რიგში წერილების რაოდენობა ჩანს", row?.messageCount, 3);

  /* შეტყობინება დანარჩენ ორ მხარეს მიდის და ავტორს არა */
  const messageNotes = async (uid) =>
    (await db.collection("users").doc(uid).collection("notifications").where("type", "==", "order.message").get())
      .docs.map((doc) => doc.data())
      .filter((note) => note.title?.includes(data.orderId.slice(0, 8)));
  const vendorNotes = await messageNotes(vendorId);
  const buyerNotes = await messageNotes(customerUid);
  const adminNotes = await messageNotes(adminUid);
  check("მაღაზიას ორი შეტყობინება (მყიდველი და ადმინი)", vendorNotes.length, 2);
  check("მყიდველს ორი შეტყობინება (მაღაზია და ადმინი)", buyerNotes.length, 2);
  check("ადმინს ორი შეტყობინება (მყიდველი და მაღაზია)", adminNotes.length, 2);
  check("მყიდველის შეტყობინება პირად ბმულზე მიდის", buyerNotes.every((note) => note.href === `/o/${code}`), true);
  check(
    "ადმინის შეტყობინება მაღაზიასა და მყიდველს ასახელებს",
    adminNotes.some((note) => note.body.includes("წერს მყიდველი") && note.body.includes(TAG)),
    true
  );

  /* ბრაუზერიდან მიმოწერა ვერავინ წაიკითხავს, მისი მაღაზიაც კი: ცოცხალ
     წესებზე, ნამდვილი ტოკენით */
  const direct = await fetch(
    `https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_ADMIN_PROJECT_ID}/databases/(default)/documents/requestThreads/${threadId}`,
    { headers: { Authorization: `Bearer ${vendorToken}` } }
  );
  check("მაღაზია მიმოწერას ბრაუზერიდან ვერ კითხულობს", direct.status, 403);

  // დახურვის შემდეგ მიმოწერა რჩება, მაგრამ აღარ იწერება
  const settled = await api("/api/admin/orders/cancellations", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId },
  });
  check("ადმინმა გაუქმება გაატარა", settled.status, 200);
  check("დახურულზე მყიდველი ვეღარ წერს", (await buyerSay(`${TAG} კიდევ ერთი`)).status, 409);
  check("დახურულზე ადმინიც ვეღარ წერს", (await adminSay(`${TAG} კიდევ ერთი`)).status, 409);
  const closed = await api(`/api/admin/orders/messages?${query}`, { token: adminToken });
  check("დახურულზე მიმოწერა ისევ იკითხება", closed.data.messages?.length, 3);
  check("დახურულზე მიმოწერა დახურულად ჩანს", closed.data.open, false);
}

/** ქართული IBAN ნამდვილი საკონტროლო ციფრებით: ბანკის კოდი და 16 ციფრი */
function validIban(bank, account) {
  const numeric = `${bank}${account}GE00`.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const digit of numeric) rest = (rest * 10 + Number(digit)) % 97;
  return `GE${String(98 - rest).padStart(2, "0")}${bank}${account}`;
}

/**
 * მაღაზიის საბანკო ანგარიში: ერთადერთი გზა სერვერზეა და ყოველ ცვლილებას
 * ორი მხარე იგებს. ანგარიშის მოპარვის ყველაზე ღირებული ნაბიჯი შემოსავლის
 * სხვა ანგარიშზე გადამისამართებაა, ამიტომ ცვლილება ჩუმი არ უნდა იყოს.
 * ბრაუზერის პირდაპირი ჩაწერის აკრძალვას (`firestore.rules`) ცოცხალ წესებზე
 * `rules-payout-check` ამოწმებს, წესების გამოქვეყნების შემდეგ.
 */
async function scenarioPayoutAccount({ adminToken, adminUid, customerToken }) {
  console.log("\n20. მაღაზიის საბანკო ანგარიში");

  const vendor = await makeVendor();
  const token = await idTokenFor(vendor);
  const ref = db.collection("vendors").doc(vendor);
  const save = (body, as = token) => api("/api/vendor/payout", { token: as, method: "POST", body });
  const first = validIban("TB", "1111222233334444");
  const second = validIban("BG", "5555666677778888");
  const notes = async (uid) =>
    (await db.collection("users").doc(uid).collection("notifications").where("type", "==", "vendor.payoutAccount").get())
      .docs.map((doc) => doc.data())
      .filter((note) => note.body?.includes(first.slice(-4)) || note.body?.includes(second.slice(-4)));

  check("შესვლის გარეშე არ გადის", (await api("/api/vendor/payout", { method: "POST", body: { iban: first, accountHolder: "x" } })).status, 401);
  check("მყიდველს მაღაზია არ აქვს", (await save({ iban: first, accountHolder: `${TAG} მფლობელი` }, customerToken)).status, 400);
  check("არასწორი ნომერი არ გადის", (await save({ iban: "GE00TB1111222233334444", accountHolder: `${TAG} მფლობელი` })).status, 400);
  check("მფლობელის გარეშე არ გადის", (await save({ iban: first, accountHolder: "  " })).status, 400);

  const set = await save({ iban: ` ${first.toLowerCase()} `, accountHolder: `${TAG} მფლობელი` });
  check("ანგარიში მიეთითა", set.status, 200);
  check("პასუხი ცვლილებას ამბობს", set.data.changed, true);
  const afterFirst = (await ref.get()).data().payout;
  check("ნომერი ნორმალიზებულად ჩაიწერა", afterFirst?.iban, first);
  check("პირველ შევსებას შეცვლის თარიღი არ აქვს", afterFirst?.changedAt ?? null, null);
  check(
    "ადმინს „მიუთითა“ ეწერება",
    (await notes(adminUid)).some((note) => note.title === "მაღაზიამ საბანკო ანგარიში მიუთითა"),
    true
  );

  const same = await save({ iban: first, accountHolder: `${TAG} მფლობელი` });
  check("იგივე ანგარიშით შენახვა არაფერს ცვლის", same.data.changed, false);
  check("იგივე ანგარიშზე ახალი შეტყობინება არ მიდის", (await notes(vendor)).length, 1);

  const moved = await save({ iban: second, accountHolder: `${TAG} სხვა მფლობელი` });
  check("ანგარიში შეიცვალა", moved.status, 200);
  const afterSecond = (await ref.get()).data().payout;
  check("ახალი ნომერი ჩაიწერა", afterSecond?.iban, second);
  check("შეცვლის თარიღი ჩაიწერა", typeof afterSecond?.changedAt, "number");
  const adminNote = (await notes(adminUid)).find((note) => note.title === "მაღაზიამ საბანკო ანგარიში შეცვალა");
  check("ადმინს „შეცვალა“ ეწერება", Boolean(adminNote), true);
  check(
    "ადმინს ძველი და ახალი ნომრის ბოლოც ეწერება",
    adminNote?.body.includes(first.slice(-4)) && adminNote?.body.includes(second.slice(-4)),
    true
  );
  check("ადმინის შეტყობინება მაღაზიას ასახელებს", adminNote?.body.includes(TAG), true);
  check("მფლობელსაც ეცნობა ორივე ცვლილება", (await notes(vendor)).length, 2);
  check(
    "მფლობელს ეწერება, რა ქნას, თუ ეს ის არ იყო",
    (await notes(vendor)).every((note) => note.body.includes("დაუყოვნებლივ დაგვირეკეთ")),
    true
  );

  const renamed = await save({ iban: second, accountHolder: `${TAG} გასწორებული სახელი` });
  check("მხოლოდ სახელის გასწორება გადის", renamed.data.changed, true);
  check(
    "სახელის გასწორება შეცვლის თარიღს არ ცვლის",
    (await ref.get()).data().payout?.changedAt,
    afterSecond?.changedAt
  );
  check(
    "წაშლა (ცარიელი ნომერი) არ გადის",
    (await save({ iban: "", accountHolder: `${TAG} მფლობელი` })).status,
    400
  );
  check("ადმინს გადარიცხვების სიის მოთხოვნა ჩვეულებრივ მუშაობს", (await api("/api/admin/payouts", { token: adminToken })).status, 200);
}

/**
 * გაჭედილი შეკვეთები და მიტოვებული გადახდა.
 *
 * ჩაბარებისწინა მიმოხილვამ (01.11.2026) აჩვენა, რომ უმოქმედობას არავინ
 * ამჩნევდა: მაღაზია გადახდილ შეკვეთას თუ არ დაადასტურებდა, მყიდველი
 * უსასრულოდ ელოდებოდა, ბანკი კი მიტოვებულ გადახდაზე არაფერს გვატყობინებს.
 * თარიღები ბაზაში უკან იწევს, რადგან დღეების ლოდინი ტესტში შეუძლებელია.
 *
 * დილის განრიგი აქ მხოლოდ სატესტო მაღაზიაზე ეშვება (`?vendors=`), რომ
 * ნამდვილ მაღაზიებს შეხსენება არ მიუვიდეთ. სერვერი `CRON_SECRET`-ით უნდა
 * იყოს გაშვებული, ტესტი კი იგივეს `E2E_CRON_SECRET`-ით იღებს.
 */
async function scenarioStaleOrders({ customerToken, adminUid }) {
  console.log("\n21. გაჭედილი შეკვეთები და მიტოვებული გადახდა");
  const secret = process.env.E2E_CRON_SECRET;
  if (!secret) {
    console.log("  (გამოტოვდა: E2E_CRON_SECRET არ არის მითითებული)");
    return;
  }
  const cron = (path, withSecret = true) =>
    fetch(`${BASE_URL}${path}`, { headers: withSecret ? { Authorization: `Bearer ${secret}` } : {} })
      .then(async (response) => ({ status: response.status, data: await response.json().catch(() => ({})) }));
  check("დილის განრიგი საიდუმლოს გარეშე არ გადის", (await cron("/api/cron/release-expired", false)).status, 401);
  check("მარაგის განრიგი საიდუმლოს გარეშე არ გადის", (await cron("/api/cron/release-stock", false)).status, 401);

  const vendor = await makeVendor();
  const vendorToken = await idTokenFor(vendor);
  const DAY = 24 * 60 * 60 * 1000;
  const place = async (steps = []) => {
    const product = await makeProduct(vendor, { stock: 3, price: 10 });
    const { data } = await checkout(customerToken, [{ productId: product, quantity: 1 }]);
    await pay(customerToken, data.orderId, true);
    for (const status of steps) {
      await api("/api/vendor/orders/status", { token: vendorToken, method: "POST", body: { orderId: data.orderId, vendorId: vendor, status } });
    }
    return { orderId: data.orderId, ref: db.collection("orders").doc(data.orderId).collection("subOrders").doc(vendor) };
  };

  /* ხუთი კალენდარული დღე ყოველთვის მოიცავს მინიმუმ სამ სამუშაო დღეს */
  const unconfirmed = await place();
  await unconfirmed.ref.update({ createdAt: Date.now() - 5 * DAY });
  const unshipped = await place(["confirmed"]);
  await unshipped.ref.update({ createdAt: Date.now() - 7 * DAY });
  const undelivered = await place(["confirmed", "shipped"]);
  await undelivered.ref.update({ shippedAt: Date.now() - 8 * DAY });
  const unanswered = await place(["confirmed", "shipped", "delivered"]);
  await api(`/api/orders/${unanswered.orderId}/return`, { token: customerToken, method: "POST", body: { vendorId: vendor, reason: `${TAG} არ მოერგო` } });
  await unanswered.ref.update({ returnRequestedAt: Date.now() - 6 * DAY });
  const fresh = await place();
  const cancelling = await place();
  await api(`/api/orders/${cancelling.orderId}/cancel`, { token: customerToken, method: "POST", body: { vendorId: vendor, reason: `${TAG} გადავიფიქრე` } });
  await cancelling.ref.update({ createdAt: Date.now() - 5 * DAY, cancelRequestedAt: Date.now() - 2 * DAY });

  const run = await cron(`/api/cron/release-expired?vendors=${vendor}`);
  check("დილის შემოწმება გავიდა", run.status, 200);
  check("გაჭედილია ხუთი", run.data.nudges?.stale, 5);
  check("მაღაზიას ოთხი შეხსენება (გაუქმება ადმინისაა)", run.data.nudges?.vendorNudges, 4);
  const stamped = async (item) => (await item.ref.get()).data().nudgedAt ?? {};
  check("დაუდასტურებელზე შეხსენება ჩაიწერა", typeof (await stamped(unconfirmed)).new, "number");
  check("გაუგზავნელზე შეხსენება ჩაიწერა", typeof (await stamped(unshipped)).confirmed, "number");
  check("ჩაუბარებელზე შეხსენება ჩაიწერა", typeof (await stamped(undelivered)).shipped, "number");
  check("უპასუხო დაბრუნებაზე შეხსენება ჩაიწერა", typeof (await stamped(unanswered)).return, "number");
  check("ახალ შეკვეთას შეხსენება არ ეხება", Object.keys(await stamped(fresh)).length, 0);
  check("გაუქმების მოთხოვნაზე მაღაზიას „გააგზავნეთ“ არ მიდის", Object.keys(await stamped(cancelling)).length, 0);

  const reminders = async () =>
    (await db.collection("users").doc(vendor).collection("notifications").where("type", "==", "order.reminder").get())
      .docs.map((doc) => doc.data());
  const vendorNotes = await reminders();
  check("მაღაზიას ოთხი შეტყობინება მიუვიდა", vendorNotes.length, 4);
  check(
    "დაუდასტურებელზე ეწერება, რა გააკეთოს",
    vendorNotes.some((note) => note.title === `შეკვეთა დადასტურებას ელოდება #${unconfirmed.orderId.slice(0, 8)}` && note.body.includes("დაადასტურეთ და გააგზავნეთ")),
    true
  );
  check(
    "დაბრუნებაზე „ნივთი დამიბრუნდა“ ეწერება",
    vendorNotes.some((note) => note.title.startsWith("დაბრუნება თქვენს პასუხს ელოდება") && note.body.includes("ნივთი დამიბრუნდა")),
    true
  );
  const digests = async () =>
    (await db.collection("users").doc(adminUid).collection("notifications").where("type", "==", "admin.digest").get())
      .docs.map((doc) => doc.data())
      .filter((note) => note.body?.includes(TAG))
      .sort((a, b) => b.createdAt - a.createdAt);
  const digest = (await digests())[0];
  check("ადმინს დილის სია მიუვიდა", digest?.title, "ყურადღება სჭირდება: 5 შეკვეთა");
  check("სიაში გაუქმების მოთხოვნაც არის", digest?.body.includes("გაუქმება თქვენს გადაწყვეტილებას ელოდება: 1"), true);
  check("სიაში მაღაზიის სახელი და დღეები წერია", /\d+ დღე/.test(digest?.body ?? "") && digest?.body.includes(TAG), true);

  const again = await cron(`/api/cron/release-expired?vendors=${vendor}`);
  check("მეორე დილით მაღაზიას იგივე აღარ ახსენდება", again.data.nudges?.vendorNudges, 0);
  check("მაღაზიის შეტყობინებები არ გამრავლდა", (await reminders()).length, 4);
  check("ადმინს სია ისევ მოდის, სანამ გაჭედილია", again.data.nudges?.stale, 5);

  /* მიტოვებული გადახდა: მარაგი შეკვეთისთანავე იჭრება და ხშირი განრიგი
     მას ვადის გასვლის შემდეგ აბრუნებს, შემდეგი checkout-ის მოლოდინის გარეშე */
  const lastOne = await makeProduct(vendor, { stock: 1, price: 10 });
  const abandoned = await checkout(customerToken, [{ productId: lastOne, quantity: 1 }]);
  check("ბოლო ცალი დაიკავა", (await readProduct(lastOne)).stock, 0);
  await db.collection("orders").doc(abandoned.data.orderId).update({ expiresAt: Date.now() - 60 * 1000 });
  const released = await cron("/api/cron/release-stock");
  check("ხშირმა განრიგმა მიტოვებული შეკვეთა გაათავისუფლა", released.status === 200 && released.data.released >= 1, true);
  check("ბოლო ცალი მარაგში დაბრუნდა", (await readProduct(lastOne)).stock, 1);
  check("მიტოვებული შეკვეთა ვადაგასულია", (await db.collection("orders").doc(abandoned.data.orderId).get()).data().paymentStatus, "expired");
}

/**
 * ფოტოები მიმოწერაში (დამკვეთის შენიშვნა, 03.11.2026): დავაში ფოტო
 * ყველაზე ძლიერი მტკიცებულებაა. აქ მოწმდება, რომ წერილში მხოლოდ ჩვენი
 * ანგარიშის ფოტოს id ხვდება, არასდროს უცხო ბმული, რომ ჭერი მუშაობს და რომ
 * ფოტოიანი წერილი ისევე უცვლელია და ისევე ეცნობება სხვებს, როგორც ტექსტი.
 */
async function scenarioThreadPhotos({ customerToken, adminToken, vendorId }) {
  console.log("\n22. ფოტოები მიმოწერაში");
  const productId = await makeProduct(vendorId, { stock: 2, price: 15 });
  const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);
  await pay(customerToken, data.orderId, true);
  const code = (await db.collection("orders").doc(data.orderId).get()).data().linkCode;
  await api(`/api/o/${code}`, { method: "POST", body: { action: "cancel", vendorId, reason: `${TAG} გადავიფიქრე` } });

  const buyerSay = (body) => api(`/api/o/${code}/messages`, { method: "POST", body: { vendorId, ...body } });
  /* იმავე ფორმის id, რასაც `signUpload` აწერს ხელს */
  const photo = (n) => `evidence/${String(n).padStart(20, "0")}`;

  check("ტექსტისა და ფოტოს გარეშე არ გადის", (await buyerSay({ text: "  ", photos: [] })).status, 400);
  check("უცხო ბმული ფოტოდ არ გადის", (await buyerSay({ photos: ["https://evil.example/x.png"] })).status, 400);
  check("საქაღალდიდან გასვლა არ გადის", (await buyerSay({ photos: ["all4kids/../x"] })).status, 400);
  check("ჰარიანი id არ გადის", (await buyerSay({ photos: ["all4kids/a b"] })).status, 400);
  check(
    "კატალოგის ფოტო მტკიცებულებად არ გადის",
    (await buyerSay({ photos: ["zv8ugfbenivjehqhzs1f"] })).status,
    400
  );
  check("evidence-ის გარეთა საქაღალდე არ გადის", (await buyerSay({ photos: [`uploads/${"0".repeat(20)}`] })).status, 400);
  check("სიის ნაცვლად სტრიქონი არ გადის", (await buyerSay({ photos: photo(1) })).status, 400);
  check(
    "ოთხი ფოტო ერთ წერილზე არ გადის",
    (await buyerSay({ photos: [photo(1), photo(2), photo(3), photo(4)] })).status,
    400
  );

  const only = await buyerSay({ photos: [photo(1)] });
  check("მხოლოდ ფოტოიანი წერილი გავიდა", only.status, 200);
  check("ფოტო წერილში ჩაიწერა", JSON.stringify(only.data.messages?.[0]?.photos), JSON.stringify([photo(1)]));
  check("ტექსტი ცარიელია", only.data.messages?.[0]?.text, "");
  const again = await buyerSay({ photos: [photo(1)] });
  check("იგივე ფოტოს ორჯერ დაჭერა მეორედ არ იწერება", again.data.messages?.length, 1);

  const both = await buyerSay({ text: `${TAG} ყუთი დაზიანდა`, photos: [photo(2), photo(2), photo(3)] });
  check("ტექსტი და ფოტოები ერთად გავიდა", both.status, 200);
  check("გამეორებული ფოტო ერთხელ ინახება", both.data.messages?.[1]?.photos?.length, 2);

  const vendorToken = await idTokenFor(vendorId);
  const shop = await api("/api/vendor/orders/messages", {
    token: vendorToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, text: "", photos: [photo(5)] },
  });
  check("მაღაზიაც აგზავნის ფოტოს", shop.status, 200);
  const admin = await api("/api/admin/orders/messages", {
    token: adminToken,
    method: "POST",
    body: { orderId: data.orderId, vendorId, text: `${TAG} ვნახე`, photos: [photo(6)] },
  });
  check("ადმინიც აგზავნის ფოტოს", admin.status, 200);

  const notes = (await db.collection("users").doc(vendorId).collection("notifications").where("type", "==", "order.message").get())
    .docs.map((doc) => doc.data())
    .filter((note) => note.title?.includes(data.orderId.slice(0, 8)));
  check("მაღაზიას ეწერება, რომ მხოლოდ ფოტო მოვიდა", notes.some((note) => note.body.endsWith("გამოგზავნა 1 ფოტო")), true);
  check("მაღაზიას ეწერება, რომ ტექსტს ფოტო ერთვის", notes.some((note) => note.body.includes("(ერთვის 2 ფოტო)")), true);

  const stored = (await db.collection("requestThreads").doc(`${data.orderId}__${vendorId}`).get()).data();
  check("ბაზაში ოთხი წერილია", stored?.messages?.length, 4);
  check("ბაზაში ფოტოები მხოლოდ id-ებია", stored?.messages?.every((m) => (m.photos ?? []).every((p) => p.startsWith("evidence/"))), true);
}

/**
 * ფოტოს ატვირთვის ხელმოწერა (03.11.2026). ღია Cloudinary-ის პარამეტრით
 * ნებისმიერს შეეძლო ჩვენს ანგარიშზე ატვირთვა; ახლა ყოველ ფაილს სერვერი
 * აწერს ხელს. აქ მოწმდება კარი (ვის ეძლევა), ჭერი, და ერთი ნამდვილი
 * ატვირთვა, რადგან ხელმოწერის ფორმატს მხოლოდ თავად Cloudinary ამოწმებს:
 * build ვერ დაინახავს, რომ პარამეტრი ცუდად დალაგდა.
 */
async function scenarioUploadSigning({ customerToken, customerUid, vendorId }) {
  console.log("\n23. ფოტოს ატვირთვის ხელმოწერა");
  const sign = (body, token) => api("/api/uploads/sign", { method: "POST", token, body });
  const quotas = [db.collection("uploadQuota").doc(`uid:${customerUid}`)];
  const uploaded = [];
  cloudinary.config({
    cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  const upload = async (ticket) => {
    const form = new FormData();
    form.append("file", new Blob([Buffer.from(TINY_PNG, "base64")], { type: "image/png" }), "e2e.png");
    form.append("api_key", ticket.apiKey);
    form.append("timestamp", String(ticket.timestamp));
    form.append("signature", ticket.signature);
    form.append("public_id", ticket.publicId);
    form.append("upload_preset", ticket.uploadPreset);
    form.append("overwrite", "false");
    const response = await fetch(`https://api.cloudinary.com/v1_1/${ticket.cloudName}/image/upload`, {
      method: "POST",
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.public_id) uploaded.push(data.public_id);
    return { status: response.status, data };
  };
  /* სტუმრის სესია: იგივე, რასაც საიტი ანონიმური შესვლით იღებს */
  const anon = await (
    await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnSecureToken: true }),
    })
  ).json();

  try {
    check("შესვლის გარეშე ხელმოწერა არ ეძლევა", (await sign({ purpose: "general" })).status, 401);
    check("სტუმრის სესიას ხელმოწერა არ ეძლევა", (await sign({ purpose: "general" }, anon.idToken)).status, 401);
    check(
      "სტუმრის სესიაზე მრიცხველი არ იწერება",
      (await db.collection("uploadQuota").doc(`uid:${anon.localId}`).get()).exists,
      false
    );

    const general = await sign({ purpose: "general" }, customerToken);
    check("ანგარიშს ხელმოწერა ეძლევა", general.status, 200);
    check("ზოგადი ფოტო uploads-ში ჯდება", /^uploads\/[a-f0-9]{20}$/.test(general.data.publicId ?? ""), true);
    check(
      "საიდუმლო გასაღები პასუხში არ ჩანს",
      JSON.stringify(general.data).includes(process.env.CLOUDINARY_API_SECRET),
      false
    );
    const thread = await sign({ purpose: "thread" }, customerToken);
    check("მიმოწერის ფოტო evidence-ში ჯდება", /^evidence\/[a-f0-9]{20}$/.test(thread.data.publicId ?? ""), true);
    check("ორ ხელმოწერას სხვადასხვა id აქვს", general.data.publicId !== thread.data.publicId, true);
    check("ანგარიშის მრიცხველი ორს ითვლის", (await quotas[0].get()).data()?.count, 2);

    /* მყიდველი ბმულით: ანგარიში არ სჭირდება, ღია მოთხოვნა კი სჭირდება */
    const productId = await makeProduct(vendorId, { stock: 2, price: 15 });
    const { data } = await checkout(customerToken, [{ productId, quantity: 1 }]);
    await pay(customerToken, data.orderId, true);
    const code = (await db.collection("orders").doc(data.orderId).get()).data().linkCode;
    quotas.push(db.collection("uploadQuota").doc(`link:${createHash("sha256").update(code).digest("hex")}`));
    check("მოთხოვნის გარეშე ბმულით ფოტო არ ეძლევა", (await sign({ purpose: "thread", code })).status, 409);
    await api(`/api/o/${code}`, { method: "POST", body: { action: "cancel", vendorId, reason: `${TAG} ფოტო` } });
    check("ბმულით მხოლოდ მიმოწერის ფოტო იტვირთება", (await sign({ purpose: "general", code })).status, 400);
    check("მოგონილი ბმული არ გადის", (await sign({ purpose: "thread", code: `${code}x` })).status, 404);
    const viaLink = await sign({ purpose: "thread", code });
    check("ღია მოთხოვნაზე ბმულით ხელმოწერა ეძლევა", viaLink.status, 200);
    check("ბმულის ფოტოც evidence-ში ჯდება", /^evidence\/[a-f0-9]{20}$/.test(viaLink.data.publicId ?? ""), true);
    check("ბმულის მრიცხველი ერთს ითვლის", (await quotas[1].get()).data()?.count, 1);
    check("ბმულის კოდი მრიცხველში ღიად არ ინახება", quotas[1].id.includes(code), false);

    /* ჭერი თბილისის დღით ითვლება, ისევე როგორც სერვერზე */
    const today = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await quotas[1].set({ day: today, count: 30, updatedAt: Date.now() });
    const capped = await sign({ purpose: "thread", code });
    check("ბმულის დღიური ჭერი მუშაობს", capped.status, 429);
    check("ჭერზე მიზეზი ქართულად წერია", capped.data.error?.includes("ლიმიტი შუაღამისას განახლდება"), true);
    await quotas[1].set({ day: "2000-01-01", count: 30, updatedAt: 0 });
    const fresh = await sign({ purpose: "thread", code });
    check("გუშინდელი მრიცხველი დღეს არ ზღუდავს", fresh.status, 200);

    /* ჭერი ბოტს უნდა აჩერებდეს და არა მაღაზიას, რომელიც კატალოგს ერთ დღეს დებს */
    await quotas[0].set({ day: today, count: 150, updatedAt: Date.now() });
    check("ჩვეულებრივი ანგარიში 150-ზე ჩერდება", (await sign({ purpose: "general" }, customerToken)).status, 429);
    const shopQuota = db.collection("uploadQuota").doc(`uid:${vendorId}`);
    quotas.push(shopQuota);
    const vendorToken = await idTokenFor(vendorId);
    await shopQuota.set({ day: today, count: 150, updatedAt: Date.now() });
    check("მაღაზია 150-ის მერეც ტვირთავს", (await sign({ purpose: "general" }, vendorToken)).status, 200);
    await shopQuota.set({ day: today, count: 1000, updatedAt: Date.now() });
    check("მაღაზიასაც აქვს ჭერი", (await sign({ purpose: "general" }, vendorToken)).status, 429);

    /* ნამდვილი ატვირთვა: ხელმოწერას მხოლოდ Cloudinary ამოწმებს */
    const real = await upload(fresh.data);
    check("Cloudinary ხელმოწერილ ატვირთვას იღებს", real.status, 200);
    check("ფაილი ზუსტად ხელმოწერილ id-ზე ჯდება", real.data.public_id, fresh.data.publicId);
    const again = await upload(fresh.data);
    check(
      "იგივე ხელმოწერა ფაილს ვეღარ ცვლის",
      again.status >= 400 || (again.data.existing === true && again.data.version === real.data.version),
      true
    );
    const tampered = await upload({ ...thread.data, publicId: `${thread.data.publicId}0` });
    check("ხელმოწერა სხვა id-ზე არ გადის", tampered.status >= 400, true);
  } finally {
    for (const publicId of new Set(uploaded)) {
      await cloudinary.uploader.destroy(publicId, { invalidate: true }).catch(() => {});
    }
    for (const ref of quotas) await ref.delete().catch(() => {});
    if (anon.localId) await auth.deleteUser(anon.localId).catch(() => {});
  }
}

/* `clean` რეჟიმი dev სერვერს არ ითხოვს: ის მხოლოდ ბაზას ალაგებს.
   სწორედ ის გამოგადგება, თუ წინა გაშვება შუაში შეწყდა. */
if (process.argv[2] === "clean") {
  sweep("სატესტო მონაცემების წაშლა")
    .catch((error) => {
      console.error("გასუფთავება ვერ დასრულდა:", error);
      process.exitCode = 1;
    });
} else {
  main()
    .catch((error) => {
      failed += 1;
      console.error("\nსკრიპტი შეწყდა:", error);
    })
    .finally(async () => {
      await sweep("სატესტო მონაცემების წაშლა").catch((error) =>
        console.error("გასუფთავება ვერ დასრულდა:", error)
      );
      console.log(`\nშედეგი: ${passed} გავიდა, ${failed} ჩავარდა`);
      process.exitCode = failed > 0 ? 1 : 0;
    });
}
