/**
 * სატესტო ანგარიშების და მათი კვალის წაშლა.
 *
 * `docs/testing-community.md`-ის ხელით ტესტი სამ `qa-` ანგარიშს იყენებს.
 * ისინი ცოცხალ ბაზაში იქმნება, ანუ გაშვებამდე უნდა წაიშალოს, და
 * განსაკუთრებით სატესტო ადმინი: მას სრული უფლებები აქვს.
 *
 * წაშლის: ანგარიშებს, მათ პროფილებს, მათ განცხადებებს დაფაზე და
 * ნომრების მრიცხველებს.
 *
 * განცხადებები API-ით იშლება და არა პირდაპირ ბაზიდან: Admin SDK დოკუმენტს
 * წაშლიდა, `refreshCommunity()` კი არ გაეშვებოდა და დაფის ქეში წაშლილ
 * განცხადებას კიდევ ხუთი წუთი აჩვენებდა. ამისთვის dev სერვერი უნდა
 * მუშაობდეს; თუ არ მუშაობს, სკრიპტი ბაზიდან შლის და ამას ხმამაღლა ამბობს.
 *
 * გაშვება:
 *   node --env-file=.env.local qa-cleanup.mjs
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const PREFIX = "qa-";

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

const list = await auth.listUsers(1000);
const testers = list.users.filter((user) => user.email?.startsWith(PREFIX));

if (testers.length === 0) {
  console.log("სატესტო ანგარიში ვერ მოიძებნა. სუფთაა.");
  process.exit(0);
}

const uids = new Set(testers.map((user) => user.uid));

/* ადმინის ტოკენი განცხადებების API-ით წასაშლელად */
let token = null;
const admin = testers.find((user) => user.email?.includes("admin"));
if (admin && API_KEY) {
  try {
    const custom = await auth.createCustomToken(admin.uid);
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: custom, returnSecureToken: true }),
      }
    );
    token = (await response.json()).idToken ?? null;
  } catch {
    token = null;
  }
}

let posts = 0;
let viaApi = 0;
const snap = await db.collection("communityPosts").get();

for (const doc of snap.docs) {
  if (!uids.has(doc.data().authorUid)) continue;

  if (token) {
    const response = await fetch(`${BASE_URL}/api/admin/community`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ id: doc.id }),
    }).catch(() => null);

    if (response?.ok) {
      posts += 1;
      viaApi += 1;
      continue;
    }
  }

  await doc.ref.delete();
  posts += 1;
}

let counters = 0;
for (const uid of uids) {
  const ref = db.collection("contactViews").doc(uid);
  if ((await ref.get()).exists) {
    await ref.delete();
    counters += 1;
  }
}

for (const user of testers) {
  await db.collection("users").doc(user.uid).delete().catch(() => {});
  await auth.deleteUser(user.uid).catch(() => {});
}

console.log(
  `წაიშალა: ${testers.length} ანგარიში, ${posts} განცხადება, ${counters} მრიცხველი`
);

if (posts > viaApi) {
  console.log(
    `\n⚠ ${posts - viaApi} განცხადება პირდაპირ ბაზიდან წაიშალა, ანუ დაფის\n` +
      "  ქეში მათ კიდევ ხუთ წუთამდე აჩვენებს. თუ ეს გაწუხებს, გაუშვი\n" +
      "  dev სერვერი და გაიმეორე, ან უბრალოდ დაელოდე."
  );
}
