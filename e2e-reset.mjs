/* პაროლის აღდგენის სრული ნაკადი ნამდვილ Firebase-ზე, წერილის გარეშე.
   ამოწმებს მთავარ დაშვებას: Firebase-ის oobCode მუშაობს ჩვენსავე გვერდზე. */
import { createHash, randomBytes } from "node:crypto";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth as adminGetAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { initializeApp as initClient } from "firebase/app";
import {
  getAuth, verifyPasswordResetCode, confirmPasswordReset,
  signInWithEmailAndPassword, signOut,
} from "firebase/auth";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
let passed = 0, failed = 0;
const check = (label, ok, detail = "") => {
  if (ok) { console.log(`  ok   ${label}`); passed++; }
  else { console.log(`  FAIL ${label}`); if (detail) console.log(`       ${detail}`); failed++; }
};

if (!getApps().length) {
  initializeApp({ credential: cert({
    projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
    clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\n/g, "\n"),
  })});
}
const adminAuth = adminGetAuth();
const adminDb = getFirestore();

const client = initClient({
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
}, "reset-e2e");
const clientAuth = getAuth(client);

const rand = randomBytes(4).toString("hex");
const EMAIL = `e2e-reset-${rand}@example.com`;
const OLD = "oldpass123";
const NEW = "newpass456";
const addrKey = (e) => `addr:${createHash("sha256").update(e.trim().toLowerCase()).digest("hex")}`;

let uid = null;
const touched = new Set();

try {
  console.log("--- 1. oobCode ჩვენსავე გვერდზე ---");
  const created = await adminAuth.createUser({ email: EMAIL, password: OLD });
  uid = created.uid;

  const link = await adminAuth.generatePasswordResetLink(EMAIL);
  const oob = new URL(link).searchParams.get("oobCode");
  check("generatePasswordResetLink აბრუნებს oobCode-ს", Boolean(oob));
  check("ბმული Firebase-ის დომენზეა (სწორედ ამიტომ ვცვლით)",
    new URL(link).hostname.endsWith("firebaseapp.com"), new URL(link).hostname);

  const owner = await verifyPasswordResetCode(clientAuth, oob);
  check("verifyPasswordResetCode აბრუნებს სწორ ელფოსტას", owner === EMAIL, owner);

  await confirmPasswordReset(clientAuth, oob, NEW);
  check("confirmPasswordReset გავიდა", true);

  const cred = await signInWithEmailAndPassword(clientAuth, EMAIL, NEW);
  check("ახალი პაროლით შესვლა მუშაობს", cred.user.uid === uid);
  await signOut(clientAuth);

  let reused = "";
  try { await verifyPasswordResetCode(clientAuth, oob); }
  catch (e) { reused = e.code ?? String(e); }
  check("გამოყენებული კოდი მეორედ არ ვარგა", reused === "auth/invalid-action-code", reused);

  let old = "";
  try { await signInWithEmailAndPassword(clientAuth, EMAIL, OLD); }
  catch (e) { old = e.code ?? String(e); }
  check("ძველი პაროლი აღარ მუშაობს", old === "auth/invalid-credential" || old === "auth/wrong-password", old);
  await signOut(clientAuth).catch(() => {});

  console.log("--- 2. მარშრუტი: ფორმატი და ანგარიშების დაფარვა ---");
  const post = (email) => fetch(`${BASE}/api/auth/reset`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });

  const bad = await post("არაფერი");
  check("არასწორი ფორმატი აბრუნებს 400-ს", bad.status === 400, String(bad.status));

  const ghost = `nobody-${rand}@all4kids-e2e.ge`;
  touched.add(addrKey(ghost));
  const unknown = await post(ghost);
  check("არარსებული ანგარიში აბრუნებს 200-ს და არა 404-ს", unknown.status === 200, String(unknown.status));

  console.log("--- 3. მისამართობრივი ჭერი ---");
  for (let i = 0; i < 5; i++) await post(ghost);
  const snap = await adminDb.collection("passwordResets").doc(addrKey(ghost)).get();
  const count = snap.data()?.count ?? 0;
  check("ექვსი მოთხოვნის შემდეგ მრიცხველი ხუთზე ჩერდება", count === 5, `count=${count}`);

  const sixth = await post(ghost);
  check("ჭერზე მისული მოთხოვნა ისევ 200-ია (ჭერი არ ამხელს მისამართს)",
    sixth.status === 200, String(sixth.status));
} catch (error) {
  console.error("\nსკრიპტი ჩავარდა:", error?.message ?? error);
  failed++;
} finally {
  if (uid) await adminAuth.deleteUser(uid).catch(() => {});
  for (const id of touched) await adminDb.collection("passwordResets").doc(id).delete().catch(() => {});
  console.log(`\nჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);
  /* `process.exit()` არა: Windows-ზე fetch-ის შემდეგ libuv-ის assertion-ით ვარდება */
  process.exitCode = failed > 0 ? 1 : 0;
}
