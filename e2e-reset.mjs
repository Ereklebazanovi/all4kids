/* პაროლის აღდგენის სრული ნაკადი ნამდვილ Firebase-ზე.

   ნახევარი მარშრუტია და ნახევარი ბიბლიოთეკა, ამიტომ სჭირდება build და
   სერვერი 3100-ზე. მთავარი დაშვება, რომელსაც ამოწმებს: Firebase-ის
   ბმულიდან ამოღებული `oobCode` მუშაობს ჩვენსავე გვერდზე.

   გაშვება: node --env-file=.env.local e2e-reset.mjs */
import { createHash, randomBytes } from "node:crypto";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth as adminGetAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { initializeApp as initClient } from "firebase/app";
import {
  getAuth,
  verifyPasswordResetCode,
  confirmPasswordReset,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";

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
  "reset-e2e"
);
const clientAuth = getAuth(client);

const rand = randomBytes(4).toString("hex");
const EMAIL = `e2e-reset-${rand}@example.com`;
const OLD = "oldpass123";
const NEW = "newpass456";

const sha = (v) => createHash("sha256").update(v.trim().toLowerCase()).digest("hex");
const oob = (l) => new URL(l).searchParams.get("oobCode");

const users = [];
const docs = new Set();

/* წყაროს ჭერი მოთხოვნებს ითვლის, ანუ ყოველ გაშვებას თავისი IP სჭირდება,
   თორემ მეორე გაშვება პირველის მრიცხველს დახვდება. */
const IP = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" }).format(new Date());
docs.add(`ip:${day}:${sha(IP)}`);

const post = (email) =>
  fetch(`${BASE}/api/auth/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": IP },
    body: JSON.stringify({ email }),
  });

const sentCount = async () => {
  const snap = await adminDb.collection("passwordResets").doc(`sent:${day}`).get();
  return snap.exists ? (snap.data()?.count ?? 0) : 0;
};

try {
  console.log("--- 1. oobCode ჩვენსავე გვერდზე ---");
  const created = await adminAuth.createUser({ email: EMAIL, password: OLD });
  users.push(created.uid);

  const link = await adminAuth.generatePasswordResetLink(EMAIL);
  check("generatePasswordResetLink აბრუნებს oobCode-ს", Boolean(oob(link)));
  check(
    "Firebase-ის ბმული უცხო დომენზეა (სწორედ ამიტომ ვცვლით)",
    new URL(link).hostname.endsWith("firebaseapp.com"),
    new URL(link).hostname
  );

  const owner = await verifyPasswordResetCode(clientAuth, oob(link));
  check("verifyPasswordResetCode აბრუნებს სწორ ელფოსტას", owner === EMAIL, owner);

  const before = (await adminAuth.getUser(created.uid)).tokensValidAfterTime;
  await confirmPasswordReset(clientAuth, oob(link), NEW);

  const cred = await signInWithEmailAndPassword(clientAuth, EMAIL, NEW);
  check("ახალი პაროლით შესვლა მუშაობს", cred.user.uid === created.uid);
  await signOut(clientAuth);

  /* პაროლის შეცვლამ სხვა მოწყობილობის სესიებიც უნდა გააუქმოს, თორემ
     მოპარული ანგარიშის დაბრუნება ნახევრად დაბრუნებაა. */
  const after = (await adminAuth.getUser(created.uid)).tokensValidAfterTime;
  check(
    "პაროლის შეცვლა სხვა სესიებს აუქმებს",
    new Date(after) > new Date(before),
    `${before} -> ${after}`
  );

  let reused = "";
  try {
    await verifyPasswordResetCode(clientAuth, oob(link));
  } catch (e) {
    reused = e.code ?? String(e);
  }
  check("გამოყენებული კოდი მეორედ არ ვარგა", reused === "auth/invalid-action-code", reused);

  let old = "";
  try {
    await signInWithEmailAndPassword(clientAuth, EMAIL, OLD);
  } catch (e) {
    old = e.code ?? String(e);
  }
  check(
    "ძველი პაროლი აღარ მუშაობს",
    old === "auth/invalid-credential" || old === "auth/wrong-password",
    old
  );
  await signOut(clientAuth).catch(() => {});

  console.log("--- 2. ახალი ბმული ძველს აუქმებს ---");
  /* ფორმა გაგზავნის შემდეგ სწორედ ამიტომ ქრება: ორჯერ დაჭერა ნიშნავს, რომ
     ფოსტაში პირველად ნანახი ბმული უკვე მკვდარია. */
  const l1 = await adminAuth.generatePasswordResetLink(EMAIL);
  const l2 = await adminAuth.generatePasswordResetLink(EMAIL);
  let firstCode = "მუშაობს";
  try {
    await verifyPasswordResetCode(clientAuth, oob(l1));
  } catch (e) {
    firstCode = e.code;
  }
  check("მეორე ბმულის გაცემა პირველს კლავს", firstCode === "auth/invalid-action-code", firstCode);
  let secondOk = true;
  try {
    await verifyPasswordResetCode(clientAuth, oob(l2));
  } catch {
    secondOk = false;
  }
  check("ბოლო ბმული ცოცხალია", secondOk);

  console.log("--- 3. Google-ით შექმნილი ანგარიში ---");
  /* გაზომილია: `confirmPasswordReset` ასეთ ანგარიშს google.com-ს ჰპარავს.
     სწორედ ამიტომ არ ეგზავნება მას აღდგენის ბმული. */
  const gEmail = `e2e-google-${rand}@example.com`;
  const g = await adminAuth.createUser({ email: gEmail, displayName: "G" });
  users.push(g.uid);
  await adminAuth.updateUser(g.uid, {
    providerToLink: { providerId: "google.com", uid: `e2e-gid-${rand}` },
  });
  docs.add(`addr:${sha(gEmail)}`);

  const gLink = await adminAuth.generatePasswordResetLink(gEmail);
  await confirmPasswordReset(clientAuth, oob(gLink), "whatever123");
  const gAfter = await adminAuth.getUser(g.uid);
  check(
    "დადასტურებულია: აღდგენა Google-ს ჰპარავს (ამიტომ არ ვუგზავნით)",
    !gAfter.providerData.some((p) => p.providerId === "google.com"),
    gAfter.providerData.map((p) => p.providerId).join(",")
  );

  console.log("--- 4. მარშრუტი: ფორმატი და ანგარიშების დაფარვა ---");
  const bad = await post("not-an-email");
  check("არასწორი ფორმატი აბრუნებს 400-ს", bad.status === 400, String(bad.status));

  const ghost = `nobody-${rand}@all4kids-e2e.ge`;
  docs.add(`addr:${sha(ghost)}`);
  const unknown = await post(ghost);
  check(
    "არარსებული ანგარიში აბრუნებს 200-ს და არა 404-ს",
    unknown.status === 200,
    String(unknown.status)
  );

  console.log("--- 5. ჭერები ---");
  for (let i = 0; i < 5; i += 1) await post(ghost);
  const addrSnap = await adminDb.collection("passwordResets").doc(`addr:${sha(ghost)}`).get();
  check(
    "ყუთის ჭერი ხუთზე ჩერდება",
    (addrSnap.data()?.count ?? 0) === 5,
    `count=${addrSnap.data()?.count}`
  );

  const sixth = await post(ghost);
  check(
    "ჭერზე მისული მოთხოვნა ისევ 200-ია (ჭერი მისამართს არ ამხელს)",
    sixth.status === 200,
    String(sixth.status)
  );

  /* ყველაზე მნიშვნელოვანი მტკიცება ამ ბლოკში: არარსებულ მისამართზე
     გაშვებული მოთხოვნა გაგზავნის დღიურ ბიუჯეტს **არ** უნდა ხარჯავდეს.
     პირველი ვერსია ხარჯავდა, ანუ ორასი გამოგონილი მისამართი აღდგენას
     ნამდვილ ადამიანსაც გამოთიშავდა, თანაც არცერთი წერილის გაგზავნის
     გარეშე. */
  const sentBefore = await sentCount();
  const ghost2 = `nobody2-${rand}@all4kids-e2e.ge`;
  docs.add(`addr:${sha(ghost2)}`);
  await post(ghost2);
  const sentAfter = await sentCount();
  check(
    "არარსებული მისამართი გაგზავნის ბიუჯეტს არ ხარჯავს",
    sentAfter === sentBefore,
    `${sentBefore} -> ${sentAfter}`
  );

  const ipSnap = await adminDb.collection("passwordResets").doc(`ip:${day}:${sha(IP)}`).get();
  check(
    "წყაროს მრიცხველი ყველა მოთხოვნას ითვლის",
    (ipSnap.data()?.count ?? 0) >= 8,
    `count=${ipSnap.data()?.count}`
  );
} catch (error) {
  console.error("\nსკრიპტი ჩავარდა:", error?.stack ?? error);
  failed += 1;
} finally {
  await signOut(clientAuth).catch(() => {});
  for (const uid of users) await adminAuth.deleteUser(uid).catch(() => {});
  for (const id of docs) {
    await adminDb.collection("passwordResets").doc(id).delete().catch(() => {});
  }
  console.log(`\nჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);
  /* `process.exit()` არა: Windows-ზე fetch-ის შემდეგ libuv-ის assertion-ით ვარდება */
  process.exitCode = failed > 0 ? 1 : 0;
}
