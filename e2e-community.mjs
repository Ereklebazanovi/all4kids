/**
 * End-to-end შემოწმება Community დაფაზე (დანართი 2.2).
 *
 * დაფას ორი თვისება აქვს, რომელიც სხვა მოდულს არ და ორივე მხოლოდ ნამდვილ
 * გზაზე მოწმდება. პირველი: ეს ერთადერთი კოლექციაა, სადაც შინაარსს **უცხო
 * ადამიანი** წერს დამტკიცების გარეშე, ანუ ლიმიტი და მოდერაცია ბარიერია და
 * არა თავაზიანობა. მეორე: `contactPhone` ისეთი ველია, რომელიც ბაზაში ზის,
 * მაგრამ პასუხში არასდროს უნდა მოხვდეს, ხოლო `firestore.rules` წაკითხვას
 * ველებად ვერ ჰყოფს. ერთადერთი მტკიცებულება, რომ ნომერი დაცულია, ნამდვილი
 * ტოკენით გაგზავნილი ნამდვილი მოთხოვნაა.
 *
 * რას ამოწმებს:
 *   1. განცხადების დადება: სერვერი წერს `status`-ს, `expiresAt`-ს, `searchTokens`-ს
 *   2. სხეული ვერ კარნახობს `authorUid`-ს, `isHidden`-ს და `status`-ს
 *   3. ლიმიტი: მეოთხე აქტიური განცხადება არ გადის
 *   4. ნომერი: სიაშიც და გვერდზეც არ ჩანს, ცალკე მოთხოვნით კი ჩანს
 *   5. ნომერი სტუმარს არ ეძლევა, ტოკენის გარეშე მოთხოვნაც ვარდება
 *   6. სასიცოცხლო ციკლი: „გატანილია", დაბრუნება, ვადის გაგრძელება
 *   7. მოდერაცია: ადმინი მალავს, **ავტორი ვერ აბრუნებს**
 *   8. სხვისი განცხადება არც იცვლება და არც იშლება
 *   9. ვადა: ვადაგასული სიიდან ვარდება, გვერდი 404-ს აბრუნებს
 *  10. ძებნა: ბრუნება და სინონიმი დაფაზეც მუშაობს
 *  11. „ვეძებ": ფოტო და „სანაცვლოდ" იჭრება, „ყველა"-ში ჩანს, მრიცხველში არა
 *  12. წესები: კლიენტიდან არც ჩაწერა გადის და არც წაკითხვა
 *
 * გაშვება (dev სერვერი უნდა მუშაობდეს):
 *   npm run dev
 *   node --env-file=.env.local e2e-community.mjs
 *
 * მხოლოდ ნარჩენების წასაშლელად:
 *   node --env-file=.env.local e2e-community.mjs clean
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const PROJECT_ID = process.env.FIREBASE_ADMIN_PROJECT_ID;
const TAG = "[e2e]";

/** იგივე რიცხვი, რაც `DAILY_CONTACT_VIEWS`-ია `community-input.ts`-ში */
const DAILY_LIMIT = 20;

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

function checkTrue(label, actual) {
  check(label, actual === true, true);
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

async function page(path) {
  const response = await fetch(`${BASE_URL}${path}`);
  return { status: response.status, html: await response.text() };
}

/**
 * ჩაწერა და წაკითხვა ნამდვილი ტოკენით, REST-ით.
 *
 * Admin SDK წესებს გვერდს უვლის, ანუ მისით შემოწმება ვერაფერს ამტკიცებს.
 * ერთადერთი გზა, დარწმუნდე რომ ბრაუზერიდან ეს დახურულია, სწორედ ესაა.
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

async function restGet(idToken, path) {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  return response.status;
}

async function readPost(id) {
  const snap = await db.collection("communityPosts").doc(id).get();
  return snap.exists ? snap.data() : null;
}

/** ფორმის ტანი. ერთი ადგილი, რომ სცენარები მხოლოდ განსხვავებას წერდნენ */
function postBody(extra = {}) {
  return {
    kind: "giveaway",
    title: `${TAG} სასეირნო ეტლი`,
    description:
      "ორი წელი გამოვიყენეთ, მუშა მდგომარეობაშია. ბორბლები გამართულია, ქსოვილი გარეცხილი.",
    images: [],
    city: "თბილისი",
    ageGroups: ["0-1", "1-3"],
    parentCategoryId: null,
    contactPhone: "555112233",
    ...extra,
  };
}

/* ---------- 1. მომზადება ---------- */

async function setup() {
  const stamp = Date.now();

  const author = await auth.createUser({
    email: `e2e-community-author-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  await db.collection("users").doc(author.uid).set({
    uid: author.uid,
    email: author.email,
    displayName: `${TAG} ნინო`,
    role: "customer",
    createdAt: stamp,
    updatedAt: stamp,
  });

  /* მეორე მშობელი: „სხვისი განცხადება" ნამდვილი მეორე ანგარიშით უნდა
     შემოწმდეს და არა ტოკენის არქონით. */
  const other = await auth.createUser({
    email: `e2e-community-other-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  await db.collection("users").doc(other.uid).set({
    uid: other.uid,
    email: other.email,
    displayName: `${TAG} გიორგი`,
    role: "customer",
    createdAt: stamp,
    updatedAt: stamp,
  });

  const admin = await auth.createUser({
    email: `e2e-community-admin-${stamp}@example.com`,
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

  /* სტუმარი: ანგარიშის გარეშე ნაყიდის ანალოგი. ტოკენი ნამდვილია, `users`
     დოკუმენტი კი არ არსებობს, და ნომერი სწორედ ამაზე უნდა ჩავარდეს. */
  const guest = await auth.createUser({
    email: `e2e-community-guest-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });

  sweepToken = await idTokenFor(admin.uid);

  return {
    authorUid: author.uid,
    otherUid: other.uid,
    authorToken: await idTokenFor(author.uid),
    otherToken: await idTokenFor(other.uid),
    adminToken: sweepToken,
    guestToken: await idTokenFor(guest.uid),
  };
}

/* ---------- 2. დადება და სერვერის ველები ---------- */

async function createScenario(ctx) {
  console.log("\nგანცხადების დადება");

  const { status, data } = await api("/api/community", {
    token: ctx.authorToken,
    method: "POST",
    body: postBody(),
  });

  check("დადება გადის", status, 200);
  checkTrue("id ბრუნდება", typeof data.id === "string" && data.id.length > 0);

  const post = await readPost(data.id);
  check("ავტორი ტოკენიდან იწერება", post.authorUid, ctx.authorUid);
  check("სახელი პროფილიდან მოდის", post.authorName, `${TAG} ნინო`);
  check("სტატუსი აქტიურია", post.status, "active");
  check("დამალული არ არის", post.isHidden, false);
  checkTrue("ვადა ოცდაათი დღეა", post.expiresAt - post.bumpedAt === 30 * 86_400_000);
  checkTrue("საძიებო თეგები იწერება", (post.searchTokens ?? []).length > 0);
  check("ნომერი ციფრებადაა ნორმალიზებული", post.contactPhone, "555112233");

  return data.id;
}

/* ---------- 3. სხეული ვერ კარნახობს სერვერის ველებს ---------- */

async function trustScenario(ctx) {
  console.log("\nსერვერის ველები სხეულიდან არ მოდის");

  const { status, data } = await api("/api/community", {
    token: ctx.authorToken,
    method: "POST",
    body: postBody({
      title: `${TAG} ველოსიპედი`,
      /* ყველა ეს ველი პასუხისმგებელია ხილვადობაზე ან უფლებაზე. თუ სხეული
         მათ კარნახობს, დაფაზე ნებისმიერს შეუძლია სხვისი სახელით დადოს
         განცხადება, რომელსაც მოდერაცია ვერ ხედავს. */
      authorUid: ctx.otherUid,
      authorName: "თავხედი",
      status: "taken",
      isHidden: true,
      expiresAt: Date.now() + 10 * 365 * 86_400_000,
      searchTokens: ["გატეხილი"],
    }),
  });

  check("დადება მაინც გადის", status, 200);

  const post = await readPost(data.id);
  check("ავტორი არ გადაიწერა", post.authorUid, ctx.authorUid);
  check("სახელი არ გადაიწერა", post.authorName, `${TAG} ნინო`);
  check("სტატუსი აქტიური დარჩა", post.status, "active");
  check("დამალვა სხეულმა ვერ ჩართო", post.isHidden, false);
  checkTrue(
    "ვადა სერვერისაა და არა სხეულის",
    post.expiresAt - post.bumpedAt === 30 * 86_400_000
  );
  checkTrue(
    "თეგები თავიდან დაითვალა",
    !(post.searchTokens ?? []).includes("გატეხილი")
  );

  return data.id;
}

/* ---------- 4. ლიმიტი ---------- */

async function limitScenario(ctx) {
  console.log("\nაქტიური განცხადებების ლიმიტი");

  /* ორი უკვე დევს. მესამე უნდა გავიდეს, მეოთხე არა. */
  const third = await api("/api/community", {
    token: ctx.authorToken,
    method: "POST",
    body: postBody({ title: `${TAG} მანეჟი` }),
  });
  check("მესამე გადის", third.status, 200);

  const fourth = await api("/api/community", {
    token: ctx.authorToken,
    method: "POST",
    body: postBody({ title: `${TAG} ჩვილის აბაზანა` }),
  });
  check("მეოთხე ვარდება", fourth.status, 400);
  checkTrue(
    "შეცდომა ხსნის, რა ქნას",
    String(fourth.data.error ?? "").includes("დახურეთ ერთი")
  );

  /* ერთის დახურვა ადგილს ათავისუფლებს: ლიმიტი აქტიურებზეა და არა
     საერთოდ დადებულებზე. */
  await api("/api/community", {
    token: ctx.authorToken,
    method: "PATCH",
    body: { id: third.data.id, status: "taken" },
  });

  const again = await api("/api/community", {
    token: ctx.authorToken,
    method: "POST",
    body: postBody({ title: `${TAG} ჩვილის აბაზანა` }),
  });
  check("დახურვის შემდეგ ისევ გადის", again.status, 200);

  return { takenId: third.data.id, extraId: again.data.id };
}

/* ---------- 5. ნომერი ---------- */

async function phoneScenario(ctx, postId) {
  console.log("\nსაკონტაქტო ნომერი");

  const list = await api("/api/community", { token: ctx.authorToken });
  const mine = list.data.posts.find((item) => item.id === postId);
  checkTrue("ჩემი სია ბრუნდება", Boolean(mine));
  checkTrue("ნომერი სიაში არ არის", mine.contactPhone === undefined);

  const adminList = await api("/api/admin/community", { token: ctx.adminToken });
  const seen = adminList.data.posts.find((item) => item.id === postId);
  checkTrue("ნომერი ადმინის სიაშიც არ არის", seen.contactPhone === undefined);

  /* გვერდის HTML: ნომერი სერვერზე დახატულ პასუხში არ უნდა იყოს, თორემ
     დაწკაპუნებით გახსნა უბრალო დეკორაციაა. */
  const { html } = await page(`/community/${postId}`);
  checkTrue("ნომერი გვერდის HTML-ში არ წერია", !html.includes("555112233"));

  const anon = await api(`/api/community/contact?id=${postId}`);
  check("ტოკენის გარეშე არ გაიცემა", anon.status, 401);

  const guest = await api(`/api/community/contact?id=${postId}`, {
    token: ctx.guestToken,
  });
  check("სტუმარს არ გაეცემა", guest.status, 403);

  const real = await api(`/api/community/contact?id=${postId}`, {
    token: ctx.otherToken,
  });
  check("ავტორიზებულს გაეცემა", real.status, 200);
  check("ნომერი სწორია", real.data.phone, "555112233");

  /* იმავე განცხადების მეორედ გახსნა ლიმიტს არ ჭამს: ადამიანი, რომელიც
     გვერდს ხელახლა ხსნის, დასჯილი არ უნდა იყოს. */
  const views = await contactViews(ctx.otherUid);
  await api(`/api/community/contact?id=${postId}`, { token: ctx.otherToken });
  check("განმეორებითი ნახვა ლიმიტს არ ჭამს", await contactViews(ctx.otherUid), views);

  /* ავტორს საკუთარი ნომერი უფასოდ ეძლევა */
  const mineBefore = await contactViews(ctx.authorUid);
  const own = await api(`/api/community/contact?id=${postId}`, {
    token: ctx.authorToken,
  });
  check("ავტორი თავის ნომერს ხედავს", own.status, 200);
  check(
    "საკუთარი განცხადება ლიმიტში არ ითვლება",
    await contactViews(ctx.authorUid),
    mineBefore
  );
}

/** რამდენი ნომერი ნახა ამ ანგარიშმა დღეს */
async function contactViews(uid) {
  const snap = await db.collection("contactViews").doc(uid).get();
  return snap.exists ? (snap.data().ids ?? []).length : 0;
}

/* ---------- 5a. დღიური ლიმიტი ---------- */

async function contactLimitScenario(ctx, postId) {
  console.log("\nნომრების დღიური ლიმიტი");

  /* ჭერამდე მისვლა ოცი ნამდვილი განცხადების დადებას მოითხოვდა, რაც
     სამპოსტიან ლიმიტს ეჯახება. ამიტომ მრიცხველს პირდაპირ ვავსებთ
     გამოგონილი id-ებით: შემოწმების საგანი თავად ჭერია და არა ის, როგორ
     მივედით მასთან. */
  const filler = Array.from({ length: DAILY_LIMIT }, (_, i) => `filler-${i}`);
  await db.collection("contactViews").doc(ctx.otherUid).set({
    day: todayKey(),
    ids: filler,
    updatedAt: Date.now(),
  });

  const blocked = await api(`/api/community/contact?id=${postId}`, {
    token: ctx.otherToken,
  });
  check("ჭერზე მოთხოვნა ვარდება", blocked.status, 429);
  checkTrue(
    "შეცდომა ამბობს, როდის განახლდება",
    String(blocked.data.error ?? "").includes("შუაღამისას")
  );

  /* უკვე ნანახი განცხადება ჭერზეც იხსნება: სხვა შემთხვევაში მშობელი,
     რომელმაც ნომერი დღეს უკვე აიღო, საღამოს მას ვეღარ იპოვიდა. */
  await db
    .collection("contactViews")
    .doc(ctx.otherUid)
    .set({
      day: todayKey(),
      ids: [...filler.slice(1), postId],
      updatedAt: Date.now(),
    });

  const seen = await api(`/api/community/contact?id=${postId}`, {
    token: ctx.otherToken,
  });
  check("ჭერზეც იხსნება ის, რაც უკვე ნანახია", seen.status, 200);

  /* გუშინდელი ფურცელი დღეს არ ითვლება */
  await db.collection("contactViews").doc(ctx.otherUid).set({
    day: "2020-01-01",
    ids: filler,
    updatedAt: Date.now(),
  });

  const fresh = await api(`/api/community/contact?id=${postId}`, {
    token: ctx.otherToken,
  });
  check("გუშინდელი ლიმიტი დღეს არ მოქმედებს", fresh.status, 200);

  await db.collection("contactViews").doc(ctx.otherUid).delete();
}

/** იგივე წესი, რაც `dayKey()`-ს: თბილისის სარტყელი */
function todayKey() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tbilisi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/* ---------- 6. სასიცოცხლო ციკლი ---------- */

async function lifecycleScenario(ctx, postId) {
  console.log("\nსასიცოცხლო ციკლი");

  const taken = await api("/api/community", {
    token: ctx.authorToken,
    method: "PATCH",
    body: { id: postId, status: "taken" },
  });
  check("გატანილად მონიშვნა გადის", taken.status, 200);

  let post = await readPost(postId);
  check("სტატუსი შეიცვალა", post.status, "taken");
  checkTrue("დახურვის დრო ჩაიწერა", typeof post.closedAt === "number");

  /* დახურული განცხადება სიიდან ვარდება, გვერდი კი რჩება: გაზიარებული
     ბმული 404-ში არ უნდა ჩავარდეს. */
  const detail = await page(`/community/${postId}`);
  check("გვერდი ისევ იხსნება", detail.status, 200);
  checkTrue("გვერდი ამბობს, რომ გატანილია", detail.html.includes("გატანილია"));

  const back = await api("/api/community", {
    token: ctx.authorToken,
    method: "PATCH",
    body: { id: postId, status: "active" },
  });
  check("დაბრუნება გადის", back.status, 200);

  post = await readPost(postId);
  check("ისევ აქტიურია", post.status, "active");
  checkTrue("დახურვის დრო წაიშალა", post.closedAt === undefined);

  /* ვადის გაგრძელება: `bumpedAt` წინ იწევს, ანუ განცხადება სიის თავში
     ბრუნდება, და შეხსენების ნიშანი იშლება, თორემ მეორე ციკლი უშეხსენებოდ
     დარჩებოდა. */
  await db.collection("communityPosts").doc(postId).update({
    remindedAt: Date.now(),
    bumpedAt: Date.now() - 5 * 86_400_000,
  });

  const renew = await api("/api/community", {
    token: ctx.authorToken,
    method: "PATCH",
    body: { id: postId, action: "renew" },
  });
  check("ვადის გაგრძელება გადის", renew.status, 200);

  post = await readPost(postId);
  checkTrue("ვადა თავიდან აითვალა", post.expiresAt - post.bumpedAt === 30 * 86_400_000);
  checkTrue("შეხსენების ნიშანი წაიშალა", post.remindedAt === undefined);
}

/* ---------- 7. მოდერაცია ---------- */

async function moderationScenario(ctx, postId) {
  console.log("\nმოდერაცია");

  const hide = await api("/api/admin/community", {
    token: ctx.adminToken,
    method: "PATCH",
    body: { id: postId, hidden: true },
  });
  check("ადმინი მალავს", hide.status, 200);

  const detail = await page(`/community/${postId}`);
  check("დამალული გვერდი 404-ია", detail.status, 404);

  const contact = await api(`/api/community/contact?id=${postId}`, {
    token: ctx.otherToken,
  });
  check("დამალულზე ნომერი აღარ გაიცემა", contact.status, 404);

  /* ეს ის ნახვრეტია, რომელიც ძველ წესებში იყო: ავტორს `update` ჰქონდა
     და `isHidden`-ს უკან აბრუნებდა, ანუ მოდერაცია ილუზია იყო. */
  const revert = await api("/api/community", {
    token: ctx.authorToken,
    method: "PATCH",
    body: { id: postId, status: "active" },
  });
  check("ავტორი დამალულს ვერ აბრუნებს", revert.status, 400);

  const edit = await api("/api/community", {
    token: ctx.authorToken,
    method: "PATCH",
    body: { id: postId, ...postBody({ title: `${TAG} სხვა სათაური` }) },
  });
  check("დამალულს რედაქტირებაც არ ეხება", edit.status, 400);

  const stillHidden = await readPost(postId);
  check("დამალული დამალული დარჩა", stillHidden.isHidden, true);

  const show = await api("/api/admin/community", {
    token: ctx.adminToken,
    method: "PATCH",
    body: { id: postId, hidden: false },
  });
  check("ადმინი აბრუნებს", show.status, 200);

  const notAdmin = await api("/api/admin/community", {
    token: ctx.authorToken,
    method: "PATCH",
    body: { id: postId, hidden: true },
  });
  check("ჩვეულებრივი მომხმარებელი ვერ მალავს", notAdmin.status, 403);
}

/* ---------- 8. სხვისი განცხადება ---------- */

async function ownershipScenario(ctx, postId) {
  console.log("\nსხვისი განცხადება");

  const edit = await api("/api/community", {
    token: ctx.otherToken,
    method: "PATCH",
    body: { id: postId, ...postBody({ title: `${TAG} მოპარული` }) },
  });
  check("სხვა ვერ არედაქტირებს", edit.status, 400);

  const close = await api("/api/community", {
    token: ctx.otherToken,
    method: "PATCH",
    body: { id: postId, status: "taken" },
  });
  check("სხვა ვერ ხურავს", close.status, 400);

  const remove = await api("/api/community", {
    token: ctx.otherToken,
    method: "DELETE",
    body: { id: postId },
  });
  check("სხვა ვერ შლის", remove.status, 400);

  const post = await readPost(postId);
  checkTrue("განცხადება ხელუხლებელია", post.title.includes("სასეირნო ეტლი"));
}

/* ---------- 9. ვადა ---------- */

async function expiryScenario(ctx, postId) {
  console.log("\nვადა");

  /* ვადას ხელით ვაწევთ წარსულში: ოცდაათი დღის ლოდინი შემოწმებაში
     შეუძლებელია, ღამის განრიგი კი ზუსტად ამ ველს უყურებს. */
  await db
    .collection("communityPosts")
    .doc(postId)
    .update({ expiresAt: Date.now() - 1000 });

  /* --- ჯერ ის ნახევარი, რომელსაც განრიგი არ სჭირდება ---
     ვადაგასული განცხადება მკითხველისთვის უნდა გაქრეს. ეს წაკითხვის
     მხარეა და ის cron-ის გასაღების გარეშეც მოწმდება. */
  await db
    .collection("communityPosts")
    .doc(postId)
    .update({ status: "expired" });

  /* ქეშის ჩამოგდება.

     დაფის წაკითხვა ქეშირებულია და მას მხოლოდ `refreshCommunity()` აგდებს,
     რომელსაც სერვერული ჩაწერა იძახებს. Admin SDK-ით პირდაპირ ჩაწერილი
     ცვლილება ქეშისთვის უხილავია, ანუ ამის გარეშე გვერდი კიდევ ხუთ წუთს
     ძველ პასუხს დააბრუნებდა და შემოწმება ცრუ მიზეზით ჩავარდებოდა.
     ადმინის „დამალვა: არა" ზუსტად ამ ფუნქციას იძახებს და სტატუსს არ ეხება. */
  await api("/api/admin/community", {
    token: ctx.adminToken,
    method: "PATCH",
    body: { id: postId, hidden: false },
  });

  const gone = await page(`/community/${postId}`);
  check("ვადაგასულის გვერდი 404-ია", gone.status, 404);

  const noPhone = await api(`/api/community/contact?id=${postId}`, {
    token: ctx.otherToken,
  });
  check("ვადაგასულზე ნომერი არ გაიცემა", noPhone.status, 404);

  const list = await page("/community");
  checkTrue(
    "ვადაგასული სიიდან ვარდება",
    !list.html.includes(`/community/${postId}`)
  );

  /* --- მეორე ნახევარი: თავად განრიგი ---
     `CRON_SECRET` განთავსების მნიშვნელობაა და ლოკალურ `.env.local`-ში
     ჩვეულებრივ არ დევს. გამოტოვება აქ ხმამაღლა იწერება და არა ჩუმად:
     შემოწმება, რომელიც „გამოვტოვე"-ს „გავიდა"-სგან ვერ ასხვავებს,
     უარესია, ვიდრე შემოწმების არქონა. */
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.log(
      "  ! გამოტოვებულია: CRON_SECRET არ არის .env.local-ში, ანუ ღამის"
    );
    console.log(
      "    განრიგი ლოკალურად ვერ გაეშვა. active → expired გადასვლა"
    );
    console.log("    ამ გაშვებით შემოწმებული არ არის.");
    return;
  }

  /* განცხადებას ისევ ვააქტიურებთ, რომ განრიგმა მართლა გადაიყვანოს */
  await db
    .collection("communityPosts")
    .doc(postId)
    .update({ status: "active", expiresAt: Date.now() - 1000 });

  const response = await fetch(`${BASE_URL}/api/cron/release-expired`, {
    headers: { Authorization: `Bearer ${secret}` },
  });
  const data = await response.json().catch(() => ({}));
  check("განრიგი გადის", response.status, 200);
  checkTrue("პასუხში დაფის რიცხვები წერია", typeof data.community === "object");

  const post = await readPost(postId);
  check("განრიგმა ვადაგასული დახურა", post.status, "expired");
}

/* ---------- 10. ძებნა ---------- */

async function searchScenario(ctx) {
  console.log("\nძებნა დაფაზე");

  const { data } = await api("/api/community", {
    token: ctx.otherToken,
    method: "POST",
    body: postBody({
      kind: "giveaway",
      title: `${TAG} ბავშვის ეტლი`,
      contactPhone: "555445566",
    }),
  });

  const post = await readPost(data.id);
  checkTrue(
    "სათაური საძიებო თეგებშია",
    (post.searchTokens ?? []).some((token) => token.startsWith("ეტლ"))
  );

  /* ქეში ჩაწერაზე ისედაც ჩამოვარდა (`refreshCommunity`), ანუ სია ახალია.
     ძებნა ქეშირებული საერთოდ არ არის. */
  const plain = await page(`/community?q=${encodeURIComponent("ეტლი")}`);
  checkTrue("ზუსტი სიტყვა პოულობს", plain.html.includes("ბავშვის ეტლი"));

  /* ბრუნება: მშობელი „ეტლები"-ს წერს, დაფაზე კი „ეტლი" წერია. */
  const inflected = await page(`/community?q=${encodeURIComponent("ეტლები")}`);
  checkTrue("ბრუნებადი ფორმა პოულობს", inflected.html.includes("ბავშვის ეტლი"));

  /* სინონიმი: „კოლიასკა" და „ეტლი" ერთი ჯგუფია და ეს დაფაზეც უნდა
     მუშაობდეს, რადგან თეგებს იგივე ფუნქცია აწყობს. */
  const synonym = await page(`/community?q=${encodeURIComponent("კოლიასკა")}`);
  checkTrue("სინონიმი პოულობს", synonym.html.includes("ბავშვის ეტლი"));

  const junk = await page(`/community?q=${encodeURIComponent("ჰგჰგჰგ")}`);
  checkTrue(
    "უშედეგო ძებნა ცარიელ პასუხს აძლევს",
    junk.html.includes("არაფერი მოიძებნა")
  );

  return data.id;
}

/* ---------- 10a. „ვეძებ" ---------- */

async function lookingScenario(ctx) {
  console.log(`\n„ვეძებ"`);

  /* ფოტოს და „სანაცვლოს" ვაგზავნით განზრახ: ფორმა მათ არ აჩვენებს, მაგრამ
     მოთხოვნის ტანი ყველაფრის თქმას შეძლებს, და სერვერმა ორივე უნდა
     მოაცილოს. ფოტო იმიტომ, რომ ბარათი მას იმ განცხადებაზე დახატავდა,
     სადაც ნივთი ჯერ არ არსებობს.

     „სანაცვლოდ" კი ბარტერთან ერთად საერთოდ წაიშალა და მოთხოვნის ტანი
     მისი დაბრუნების ერთადერთი გზაა: `readInput` ამ ველს აღარ კითხულობს,
     ხოლო თუ ვინმემ ის ოდესმე უკან დააბრუნა, ეს შემოწმება იტყვის. */
  const { status, data } = await api("/api/community", {
    token: ctx.otherToken,
    method: "POST",
    body: postBody({
      kind: "looking",
      title: `${TAG} ვეძებ მანეჟს`,
      description: "პირველი ბავშვისთვის გვჭირდება, ერთი თვით მაინც.",
      images: ["fake/photo-1", "fake/photo-2"],
      wants: "არაფერს",
      contactPhone: "555778899",
    }),
  });

  /* შეცდომის ტექსტი პირდაპირ მტკიცებაშია: 400-ის მიზეზი რომ არ ჩანდეს,
     ჩავარდნილი შემოწმება მხოლოდ იმას ამბობს, რომ „არ გავიდა". */
  check(`დადება გადის (${data.error ?? ""})`, status, 200);
  if (status !== 200) return null;

  const post = await readPost(data.id);
  check("ტიპი შენარჩუნდა", post.kind, "looking");
  check("ფოტო მოიჭრა", post.images, []);
  checkTrue(`ამოღებული „სანაცვლოდ" ტანიდან ვერ ბრუნდება`, post.wants === undefined);
  checkTrue("საძიებო თეგები მაინც აეწყო", (post.searchTokens ?? []).length > 0);

  /* „ყველა"-ში ჩანს და ეს არჩევანია და არა შემთხვევითობა: ხმაურის შიშით
     გამოცალკევება იმ ეფექტს კლავს, რისთვისაც ეს ტიპი არსებობს. */
  const all = await page("/community");
  checkTrue(`„ყველა"-ში ჩანს`, all.html.includes(`/community/${data.id}`));

  const chip = await page("/community?kind=looking");
  checkTrue("თავის ჩიპზე ჩანს", chip.html.includes(`/community/${data.id}`));

  const offers = await page("/community?kind=giveaway");
  checkTrue(
    "გაჩუქების ჩიპზე არ ჩანს",
    !offers.html.includes(`/community/${data.id}`)
  );

  const detail = await page(`/community/${data.id}`);
  check("გვერდი იხსნება", detail.status, 200);
  checkTrue(`გვერდი ამბობს „ეძებს"`, detail.html.includes("ეძებს"));

  /* მრიცხველი გადაცემას ითვლის და არა დახურულ განცხადებებს: დახურული
     „ვეძებ" შეიძლება იმიტომაც დაიხურა, რომ ავტორმა ნივთი მაღაზიაში იყიდა. */
  const before = await takenCount();
  await api("/api/community", {
    token: ctx.otherToken,
    method: "PATCH",
    body: { id: data.id, status: "taken" },
  });
  const after = await takenCount();
  check(`დახურული „ვეძებ" მრიცხველში არ ითვლება`, after, before);

  return data.id;
}

/** „N ნივთმა პატრონი იპოვა" გვერდიდან. `null` თუ წარწერა არ ჩანს */
async function takenCount() {
  const { html } = await page("/community");
  const match = html.match(/დღეში\s+(\d+)\s+ნივთმა/);
  return match ? Number(match[1]) : 0;
}

/* ---------- 11. წესები ---------- */

async function rulesScenario(ctx, postId) {
  console.log("\nfirestore.rules");

  /* ჩაწერა: ლიმიტი, თეგები და ადმინის შეტყობინება სერვერზეა, ანუ
     ბრაუზერიდან პირდაპირი ჩაწერა ყველა მათგანს გვერდს უვლიდა. */
  const created = await restCreate(ctx.authorToken, "communityPosts", {
    authorUid: { stringValue: ctx.authorUid },
    title: { stringValue: `${TAG} წესების გვერდის ავლით` },
    isHidden: { booleanValue: false },
    status: { stringValue: "active" },
  });
  check("კლიენტიდან ჩაწერა დახურულია", created, 403);

  const byAdmin = await restCreate(ctx.adminToken, "communityPosts", {
    authorUid: { stringValue: "admin" },
    title: { stringValue: `${TAG} ადმინის გვერდის ავლით` },
  });
  check("ადმინისთვისაც დახურულია", byAdmin, 403);

  /* წაკითხვა: `contactPhone` დოკუმენტში ზის და წესები წაკითხვას ველებად
     ვერ ჰყოფენ. ღია წაკითხვა ნომრების ღია სიას ნიშნავდა. */
  const read = await restGet(ctx.otherToken, `communityPosts/${postId}`);
  check("კლიენტიდან წაკითხვა დახურულია", read, 403);
}

/* ---------- 12. სია ---------- */

async function listScenario(activeId) {
  console.log("\nსაჯარო სია");

  const { status, html } = await page("/community");
  check("დაფა იხსნება", status, 200);
  checkTrue("აქტიური განცხადება ჩანს", html.includes(`/community/${activeId}`));

  const filtered = await page("/community?kind=giveaway");
  checkTrue(
    "ტიპის ფილტრი მუშაობს",
    filtered.html.includes(`/community/${activeId}`)
  );

  const otherCity = await page(`/community?city=${encodeURIComponent("ბათუმი")}`);
  checkTrue(
    "სხვა ქალაქში არ ჩანს",
    !otherCity.html.includes(`/community/${activeId}`)
  );
}

/* ---------- გასუფთავება ---------- */

let sweepToken = null;

async function sweep(label) {
  let removed = 0;

  const posts = await db.collection("communityPosts").limit(200).get();
  for (const doc of posts.docs) {
    if (!String(doc.data().title ?? "").includes(TAG)) continue;

    /* წაშლა API-ით და არა პირდაპირ ბაზიდან: Admin SDK დოკუმენტს შლის,
       მაგრამ `refreshCommunity()` არ ეშვება, ანუ დაფის ქეში წაშლილ
       განცხადებას კიდევ ხუთი წუთი აჩვენებდა. იგივე ხარვეზი ბლოგზე
       დამკვეთმა პირველივე გამოყენებაზე ნახა. */
    if (sweepToken) {
      const { status } = await api("/api/admin/community", {
        token: sweepToken,
        method: "DELETE",
        body: { id: doc.id },
      }).catch(() => ({ status: 0 }));
      if (status === 200) {
        removed += 1;
        continue;
      }
    }

    await doc.ref.delete();
    removed += 1;
  }

  let users = 0;
  const list = await auth.listUsers(1000);
  for (const user of list.users) {
    if (!user.email?.startsWith("e2e-community-")) continue;
    await db.collection("users").doc(user.uid).delete().catch(() => {});
    /* მრიცხველიც წაიშალოს, თორემ ჩავარდნილი გაშვება ბაზაში დატოვებდა
       დოკუმენტს, რომელსაც პატრონი აღარ ჰყავს. */
    await db.collection("contactViews").doc(user.uid).delete().catch(() => {});
    await auth.deleteUser(user.uid).catch(() => {});
    users += 1;
  }

  console.log(`${label}: ${removed} განცხადება, ${users} ანგარიში`);
}

/* ---------- გაშვება ---------- */

async function main() {
  if (process.argv[2] === "clean") {
    await sweep("გასუფთავება");
    return;
  }

  await sweep("წინა გაშვების ნარჩენები");

  const ctx = await setup();
  const first = await createScenario(ctx);
  await trustScenario(ctx);
  await limitScenario(ctx);
  await phoneScenario(ctx, first);
  await contactLimitScenario(ctx, first);
  await lifecycleScenario(ctx, first);
  await moderationScenario(ctx, first);
  await ownershipScenario(ctx, first);
  const searchId = await searchScenario(ctx);
  await listScenario(searchId);
  await lookingScenario(ctx);
  await rulesScenario(ctx, first);
  await expiryScenario(ctx, first);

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
