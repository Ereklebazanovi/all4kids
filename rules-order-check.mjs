/**
 * დროებითი შემმოწმებელი: ვის რა შეუძლია წაიკითხოს შეკვეთაში.
 *
 * წესები სერვერზე მოწმდება, ანუ ერთადერთი პატიოსანი გზა რეალური ტოკენით
 * მოთხოვნის გაგზავნაა. Admin SDK აქ არ გამოდგება: ის წესებს გვერდს უვლის.
 * ამიტომ იქმნება ნამდვილი მომხმარებლები, გამოითხოვება ნამდვილი ტოკენები და
 * მოთხოვნა Firestore-ის REST-ზე მიდის, ზუსტად ისე, როგორც ბრაუზერიდან.
 *
 * რას ვამოწმებ:
 *
 *   ვენდორი  → მშობელი შეკვეთა   უნდა აიკრძალოს (იქ ელფოსტა, სრული თანხა
 *                                 და სხვა გამყიდველების ვინაობაა)
 *   ვენდორი  → თავისი ქვე-შეკვეთა უნდა გაიაროს (მიტანა უნდა შეძლოს)
 *   ვენდორი  → სხვისი ქვე-შეკვეთა უნდა აიკრძალოს
 *   მყიდველი → თავისი შეკვეთა     უნდა გაიაროს
 *
 * სატესტო მონაცემებს ბოლოს თავად შლის.
 *
 *   node --env-file=.env.local rules-order-check.mjs
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const PROJECT_ID = process.env.FIREBASE_ADMIN_PROJECT_ID;
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;

if (getApps().length === 0) {
  initializeApp({
    credential: cert({
      projectId: PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}

const auth = getAuth();
const db = getFirestore();
const TAG = "rules-check";

let passed = 0;
let failed = 0;

function check(label, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  კარგია: ${label}`);
  } else {
    failed += 1;
    console.error(`  ჩავარდა: ${label} ${detail}`);
  }
}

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

/** წაკითხვა ზუსტად ისე, როგორც ბრაუზერიდან: ტოკენით და წესების ქვეშ */
async function readAs(token, path) {
  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return response.status;
}

const created = { users: [], vendors: [], orders: [] };

try {
  const stamp = Date.now();

  // --- მონაწილეები ---
  const customer = await auth.createUser({
    email: `${TAG}-customer-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  created.users.push(customer.uid);
  await db.collection("users").doc(customer.uid).set({
    uid: customer.uid,
    role: "customer",
    displayName: `${TAG} მყიდველი`,
    createdAt: stamp,
  });

  const vendorUser = await auth.createUser({
    email: `${TAG}-vendor-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  created.users.push(vendorUser.uid);
  await db.collection("users").doc(vendorUser.uid).set({
    uid: vendorUser.uid,
    role: "vendor",
    displayName: `${TAG} ვენდორი`,
    createdAt: stamp,
  });
  await db.collection("vendors").doc(vendorUser.uid).set({
    businessName: `${TAG} მაღაზია`,
    status: "approved",
    pendingBalance: 0,
    createdAt: stamp,
  });
  created.vendors.push(vendorUser.uid);

  const otherVendor = await auth.createUser({
    email: `${TAG}-other-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  created.users.push(otherVendor.uid);
  await db.collection("users").doc(otherVendor.uid).set({
    uid: otherVendor.uid,
    role: "vendor",
    displayName: `${TAG} სხვა ვენდორი`,
    createdAt: stamp,
  });
  await db.collection("vendors").doc(otherVendor.uid).set({
    businessName: `${TAG} სხვა მაღაზია`,
    status: "approved",
    pendingBalance: 0,
    createdAt: stamp,
  });
  created.vendors.push(otherVendor.uid);

  // --- შეკვეთა ორი ვენდორით ---
  const orderRef = db.collection("orders").doc();
  created.orders.push(orderRef.id);
  await orderRef.set({
    id: orderRef.id,
    customerUid: customer.uid,
    customerName: "სატესტო მყიდველი",
    customerPhone: "555000000",
    customerEmail: `${TAG}-customer-${stamp}@example.com`,
    city: "თბილისი",
    deliveryAddress: "სატესტო ქუჩა 1",
    totalAmount: 100,
    paymentStatus: "paid",
    vendorIds: [vendorUser.uid, otherVendor.uid],
    createdAt: stamp,
    updatedAt: stamp,
  });

  for (const vendorId of [vendorUser.uid, otherVendor.uid]) {
    await orderRef.collection("subOrders").doc(vendorId).set({
      id: vendorId,
      orderId: orderRef.id,
      vendorId,
      items: [],
      itemsTotal: 50,
      deliveryFee: 0,
      commissionPercent: 10,
      commissionAmount: 5,
      vendorEarnings: 45,
      status: "new",
      paidOutAt: null,
      customerName: "სატესტო მყიდველი",
      customerPhone: "555000000",
      city: "თბილისი",
      deliveryAddress: "სატესტო ქუჩა 1",
      paymentStatus: "paid",
      createdAt: stamp,
      updatedAt: stamp,
    });
  }

  const vendorToken = await idTokenFor(vendorUser.uid);
  const customerToken = await idTokenFor(customer.uid);

  console.log("--- ვენდორი ---");

  const parentStatus = await readAs(vendorToken, `orders/${orderRef.id}`);
  check(
    `მშობელი შეკვეთა დაკეტილია (მივიღე ${parentStatus})`,
    parentStatus === 403,
    `მოველოდი 403-ს`
  );

  const ownSub = await readAs(
    vendorToken,
    `orders/${orderRef.id}/subOrders/${vendorUser.uid}`
  );
  check(
    `თავისი ქვე-შეკვეთა იკითხება (მივიღე ${ownSub})`,
    ownSub === 200,
    `მოველოდი 200-ს`
  );

  const foreignSub = await readAs(
    vendorToken,
    `orders/${orderRef.id}/subOrders/${otherVendor.uid}`
  );
  check(
    `სხვისი ქვე-შეკვეთა დაკეტილია (მივიღე ${foreignSub})`,
    foreignSub === 403,
    `მოველოდი 403-ს`
  );

  /* ყველაზე მნიშვნელოვანი შემოწმება.
     collection group მოთხოვნა წესებს ცალკე ეჯახება: Firestore მას მაშინ
     უშვებს, თუ თავად მოთხოვნიდან დასტურდება, რომ შედეგი მთხოვნელს ეკუთვნის.
     ეს ისეთი რამაა, რაც მხოლოდ ცოცხალზე ჩანს, ამიტომ კლიენტის SDK-ით,
     ვენდორის ნამდვილი სესიით. */
  console.log("--- ვენდორის სია, ახალი მოთხოვნა ---");

  const { initializeApp: initClient } = await import("firebase/app");
  const { getAuth: getClientAuth, signInWithCustomToken } = await import(
    "firebase/auth"
  );
  const {
    collectionGroup,
    getDocs,
    getFirestore: getClientDb,
    limit,
    orderBy,
    query,
    where,
  } = await import("firebase/firestore");

  const clientApp = initClient({
    apiKey: API_KEY,
    projectId: PROJECT_ID,
    authDomain: `${PROJECT_ID}.firebaseapp.com`,
  });
  const clientDb = getClientDb(clientApp);
  await signInWithCustomToken(
    getClientAuth(clientApp),
    await auth.createCustomToken(vendorUser.uid)
  );

  try {
    const snap = await getDocs(
      query(
        collectionGroup(clientDb, "subOrders"),
        where("vendorId", "==", vendorUser.uid),
        where("paymentStatus", "==", "paid"),
        orderBy("createdAt", "desc"),
        limit(200)
      )
    );
    check(`ვენდორი თავის სიას იღებს (${snap.size})`, snap.size === 1);
    const row = snap.docs[0]?.data();
    check("მიტანის მონაცემები ადგილზეა", Boolean(row?.customerPhone && row?.city));
    check("სხვისი ქვე-შეკვეთა სიაში არ ჩანს", snap.size === 1);
  } catch (error) {
    check(`ვენდორის სია: ${String(error.message).slice(0, 100)}`, false);
  }

  /* იგივე მოთხოვნა vendorId-ის ფილტრის გარეშე უნდა აიკრძალოს, თორემ ვენდორი
     ყველა მაღაზიის შეკვეთას წაიკითხავდა. */
  try {
    await getDocs(
      query(
        collectionGroup(clientDb, "subOrders"),
        where("paymentStatus", "==", "paid"),
        limit(5)
      )
    );
    check("ფილტრის გარეშე მოთხოვნა აიკრძალა", false, "გაიარა, არ უნდა გაევლო");
  } catch {
    check("ფილტრის გარეშე მოთხოვნა აიკრძალა", true);
  }

  /* ადმინის პანელი შეკვეთას კლიენტის SDK-ით კითხულობს, ანუ მასაც წესები
     ეხება. ორივე მოთხოვნა აქ პირველად ჩნდება: ქვე-შეკვეთების ჩამონათვალი
     (გახსნილი მწკრივი) და ძებნა ნომრით (კომპოზიციური ინდექსი). */
  console.log("--- ადმინის პანელი ---");

  const adminUser = await auth.createUser({
    email: `${TAG}-admin-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  created.users.push(adminUser.uid);
  await db.collection("users").doc(adminUser.uid).set({
    uid: adminUser.uid,
    role: "superadmin",
    displayName: `${TAG} ადმინი`,
    createdAt: stamp,
  });

  const { collection: clientCollection, doc: clientDoc, getDoc: clientGetDoc } =
    await import("firebase/firestore");

  await signInWithCustomToken(
    getClientAuth(clientApp),
    await auth.createCustomToken(adminUser.uid)
  );

  try {
    const subs = await getDocs(
      clientCollection(clientDb, "orders", orderRef.id, "subOrders")
    );
    check(`ადმინი ქვე-შეკვეთებს კითხულობს (${subs.size})`, subs.size === 2);
  } catch (error) {
    check(`ადმინი ქვე-შეკვეთებს კითხულობს: ${String(error.message).slice(0, 90)}`, false);
  }

  try {
    const vendor = await clientGetDoc(
      clientDoc(clientDb, "vendors", vendorUser.uid)
    );
    check("ადმინი ვენდორის სახელს კითხულობს", vendor.exists());
  } catch (error) {
    check(`ვენდორის სახელი: ${String(error.message).slice(0, 90)}`, false);
  }

  try {
    const byPhone = await getDocs(
      query(
        clientCollection(clientDb, "orders"),
        where("customerPhone", "==", "555000000"),
        orderBy("createdAt", "desc"),
        limit(20)
      )
    );
    check(`ძებნა ნომრით მუშაობს (${byPhone.size})`, byPhone.size >= 1);
  } catch (error) {
    check(`ძებნა ნომრით: ${String(error.message).slice(0, 90)}`, false);
  }

  /* ყოველდღიური სია ჩავარდნილებს ფილტრავს ბაზის მხარეს. სატესტო შეკვეთა
     `paid`-ია, ანუ უნდა ჩანდეს. */
  try {
    const live = await getDocs(
      query(
        clientCollection(clientDb, "orders"),
        where("paymentStatus", "in", ["paid", "pending", "refunded"]),
        orderBy("createdAt", "desc"),
        limit(50)
      )
    );
    check(
      "სია ჩავარდნილების ფილტრით მუშაობს",
      live.docs.some((d) => d.id === orderRef.id)
    );
  } catch (error) {
    check(`სია ფილტრით: ${String(error.message).slice(0, 90)}`, false);
  }

  /* შეტყობინებები: მფლობელი კითხულობს და წაკითხულად ნიშნავს, სხვისას ვერც
     ხედავს და ვერც ქმნის. ბოლო ორი მნიშვნელოვანია: შექმნის უფლება იმას
     ნიშნავდა, რომ ნებისმიერს ჩვენი სახელით ნებისმიერი ტექსტის გაგზავნა
     შეეძლებოდა. */
  console.log("--- შეტყობინებები ---");

  const noteRef = db
    .collection("users")
    .doc(customer.uid)
    .collection("notifications")
    .doc();
  await noteRef.set({
    id: noteRef.id,
    type: "order.status",
    title: `${TAG} სატესტო`,
    body: "სატესტო შეტყობინება",
    read: false,
    createdAt: stamp,
  });

  await signInWithCustomToken(
    getClientAuth(clientApp),
    await auth.createCustomToken(customer.uid)
  );

  try {
    const mine = await getDocs(
      clientCollection(clientDb, "users", customer.uid, "notifications")
    );
    check(`თავისი შეტყობინებები იკითხება (${mine.size})`, mine.size === 1);
  } catch (error) {
    check(`თავისი შეტყობინებები: ${String(error.message).slice(0, 90)}`, false);
  }

  const { updateDoc: clientUpdate, setDoc: clientSet } = await import(
    "firebase/firestore"
  );

  try {
    await clientUpdate(
      clientDoc(clientDb, "users", customer.uid, "notifications", noteRef.id),
      { read: true }
    );
    check("წაკითხულად მონიშვნა გადის", true);
  } catch (error) {
    check(`წაკითხულად მონიშვნა: ${String(error.message).slice(0, 90)}`, false);
  }

  try {
    await clientSet(
      clientDoc(clientDb, "users", customer.uid, "notifications", "forged"),
      { title: "ყალბი", body: "ყალბი", read: false, createdAt: stamp }
    );
    check("შეტყობინების შექმნა აიკრძალა", false, "გაიარა, არ უნდა გაევლო");
  } catch {
    check("შეტყობინების შექმნა აიკრძალა", true);
  }

  try {
    await getDocs(
      clientCollection(clientDb, "users", vendorUser.uid, "notifications")
    );
    check("სხვისი შეტყობინებები დაიკეტა", false, "გაიარა, არ უნდა გაევლო");
  } catch {
    check("სხვისი შეტყობინებები დაიკეტა", true);
  }

  console.log("--- მყიდველი ---");

  const customerParent = await readAs(customerToken, `orders/${orderRef.id}`);
  check(
    `თავისი შეკვეთა იკითხება (მივიღე ${customerParent})`,
    customerParent === 200,
    `მოველოდი 200-ს`
  );

  const customerSub = await readAs(
    customerToken,
    `orders/${orderRef.id}/subOrders/${vendorUser.uid}`
  );
  check(
    `თავისი შეკვეთის ნაწილები იკითხება (მივიღე ${customerSub})`,
    customerSub === 200,
    `მოველოდი 200-ს`
  );
} finally {
  for (const orderId of created.orders) {
    const ref = db.collection("orders").doc(orderId);
    const subs = await ref.collection("subOrders").get();
    for (const sub of subs.docs) await sub.ref.delete();
    await ref.delete();
  }
  for (const vendorId of created.vendors) {
    await db.collection("vendors").doc(vendorId).delete();
  }
  for (const uid of created.users) {
    // ქვეკოლექცია მშობელთან ერთად არ იშლება
    const notes = await db
      .collection("users")
      .doc(uid)
      .collection("notifications")
      .get();
    for (const note of notes.docs) await note.ref.delete();
    await db.collection("users").doc(uid).delete();
    await auth.deleteUser(uid).catch(() => {});
  }
  console.log("\nსატესტო მონაცემები წაიშალა.");
}

console.log(`ჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);
process.exit(failed === 0 ? 0 : 1);
