/**
 * End-to-end შემოწმება ბლოგზე.
 *
 * ბლოგს ერთი თვისება აქვს, რომელიც სხვას არ: მისი ერთი ველი გვერდზე
 * **მარკირებად** იქცევა. `blog-sanitize-check.mjs` ფილტრს სუფთა ფუნქციად
 * ამოწმებს, ეს კი მთელ ჯაჭვს: ჩაწერა API-ზე გადის, გაფილტვრა ნამდვილად
 * ხდება, ბაზაში გაფილტრული ტექსტი წერია და საჯარო გვერდი მას მართლა აჩვენებს.
 * ერთი ფუნქციის სისწორე არაფერს ამბობს იმაზე, ის სწორ ადგილას დგას თუ არა.
 *
 * რას ამოწმებს:
 *   1. სტატიის შექმნა: ველები ივსება, `slug` სუფთაა, `readMinutes` ითვლება
 *   2. გაფილტვრა ნამდვილ გზაზე: `<script>`, `onerror` და უცხო `<img>` არ ჩაიწერება
 *   3. სერვერი წერს `slug`-ს, `authorName`-ს და `publishedAt`-ს, სხეული ვერ ცვლის
 *   4. ჩანახატი საჯარო გვერდზე არ ჩანს, გამოქვეყნებული ჩანს
 *   5. სტატუსის ცვლილება სიიდან, `publishedAt` აღარ იცვლება
 *   6. მისამართი გამოქვეყნების შემდეგ არ იცვლება, მანამდე კი იცვლება
 *   7. ანოტაცია და კითხვის დრო თავად ივსება
 *   8. წვდომა: ვენდორი და ტოკენის გარეშე მოთხოვნა არ გადის
 *   9. წესები: ჩაწერა კლიენტიდან დახურულია ადმინისთვისაც
 *  10. რუკა და სია: გამოქვეყნებული სტატია ორივეში ჩნდება
 *
 * გაშვება (dev სერვერი უნდა მუშაობდეს):
 *   npm run dev
 *   node --env-file=.env.local e2e-blog.mjs
 *
 * მხოლოდ ნარჩენების წასაშლელად:
 *   node --env-file=.env.local e2e-blog.mjs clean
 */

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
const PROJECT_ID = process.env.FIREBASE_ADMIN_PROJECT_ID;
const CLOUD = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ?? "";
const TAG = "[e2e]";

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

/** გვერდის HTML. საჯარო გვერდი ნამდვილად უნდა აჩვენებდეს ტექსტს */
async function page(path) {
  const response = await fetch(`${BASE_URL}${path}`);
  return { status: response.status, html: await response.text() };
}

/**
 * ჩაწერა ნამდვილი ტოკენით, REST-ით.
 *
 * Admin SDK წესებს გვერდს უვლის, ანუ მისით ჩაწერა ვერაფერს ამტკიცებს.
 * ერთადერთი გზა, დარწმუნდე რომ ბრაუზერიდან ჩაწერა დახურულია, სწორედ ესაა.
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

async function restPatch(idToken, path, fields) {
  const mask = Object.keys(fields)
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

async function readPost(id) {
  const snap = await db.collection("blogPosts").doc(id).get();
  return snap.exists ? snap.data() : null;
}

/** სტატიის ტანი. საკმარისად გრძელი, რომ გამოქვეყნების ბარიერს გაცდეს */
function postBody(extra = {}) {
  const paragraph =
    "<p>ველოსიპედის არჩევა ბავშვისთვის ზომით იწყება და არა ფერით. " +
    "სწორი ზომა ნიშნავს, რომ ბავშვი უნაგირზე მჯდომი ორივე ფეხით მიწას სწვდება, " +
    "ეს კი პირველი თვეების უსაფრთხოებაა. მწარმოებლები ზომას დიუმებში წერენ და " +
    "ეს რიცხვი ბორბლის დიამეტრია და არა ჩარჩოს სიმაღლე.</p>";

  return {
    title: `${TAG} როგორ ავირჩიოთ ველოსიპედი`,
    contentHtml: `<h2>ზომა</h2>${paragraph}${paragraph}`,
    excerpt: "",
    published: false,
    ...extra,
  };
}

/* ---------- 1. მომზადება ---------- */

async function setup() {
  const stamp = Date.now();

  const admin = await auth.createUser({
    email: `e2e-blog-admin-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  await db.collection("users").doc(admin.uid).set({
    uid: admin.uid,
    email: admin.email,
    displayName: `${TAG} რედაქტორი`,
    role: "superadmin",
    createdAt: stamp,
    updatedAt: stamp,
  });

  /* ჩვეულებრივი მომხმარებელი: წვდომის შემოწმებას ნამდვილი, არაადმინი
     ტოკენი სჭირდება და არა უბრალოდ ტოკენის არქონა. */
  const customer = await auth.createUser({
    email: `e2e-blog-user-${stamp}@example.com`,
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

  const adminToken = await idTokenFor(admin.uid);
  /* გასუფთავებას ეს ტოკენი სჭირდება, რომ წაშლა API-ს გაიაროს და ბლოგის
     ქეში განახლდეს. იხ. `sweep`. */
  sweepToken = adminToken;

  return {
    adminUid: admin.uid,
    adminToken,
    customerToken: await idTokenFor(customer.uid),
  };
}

/* ---------- 2. შექმნა ---------- */

async function createScenario(ctx) {
  console.log("\nსტატიის შექმნა");

  const { status, data } = await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "POST",
    body: postBody(),
  });

  check("შენახვა გადის", status, 200);
  if (!data.id) throw new Error(`სტატია ვერ შეიქმნა: ${JSON.stringify(data)}`);

  const post = await readPost(data.id);

  check("სათაური ჩაიწერა", post.title, `${TAG} როგორ ავირჩიოთ ველოსიპედი`);
  /* სუფთა მისამართი: შემთხვევითი ბოლო მაშინ ემატება, როცა ის დაკავებულია.
     `[e2e]` ფრჩხილები ტრანსლიტერაციაში ცილდება. */
  checkTrue("მისამართი ლათინურია", /^[a-z0-9-]+$/.test(post.slug));
  checkTrue("მისამართი სათაურს ჰგავს", post.slug.includes("velosiped"));
  /* ხელმოწერა არჩევითია: ცარიელი ველი საერთოდ არ უნდა ჩაიწეროს და არა
     ცარიელი სტრიქონი დატოვოს. ადრე აქ ადმინის ანგარიშის სახელი იწერებოდა
     ავტომატურად, რაც არასწორი იყო: ანგარიშს სისტემის მმართველი ხსნის. */
  check("ხელმოწერის გარეშე ავტორი არ იწერება", post.authorName, undefined);
  check("ჩანახატს გამოქვეყნების თარიღი არ აქვს", post.publishedAt, null);
  check("ჩანახატი გამოქვეყნებული არ არის", post.published, false);
  checkTrue("კითხვის დრო დაითვალა", post.readMinutes >= 1);
  checkTrue("ანოტაცია თავად აეწყო", post.excerpt.length > 20);
  checkTrue(
    "ანოტაცია ტექსტიდან მოდის და მარკირება არ ახლავს",
    !post.excerpt.includes("<")
  );

  return data.id;
}

/* ---------- 3. გაფილტვრა ნამდვილ გზაზე ---------- */

async function sanitizeScenario(ctx) {
  console.log("\nგაფილტვრა ჩაწერის გზაზე");

  const dirty =
    "<h1>უცხო სათაური</h1>" +
    "<script>alert(1)</script>" +
    '<p onclick="alert(1)" style="color:red" class="ext">ტექსტი დარჩეს</p>' +
    '<img src="https://evil.example/x.jpg" onerror="alert(1)">' +
    '<a href="javascript:alert(1)">ბმული</a>' +
    '<div><span>ჩარჩო ჩამოცილდეს</span></div>' +
    '<iframe src="https://evil.example"></iframe>' +
    "<p>დამატებითი ტექსტი, რომ სიგრძეს გავცდეთ და გამოქვეყნება შეიძლებოდეს. " +
    "ეს აბზაცი მხოლოდ ამისთვისაა და სხვა დატვირთვა არ აქვს, თუმცა ის მაინც " +
    "საკმარისად გრძელია, რომ ორასი სიმბოლოს ბარიერი გადავლახოთ ერთი ცდით.</p>";

  const { status, data } = await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "POST",
    body: postBody({ contentHtml: dirty, title: `${TAG} ბინძური ტექსტი` }),
  });
  check("ბინძური ტექსტიც ინახება", status, 200);

  const html = (await readPost(data.id)).contentHtml;

  check("script არ ჩაიწერა", html.includes("<script"), false);
  check("onclick არ ჩაიწერა", html.includes("onclick"), false);
  check("onerror არ ჩაიწერა", html.includes("onerror"), false);
  check("style არ ჩაიწერა", html.includes("style="), false);
  check("class არ ჩაიწერა", html.includes("class="), false);
  check("iframe არ ჩაიწერა", html.includes("<iframe"), false);
  check("javascript: ბმული არ ჩაიწერა", html.includes("javascript:"), false);
  check("უცხო ჰოსტის სურათი არ ჩაიწერა", html.includes("evil.example"), false);
  check("h1 არ ჩაიწერა", html.includes("<h1"), false);
  check("div არ ჩაიწერა", html.includes("<div"), false);

  checkTrue("ნებადართული ტექსტი დარჩა", html.includes("ტექსტი დარჩეს"));
  checkTrue("აკრძალული ჩარჩოს ტექსტი დარჩა", html.includes("ჩარჩო ჩამოცილდეს"));
  checkTrue("ბმულის ტექსტი დარჩა", html.includes("ბმული"));
  checkTrue("სათაურის ტექსტი დარჩა", html.includes("უცხო სათაური"));

  /* ჩვენი Cloudinary გაივლის: ატვირთვა რედაქტორშივეა და ეს ერთადერთი
     დაშვებული ჰოსტია. ცარიელი ანგარიშის სახელით ტესტი აზრს კარგავს. */
  if (CLOUD) {
    const ours = `https://res.cloudinary.com/${CLOUD}/image/upload/e2e/demo.jpg`;
    const shot = await api("/api/admin/blog", {
      token: ctx.adminToken,
      method: "POST",
      body: postBody({
        title: `${TAG} სურათიანი`,
        contentHtml: `${postBody().contentHtml}<img src="${ours}" alt="ა">`,
      }),
    });
    const withImage = (await readPost(shot.data.id)).contentHtml;
    checkTrue("ჩვენი Cloudinary გაივლის", withImage.includes(ours));
  }

  return data.id;
}

/* ---------- 4. სერვერი წერს, სხეული ვერ ცვლის ---------- */

async function trustScenario(ctx) {
  console.log("\nსერვერის ველები");

  const { data } = await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "POST",
    body: {
      ...postBody({ title: `${TAG} ნდობის ცდა` }),
      /* ყველაფერი, რასაც სხეული ცდილობს დაიკარნახოს. `authorName` აქ
         განზრახ არ არის: ის ნამდვილად ფორმის ველია და უნდა გაივლიდეს. */
      slug: "gaparuli-misamarti",
      publishedAt: 1,
      readMinutes: 999,
      createdAt: 1,
      id: "gaparuli-id",
    },
  });

  const post = await readPost(data.id);

  check("მისამართს სხეული ვერ დაიკარნახა", post.slug === "gaparuli-misamarti", false);
  check("გამოქვეყნების თარიღს სხეული ვერ დაიკარნახა", post.publishedAt, null);
  check("კითხვის დროს სხეული ვერ დაიკარნახა", post.readMinutes === 999, false);
  checkTrue("შექმნის თარიღი ნამდვილია", post.createdAt > 1_700_000_000_000);

  return data.id;
}

/* ---------- 4.5. ხელმოწერა ---------- */

async function authorScenario(ctx) {
  console.log("\nავტორის ველი");

  /* შევსებული ხელმოწერა გვერდზე უნდა ჩანდეს */
  const named = await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "POST",
    body: postBody({
      title: `${TAG} ხელმოწერილი სტატია`,
      authorName: "ნინო ქავთარაძე",
      published: true,
    }),
  });
  check("ხელმოწერილი სტატია ინახება", named.status, 200);

  const withAuthor = await readPost(named.data.id);
  check("ავტორი ჩაიწერა", withAuthor.authorName, "ნინო ქავთარაძე");

  const namedPage = await page(`/blog/${withAuthor.slug}`);
  checkTrue("ავტორი გვერდზე ჩანს", namedPage.html.includes("ნინო ქავთარაძე"));
  checkTrue(
    "ავტორი სტრუქტურირებულ მონაცემებშია",
    namedPage.html.includes('"Person"')
  );

  /* ხელმოწერის გარეშე გვერდზე არაფერი უნდა ჩანდეს */
  const anonymous = await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "POST",
    body: postBody({ title: `${TAG} ხელმოწერის გარეშე`, published: true }),
  });
  const withoutAuthor = await readPost(anonymous.data.id);
  check("ავტორი არ ჩაწერილა", withoutAuthor.authorName, undefined);

  const anonymousPage = await page(`/blog/${withoutAuthor.slug}`);
  check("გვერდი იხსნება ავტორის გარეშეც", anonymousPage.status, 200);
  /* `Person` მაშინაც არ უნდა იყოს: სტრუქტურირებული მონაცემები მხოლოდ იმას
     ამბობს, რაც გვერდზე ადამიანსაც უწერია. */
  check(
    "ავტორი სტრუქტურირებულ მონაცემებში არ არის",
    anonymousPage.html.includes('"Person"'),
    false
  );

  /* რედაქტირებით ხელმოწერის წაშლა: ველი უნდა გაქრეს და არა დაიცალოს */
  await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "PATCH",
    body: {
      id: named.data.id,
      ...postBody({
        title: `${TAG} ხელმოწერილი სტატია`,
        authorName: "",
        published: true,
      }),
    },
  });
  check("ხელმოწერა წაიშალა", (await readPost(named.data.id)).authorName, undefined);

  /* და უკან დაბრუნება */
  await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "PATCH",
    body: {
      id: named.data.id,
      ...postBody({
        title: `${TAG} ხელმოწერილი სტატია`,
        authorName: "all4kids-ის რედაქცია",
        published: true,
      }),
    },
  });
  check(
    "ხელმოწერა უკან ემატება",
    (await readPost(named.data.id)).authorName,
    "all4kids-ის რედაქცია"
  );

  /* გრძელი სახელი უარს იღებს */
  const tooLong = await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "POST",
    body: postBody({
      title: `${TAG} გრძელი ავტორი`,
      authorName: "ა".repeat(61),
    }),
  });
  check("ძალიან გრძელი ავტორი არ გადის", tooLong.status, 400);
}

/* ---------- 5. გამოქვეყნება და ხილვადობა ---------- */

async function visibilityScenario(ctx, draftId) {
  console.log("\nხილვადობა");

  const draft = await readPost(draftId);

  /* ჩანახატი საჯარო მისამართზე არ უნდა იყოს. 404 და არა „ჯერ არ
     გამოქვეყნებულა": მეორე მისი არსებობის დადასტურებაა. */
  const hidden = await page(`/blog/${draft.slug}`);
  check("ჩანახატის მისამართი 404-ია", hidden.status, 404);

  const short = await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "PATCH",
    body: { id: draftId, ...postBody({ contentHtml: "<p>მოკლე</p>", published: true }) },
  });
  check("მოკლე ტექსტი გამოქვეყნებაზე უარს იღებს", short.status, 400);
  checkTrue(
    "უარის ტექსტი ამბობს, რა ქნას",
    String(short.data.error).includes("მონახაზად")
  );

  const publish = await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "PATCH",
    body: { id: draftId, published: true },
  });
  check("გამოქვეყნება გადის", publish.status, 200);

  const published = await readPost(draftId);
  check("სტატია გამოქვეყნებულია", published.published, true);
  checkTrue("გამოქვეყნების თარიღი ჩაიწერა", published.publishedAt > 0);
  check("მისამართი არ შეიცვალა", published.slug, draft.slug);

  const live = await page(`/blog/${published.slug}`);
  check("გამოქვეყნებული გვერდი იხსნება", live.status, 200);
  checkTrue("სათაური გვერდზეა", live.html.includes("როგორ ავირჩიოთ ველოსიპედი"));
  checkTrue("ტექსტი გვერდზეა", live.html.includes("უნაგირზე"));
  checkTrue(
    "სტრუქტურირებული მონაცემები გვერდზეა",
    live.html.includes("BlogPosting")
  );

  /* დამალვა-გამოქვეყნების შემდეგ თარიღი აღარ იცვლება: სია მისით ეწყობა და
     ერთი შესწორება ძველ სტატიას თავში ატანდა. */
  await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "PATCH",
    body: { id: draftId, published: false },
  });
  await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "PATCH",
    body: { id: draftId, published: true },
  });
  const again = await readPost(draftId);
  check("გამოქვეყნების თარიღი აღარ იცვლება", again.publishedAt, published.publishedAt);

  return published.slug;
}

/* ---------- 6. მისამართი და რედაქტირება ---------- */

async function updateScenario(ctx, publishedId, draftId) {
  console.log("\nრედაქტირება");

  const before = await readPost(publishedId);
  await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "PATCH",
    body: {
      id: publishedId,
      ...postBody({ title: `${TAG} სულ სხვა სათაური`, published: true }),
    },
  });
  const after = await readPost(publishedId);

  check("სათაური შეიცვალა", after.title, `${TAG} სულ სხვა სათაური`);
  check("გამოქვეყნებულის მისამართი ხელუხლებელია", after.slug, before.slug);
  checkTrue("ცვლილების დრო განახლდა", after.updatedAt >= before.updatedAt);

  /* ჩანახატზე პირიქით: მისამართი ჯერ არავის უნახავს, ანუ სათაურს უნდა მიჰყვეს */
  const draftBefore = await readPost(draftId);
  await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "PATCH",
    body: { id: draftId, ...postBody({ title: `${TAG} ახალი სათაური ჩანახატზე` }) },
  });
  const draftAfter = await readPost(draftId);
  check(
    "ჩანახატის მისამართი სათაურს მიჰყვება",
    draftAfter.slug !== draftBefore.slug,
    true
  );
}

/* ---------- 7. წვდომა ---------- */

async function accessScenario(ctx, postId) {
  console.log("\nწვდომა");

  const anonymous = await api("/api/admin/blog", {
    method: "POST",
    body: postBody(),
  });
  check("ტოკენის გარეშე შექმნა არ გადის", anonymous.status, 403);

  const customer = await api("/api/admin/blog", {
    token: ctx.customerToken,
    method: "POST",
    body: postBody(),
  });
  check("არაადმინი ვერ ქმნის", customer.status, 403);

  const customerPatch = await api("/api/admin/blog", {
    token: ctx.customerToken,
    method: "PATCH",
    body: { id: postId, published: false },
  });
  check("არაადმინი ვერ ცვლის", customerPatch.status, 403);

  const customerDelete = await api("/api/admin/blog", {
    token: ctx.customerToken,
    method: "DELETE",
    body: { id: postId },
  });
  check("არაადმინი ვერ შლის", customerDelete.status, 403);

  const missing = await api("/api/admin/blog", {
    token: ctx.adminToken,
    method: "PATCH",
    body: { id: "arasdros-arsebula", published: true },
  });
  check("არარსებულის ცვლილება 400-ია", missing.status, 400);
}

/* ---------- 8. წესები ---------- */

async function rulesScenario(ctx) {
  console.log("\nFirestore-ის წესები");

  /* ადმინიც ვერ წერს ბრაუზერიდან და სწორედ ესაა აზრი: ფილტრი ჩაწერის
     ერთადერთ გზაზე დგას, წესებს კი ტეგების შემოწმება არ შეუძლია. */
  const adminCreate = await restCreate(ctx.adminToken, "blogPosts", {
    title: { stringValue: `${TAG} გვერდის ავლით` },
    contentHtml: { stringValue: "<script>alert(1)</script>" },
    slug: { stringValue: "gverdis-avlit" },
    published: { booleanValue: true },
    publishedAt: { integerValue: String(Date.now()) },
    createdAt: { integerValue: String(Date.now()) },
    updatedAt: { integerValue: String(Date.now()) },
  });
  check("ადმინიც ვერ წერს ბრაუზერიდან", adminCreate, 403);

  const customerCreate = await restCreate(ctx.customerToken, "blogPosts", {
    title: { stringValue: `${TAG} მშობლის სტატია` },
    contentHtml: { stringValue: "<p>ა</p>" },
    published: { booleanValue: true },
  });
  check("მომხმარებელი ვერ წერს", customerCreate, 403);

  /* არსებულის ჩასწორებაც დახურულია: ერთი `updateDoc` კონსოლიდან
     საკმარისი იყო გვერდზე უცხო კოდის დასაწერად. */
  const posts = await db
    .collection("blogPosts")
    .where("published", "==", true)
    .limit(1)
    .get();

  if (!posts.empty) {
    const patch = await restPatch(
      ctx.adminToken,
      `blogPosts/${posts.docs[0].id}`,
      { contentHtml: { stringValue: '<img src=x onerror="alert(1)">' } }
    );
    check("არსებულის ჩასწორებაც დახურულია", patch, 403);
  }
}

/* ---------- 9. სია და რუკა ---------- */

async function listScenario(slug) {
  console.log("\nსია და რუკა");

  const list = await page("/blog");
  check("სია იხსნება", list.status, 200);
  checkTrue("გამოქვეყნებული სტატია სიაშია", list.html.includes(slug));

  const sitemap = await page("/sitemap.xml");
  check("რუკა იხსნება", sitemap.status, 200);
  checkTrue("სტატია რუკაშია", sitemap.html.includes(`/blog/${slug}`));
  checkTrue("ბლოგის სია რუკაშია", sitemap.html.includes("/blog<"));
}

/* ---------- გასუფთავება ---------- */

/**
 * ბოლო ადმინის ტოკენი, გასუფთავებისთვის.
 *
 * `setup()` ავსებს. მისი გარეშე გასუფთავება ბაზას პირდაპირ მიმართავს, რაც
 * ორფანებისთვის აუცილებელია (ჩავარდნილმა გაშვებამ შეიძლება ტოკენამდე ვერც
 * მიაღწიოს), მაგრამ ჩვეულებრივ გზად არ გამოდგება. იხ. `sweep`.
 */
let sweepToken = null;

async function sweep(label) {
  let removed = 0;

  const posts = await db.collection("blogPosts").limit(200).get();
  for (const doc of posts.docs) {
    if (!String(doc.data().title ?? "").includes(TAG)) continue;

    /* წაშლა API-ით და არა პირდაპირ ბაზიდან.

       ეს არ არის სისუფთავის საკითხი, ეს ნამდვილი ხარვეზი იყო: Admin SDK
       დოკუმენტს შლის, მაგრამ `refreshBlog()` არ ეშვება, ანუ ბლოგის ქეში
       წაშლილ სტატიას კიდევ ხუთი წუთი აჩვენებდა. სია სატესტო სათაურს
       აჩვენებდა, დაწკაპუნება კი 404-ს აბრუნებდა. სწორედ ამ ნაგავს წააწყდა
       დამკვეთი პირველივე გამოყენებაზე.

       დამატებით ეს ნამდვილ წაშლის გზასაც ამოწმებს, და არა მხოლოდ ბაზას. */
    if (sweepToken) {
      const { status } = await api("/api/admin/blog", {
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

  /* სატესტო ანგარიშები. `listUsers` და არა ჩვენი სია: ჩავარდნილი გაშვება
     ანგარიშს დატოვებდა და შემდეგი გაშვება მას ვერ იცნობდა. */
  let users = 0;
  const list = await auth.listUsers(1000);
  for (const user of list.users) {
    if (!user.email?.startsWith("e2e-blog-")) continue;
    await db.collection("users").doc(user.uid).delete().catch(() => {});
    await auth.deleteUser(user.uid).catch(() => {});
    users += 1;
  }

  console.log(`${label}: ${removed} სტატია, ${users} ანგარიში`);
}

/* ---------- გაშვება ---------- */

async function main() {
  if (process.argv[2] === "clean") {
    await sweep("გასუფთავება");
    return;
  }

  await sweep("წინა გაშვების ნარჩენები");

  const ctx = await setup();
  const draftId = await createScenario(ctx);
  await sanitizeScenario(ctx);
  const trustId = await trustScenario(ctx);
  await authorScenario(ctx);
  const slug = await visibilityScenario(ctx, draftId);
  await updateScenario(ctx, draftId, trustId);
  await accessScenario(ctx, draftId);
  await rulesScenario(ctx);
  await listScenario(slug);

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
