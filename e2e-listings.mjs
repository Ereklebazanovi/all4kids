/**
 * End-to-end შემოწმება პროდუქტისა და სერვისის შენახვაზე.
 *
 * შენახვა ბრაუზერიდან სერვერზე გადავიდა, ანუ სამი წესი ერთდროულად შეიცვალა:
 * ადმინს მოდერაციის რიგი ეუბნება, მზაობა ნამდვილი ბარიერი გახდა და
 * `firestore.rules` კლიენტს ამ ორ კოლექციაში ჩაწერას აღარ აძლევს. სამივე
 * მხოლოდ ნამდვილ API-ზე და ნამდვილ წესებზე მოწმდება: Admin SDK წესებს
 * გვერდს უვლის, ბილდი კი გვერდს საერთოდ არ ხატავს.
 *
 * რას ამოწმებს:
 *   1. პროდუქტის შენახვა გადის, ველები ივსება, ადმინს შეტყობინება მიდის
 *   2. მზაობა: მიტანის, ანგარიშისა და ნომრის გარეშე შენახვა არ გადის
 *   3. ველების შემოწმება: ფოტო, ფასი, ფასდაკლება, ასაკი, კატეგორიის ხე
 *   4. სტატუსსა და მაღაზიას სერვერი წერს, მოთხოვნის სხეული ვერ ცვლის
 *   5. რედაქტირება: ფასი არ აბრუნებს მოდერაციაზე, სახელი და უსაფრთხოების
 *      გაფრთხილება აბრუნებს, ძველი პროდუქტი კი უმიზეზოდ არ ბრუნდება
 *   6. სხვისი პროდუქტის რედაქტირება არ გადის, ტოკენის გარეშე არც ერთი
 *   7. სერვისი: შენახვა გადის ნომრით, ადმინს შეტყობინება მიდის
 *   8. კატეგორიის მოთხოვნას მხოლოდ ადმინი ხურავს და ვენდორი პასუხს იგებს
 *   9. წესები: ჩაწერა კლიენტიდან დახურულია, მარაგის შეცვლა კი მუშაობს
 *
 * გაშვება (dev სერვერი უნდა მუშაობდეს):
 *   npm run dev
 *   node --env-file=.env.local e2e-listings.mjs
 *
 * მხოლოდ ნარჩენების წასაშლელად:
 *   node --env-file=.env.local e2e-listings.mjs clean
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const PROJECT_ID = process.env.FIREBASE_ADMIN_PROJECT_ID;
const TAG = "[e2e]";
/* ბრენდიც პრეფიქსით: რედაქტირება მას ფილტრის სიაში წერს და ეს სია ნამდვილია.
   უპრეფიქსო სახელი იქ სამუდამოდ დარჩებოდა და მშობელს ცარიელ შედეგს
   დაუბრუნებდა. */
const BRAND = `${TAG} ბრენდი`;

if (!API_KEY) {
  console.error("NEXT_PUBLIC_FIREBASE_API_KEY აკლია. გაუშვი --env-file=.env.local");
  process.exit(1);
}

if (getApps().length === 0) {
  initializeApp({
    credential: cert({
      projectId: PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}

const db = getFirestore();
const auth = getAuth();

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

/**
 * ჩაწერა ნამდვილი ტოკენით, REST-ით.
 *
 * Admin SDK წესებს გვერდს უვლის, ანუ მისით ჩაწერა ვერაფერს ამტკიცებს.
 * ერთადერთი გზა, დარწმუნდე რომ კლიენტს ჩაწერა აკრძალული აქვს, სწორედ
 * ესაა: ნამდვილი მომხმარებლის ტოკენით, ნამდვილ წესებზე.
 */
async function restCreate(idToken, collectionName, fields) {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collectionName}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ fields }),
  });
  return response.status;
}

/**
 * არსებული დოკუმენტის ნაწილობრივი ჩასწორება, REST-ით.
 *
 * `updateMask` აუცილებელია: მის გარეშე PATCH მთელ დოკუმენტს გადააწერს და
 * წესი დაინახავს ყველა ველს შეცვლილად. სწორედ ეს ნიღაბი აქცევს ამ
 * მოთხოვნას იმად, რასაც ვენდორის პანელი აკეთებს მარაგის შეცვლისას.
 */
async function restPatch(idToken, path, fields, maskKeys = Object.keys(fields)) {
  /* ნიღაბში დასახელებული და `fields`-ში გამოტოვებული ველი იშლება */
  const mask = maskKeys
    .map((key) => `updateMask.fieldPaths=${key}`)
    .join("&");
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}?${mask}`;
  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ fields }),
  });
  return response.status;
}

async function readProduct(productId) {
  const snap = await db.collection("products").doc(productId).get();
  return snap.exists ? snap.data() : null;
}

async function lastNotification(uid) {
  const snap = await db
    .collection("users")
    .doc(uid)
    .collection("notifications")
    .orderBy("createdAt", "desc")
    .limit(1)
    .get();
  return snap.empty ? null : snap.docs[0].data();
}

async function unreadCount(uid) {
  const snap = await db.collection("users").doc(uid).get();
  return snap.data()?.unreadNotifications ?? 0;
}

/** სრული, სწორი პროდუქტის სხეული. ცალკეული ველი ტესტში იცვლება. */
function productBody(ctx, extra = {}) {
  return {
    name: `${TAG} სატესტო პროდუქტი`,
    description: "სატესტო აღწერა, საკმარისად გრძელი.",
    price: 100,
    salePrice: null,
    stock: 5,
    stockSeen: 5,
    categoryId: ctx.productCategoryId,
    images: ["e2e/demo"],
    ageGroups: ["3-6"],
    gender: "unisex",
    brand: BRAND,
    tags: ["სატესტო"],
    warrantyMonths: null,
    ...extra,
  };
}

function serviceBody(ctx, extra = {}) {
  return {
    name: `${TAG} სატესტო სერვისი`,
    description: "სატესტო აღწერა სერვისზე.",
    priceInfo: "50₾ საათი",
    categoryId: ctx.serviceCategoryId,
    images: ["e2e/demo"],
    cities: ["თბილისი"],
    ageGroups: ["3-6"],
    tags: ["სატესტო"],
    ...extra,
  };
}

/* ---------- გარემოს მომზადება ---------- */

async function makeVendor(stamp, suffix, { delivery = true, payout = true, phone = true } = {}) {
  const user = await auth.createUser({
    email: `e2e-vendor${suffix}-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  await db.collection("users").doc(user.uid).set({
    uid: user.uid,
    email: user.email,
    displayName: `${TAG} ვენდორი ${suffix}`,
    role: "vendor",
    createdAt: stamp,
    updatedAt: stamp,
  });
  await db.collection("vendors").doc(user.uid).set({
    ownerUid: user.uid,
    businessName: `${TAG} მაღაზია ${suffix}`,
    contacts: phone ? { phone: "555000000" } : {},
    ...(delivery ? { delivery: { tbilisi: 5, regions: null } } : {}),
    ...(payout ? { payout: { iban: "GE00TB0000000000000000" } } : {}),
    status: "approved",
    pendingBalance: 0,
    createdAt: stamp,
    updatedAt: stamp,
  });
  return user.uid;
}

async function setup() {
  const stamp = Date.now();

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

  const vendorId = await makeVendor(stamp, "1");
  const otherVendorId = await makeVendor(stamp, "2");
  // მესამე მაღაზია განზრახ ნახევრად შევსებულია: მზაობის ბარიერისთვის
  const rawVendorId = await makeVendor(stamp, "3", {
    delivery: false,
    payout: false,
    phone: false,
  });

  /* კატეგორიები ნამდვილი უნდა იყოს: სერვერი მშობელს, სახელსა და ხეს
     სწორედ იქიდან კითხულობს. */
  const parent = await db.collection("categories").add({
    name: `${TAG} მშობელი`,
    slug: `e2e-parent-${stamp}`,
    parentId: null,
    sortOrder: 999,
    kind: "product",
  });
  const productCategory = await db.collection("categories").add({
    name: `${TAG} სათამაშო`,
    slug: `e2e-child-${stamp}`,
    parentId: parent.id,
    sortOrder: 999,
    kind: "product",
  });
  const serviceCategory = await db.collection("categories").add({
    name: `${TAG} ფოტოსესია`,
    slug: `e2e-service-${stamp}`,
    parentId: null,
    sortOrder: 999,
    kind: "service",
  });

  return {
    adminUid: admin.uid,
    adminToken: await idTokenFor(admin.uid),
    vendorId,
    vendorEmail: (await auth.getUser(vendorId)).email,
    vendorPassword: `pw-${stamp}`,
    vendorToken: await idTokenFor(vendorId),
    otherVendorId,
    otherVendorToken: await idTokenFor(otherVendorId),
    rawVendorToken: await idTokenFor(rawVendorId),
    parentCategoryId: parent.id,
    productCategoryId: productCategory.id,
    serviceCategoryId: serviceCategory.id,
  };
}

/* ---------- გასუფთავება ----------

   იგივე წესი, რაც სხვა e2e სკრიპტებში: სია მეხსიერებაში არ ინახება,
   ერთადერთი წყარო `[e2e]` პრეფიქსია. ასე შუაში შეწყვეტილი გაშვების
   ნარჩენსაც შემდეგი გაშვება ალაგებს. */

async function taggedDocs(collectionName, field) {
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

/** სატესტო შეტყობინებები ნამდვილი ადმინის ფოსტიდან */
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
 * არ იშლება. დამტკიცებული პროდუქტის რედაქტირება მას ბრენდს უწერს, ანუ
 * გასუფთავების გარეშე ფილტრში სატესტო ბრენდი გამოჩნდებოდა და ნულოვან
 * შედეგს დააბრუნებდა. `brandsByParent`-იც იწმინდება: იქ გასაღები ყოველ
 * გაშვებაზე ახალი კატეგორიაა, ანუ სია სხვაგვარად უსასრულოდ დაგროვდებოდა.
 */
async function sweepTestBrand() {
  const ref = db.collection("settings").doc("catalogFacets");
  const snap = await ref.get();
  if (!snap.exists) return 0;

  const data = snap.data() ?? {};
  const update = {};
  let removed = 0;

  if ((data.brands ?? []).includes(BRAND)) {
    update.brands = FieldValue.arrayRemove(BRAND);
    removed += 1;
  }
  for (const [parentId, brands] of Object.entries(data.brandsByParent ?? {})) {
    if (!brands.includes(BRAND)) continue;
    update[`brandsByParent.${parentId}`] = FieldValue.arrayRemove(BRAND);
    removed += 1;
  }

  if (removed > 0) await ref.update(update);
  return removed;
}

async function sweep(title) {
  const orders = await taggedDocs("orders", "customerName");
  for (const doc of orders) {
    await deleteSubcollection(doc.ref, "subOrders");
    const linkCode = doc.data().linkCode;
    if (linkCode) await db.collection("orderLinks").doc(linkCode).delete();
    await doc.ref.delete();
  }

  const products = await taggedDocs("products", "name");
  for (const doc of products) await doc.ref.delete();

  const services = await taggedDocs("services", "name");
  for (const doc of services) await doc.ref.delete();

  const categories = await taggedDocs("categories", "name");
  for (const doc of categories) await doc.ref.delete();

  const requests = await taggedDocs("categoryRequests", "suggestedName");
  for (const doc of requests) await doc.ref.delete();

  const vendors = await taggedDocs("vendors", "businessName");
  for (const doc of vendors) {
    await deleteSubcollection(doc.ref, "payouts");
    await doc.ref.delete();
  }

  const users = await taggedDocs("users", "displayName");
  for (const doc of users) {
    await deleteSubcollection(doc.ref, "notifications");
    await doc.ref.delete();
  }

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
    services.length +
    categories.length +
    requests.length +
    vendors.length +
    users.length +
    staleAccounts.length +
    notes +
    brands;

  console.log(`\n${title}: ${total} ჩანაწერი`);
}

/* ---------- სცენარები ---------- */

async function createScenario(ctx) {
  console.log("\n1. პროდუქტის შენახვა");

  const before = await unreadCount(ctx.adminUid);

  const created = await api("/api/vendor/products", {
    token: ctx.vendorToken,
    method: "POST",
    body: productBody(ctx),
  });
  check("შენახვა წარმატებულია", created.status, 200);

  const product = await readProduct(created.data.id);
  check("სტატუსი pending", product?.status, "pending");
  check("მაღაზია ტოკენიდან", product?.vendorId, ctx.vendorId);
  check("მშობელი კატეგორია ჩაიწერა", product?.parentCategoryId, ctx.parentCategoryId);
  check("ფასი ფასდაკლების გარეშე", product?.effectivePrice, 100);
  check("ფასდაკლების ნიშნული გამორთულია", product?.onSale, false);
  check("მარაგშია", product?.inStock, true);
  check("საძიებო სიტყვები აიწყო", (product?.searchTokens ?? []).length > 0, true);
  check("გარანტია null-ია და არა undefined", product?.warrantyMonths, null);
  /* ველი არჩევითია, ანუ სხეულში საერთოდ არ მოსულა. მაინც სტრიქონი უნდა
     ჩაიწეროს: `undefined` Firestore-ში ჩაწერისას გაფრენს, ხოლო ველის
     არარსებობა შემდეგ რედაქტირებაზე ცრუ ცვლილებად წაიკითხებოდა. */
  check("უსაფრთხოების ველი ცარიელი სტრიქონია", product?.safetyWarning, "");

  const note = await lastNotification(ctx.adminUid);
  check("ადმინს შეტყობინება მივიდა", note?.type, "product.submitted");
  check("შეტყობინებაში მაღაზიის სახელია", note?.body.includes(`${TAG} მაღაზია 1`), true);
  check("მრიცხველი გაიზარდა", await unreadCount(ctx.adminUid), before + 1);

  return created.data.id;
}

async function readinessScenario(ctx) {
  console.log("\n2. მზაობის ბარიერი");

  const blocked = await api("/api/vendor/products", {
    token: ctx.rawVendorToken,
    method: "POST",
    body: productBody(ctx),
  });
  check("შეუვსებელი მაღაზია ვერ ინახავს", blocked.status, 400);
  check(
    "მიზეზში მიტანა წერია",
    blocked.data.error?.includes("მიტანის პირობები"),
    true
  );
  check(
    "მიზეზში ანგარიშიც წერია",
    blocked.data.error?.includes("საბანკო ანგარიში"),
    true
  );

  const blockedService = await api("/api/vendor/services", {
    token: ctx.rawVendorToken,
    method: "POST",
    body: serviceBody(ctx),
  });
  check("სერვისზე ნომერი აკლია", blockedService.status, 400);
  check(
    "სერვისზე მიტანა არ მოწმდება",
    blockedService.data.error?.includes("მიტანის პირობები"),
    false
  );
}

async function validationScenario(ctx) {
  console.log("\n3. ველების შემოწმება");

  const cases = [
    ["ფოტოს გარეშე", { images: [] }],
    ["ნულოვანი ფასით", { price: 0 }],
    ["ფასზე მეტი ფასდაკლებით", { salePrice: 150 }],
    ["წილადი მარაგით", { stock: 1.5 }],
    ["ასაკის გარეშე", { ageGroups: [] }],
    ["უცნობი ასაკით", { ageGroups: ["100+"] }],
    ["სქესის გარეშე", { gender: "" }],
    ["ცარიელი სახელით", { name: " " }],
    ["აღწერის გარეშე", { description: "" }],
    ["უცნობი კატეგორიით", { categoryId: "not-a-category" }],
    ["სერვისის კატეგორიით", { categoryId: ctx.serviceCategoryId }],
    ["120 თვეზე მეტი გარანტიით", { warrantyMonths: 200 }],
  ];

  for (const [label, extra] of cases) {
    const response = await api("/api/vendor/products", {
      token: ctx.vendorToken,
      method: "POST",
      body: productBody(ctx, extra),
    });
    check(`${label} არ ინახება`, response.status, 400);
  }

  const noToken = await api("/api/vendor/products", {
    method: "POST",
    body: productBody(ctx),
  });
  check("ტოკენის გარეშე არ ინახება", noToken.status, 401);
}

async function trustScenario(ctx) {
  console.log("\n4. სხეულს არ ვენდობით");

  const sneaky = await api("/api/vendor/products", {
    token: ctx.vendorToken,
    method: "POST",
    body: productBody(ctx, {
      status: "approved",
      vendorId: ctx.otherVendorId,
      ratingAvg: 5,
      ratingCount: 99,
      effectivePrice: 1,
      onSale: true,
    }),
  });
  check("შენახვა გადის", sneaky.status, 200);

  const product = await readProduct(sneaky.data.id);
  check("დამტკიცებული ვერ ჩაიწერა", product?.status, "pending");
  check("სხვისი მაღაზია ვერ ჩაიწერა", product?.vendorId, ctx.vendorId);
  check("შეფასება ვერ ჩაიწერა", product?.ratingAvg, 0);
  check("რაოდენობა ვერ ჩაიწერა", product?.ratingCount, 0);
  check("ფასი ხელახლა დაითვალა", product?.effectivePrice, 100);
  check("ჩვეულებრივ ფასს ყალბი ფასდაკლება ვერ მიეწერა", product?.onSale, false);
}

async function saleModerationScenario(ctx, productId) {
  console.log("\nფასდაკლებული ძველი პროდუქტის დამტკიცება");
  const ref = db.collection("products").doc(productId);
  await ref.update({ salePrice: 75, effectivePrice: 75, onSale: FieldValue.delete() });
  const approved = await api("/api/admin/products/moderate", {
    token: ctx.adminToken, method: "POST", body: { productId, action: "approve" },
  });
  const product = await readProduct(productId);
  check("ძველი პროდუქტის დამტკიცება გადის", approved.status, 200);
  check("დამტკიცებისას ფასდაკლების ნიშნული შეივსო", product?.onSale, true);
  check("დამტკიცებამ ფასი არ შეცვალა", [product?.price, product?.salePrice, product?.effectivePrice], [100, 75, 75]);
  check("დამტკიცებამ მარაგი არ შეცვალა", product?.stock, 5);
  check("ვენდორმა დამტკიცების შეტყობინება მიიღო", (await lastNotification(ctx.vendorId))?.type, "product.approved");
}

async function updateScenario(ctx, productId) {
  console.log("\n5. რედაქტირება");

  // დამტკიცებული პროდუქტი: სწორედ მასზეა წესი საინტერესო
  await db.collection("products").doc(productId).update({ status: "approved" });

  const beforePrice = await unreadCount(ctx.adminUid);
  const priced = await api(`/api/vendor/products/${productId}`, {
    token: ctx.vendorToken,
    method: "POST",
    body: productBody(ctx, { price: 80 }),
  });
  check("ფასის შეცვლა გადის", priced.status, 200);
  check("მოდერაციაზე არ დაბრუნდა", priced.data.backToModeration, false);
  check("სტატუსი approved დარჩა", (await readProduct(productId)).status, "approved");
  check("ადმინს ტყუილად არ შეუწუხეს", await unreadCount(ctx.adminUid), beforePrice);
  check("ახალი ფასი აისახა", (await readProduct(productId)).effectivePrice, 80);

  const discounted = await api(`/api/vendor/products/${productId}`, {
    token: ctx.vendorToken,
    method: "POST",
    body: productBody(ctx, { price: 100, salePrice: 75, onSale: false }),
  });
  check("ფასდაკლების დამატება გადის", discounted.status, 200);
  check("ფასდაკლება მოდერაციაზე არ აბრუნებს", discounted.data.backToModeration, false);
  check("ფასდაკლების ნიშნულს სერვერი ადგენს", (await readProduct(productId)).onSale, true);
  const removedSale = await api(`/api/vendor/products/${productId}`, {
    token: ctx.vendorToken,
    method: "POST",
    body: productBody(ctx, { price: 80, salePrice: null, onSale: true }),
  });
  check("ფასდაკლების მოხსნა გადის", removedSale.status, 200);
  check("ფასდაკლების მოხსნა ნიშნულსაც ცვლის", (await readProduct(productId)).onSale, false);

  /* დამტკიცებული პროდუქტის ბრენდი ფილტრის სიაშიც უნდა მოხვდეს: ადრე ეს
     ვერ ხერხდებოდა, რადგან `settings/*`-ს ბრაუზერი ვერ წერდა. */
  const facets = (
    await db.collection("settings").doc("catalogFacets").get()
  ).data();
  check("ბრენდი ფილტრის სიაშია", (facets?.brands ?? []).includes(BRAND), true);
  check(
    "ბრენდი განყოფილებაშიც წერია",
    (facets?.brandsByParent?.[ctx.parentCategoryId] ?? []).includes(BRAND),
    true
  );

  const renamed = await api(`/api/vendor/products/${productId}`, {
    token: ctx.vendorToken,
    method: "POST",
    body: productBody(ctx, { price: 80, name: `${TAG} სხვა სახელი` }),
  });
  check("სახელის შეცვლა გადის", renamed.status, 200);
  check("მოდერაციაზე დაბრუნდა", renamed.data.backToModeration, true);
  check("სტატუსი pending", (await readProduct(productId)).status, "pending");
  check("ადმინს შეატყობინეს", await unreadCount(ctx.adminUid), beforePrice + 1);

  /* --- უსაფრთხოების გაფრთხილება ---

     სამი ცალკე კითხვაა და სამივე ცალკე ვარდება.

     პირველი: ეს ველი შიგთავსია და არა ფასი, ანუ დამტკიცებულ ნივთზე მისი
     შეცვლა მოდერაციაზე უნდა აბრუნებდეს. მის გარეშე ვენდორს სუფთა ნივთის
     დამტკიცების შემდეგ ნებისმიერი დაპირების ჩაწერა შეეძლებოდა.

     მეორე: ზღვარს სერვერი იცავს და არა ფორმა. 200 სიმბოლო შენახვას არ
     აჩერებს (ველი ხომ არჩევითია), უბრალოდ იჭრება.

     მესამე და ყველაზე მზაკვრული: ძველ პროდუქტს ეს ველი საერთოდ არ აქვს.
     `undefined` და `""` თუ პირდაპირ შევადარეთ, ყოველი ძველი ნივთი
     პირველივე რედაქტირებაზე უმიზეზოდ დადგებოდა მოდერაციის რიგში.

     სახელი ყველგან მიმდინარეა (ზემოთ უკვე გადარქმეულია), თორემ
     ცვლილებას ორი მიზეზი ექნებოდა და შემოწმება ვერაფერს დაამტკიცებდა. */
  const currentName = `${TAG} სხვა სახელი`;
  const withWarning = (extra = {}) =>
    productBody(ctx, { price: 80, name: currentName, ...extra });

  await db.collection("products").doc(productId).update({ status: "approved" });
  const beforeSafety = await unreadCount(ctx.adminUid);
  const warned = await api(`/api/vendor/products/${productId}`, {
    token: ctx.vendorToken,
    method: "POST",
    body: withWarning({ safetyWarning: "შეიცავს წვრილ დეტალებს" }),
  });
  check("გაფრთხილების დამატება გადის", warned.status, 200);
  check("გაფრთხილებამ მოდერაციაზე დააბრუნა", warned.data.backToModeration, true);
  check(
    "ტექსტი ჩაიწერა",
    (await readProduct(productId)).safetyWarning,
    "შეიცავს წვრილ დეტალებს"
  );
  check("ადმინს შეატყობინეს", await unreadCount(ctx.adminUid), beforeSafety + 1);

  await db.collection("products").doc(productId).update({ status: "approved" });
  const long = await api(`/api/vendor/products/${productId}`, {
    token: ctx.vendorToken,
    method: "POST",
    body: withWarning({ safetyWarning: "ა".repeat(200) }),
  });
  check("გრძელი გაფრთხილება შენახვას არ აჩერებს", long.status, 200);
  check(
    "გაფრთხილება 120 სიმბოლოზე იჭრება",
    (await readProduct(productId)).safetyWarning.length,
    120
  );

  await db.collection("products").doc(productId).update({ status: "approved" });
  const unchanged = await api(`/api/vendor/products/${productId}`, {
    token: ctx.vendorToken,
    method: "POST",
    body: withWarning({ safetyWarning: "ა".repeat(200) }),
  });
  check(
    "იმავე ტექსტით მოდერაციაზე არ ბრუნდება",
    unchanged.data.backToModeration,
    false
  );

  /* ველის გარეშე დარჩენილი ძველი პროდუქტი */
  await db
    .collection("products")
    .doc(productId)
    .update({ status: "approved", safetyWarning: FieldValue.delete() });
  const legacy = await api(`/api/vendor/products/${productId}`, {
    token: ctx.vendorToken,
    method: "POST",
    body: withWarning(),
  });
  check(
    "ძველი პროდუქტი უმიზეზოდ არ ბრუნდება მოდერაციაზე",
    legacy.data.backToModeration,
    false
  );

  const stranger = await api(`/api/vendor/products/${productId}`, {
    token: ctx.otherVendorToken,
    method: "POST",
    body: productBody(ctx, { name: `${TAG} მოპარული` }),
  });
  check("სხვისი პროდუქტი არ იხსნება", stranger.status, 400);
  check(
    "სახელი არ შეცვლილა",
    (await readProduct(productId)).name,
    `${TAG} სხვა სახელი`
  );

  const missing = await api("/api/vendor/products/not-a-product", {
    token: ctx.vendorToken,
    method: "POST",
    body: productBody(ctx),
  });
  check("არარსებული პროდუქტი", missing.status, 400);
}

/** გახსნილი ფორმა checkout-ის მიერ დაკავებულ მარაგს ვერ გადაწერს. */
async function formStockScenario(ctx) {
  console.log("\nფორმის მარაგი და პარალელური checkout");
  const created = await api("/api/vendor/products", {
    token: ctx.vendorToken, method: "POST", body: productBody(ctx),
  });
  check("სატესტო პროდუქტი შეიქმნა", created.status, 200);
  const productId = created.data.id;
  const ref = db.collection("products").doc(productId);
  await ref.update({ status: "approved" });
  const stockSeen = (await readProduct(productId)).stock;
  check("ფორმა გაიხსნა მარაგით 5", stockSeen, 5);

  const order = await api("/api/orders", {
    token: ctx.otherVendorToken, method: "POST",
    body: {
      items: [{ productId, quantity: 1 }],
      customerName: `${TAG} ფორმის მარაგის მყიდველი`,
      customerPhone: "555000000", customerEmail: "e2e@example.com",
      city: "თბილისი", deliveryAddress: "სატესტო ქუჩა 1", termsAccepted: true,
    },
  });
  check("ნამდვილი checkout წარმატებულია", order.status, 200);
  check("checkout-ის შემდეგ მარაგია 4", (await readProduct(productId)).stock, 4);

  const description = "სატესტო აღწერა შეიცვალა გახსნილი ფორმიდან.";
  const save = (extra) => api(`/api/vendor/products/${productId}`, {
    token: ctx.vendorToken, method: "POST",
    body: productBody(ctx, { description, ...extra }),
  });
  const unchanged = await save({ stock: 5, stockSeen });
  check("აღწერის შენახვა წარმატებულია", unchanged.status, 200);
  check("აღწერის შენახვამ დაკავებული ცალი არ დააბრუნა", (await readProduct(productId)).stock, 4);
  check("პასუხი მიმდინარე მარაგს აბრუნებს", unchanged.data.stock, 4);
  check("inStock მიმდინარე მარაგიდანაა", (await readProduct(productId)).inStock, true);
  check("აღწერა მოდერაციაზე აბრუნებს", unchanged.data.backToModeration, true);
  check("stockSeen დოკუმენტში არ ჩაიწერა", "stockSeen" in await readProduct(productId), false);

  const increased = await save({ stock: 8, stockSeen });
  check("მარაგის დამატება წარმატებულია", increased.status, 200);
  check("5-დან 8-მდე ცვლილება მიმდინარე 4-ს უმატებს 3-ს", (await readProduct(productId)).stock, 7);
  check("პასუხში მარაგია 7", increased.data.stock, 7);

  // მხოლოდ მარაგის შეცვლა დამტკიცებულ პროდუქტს მოდერაციაზე არ აბრუნებს.
  await ref.update({ status: "approved" });
  const emptied = await save({ stock: 0, stockSeen: 7 });
  check("მარაგის ამოწურვა წარმატებულია", emptied.status, 200);
  check("ამოწურვამ მოდერაციაზე არ დააბრუნა", emptied.data.backToModeration, false);
  check("ამოწურული მარაგი და ნიშნული", [(await readProduct(productId)).stock, (await readProduct(productId)).inStock], [0, false]);
  check("პასუხში ნულია", emptied.data.stock, 0);

  for (const value of [undefined, null, "0", -1, 0.5, true, Number.MAX_SAFE_INTEGER + 1]) {
    const before = await readProduct(productId);
    const refused = await save({ stock: 9, stockSeen: value });
    check(`არავალიდური საწყისი მარაგი უარყოფილია: ${String(value)}`, refused.status, 400);
    check("უარი გვერდის განახლებას ითხოვს", refused.data.error?.includes("გვერდი განაახლეთ"), true);
    check("უარყოფილ შენახვას პროდუქტი არ შეუცვლია", await readProduct(productId), before);
  }

  await ref.update({ stock: 2, inStock: true });
  const reduced = await save({ stock: 0, stockSeen: 7 });
  check("შემცირება ნულს არ სცდება", [reduced.data.stock, (await readProduct(productId)).stock, (await readProduct(productId)).inStock], [0, 0, false]);
}

async function serviceScenario(ctx) {
  console.log("\n6. სერვისის შენახვა");

  const before = await unreadCount(ctx.adminUid);

  const created = await api("/api/vendor/services", {
    token: ctx.vendorToken,
    method: "POST",
    body: serviceBody(ctx),
  });
  check("შენახვა წარმატებულია", created.status, 200);

  const snap = await db.collection("services").doc(created.data.id).get();
  const service = snap.data();
  check("სტატუსი pending", service?.status, "pending");
  check("მაღაზია ტოკენიდან", service?.vendorId, ctx.vendorId);
  check("ქალაქი ჩაიწერა", service?.cities, ["თბილისი"]);
  check("საძიებო სიტყვები აიწყო", (service?.searchTokens ?? []).length > 0, true);

  const note = await lastNotification(ctx.adminUid);
  check("ადმინს შეტყობინება მივიდა", note?.type, "service.submitted");
  check("მრიცხველი გაიზარდა", await unreadCount(ctx.adminUid), before + 1);

  const wrongTree = await api("/api/vendor/services", {
    token: ctx.vendorToken,
    method: "POST",
    body: serviceBody(ctx, { categoryId: ctx.productCategoryId }),
  });
  check("პროდუქტის კატეგორიით არ ინახება", wrongTree.status, 400);

  const noCity = await api("/api/vendor/services", {
    token: ctx.vendorToken,
    method: "POST",
    body: serviceBody(ctx, { cities: [] }),
  });
  check("ქალაქის გარეშე არ ინახება", noCity.status, 400);

  const madeUpCity = await api("/api/vendor/services", {
    token: ctx.vendorToken,
    method: "POST",
    body: serviceBody(ctx, { cities: ["ატლანტიდა"] }),
  });
  check("უცნობი ქალაქით არ ინახება", madeUpCity.status, 400);
}

async function categoryRequestScenario(ctx) {
  console.log("\n8. კატეგორიის მოთხოვნა");

  const request = await db.collection("categoryRequests").add({
    vendorId: ctx.vendorId,
    vendorName: `${TAG} მაღაზია 1`,
    kind: "product",
    suggestedName: `${TAG} ახალი კატეგორია`,
    parentCategoryId: ctx.parentCategoryId,
    status: "pending",
    createdAt: Date.now(),
  });

  const before = await unreadCount(ctx.vendorId);

  const stranger = await api("/api/admin/categories/requests", {
    token: ctx.vendorToken,
    method: "POST",
    body: { requestId: request.id, status: "approved" },
  });
  check("ვენდორი მოთხოვნას თავად ვერ ხურავს", stranger.status, 403);

  const resolved = await api("/api/admin/categories/requests", {
    token: ctx.adminToken,
    method: "POST",
    body: { requestId: request.id, status: "approved" },
  });
  check("ადმინმა დახურა", resolved.status, 200);
  check("სტატუსი approved", (await request.get()).data().status, "approved");

  const note = await lastNotification(ctx.vendorId);
  check("ვენდორს პასუხი შეატყობინა", note?.type, "category.resolved");
  check("მრიცხველი გაიზარდა", await unreadCount(ctx.vendorId), before + 1);

  const missing = await api("/api/admin/categories/requests", {
    token: ctx.adminToken,
    method: "POST",
    body: { requestId: "not-a-request", status: "approved" },
  });
  check("არარსებული მოთხოვნა", missing.status, 400);
}

async function rulesScenario(ctx, productId) {
  console.log("\n9. წესები: ჩაწერა კლიენტიდან");

  const productStatus = await restCreate(ctx.vendorToken, "products", {
    vendorId: { stringValue: ctx.vendorId },
    name: { stringValue: `${TAG} წესების გვერდის ავლა` },
    status: { stringValue: "pending" },
  });
  check("პროდუქტის შექმნა დახურულია", productStatus, 403);

  const serviceStatus = await restCreate(ctx.vendorToken, "services", {
    vendorId: { stringValue: ctx.vendorId },
    name: { stringValue: `${TAG} წესების გვერდის ავლა` },
    status: { stringValue: "pending" },
  });
  check("სერვისის შექმნა დახურულია", serviceStatus, 403);

  const renameStatus = await restPatch(
    ctx.vendorToken,
    `products/${productId}`,
    { name: { stringValue: `${TAG} პირდაპირ გადარქმეული` } }
  );
  check("სახელის შეცვლა პირდაპირ დახურულია", renameStatus, 403);

  const saleStatus = await restPatch(ctx.vendorToken, `products/${productId}`, {
    onSale: { booleanValue: true },
  });
  check("ფასდაკლების ნიშნულის გაყალბება პირდაპირ დახურულია", saleStatus, 403);
  check("აკრძალულმა ჩაწერამ ნიშნული არ შეცვალა", (await readProduct(productId)).onSale, false);

  /* V3: მარაგიც აღარ იწერება ბრაუზერიდან. ადრე ეს ერთადერთი ღია ჩაწერა
     იყო და `NaN`-საც იღებდა. */
  const before = (await readProduct(productId)).stock;
  const stockStatus = await restPatch(ctx.vendorToken, `products/${productId}`, {
    stock: { integerValue: "3" },
    inStock: { booleanValue: true },
    stockUpdatedAt: { integerValue: String(Date.now()) },
    updatedAt: { integerValue: String(Date.now()) },
  });
  check("მარაგის პირდაპირი ჩაწერა დახურულია", stockStatus, 403);
  const nanStatus = await restPatch(ctx.vendorToken, `products/${productId}`, {
    stock: { doubleValue: "NaN" },
  });
  check("NaN მარაგი დახურულია", nanStatus, 403);
  check("მარაგი არ შეცვლილა", (await readProduct(productId)).stock, before);

  const strangerStock = await restPatch(
    ctx.otherVendorToken,
    `products/${productId}`,
    { stock: { integerValue: "99" } }
  );
  check("სხვისი მარაგი დახურულია", strangerStock, 403);

  /* V5: საბანკო ანგარიში იცვლება, მაგრამ არ იშლება */
  const vendorPath = `vendors/${ctx.vendorId}`;
  check(
    "ანგარიშის წაშლა დახურულია",
    await restPatch(ctx.vendorToken, vendorPath, {}, ["payout"]),
    403
  );
  check(
    "ცარიელი ანგარიში დახურულია",
    await restPatch(ctx.vendorToken, vendorPath, {
      payout: { mapValue: { fields: { iban: { stringValue: "" } } } },
    }),
    403
  );
  check(
    "ანგარიშის შეცვლა გადის",
    await restPatch(ctx.vendorToken, vendorPath, {
      payout: { mapValue: { fields: {
        iban: { stringValue: "GE29TB7777777777777777" },
        accountHolder: { stringValue: `${TAG} მფლობელი` },
      } } },
    }),
    200
  );
  check(
    "ანგარიში შენახულია",
    (await db.collection("vendors").doc(ctx.vendorId).get()).data().payout?.iban,
    "GE29TB7777777777777777"
  );
  check(
    "ანგარიშის ცვლილების გარეშე პროფილი ინახება",
    await restPatch(ctx.vendorToken, vendorPath, {
      description: { stringValue: `${TAG} აღწერა` },
    }),
    200
  );
}

/**
 * მარაგის სწრაფი შეცვლა სერვერზე (j6-vendor V3).
 *
 * ბრაუზერი ცვლილებას აგზავნის და არა საბოლოო რიცხვს, ამიტომ ორი ერთდროული
 * „+1" ორივე ითვლება, ხოლო ამასობაში გაყიდული ცალი მარაგში არ ბრუნდება.
 */
async function stockScenario(ctx, productId) {
  console.log("\n9ა. მარაგის სწრაფი შეცვლა სერვერზე");

  const change = (body, token = ctx.vendorToken) =>
    api(`/api/vendor/products/${productId}/stock`, { token, method: "POST", body });

  const zero = await change({ set: 0 });
  check("„ამოიწურა\" გადის", zero.status, 200);
  check("პასუხში ნული", zero.data.stock, 0);
  const emptied = await readProduct(productId);
  check("ბაზაში ნული", emptied.stock, 0);
  check("inStock ჩაქრა", emptied.inStock, false);
  check("ნულის ქვემოთ არ ჩადის", (await change({ delta: -1 })).data.stock, 0);

  const [a, b] = await Promise.all([change({ delta: 1 }), change({ delta: 1 })]);
  check("ორი ერთდროული +1 გადის", [a.status, b.status].join(","), "200,200");
  const two = await readProduct(productId);
  check("ორივე დაითვალა", two.stock, 2);
  check("inStock აინთო", two.inStock, true);

  /* ეკრანი 2-ს აჩვენებს, ამასობაში ერთი გაიყიდა. ძველი კოდი „+1"-ზე 3-ს
     ჩაწერდა და გაყიდულ ცალს დააბრუნებდა. */
  await db.collection("products").doc(productId).update({ stock: 1, inStock: true });
  check("გაყიდვის შემდეგ +1 ბაზიდან ითვლის", (await change({ delta: 1 })).data.stock, 2);

  await db.collection("products").doc(productId).update({ stock: Number.NaN });
  check("გაფუჭებული მარაგი ნულად ითვლება", (await change({ delta: 1 })).data.stock, 1);

  check("არარიცხვი უარდება", (await change({ delta: "abc" })).status, 400);
  check("წილადი უარდება", (await change({ delta: 0.5 })).status, 400);
  check("ნულოვანი ცვლილება უარდება", (await change({ delta: 0 })).status, 400);
  check("ორივე ერთად უარდება", (await change({ delta: 1, set: 0 })).status, 400);
  check("უზარმაზარი ნაბიჯი უარდება", (await change({ delta: 1e9 })).status, 400);
  check("სხვისი მარაგი უარდება", (await change({ delta: 1 }, ctx.otherVendorToken)).status, 400);
  check("შესვლის გარეშე უარდება", (await change({ delta: 1 }, null)).status, 401);
  check("უარების შემდეგ მარაგი იგივეა", (await readProduct(productId)).stock, 1);
}

/**
 * შეჩერებული მაღაზია ვერაფერს აქვეყნებს, მიზეზი კი ჩანაწერზე რჩება.
 *
 * შეჩერებულს პანელი ახლა ღია აქვს (შეკვეთები, ფინანსები, ჯავშნები), ანუ
 * გამოქვეყნების ბარიერი მხოლოდ სერვერზეა. ეს შემოწმება ამტკიცებს, რომ
 * პანელის გახსნამ ის ბარიერი არ მოხსნა (j6-flows F4).
 */
async function suspendedScenario(ctx) {
  console.log("\n10. შეჩერებული მაღაზია");

  const reason = `${TAG} დოკუმენტები გადასამოწმებელია`;
  const suspended = await api("/api/admin/vendors/status", {
    token: ctx.adminToken,
    method: "POST",
    body: { vendorId: ctx.otherVendorId, status: "suspended", reason },
  });
  check("ადმინმა შეაჩერა", suspended.status, 200);

  const vendor = (await db.collection("vendors").doc(ctx.otherVendorId).get()).data();
  check("მიზეზი მაღაზიაზე ჩაიწერა", vendor.statusReason, reason);
  check(
    "შეტყობინება პანელზე მიდის",
    (await lastNotification(ctx.otherVendorId))?.href,
    "/vendor"
  );

  const blocked = await api("/api/vendor/products", {
    token: ctx.otherVendorToken,
    method: "POST",
    body: productBody(ctx),
  });
  check("შეჩერებული პროდუქტს ვერ ამატებს", blocked.status, 400);
  check(
    "მიზეზში შეჩერება წერია",
    blocked.data.error?.includes("შეჩერებული"),
    true
  );

  /* AD2: შეჩერებამდე მოდერაციაზე გაგზავნილი ნივთის დადასტურება მას საიტზე
     არ აგდებს. `suspended` ხდება, აღდგენა კი ზუსტად ამ სტატუსს აბრუნებს. */
  const queued = await db.collection("products").add({
    vendorId: ctx.otherVendorId,
    name: `${TAG} შეჩერებულის მოდერაციაზე`,
    status: "pending",
    price: 10,
    stock: 1,
    inStock: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  const heldApproval = await api("/api/admin/products/moderate", {
    token: ctx.adminToken,
    method: "POST",
    body: { productId: queued.id, action: "approve" },
  });
  check("შეჩერებულის ნივთის დადასტურება გადის", heldApproval.status, 200);
  check("პასუხი ადმინს ეუბნება, რომ შეჩერებულია", heldApproval.data.status, "suspended");
  check("ნივთი საიტზე არ გავიდა", (await readProduct(queued.id)).status, "suspended");
  const heldNote = await lastNotification(ctx.otherVendorId);
  check("ვენდორს ეუბნება, როდის გამოჩნდება", heldNote?.body.includes("მაღაზიის აღდგენის შემდეგ"), true);
  check("სათაური გამოქვეყნებას არ ჰპირდება", heldNote?.title, "პროდუქტი დადასტურდა");

  const restored = await api("/api/admin/vendors/status", {
    token: ctx.adminToken,
    method: "POST",
    body: { vendorId: ctx.otherVendorId, status: "approved" },
  });
  check("ადმინმა აღადგინა", restored.status, 200);
  const after = (await db.collection("vendors").doc(ctx.otherVendorId).get()).data();
  check("აღდგენისას მიზეზი წაიშალა", after.statusReason ?? null, null);
  check("აღდგენისას დადასტურებული ნივთი გამოჩნდა", (await readProduct(queued.id)).status, "approved");
}

/**
 * მაღაზიის ჩანაწერი პირადია, საჯარო ნაწილი კი სერვერიდან მოდის.
 *
 * ადრე `vendors/{id}` ყველასთვის იკითხებოდა, შესვლის გარეშეც: საბანკო
 * ანგარიში, პირადი ნომერი, ბალანსი და ვალი (j6-vendor V1). მფლობელს კი
 * ყველაფრის შეცვლა შეეძლო, რაც ცალკე არ იყო ჩაკეტილი: თანხმობის ჩანაწერი,
 * მფლობელი, გაყინული მისამართი, გაუქმებების მრიცხველი (V2).
 * შემოწმება ნამდვილ წესებზეა, ნამდვილი ტოკენებით: Admin SDK წესებს
 * გვერდს უვლის და ვერაფერს დაამტკიცებდა.
 */
async function vendorPrivacyScenario(ctx) {
  console.log("\n11. მაღაზიის ჩანაწერი პირადია");

  const docUrl = (id) =>
    `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/vendors/${id}`;
  const readAs = async (idToken, id) =>
    (
      await fetch(docUrl(id), {
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
      })
    ).status;

  check("შესვლის გარეშე არ იკითხება", await readAs(null, ctx.vendorId), 403);
  check("სხვა მაღაზია ვერ კითხულობს", await readAs(ctx.otherVendorToken, ctx.vendorId), 403);
  check("მფლობელი კითხულობს", await readAs(ctx.vendorToken, ctx.vendorId), 200);
  check("ადმინი კითხულობს", await readAs(ctx.adminToken, ctx.vendorId), 200);

  const path = `vendors/${ctx.vendorId}`;
  for (const [field, value] of [
    ["acceptedTerms", { mapValue: { fields: { version: { stringValue: "0" } } } }],
    ["ownerUid", { stringValue: ctx.otherVendorId }],
    ["slug", { stringValue: "e2e-stolen" }],
    ["cancelCount", { integerValue: "0" }],
    ["statusReason", { nullValue: null }],
    ["pendingBalance", { integerValue: "1000" }],
  ]) {
    check(`მფლობელი ვერ ცვლის: ${field}`, await restPatch(ctx.vendorToken, path, { [field]: value }), 403);
  }
  check(
    "მფლობელი ცვლის აღწერას",
    await restPatch(ctx.vendorToken, path, {
      description: { stringValue: `${TAG} აღწერა` },
      updatedAt: { integerValue: String(Date.now()) },
    }),
    200
  );

  const pub = await api(`/api/vendors/public?ids=${ctx.vendorId},${ctx.otherVendorId}`);
  check("საჯარო ნაწილი სერვერიდან მოდის", pub.status, 200);
  const shop = pub.data.vendors?.[ctx.vendorId] ?? {};
  check("სახელი ჩანს", shop.businessName, `${TAG} მაღაზია 1`);
  check("ნომერი ჩანს", shop.phone, "555000000");
  check("მიტანის პირობები ჩანს", shop.delivery?.tbilisi, 5);
  check(
    "პირადი ველი არცერთი",
    ["payout", "taxId", "pendingBalance", "payoutDebt", "ownerUid", "acceptedTerms", "cancelCount"]
      .filter((key) => key in shop),
    []
  );
  const tooMany = Array.from({ length: 31 }, (_, index) => `x${index}`).join(",");
  check("ზედმეტად ბევრი მაღაზია ერთად არ გადის", (await api(`/api/vendors/public?ids=${tooMany}`)).status, 400);
}

/* ---------- გაშვება ---------- */

async function main() {
  if (process.argv[2] === "clean") {
    await sweep("გასუფთავება");
    return;
  }

  await sweep("წინა გაშვების ნარჩენები");

  const ctx = await setup();
  if (process.argv[2] === "browser-stock") {
    const { browserFormStockScenario } = await import("./vendor-form-stock-browser.mjs");
    await browserFormStockScenario({ ctx, db, api, productBody, check, baseUrl: BASE_URL });
    console.log(`\nშედეგი: ${passed} გავიდა, ${failed} ჩავარდა`);
    return;
  }
  if (process.argv[2] === "stock-form") {
    await formStockScenario(ctx);
    console.log(`\nშედეგი: ${passed} გავიდა, ${failed} ჩავარდა`);
    return;
  }
  const productId = await createScenario(ctx);
  await readinessScenario(ctx);
  await validationScenario(ctx);
  await trustScenario(ctx);
  await saleModerationScenario(ctx, productId);
  await updateScenario(ctx, productId);
  await formStockScenario(ctx);
  await serviceScenario(ctx);
  await categoryRequestScenario(ctx);
  await rulesScenario(ctx, productId);
  await stockScenario(ctx, productId);
  await suspendedScenario(ctx);
  await vendorPrivacyScenario(ctx);

  console.log(`\nშედეგი: ${passed} გავიდა, ${failed} ჩავარდა`);
}

main()
  .catch((error) => {
    console.error("\nსკრიპტი ჩავარდა:", error);
    failed += 1;
  })
  .finally(async () => {
    await sweep("სატესტო მონაცემების წაშლა").catch((error) => {
      console.error("გასუფთავება ვერ დასრულდა:", error);
      failed += 1;
    });
    process.exitCode = failed > 0 ? 1 : 0;
  });
