/**
 * End-to-end შემოწმება შეფასებების ნაკადზე.
 *
 * მთელი მოდული ერთ წესს იცავს: **შეფასება შესყიდვას მოსდევს.** ეს წესი
 * მთლიანად სერვერზეა და კლიენტს მისი გვერდის ავლა არ უნდა შეეძლოს, ამიტომ
 * აქ ყველაფერი ნამდვილ API-ზე და ნამდვილ წესებზე მოწმდება.
 *
 * რას ამოწმებს:
 *   1. ჩაბარებულ ნივთზე შეფასება გადის და საშუალო ითვლება
 *   2. ჩაუბარებელზე, გაუქმებულზე და გადაუხდელზე არ გადის
 *   3. სხვისი შეკვეთით შეფასება არ გადის
 *   4. ერთ ნივთზე ორჯერ არ გადის
 *   5. ვარსკვლავის საზღვრები: 0, 6, 3.5 და ტექსტი არ გადის
 *   6. საშუალო რამდენიმე შეფასებაზე სწორად ითვლება
 *   7. სერვისი: დასრულებულ ჯავშანზე გადის, დანარჩენზე არა
 *   8. წესები: შეფასების ჩაწერა კლიენტიდან დახურულია
 *
 * გაშვება (dev სერვერი უნდა მუშაობდეს):
 *   npm run dev
 *   node --env-file=.env.local e2e-reviews.mjs
 *
 * მხოლოდ ნარჩენების წასაშლელად:
 *   node --env-file=.env.local e2e-reviews.mjs clean
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const TAG = "[e2e]";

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

/** წესების შემოწმება ნამდვილი ტოკენით: Admin SDK მათ გვერდს უვლის */
async function restCreate(idToken, collectionName, fields) {
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collectionName}`;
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

async function makeProduct(vendorId, { price = 10 } = {}) {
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
    stock: 10,
    effectivePrice: price,
    inStock: true,
    ageGroups: ["3-6"],
    gender: "unisex",
    brand: "",
    tags: [],
    status: "approved",
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

async function makeService(vendorId) {
  const now = Date.now();
  const ref = await db.collection("services").add({
    vendorId,
    name: `${TAG} სატესტო სერვისი`,
    slug: `e2e-${now}-${Math.random().toString(36).slice(2, 8)}`,
    description: "სატესტო",
    priceInfo: "50₾",
    images: [],
    categoryId: "e2e",
    parentCategoryId: null,
    cities: ["თბილისი"],
    ageGroups: ["3-6"],
    tags: [],
    searchTokens: [],
    status: "approved",
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

/**
 * შეკვეთა პირდაპირ ბაზაში.
 *
 * ნამდვილი checkout-ის გატარება აქ ზედმეტია: შეფასების მოდული შეკვეთას
 * მხოლოდ კითხულობს და ეს ნაკადი `e2e-orders.mjs`-ში ისედაც ბოლომდეა
 * გატარებული. აქ მნიშვნელობა აქვს მხოლოდ იმ ველებს, რომლებსაც უფლების
 * შემოწმება უყურებს.
 */
async function makeOrder(
  customerUid,
  vendorId,
  productId,
  { paymentStatus = "paid", subStatus = "delivered" } = {}
) {
  const now = Date.now();
  const orderRef = db.collection("orders").doc();
  await orderRef.set({
    id: orderRef.id,
    customerUid,
    customerName: `${TAG} მყიდველი`,
    customerPhone: "555000000",
    customerEmail: "e2e@example.com",
    city: "თბილისი",
    deliveryAddress: "სატესტო ქუჩა 1",
    totalAmount: 10,
    paymentStatus,
    vendorIds: [vendorId],
    createdAt: now,
    updatedAt: now,
  });
  await orderRef.collection("subOrders").doc(vendorId).set({
    id: vendorId,
    orderId: orderRef.id,
    vendorId,
    items: [
      { productId, name: `${TAG} სატესტო ნივთი`, price: 10, quantity: 1, image: "" },
    ],
    itemsTotal: 10,
    deliveryFee: 0,
    commissionPercent: 10,
    commissionAmount: 1,
    vendorEarnings: 9,
    status: subStatus,
    paidOutAt: null,
    paymentStatus,
    deliveredAt: subStatus === "delivered" ? now : null,
    createdAt: now,
    updatedAt: now,
  });
  return orderRef.id;
}

async function makeBooking(customerUid, vendorId, serviceId, status = "completed") {
  const now = Date.now();
  const ref = db.collection("bookingRequests").doc();
  await ref.set({
    id: ref.id,
    serviceId,
    serviceName: `${TAG} სატესტო სერვისი`,
    vendorId,
    customerUid,
    customerName: `${TAG} მშობელი`,
    customerPhone: "555000000",
    status,
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

async function readProduct(id) {
  const snap = await db.collection("products").doc(id).get();
  return snap.exists ? snap.data() : null;
}

async function readService(id) {
  const snap = await db.collection("services").doc(id).get();
  return snap.exists ? snap.data() : null;
}

function review(token, body) {
  return api("/api/reviews", { token, method: "POST", body });
}

/* ---------- გარემო ---------- */

async function setup() {
  const stamp = Date.now();

  const make = async (label, role) => {
    const user = await auth.createUser({
      email: `e2e-${label}-${stamp}@example.com`,
      password: `pw-${stamp}`,
    });
    await db.collection("users").doc(user.uid).set({
      uid: user.uid,
      email: user.email,
      displayName: `${TAG} ${label}`,
      role,
      createdAt: stamp,
      updatedAt: stamp,
    });
    return user.uid;
  };

  const customerUid = await make("customer", "customer");
  const otherUid = await make("other", "customer");
  const vendorUid = await make("vendor", "vendor");

  await db.collection("vendors").doc(vendorUid).set({
    ownerUid: vendorUid,
    businessName: `${TAG} მაღაზია`,
    contacts: {},
    status: "approved",
    pendingBalance: 0,
    createdAt: stamp,
    updatedAt: stamp,
  });

  return {
    customerUid,
    customerToken: await idTokenFor(customerUid),
    otherUid,
    otherToken: await idTokenFor(otherUid),
    vendorId: vendorUid,
  };
}

/* ---------- გასუფთავება ---------- */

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

async function sweep(title) {
  const orders = await taggedDocs("orders", "customerName");
  for (const doc of orders) {
    await deleteSubcollection(doc.ref, "subOrders");
    await doc.ref.delete();
  }

  const bookings = await taggedDocs("bookingRequests", "serviceName");
  for (const doc of bookings) await doc.ref.delete();

  const products = await taggedDocs("products", "name");
  for (const doc of products) await doc.ref.delete();

  const services = await taggedDocs("services", "name");
  for (const doc of services) await doc.ref.delete();

  /* შეფასებები ავტორის სახელით იძებნება: სწორედ ის ველი ატარებს პრეფიქსს,
     რადგან სერვერი მას მომხმარებლის პროფილიდან იღებს. */
  const reviews = await taggedDocs("reviews", "authorName");
  for (const doc of reviews) await doc.ref.delete();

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

  /* სატესტო შეტყობინებები ნამდვილი ადმინის ფოსტიდან: ეს სკრიპტი მათ არ
     ქმნის, მაგრამ სხვისი გაშვების ნარჩენსაც ალაგებს. */
  const admins = await db
    .collection("users")
    .where("role", "==", "superadmin")
    .limit(5)
    .get();
  let notes = 0;
  for (const admin of admins.docs) {
    const list = await admin.ref
      .collection("notifications")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();
    for (const note of list.docs) {
      if (!String(note.data().body ?? "").includes(TAG)) continue;
      await note.ref.delete();
      if (note.data().read === false) {
        await admin.ref.update({ unreadNotifications: FieldValue.increment(-1) });
      }
      notes += 1;
    }
  }

  const total =
    orders.length +
    bookings.length +
    products.length +
    services.length +
    reviews.length +
    vendors.length +
    users.length +
    staleAccounts.length +
    notes;

  console.log(`\n${title}: ${total} ჩანაწერი`);
}

/* ---------- სცენარები ---------- */

async function happyPath(ctx) {
  console.log("\n1. ჩაბარებულ ნივთზე შეფასება");

  const productId = await makeProduct(ctx.vendorId);
  const orderId = await makeOrder(ctx.customerUid, ctx.vendorId, productId);

  const sent = await review(ctx.customerToken, {
    targetType: "product",
    targetId: productId,
    sourceId: orderId,
    rating: 5,
    comment: "შესანიშნავი ნივთია",
  });
  check("შეფასება გაიგზავნა", sent.status, 200);

  const product = await readProduct(productId);
  check("საშუალო გახდა 5", product.ratingAvg, 5);
  check("რაოდენობა გახდა 1", product.ratingCount, 1);

  const stored = await db.collection("reviews").doc(sent.data.id).get();
  const data = stored.data();
  check("ავტორი ტოკენიდან აიღო", data.authorUid, ctx.customerUid);
  check("ვენდორი ქვე-შეკვეთიდან აიღო", data.vendorId, ctx.vendorId);
  check("წყარო შეკვეთაა", data.sourceId, orderId);
  check("სახელი პროფილიდან აიღო", data.authorName.startsWith(TAG), true);

  /* ვენდორმა უნდა გაიგოს. ცუდ შეფასებაზე პასუხის გაცემა მაშინ შეიძლება,
     როცა ის ახალია, და არა მაშინ, როცა გვერდს შემთხვევით გახსნის. */
  const note = (
    await db
      .collection("users")
      .doc(ctx.vendorId)
      .collection("notifications")
      .orderBy("createdAt", "desc")
      .limit(1)
      .get()
  ).docs[0]?.data();
  check("ვენდორს შეფასება შეატყობინა", note?.type, "review.received");
  check("ვარსკვლავი სათაურშივე წერია", note?.title.includes("5"), true);
  check("კომენტარი ტექსტშია", note?.body.includes("შესანიშნავი ნივთია"), true);
  check("ბმული შეფასებებზეა", note?.href, "/vendor/reviews");

  const twice = await review(ctx.customerToken, {
    targetType: "product",
    targetId: productId,
    sourceId: orderId,
    rating: 1,
  });
  check("ორჯერ არ გადის", twice.status, 400);
  check("საშუალო არ შეცვლილა", (await readProduct(productId)).ratingAvg, 5);

  /* A5: ორი ერთდროული გაგზავნა. ადრე ორივე გადიოდა და ხმა ორჯერ ითვლებოდა. */
  const raceProduct = await makeProduct(ctx.vendorId);
  const raceOrder = await makeOrder(ctx.customerUid, ctx.vendorId, raceProduct);
  const raceBody = (rating) => ({
    targetType: "product",
    targetId: raceProduct,
    sourceId: raceOrder,
    rating,
  });
  const race = await Promise.all([
    review(ctx.customerToken, raceBody(5)),
    review(ctx.customerToken, raceBody(1)),
  ]);
  check(
    "ერთდროულიდან ერთი გადის",
    race.map((r) => r.status).sort().join(","),
    "200,400"
  );
  check("ხმა ერთხელ დაითვალა", (await readProduct(raceProduct)).ratingCount, 1);
  const raceReviews = await db
    .collection("reviews")
    .where("authorUid", "==", ctx.customerUid)
    .where("targetId", "==", raceProduct)
    .get();
  check("შეფასება ერთია", raceReviews.size, 1);

  return { productId, orderId };
}

async function eligibilityScenario(ctx) {
  console.log("\n2. ვის არ შეუძლია");

  const productId = await makeProduct(ctx.vendorId);

  const shipped = await makeOrder(ctx.customerUid, ctx.vendorId, productId, {
    subStatus: "shipped",
  });
  const notDelivered = await review(ctx.customerToken, {
    targetType: "product",
    targetId: productId,
    sourceId: shipped,
    rating: 5,
  });
  check("გზაში მყოფზე არ გადის", notDelivered.status, 400);

  const cancelled = await makeOrder(ctx.customerUid, ctx.vendorId, productId, {
    subStatus: "cancelled",
  });
  const onCancelled = await review(ctx.customerToken, {
    targetType: "product",
    targetId: productId,
    sourceId: cancelled,
    rating: 5,
  });
  check("გაუქმებულზე არ გადის", onCancelled.status, 400);

  const unpaid = await makeOrder(ctx.customerUid, ctx.vendorId, productId, {
    paymentStatus: "pending",
  });
  const onUnpaid = await review(ctx.customerToken, {
    targetType: "product",
    targetId: productId,
    sourceId: unpaid,
    rating: 5,
  });
  check("გადაუხდელზე არ გადის", onUnpaid.status, 400);

  const delivered = await makeOrder(ctx.customerUid, ctx.vendorId, productId);
  const byOther = await review(ctx.otherToken, {
    targetType: "product",
    targetId: productId,
    sourceId: delivered,
    rating: 5,
  });
  check("სხვისი შეკვეთით არ გადის", byOther.status, 400);

  const anonymous = await review(undefined, {
    targetType: "product",
    targetId: productId,
    sourceId: delivered,
    rating: 5,
  });
  check("ავტორიზაციის გარეშე არ გადის", anonymous.status, 401);

  const otherProduct = await makeProduct(ctx.vendorId);
  const wrongItem = await review(ctx.customerToken, {
    targetType: "product",
    targetId: otherProduct,
    sourceId: delivered,
    rating: 5,
  });
  check("სხვა ნივთზე იმავე შეკვეთით არ გადის", wrongItem.status, 400);

  const missing = await review(ctx.customerToken, {
    targetType: "product",
    targetId: productId,
    sourceId: "არ-არსებობს",
    rating: 5,
  });
  check("არარსებულ შეკვეთაზე არ გადის", missing.status, 400);

  check("არც ერთმა საშუალო არ შეცვალა", (await readProduct(productId)).ratingCount, 0);
}

async function ratingRangeScenario(ctx) {
  console.log("\n3. ვარსკვლავის საზღვრები");

  const productId = await makeProduct(ctx.vendorId);
  const orderId = await makeOrder(ctx.customerUid, ctx.vendorId, productId);

  for (const [label, rating] of [
    ["ნული", 0],
    ["ექვსი", 6],
    ["უარყოფითი", -3],
    ["წილადი", 3.5],
    ["ტექსტი", "ხუთი"],
    ["ცარიელი", null],
  ]) {
    const result = await review(ctx.customerToken, {
      targetType: "product",
      targetId: productId,
      sourceId: orderId,
      rating,
    });
    check(`${label} არ გადის`, result.status, 400);
  }

  const bogusType = await review(ctx.customerToken, {
    targetType: "vendor",
    targetId: productId,
    sourceId: orderId,
    rating: 5,
  });
  check("უცნობი ტიპი არ გადის", bogusType.status, 400);

  check("არაფერი ჩაიწერა", (await readProduct(productId)).ratingCount, 0);
}

async function averageScenario(ctx) {
  console.log("\n4. საშუალოს გამოთვლა");

  const productId = await makeProduct(ctx.vendorId);
  const first = await makeOrder(ctx.customerUid, ctx.vendorId, productId);
  const second = await makeOrder(ctx.otherUid, ctx.vendorId, productId);

  await review(ctx.customerToken, {
    targetType: "product",
    targetId: productId,
    sourceId: first,
    rating: 5,
  });
  await review(ctx.otherToken, {
    targetType: "product",
    targetId: productId,
    sourceId: second,
    rating: 4,
  });

  const product = await readProduct(productId);
  check("ორ შეფასებაზე საშუალო 4.5", product.ratingAvg, 4.5);
  check("რაოდენობა 2", product.ratingCount, 2);

  /* მესამე ხმა ისეთია, რომ საშუალო არამრგვალი გამოვა: 5+4+4=13, 13/3=4.33.
     ერთი ათწილადი ჩაწერისას მრგვალდება, ანუ ბაზაში 4.3 უნდა ეწეროს და არა
     გრძელი წილადი, რომელსაც ეკრანი მაინც მოჭრიდა. */
  const third = await makeOrder(ctx.customerUid, ctx.vendorId, productId);
  const thirdUser = await auth.createUser({
    email: `e2e-third-${Date.now()}@example.com`,
    password: "pw-third",
  });
  await db.collection("users").doc(thirdUser.uid).set({
    uid: thirdUser.uid,
    email: thirdUser.email,
    displayName: `${TAG} მესამე`,
    role: "customer",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  await db.collection("orders").doc(third).update({ customerUid: thirdUser.uid });

  await review(await idTokenFor(thirdUser.uid), {
    targetType: "product",
    targetId: productId,
    sourceId: third,
    rating: 4,
  });

  const after = await readProduct(productId);
  check("სამ შეფასებაზე საშუალო 4.3", after.ratingAvg, 4.3);
  check("რაოდენობა 3", after.ratingCount, 3);
}

async function serviceScenario(ctx) {
  console.log("\n5. სერვისი");

  const serviceId = await makeService(ctx.vendorId);

  const pending = await makeBooking(ctx.customerUid, ctx.vendorId, serviceId, "new");
  const onPending = await review(ctx.customerToken, {
    targetType: "service",
    targetId: serviceId,
    sourceId: pending,
    rating: 5,
  });
  check("შეუსრულებელ ჯავშანზე არ გადის", onPending.status, 400);

  const cancelled = await makeBooking(
    ctx.customerUid,
    ctx.vendorId,
    serviceId,
    "cancelled"
  );
  const onCancelled = await review(ctx.customerToken, {
    targetType: "service",
    targetId: serviceId,
    sourceId: cancelled,
    rating: 5,
  });
  check("გაუქმებულ ჯავშანზე არ გადის", onCancelled.status, 400);

  const done = await makeBooking(ctx.customerUid, ctx.vendorId, serviceId);
  const byOther = await review(ctx.otherToken, {
    targetType: "service",
    targetId: serviceId,
    sourceId: done,
    rating: 1,
  });
  check("სხვისი ჯავშნით არ გადის", byOther.status, 400);

  const ok = await review(ctx.customerToken, {
    targetType: "service",
    targetId: serviceId,
    sourceId: done,
    rating: 5,
    comment: "შესანიშნავი სერვისი",
  });
  check("დასრულებულზე გადის", ok.status, 200);

  const service = await readService(serviceId);
  check("სერვისის საშუალო 5", service.ratingAvg, 5);
  check("სერვისის რაოდენობა 1", service.ratingCount, 1);

  /* ჯავშანი სხვა სერვისზე: იგივე მყიდველი, იგივე სტატუსი, სხვა სერვისი.
     ეს ის შემთხვევაა, სადაც ზედაპირული შემოწმება გაატარებდა. */
  const otherService = await makeService(ctx.vendorId);
  const crossed = await review(ctx.customerToken, {
    targetType: "service",
    targetId: otherService,
    sourceId: done,
    rating: 5,
  });
  check("სხვა სერვისზე იმავე ჯავშნით არ გადის", crossed.status, 400);
}

async function deleteScenario(ctx) {
  console.log("\n6. ადმინის წაშლა და საშუალოს გადათვლა");

  const adminUser = await auth.createUser({
    email: `e2e-admin-${Date.now()}@example.com`,
    password: "pw-admin",
  });
  await db.collection("users").doc(adminUser.uid).set({
    uid: adminUser.uid,
    email: adminUser.email,
    displayName: `${TAG} ადმინი`,
    role: "superadmin",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  const adminToken = await idTokenFor(adminUser.uid);

  const productId = await makeProduct(ctx.vendorId);
  const first = await makeOrder(ctx.customerUid, ctx.vendorId, productId);
  const second = await makeOrder(ctx.otherUid, ctx.vendorId, productId);

  const one = await review(ctx.customerToken, {
    targetType: "product",
    targetId: productId,
    sourceId: first,
    rating: 5,
  });
  await review(ctx.otherToken, {
    targetType: "product",
    targetId: productId,
    sourceId: second,
    rating: 2,
  });

  const before = await readProduct(productId);
  check("ორ შეფასებაზე საშუალო 3.5", before.ratingAvg, 3.5);
  check("ჯამი ჩაიწერა", before.ratingSum, 7);
  check("სახელი შეფასებაზე წერია", (await db.collection("reviews").doc(one.data.id).get()).data().targetName.startsWith(TAG), true);

  const byVendor = await api("/api/admin/reviews/delete", {
    token: ctx.customerToken,
    method: "POST",
    body: { reviewId: one.data.id },
  });
  check("არაადმინი ვერ შლის", byVendor.status, 403);

  const removed = await api("/api/admin/reviews/delete", {
    token: adminToken,
    method: "POST",
    body: { reviewId: one.data.id },
  });
  check("ადმინმა წაშალა", removed.status, 200);

  const after = await readProduct(productId);
  check("რაოდენობა შემცირდა", after.ratingCount, 1);
  check("საშუალო გადაითვალა", after.ratingAvg, 2);
  check("ჯამი გადაითვალა", after.ratingSum, 2);
  check(
    "დოკუმენტი წაიშალა",
    (await db.collection("reviews").doc(one.data.id).get()).exists,
    false
  );

  /* წაშლის შემდეგ იმავე მყიდველს ხელახლა უნდა შეეძლოს დაწერა: მისი ხმა
     წაიშალა, ანუ „უკვე შეაფასეთ" აქ ტყუილი იქნებოდა. */
  const again = await review(ctx.customerToken, {
    targetType: "product",
    targetId: productId,
    sourceId: first,
    rating: 4,
  });
  check("წაშლის შემდეგ ხელახლა შეიძლება", again.status, 200);
  check("საშუალო ისევ ითვლება", (await readProduct(productId)).ratingAvg, 3);

  /* ბოლო შეფასების წაშლა ორივეს ანულებს: „0.0 ერთი ხმიდან" არ უნდა
     დარჩეს. */
  const both = await db
    .collection("reviews")
    .where("targetId", "==", productId)
    .get();
  for (const doc of both.docs) {
    await api("/api/admin/reviews/delete", {
      token: adminToken,
      method: "POST",
      body: { reviewId: doc.id },
    });
  }
  const empty = await readProduct(productId);
  check("ბოლოს რაოდენობა ნულია", empty.ratingCount, 0);
  check("ბოლოს საშუალო ნულია", empty.ratingAvg, 0);

  const missing = await api("/api/admin/reviews/delete", {
    token: adminToken,
    method: "POST",
    body: { reviewId: "არ-არსებობს" },
  });
  check("არარსებულის წაშლა 400-ია", missing.status, 400);
}

async function rulesScenario(ctx, productId) {
  console.log("\n7. წესები: ჩაწერა და წაშლა კლიენტიდან დახურულია");

  const status = await restCreate(ctx.customerToken, "reviews", {
    targetType: { stringValue: "product" },
    targetId: { stringValue: productId },
    vendorId: { stringValue: ctx.vendorId },
    sourceId: { stringValue: "yalbi" },
    authorUid: { stringValue: ctx.customerUid },
    authorName: { stringValue: `${TAG} მყიდველი` },
    rating: { integerValue: "5" },
    comment: { stringValue: "ყალბი შეფასება" },
    createdAt: { integerValue: String(Date.now()) },
  });
  check("კლიენტის ჩაწერა იბლოკება", status, 403);
}

/* ---------- გაშვება ---------- */

async function main() {
  if (process.argv[2] === "clean") {
    await sweep("გასუფთავება");
    return;
  }

  await sweep("წინა გაშვების ნარჩენები");

  const ctx = await setup();
  const { productId } = await happyPath(ctx);
  await eligibilityScenario(ctx);
  await ratingRangeScenario(ctx);
  await averageScenario(ctx);
  await serviceScenario(ctx);
  await deleteScenario(ctx);
  await rulesScenario(ctx, productId);

  console.log(`\nშედეგი: ${passed} გავიდა, ${failed} ჩავარდა`);
}

main()
  .catch((error) => {
    console.error("\nსკრიპტი ჩავარდა:", error);
    failed += 1;
  })
  .finally(async () => {
    await sweep("სატესტო მონაცემების წაშლა").catch((error) =>
      console.error("გასუფთავება ვერ დასრულდა:", error)
    );
    process.exit(failed > 0 ? 1 : 0);
  });
