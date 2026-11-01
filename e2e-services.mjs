/**
 * End-to-end შემოწმება სერვისებისა და ჯავშნების ნაკადზე.
 *
 * ფული აქ არ მოძრაობს, მაგრამ ორივე ოპერაცია სხვის სახელზე წერს
 * შეტყობინებას, ანუ სერვერზეა და ნამდვილ API-ზე უნდა შემოწმდეს.
 *
 * რას ამოწმებს:
 *   1. მოდერაცია: დამტკიცება, უარი მიზეზით, ორივეზე ვენდორის შეტყობინება
 *   2. მოდერაცია მხოლოდ ადმინს: ვენდორი და მყიდველი 403-ს იღებენ
 *   3. ჯავშანი: შექმნა, ვენდორის შეტყობინება, სავალდებულო ველები
 *   4. ჯავშანი მხოლოდ გამოქვეყნებულ სერვისზე
 *   5. ჯავშანი მხოლოდ ავტორიზებულს
 *   6. სტატუსი: შეცვლა, მყიდველის შეტყობინება, უცხო ჯავშანზე უარი
 *   7. წესები: ჯავშნის ჩაწერა კლიენტიდან დახურულია
 *   8. ვენდორის შეჩერება სერვისსაც მალავს და აღდგენა აბრუნებს
 *
 * გაშვება (dev სერვერი უნდა მუშაობდეს):
 *   npm run dev
 *   node --env-file=.env.local e2e-services.mjs
 *
 * მხოლოდ ნარჩენების წასაშლელად, სერვერის გარეშე:
 *   node --env-file=.env.local e2e-services.mjs clean
 *
 * აქ ჩაწერილი მონაცემები ნამდვილ ბაზაშია, ამიტომ ყველა დოკუმენტს `[e2e]`
 * პრეფიქსი აქვს და `sweep` მათ ყოველთვის შლის: ჯერ დასაწყისში, მერე ბოლოს.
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
 * წესების შემოწმება ნამდვილი ტოკენით, REST-ით.
 *
 * Admin SDK წესებს გვერდს უვლის, ანუ მისით ჩაწერა ვერაფერს ამტკიცებს.
 * ერთადერთი გზა, დარწმუნდე რომ კლიენტს ჩაწერა აკრძალული აქვს, სწორედ
 * ესაა: ნამდვილი მომხმარებლის ტოკენით, ნამდვილ წესებზე.
 */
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

async function makeService(vendorId, { status = "approved", name } = {}) {
  const now = Date.now();
  const ref = await db.collection("services").add({
    vendorId,
    name: name ?? `${TAG} სატესტო სერვისი`,
    slug: `e2e-${now}-${Math.random().toString(36).slice(2, 8)}`,
    description: "სატესტო აღწერა",
    priceInfo: "50₾ საათი",
    images: [],
    categoryId: "e2e",
    parentCategoryId: null,
    cities: ["თბილისი"],
    ageGroups: ["3-6"],
    tags: [],
    searchTokens: [],
    status,
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

async function readService(serviceId) {
  const snap = await db.collection("services").doc(serviceId).get();
  return snap.exists ? snap.data() : null;
}

async function readBooking(bookingId) {
  const snap = await db.collection("bookingRequests").doc(bookingId).get();
  return snap.exists ? snap.data() : null;
}

async function readVendor(vendorId) {
  const snap = await db.collection("vendors").doc(vendorId).get();
  return snap.exists ? snap.data() : null;
}

/** მიმდინარე თვის გასაღები, იგივე წესით, რაც `src/lib/format.ts`-ში */
function monthKey(ms = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tbilisi",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date(ms))
    .slice(0, 7);
}

/** ბოლო შეტყობინების ტიპი მოცემულ მომხმარებელთან */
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

async function book(token, serviceId, extra = {}) {
  return api("/api/bookings", {
    token,
    method: "POST",
    body: {
      serviceId,
      customerName: `${TAG} მშობელი`,
      customerPhone: "555000000",
      note: "სატესტო კომენტარი",
      ...extra,
    },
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
    displayName: `${TAG} მშობელი`,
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
    pendingBalance: 0,
    createdAt: stamp,
    updatedAt: stamp,
  });

  /* მეორე ვენდორი: უცხო ჯავშანზე წვდომის შესამოწმებლად. ერთი ვენდორით ეს
     სცენარი საერთოდ ვერ იწერება. */
  const otherVendor = await auth.createUser({
    email: `e2e-vendor2-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  await db.collection("users").doc(otherVendor.uid).set({
    uid: otherVendor.uid,
    email: otherVendor.email,
    displayName: `${TAG} ვენდორი ორი`,
    role: "vendor",
    createdAt: stamp,
    updatedAt: stamp,
  });
  await db.collection("vendors").doc(otherVendor.uid).set({
    ownerUid: otherVendor.uid,
    businessName: `${TAG} მაღაზია ორი`,
    contacts: {},
    status: "approved",
    pendingBalance: 0,
    createdAt: stamp,
    updatedAt: stamp,
  });

  return {
    customerUid: customer.uid,
    customerToken: await idTokenFor(customer.uid),
    adminToken: await idTokenFor(admin.uid),
    vendorId: vendorUser.uid,
    vendorToken: await idTokenFor(vendorUser.uid),
    otherVendorId: otherVendor.uid,
    otherVendorToken: await idTokenFor(otherVendor.uid),
  };
}

/* ---------- გასუფთავება ----------

   იგივე წესი, რაც `e2e-orders.mjs`-ში: სია მეხსიერებაში არ ინახება, ერთადერთი
   წყარო `[e2e]` პრეფიქსია. ასე შუაში შეწყვეტილი გაშვების ნარჩენსაც შემდეგი
   გაშვება ალაგებს. */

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

/**
 * სატესტო შეტყობინებები ნამდვილი ადმინის ფოსტიდან.
 *
 * სერვისების ნაკადი ადმინს პირდაპირ არაფერს უგზავნის, მაგრამ იგივე
 * სასუფთავებელი აქაც დგას: ერთი გაშვება მეორის ნარჩენსაც ალაგებს და ეს
 * ორივე სკრიპტს ერთნაირად უნდა შეეძლოს.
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

async function sweep(title) {
  /* ჯავშნები ორი ველით იძებნება: სახელი მშობლისგან მოდის, სერვისის
     დასახელება კი სერვისიდან. ორივეს პრეფიქსი აქვს, მაგრამ ერთი მათგანი
     შეიძლება სატესტო ტექსტის გარეშე დარჩეს, თუ ტესტი შუაში შეწყდა. */
  const seen = new Set();
  const bookings = [
    ...(await taggedDocs("bookingRequests", "customerName")),
    ...(await taggedDocs("bookingRequests", "serviceName")),
  ].filter((doc) => {
    if (seen.has(doc.id)) return false;
    seen.add(doc.id);
    return true;
  });
  for (const doc of bookings) await doc.ref.delete();

  const services = await taggedDocs("services", "name");
  for (const doc of services) await doc.ref.delete();

  const vendors = await taggedDocs("vendors", "businessName");
  for (const doc of vendors) {
    await deleteSubcollection(doc.ref, "payouts");
    await doc.ref.delete();
  }

  const users = await taggedDocs("users", "displayName");
  for (const doc of users) {
    await deleteSubcollection(doc.ref, "notifications");
    /* ჯავშნის ორივე მრიცხველიც წაიშალოს, იმავე მიზეზით, რის გამოც დაფის
       სასუფთავებელი `contactViews`-ს შლის: ჩავარდნილი გაშვება ბაზაში
       დატოვებდა დოკუმენტს, რომელსაც პატრონი აღარ ჰყავს. ისინი uid-ით
       იძებნება და არა `[e2e]` ნიშნით, ანუ ტეგიანი ძებნა მათ ვერ იპოვის. */
    await db.collection("bookingLimits").doc(doc.id).delete().catch(() => {});
    await db.collection("bookingSmsQuota").doc(doc.id).delete().catch(() => {});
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

  const total =
    bookings.length +
    services.length +
    vendors.length +
    users.length +
    staleAccounts.length +
    notes;

  console.log(`\n${title}: ${total} ჩანაწერი`);
}

/* ---------- სცენარები ---------- */

async function moderationScenario(ctx) {
  console.log("\n1. მოდერაცია");

  const serviceId = await makeService(ctx.vendorId, { status: "pending" });
  const before = await unreadCount(ctx.vendorId);

  const approved = await api("/api/admin/services/moderate", {
    token: ctx.adminToken,
    method: "POST",
    body: { serviceId, action: "approve" },
  });
  check("დამტკიცება წარმატებულია", approved.status, 200);
  check("სტატუსი approved", (await readService(serviceId)).status, "approved");

  const note = await lastNotification(ctx.vendorId);
  check("ვენდორს შეტყობინება მივიდა", note?.type, "service.approved");
  check("მრიცხველი გაიზარდა", await unreadCount(ctx.vendorId), before + 1);

  const rejectedId = await makeService(ctx.vendorId, { status: "pending" });
  const noReason = await api("/api/admin/services/moderate", {
    token: ctx.adminToken,
    method: "POST",
    body: { serviceId: rejectedId, action: "reject" },
  });
  check("მიზეზის გარეშე უარი არ გადის", noReason.status, 400);

  const rejected = await api("/api/admin/services/moderate", {
    token: ctx.adminToken,
    method: "POST",
    body: { serviceId: rejectedId, action: "reject", reason: "ფოტო არ არის" },
  });
  check("უარი მიზეზით გადის", rejected.status, 200);

  const after = await readService(rejectedId);
  check("სტატუსი rejected", after.status, "rejected");
  check("მიზეზი ჩაიწერა", after.rejectionReason, "ფოტო არ არის");

  const rejectNote = await lastNotification(ctx.vendorId);
  check("უარზეც შეტყობინება", rejectNote?.type, "service.rejected");
  check("მიზეზი ტექსტშია", rejectNote.body.includes("ფოტო არ არის"), true);

  return serviceId;
}

async function moderationAccessScenario(ctx) {
  console.log("\n2. მოდერაცია მხოლოდ ადმინს");

  const serviceId = await makeService(ctx.vendorId, { status: "pending" });

  const byVendor = await api("/api/admin/services/moderate", {
    token: ctx.vendorToken,
    method: "POST",
    body: { serviceId, action: "approve" },
  });
  check("ვენდორი ვერ ამტკიცებს", byVendor.status, 403);

  const byCustomer = await api("/api/admin/services/moderate", {
    token: ctx.customerToken,
    method: "POST",
    body: { serviceId, action: "approve" },
  });
  check("მყიდველი ვერ ამტკიცებს", byCustomer.status, 403);

  const anonymous = await api("/api/admin/services/moderate", {
    method: "POST",
    body: { serviceId, action: "approve" },
  });
  check("ტოკენის გარეშე ვერ ამტკიცებს", anonymous.status, 403);

  check("სტატუსი უცვლელია", (await readService(serviceId)).status, "pending");
}

async function bookingScenario(ctx, serviceId) {
  console.log("\n3. ჯავშნის შექმნა");

  const before = await unreadCount(ctx.vendorId);
  const customerBefore = await unreadCount(ctx.customerUid);
  /* სტატისტიკა დანართის 2.4-ისთვის: ვენდორის დოკუმენტზე მრიცხველი უნდა
     გაიზარდოს, თორემ სააბონენტოს დასაბუთება ციფრს დაკარგავს. */
  const statsBefore = await readVendor(ctx.vendorId);
  const month = monthKey();

  const created = await book(ctx.customerToken, serviceId);
  check("ჯავშანი შეიქმნა", created.status, 200);

  const booking = await readBooking(created.data.id);
  check("სტატუსი new", booking.status, "new");
  check("ვენდორი სერვისიდან აიღო", booking.vendorId, ctx.vendorId);
  check("მყიდველი ტოკენიდან აიღო", booking.customerUid, ctx.customerUid);
  check("სერვისის სახელი ჩაიწერა", booking.serviceName.startsWith(TAG), true);

  const note = await lastNotification(ctx.vendorId);
  check("ვენდორს შეტყობინება მივიდა", note?.type, "booking.created");
  check("ტელეფონი ტექსტშია", note.body.includes("555000000"), true);
  check("მრიცხველი გაიზარდა", await unreadCount(ctx.vendorId), before + 1);

  /* მშობელს დასტური (დანართი 2.2). ჯავშანი გადახდა არ არის, ანუ ეს
     შეტყობინება და მასთან ერთად გასული წერილი ერთადერთი კვალია, რაც
     მოთხოვნისგან რჩება. */
  const customerNote = await lastNotification(ctx.customerUid);
  check("მშობელს დასტური მივიდა", customerNote?.type, "booking.status");
  check("დასტური კონკრეტულ ჯავშანზე მიდის", customerNote?.href, `/orders#booking-${created.data.id}`);
  check(
    "სერვისის სახელი დასტურშია",
    customerNote.body.includes(TAG),
    true
  );
  check(
    "მშობლის მრიცხველი გაიზარდა",
    await unreadCount(ctx.customerUid),
    customerBefore + 1
  );

  const statsAfter = await readVendor(ctx.vendorId);
  check(
    "ჯავშნების ჯამი გაიზარდა",
    statsAfter.bookingsTotal,
    (statsBefore.bookingsTotal ?? 0) + 1
  );
  check(
    "მიმდინარე თვის მრიცხველი გაიზარდა",
    statsAfter.bookingsByMonth?.[month],
    (statsBefore.bookingsByMonth?.[month] ?? 0) + 1
  );

  const noName = await book(ctx.customerToken, serviceId, { customerName: "  " });
  check("სახელის გარეშე არ გადის", noName.status, 400);

  const noPhone = await book(ctx.customerToken, serviceId, { customerPhone: "" });
  check("ტელეფონის გარეშე არ გადის", noPhone.status, 400);

  const anonymous = await book(undefined, serviceId);
  check("ავტორიზაციის გარეშე არ გადის", anonymous.status, 401);

  const pendingId = await makeService(ctx.vendorId, { status: "pending" });
  const onPending = await book(ctx.customerToken, pendingId);
  check("გამოუქვეყნებელ სერვისზე არ გადის", onPending.status, 400);

  const missing = await book(ctx.customerToken, "არ-არსებობს");
  check("არარსებულ სერვისზე არ გადის", missing.status, 400);

  return created.data.id;
}

async function statusScenario(ctx, bookingId) {
  console.log("\n4. სტატუსის შეცვლა");

  const before = await unreadCount(ctx.customerUid);
  const contacted = await api("/api/vendor/bookings/status", {
    token: ctx.vendorToken,
    method: "POST",
    body: { bookingId, status: "contacted" },
  });
  check("ვენდორმა სტატუსი შეცვალა", contacted.status, 200);
  check("სტატუსი contacted", (await readBooking(bookingId)).status, "contacted");

  const note = await lastNotification(ctx.customerUid);
  check("მშობელს შეტყობინება მივიდა", note?.type, "booking.status");
  check("დაკავშირების სათაური შესრულებულ მოქმედებას ამბობს", note?.title, "შემსრულებელი დაგიკავშირდათ");
  check("დაკავშირების ტექსტი მომავალ ზარს არ ჰპირდება", note?.body.includes("დაგიკავშირდებათ"), false);
  const booking = await readBooking(bookingId);
  check("მშობელს ბუნებრივი ტექსტი და ზარის არმიღების გზა აქვს", note?.body,
    `„${booking.serviceName}": შემსრულებელმა მონიშნა, რომ დაგიკავშირდათ. თუ ზარი არ მიგიღიათ, დაუკავშირდით მას სერვისის გვერდზე მითითებული ნომრით.`);
  check("დაკავშირების ბმული კონკრეტულ ჯავშანზე მიდის", note?.href, `/orders#booking-${bookingId}`);
  check("მრიცხველი გაიზარდა", await unreadCount(ctx.customerUid), before + 1);

  const byOther = await api("/api/vendor/bookings/status", {
    token: ctx.otherVendorToken,
    method: "POST",
    body: { bookingId, status: "cancelled" },
  });
  check("სხვისი ჯავშანი არ ეცვლება", byOther.status, 400);
  check("სტატუსი უცვლელია", (await readBooking(bookingId)).status, "contacted");

  const byCustomer = await api("/api/vendor/bookings/status", {
    token: ctx.customerToken,
    method: "POST",
    body: { bookingId, status: "completed" },
  });
  check("მშობელი სტატუსს ვერ ცვლის", byCustomer.status, 400);

  const bogus = await api("/api/vendor/bookings/status", {
    token: ctx.vendorToken,
    method: "POST",
    body: { bookingId, status: "მოგონილი" },
  });
  check("უცნობი სტატუსი არ გადის", bogus.status, 400);

  const done = await api("/api/vendor/bookings/status", {
    token: ctx.vendorToken,
    method: "POST",
    body: { bookingId, status: "completed" },
  });
  check("დასრულება გადის", done.status, 200);
  check("სტატუსი completed", (await readBooking(bookingId)).status, "completed");
  const completedNote = await lastNotification(ctx.customerUid);
  check("დასრულების შეტყობინება შესრულებულ მოქმედებას ამბობს", completedNote?.title, "ჯავშანი დასრულებულად აღინიშნა");
  check("დასრულების ბმული კონკრეტულ ჯავშანზე მიდის", completedNote?.href, `/orders#booking-${bookingId}`);

  /* V9: დასრულებული საბოლოოა, განმეორებული დაჭერა კი ჩუმია */
  const unreadAfterDone = await unreadCount(ctx.customerUid);
  const back = await api("/api/vendor/bookings/status", {
    token: ctx.vendorToken,
    method: "POST",
    body: { bookingId, status: "contacted" },
  });
  check("დასრულებული უკან არ ბრუნდება", back.status, 400);
  check("მიზეზი დახურვას ამბობს", back.data.error?.includes("დახურულია"), true);
  check("სტატუსი ისევ completed", (await readBooking(bookingId)).status, "completed");
  const again = await Promise.all([1, 2].map(() =>
    api("/api/vendor/bookings/status", {
      token: ctx.vendorToken,
      method: "POST",
      body: { bookingId, status: "completed" },
    })
  ));
  check("განმეორებული დაჭერა შეცდომას არ აჩენს", again.map((r) => r.status).join(","), "200,200");
  check("მშობელს მეორე შეტყობინება არ მისვლია", await unreadCount(ctx.customerUid), unreadAfterDone);
}

async function rulesScenario(ctx, serviceId) {
  console.log("\n5. წესები: ჩაწერა კლიენტიდან დახურულია");

  const status = await restCreate(ctx.customerToken, "bookingRequests", {
    serviceId: { stringValue: serviceId },
    serviceName: { stringValue: `${TAG} სერვისი` },
    vendorId: { stringValue: ctx.vendorId },
    customerUid: { stringValue: ctx.customerUid },
    customerName: { stringValue: `${TAG} მშობელი` },
    customerPhone: { stringValue: "555000000" },
    status: { stringValue: "new" },
    createdAt: { integerValue: String(Date.now()) },
    updatedAt: { integerValue: String(Date.now()) },
  });
  check("კლიენტის ჩაწერა იბლოკება", status, 403);
}

async function suspensionScenario(ctx) {
  console.log("\n6. ვენდორის შეჩერება სერვისსაც მალავს");

  const serviceId = await makeService(ctx.vendorId, { status: "approved" });

  const suspended = await api("/api/admin/vendors/status", {
    token: ctx.adminToken,
    method: "POST",
    body: { vendorId: ctx.vendorId, status: "suspended", reason: "სატესტო" },
  });
  check("შეჩერება წარმატებულია", suspended.status, 200);
  check("სერვისი დაიმალა", (await readService(serviceId)).status, "suspended");
  check(
    "დამალულების რიცხვში სერვისიც ითვლება",
    suspended.data.affected.services >= 1,
    true
  );

  /* AD2: შეჩერების დროს მოდერაციაზე მდგარი სერვისის დადასტურება მას საიტზე
     არ აგდებს, აღდგენამდე `suspended` რჩება. */
  const pendingId = await makeService(ctx.vendorId, { status: "pending" });
  const approvedWhileSuspended = await api("/api/admin/services/moderate", {
    token: ctx.adminToken,
    method: "POST",
    body: { serviceId: pendingId, action: "approve" },
  });
  check("შეჩერებულის სერვისის დადასტურება გადის", approvedWhileSuspended.status, 200);
  check("პასუხი ადმინს ეუბნება, რომ შეჩერებულია", approvedWhileSuspended.data.status, "suspended");
  check("სერვისი საიტზე არ გავიდა", (await readService(pendingId)).status, "suspended");
  const heldNote = await lastNotification(ctx.vendorId);
  check("ვენდორს აღდგენაზე ეუბნება", heldNote?.body.includes("მაღაზიის აღდგენის შემდეგ"), true);

  /* ჯავშანი მაღაზიასაც ამოწმებს და არა მხოლოდ სერვისს: სერვისი აქ ხელით
     ბრუნდება `approved`-ზე, ანუ რჩება მხოლოდ მაღაზიის შემოწმება. */
  await db.collection("services").doc(serviceId).update({ status: "approved" });
  const bookingWhileSuspended = await book(ctx.customerToken, serviceId);
  check("შეჩერებულ მაღაზიაზე ჯავშანი არ გადის", bookingWhileSuspended.status, 400);
  await db.collection("services").doc(serviceId).update({ status: "suspended" });

  const restored = await api("/api/admin/vendors/status", {
    token: ctx.adminToken,
    method: "POST",
    body: { vendorId: ctx.vendorId, status: "approved" },
  });
  check("აღდგენა წარმატებულია", restored.status, 200);
  check("სერვისი დაბრუნდა", (await readService(serviceId)).status, "approved");
  check("შეჩერებისას დადასტურებულიც გამოჩნდა", (await readService(pendingId)).status, "approved");
}

/* ---------- გაშვება ---------- */

async function main() {
  if (process.argv[2] === "clean") {
    await sweep("გასუფთავება");
    return;
  }

  await sweep("წინა გაშვების ნარჩენები");

  const ctx = await setup();
  const serviceId = await moderationScenario(ctx);
  await moderationAccessScenario(ctx);
  const bookingId = await bookingScenario(ctx, serviceId);
  await statusScenario(ctx, bookingId);
  await rulesScenario(ctx, serviceId);
  await suspensionScenario(ctx);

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
    process.exitCode = failed > 0 ? 1 : 0;
  });
