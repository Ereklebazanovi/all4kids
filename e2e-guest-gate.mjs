/* სტუმრის ბარიერი: რას უშვებს ანონიმური სესია და რას არა.

   არსებობს იმიტომ, რომ „აქვს uid" და „აქვს ანგარიში" ორი სხვადასხვა კითხვაა
   და მათი აღრევა გაზომილი ხვრელი იყო: ანონიმურ სესიას ვენდორის განაცხადი
   გადიოდა 200-ით.

   მეორე ნახევარი ისევე მნიშვნელოვანია, როგორც პირველი: შეკვეთა და ჯავშანი
   სტუმარს **უნდა** შეეძლოს, თორემ სტუმრად ყიდვა მთლიანად ტყდება. ამიტომ
   სკრიპტი ორივე მხარეს ამოწმებს.

   სჭირდება build და სერვერი 3100-ზე.
   გაშვება: node --env-file=.env.local e2e-guest-gate.mjs */
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth as adminGetAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { initializeApp as initClient } from "firebase/app";
import {
  getAuth,
  signInAnonymously,
  createUserWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { randomBytes } from "node:crypto";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
let passed = 0;
let failed = 0;

function check(label, ok, detail = "") {
  if (ok) {
    console.log(`  ok   ${label}`);
    passed += 1;
  } else {
    console.log(`  FAIL ${label}`);
    if (detail) console.log(`       ${detail}`);
    failed += 1;
  }
}

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}
const adminAuth = adminGetAuth();
const adminDb = getFirestore();

const client = initClient(
  {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  },
  "guest-gate"
);
const clientAuth = getAuth(client);

const rand = randomBytes(4).toString("hex");
const uids = [];

const send = (path, token, body, method = "POST") =>
  fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

const application = {
  businessName: "[e2e] ბარიერის მაღაზია",
  phone: "555000111",
  legalType: "individual",
  legalName: "[e2e] ტესტ ტესტაძე",
  taxId: "01001000000",
  termsAccepted: true,
};

const post = {
  kind: "giveaway",
  title: "[e2e] ბარიერის განცხადება",
  description: "[e2e] სატესტო ტექსტი, საკმარისად გრძელი რომ ვალიდაცია გაიაროს.",
  city: "თბილისი",
  contactPhone: "555000222",
  ageGroups: ["3-6"],
  images: [],
};

try {
  console.log("--- სტუმარი (ანონიმური სესია) ---");
  const guest = await signInAnonymously(clientAuth);
  /* `guest.user.uid` და არა `guest.uid`: `signInAnonymously` UserCredential-ს
     აბრუნებს და არა User-ს. პირველმა ვერსიამ სწორედ აქ `undefined` ჩასვა,
     გასუფთავება ამაზე ჩაფლავდა და სატესტო მონაცემი ბაზაში დარჩა. */
  uids.push(guest.user.uid);
  const guestToken = await guest.user.getIdToken();
  check("სტუმარს ნამდვილი uid აქვს", guest.user.isAnonymous && Boolean(guest.user.uid));
  const guestDoc = await adminDb.collection("users").doc(guest.user.uid).get();
  check("სტუმარს users/{uid} არ აქვს", !guestDoc.exists);

  const vApply = await send("/api/vendor/apply", guestToken, application);
  check("ვენდორის განაცხადი ეკრძალება", vApply.status === 403, String(vApply.status));
  const vDoc = await adminDb.collection("vendors").doc(guest.user.uid).get();
  check("vendors/{uid} არ შექმნილა", !vDoc.exists);

  const cPost = await send("/api/community", guestToken, post);
  check("დაფაზე ჩაწერა ეკრძალება", cPost.status === 403, String(cPost.status));

  const contact = await fetch(`${BASE}/api/community/contact?id=nonexistent`, {
    headers: { Authorization: `Bearer ${guestToken}` },
  });
  check("საკონტაქტო ნომერი ეკრძალება", contact.status === 403, String(contact.status));

  /* მეორე მხარე: ეს სტუმარს არ უნდა აეკრძალოს, თორემ სტუმრად ყიდვა ტყდება.
     403 აქ ჩავარდნაა, დანარჩენი ნებისმიერი კოდი (400 არასრულ ტანზე, 404,
     500) ნიშნავს, რომ ბარიერი არ დამდგარა და მოთხოვნა შიგნით შევიდა. */
  const order = await send("/api/orders", guestToken, {});
  check("შეკვეთა სტუმარს არ ეკრძალება", order.status !== 403, String(order.status));
  const booking = await send("/api/bookings", guestToken, {});
  check("ჯავშანი სტუმარს არ ეკრძალება", booking.status !== 403, String(booking.status));

  await signOut(clientAuth);

  console.log("--- ნამდვილი ანგარიში ---");
  const real = await createUserWithEmailAndPassword(
    clientAuth,
    `e2e-gate-${rand}@example.com`,
    "realpass123"
  );
  uids.push(real.user.uid);
  const now = Date.now();
  await adminDb.collection("users").doc(real.user.uid).set({
    uid: real.user.uid,
    email: real.user.email,
    displayName: "[e2e] ნამდვილი",
    role: "customer",
    createdAt: now,
    updatedAt: now,
  });
  const realToken = await real.user.getIdToken(true);

  const realApply = await send("/api/vendor/apply", realToken, application);
  check("ნამდვილ ანგარიშს განაცხადი გადის", realApply.status === 200,
    `${realApply.status} ${(await realApply.text()).slice(0, 120)}`);
  const realVendor = await adminDb.collection("vendors").doc(real.user.uid).get();
  check("vendors/{uid} შეიქმნა", realVendor.exists);
} catch (error) {
  console.error("\nსკრიპტი ჩავარდა:", error?.stack ?? error);
  failed += 1;
} finally {
  await signOut(clientAuth).catch(() => {});
  /* `filter(Boolean)`: ერთი ცარიელი id მთელ გასუფთავებას აჩერებდა, ანუ
     დანარჩენი მონაცემიც ბაზაში რჩებოდა. */
  for (const uid of uids.filter(Boolean)) {
    await adminDb.collection("vendors").doc(uid).delete().catch(() => {});
    await adminDb.collection("users").doc(uid).delete().catch(() => {});
    await adminAuth.deleteUser(uid).catch(() => {});
  }
  console.log(`\nჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);
  /* `process.exit()` არა: Windows-ზე fetch-ის შემდეგ libuv-ის assertion-ით ვარდება */
  process.exitCode = failed > 0 ? 1 : 0;
}
