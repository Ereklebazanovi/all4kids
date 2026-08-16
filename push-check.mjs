/**
 * Web push-ის შემოწმება.
 *
 *   npm run build
 *   node --env-file=.env.local push-check.mjs
 *
 * `src/lib/push-protocol.mjs` კრიპტოგრაფიაა, ბიბლიოთეკის გარეშე დაწერილი
 * (იხ. იქვე, რატომ). ასეთ კოდზე „ფუნქციამ ბაიტები დააბრუნა" არაფერს
 * ამტკიცებს: შეცდომა სწორედ ისეთია, რომ ბაიტები ყოველთვის გამოდის,
 * უბრალოდ მიმღები მათ ვერ შლის. ამიტომ აქ სამი სხვადასხვა ჯიშის
 * მტკიცებულებაა, თითოეული იმ ნაწილზე, სადაც ის ყველაზე ძლიერია.
 *
 * 1. დაშიფვრა: RFC 8291-ის ოფიციალური მაგალითი. ფიქსირებული გასაღებებით
 *    და მარილით შედეგი ბაიტამდე ცნობილია, ანუ შედარება ზუსტია.
 *
 * 2. worker: შეტყობინება ბრაუზერს CDP-ით მიეწოდება
 *    (`ServiceWorker.deliverPushMessage`) და მოწმდება, რომ `sw.js`-მა ის
 *    სწორად წაიკითხა და დახატა. FCM-ს გვერდს უვლის განზრახ: headless
 *    Chrome push სერვისთან რეგისტრაციას ვერ ახერხებს, ხოლო თავად FCM-ის
 *    მონაკვეთი Google-ის პასუხისმგებლობაა და ყველასთვის ერთია.
 *
 * 3. მარშრუტი და ბაზა: ნამდვილი HTTP და ნამდვილი Firestore.
 *
 * ბოლოს სატესტო მომხმარებელი და მისი გამოწერები იშლება.
 */
import { spawn } from "node:child_process";
import { createPublicKey, verify } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
/* ზუსტად ის მოდული, რომელსაც აპლიკაცია იყენებს. ასლი აქ უაზრო იქნებოდა:
   შემოწმება მაშინ ამოწმებს ასლს და არა იმას, რაც პროდაქშენში მუშაობს. */
import { encryptPayload, vapidAuthorization } from "./src/lib/push-protocol.mjs";

const PORT = 3100;
const BASE = `http://127.0.0.1:${PORT}`;
const DEBUG_PORT = 9227;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const TAG = "[e2e]";

let passed = 0;
let failed = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    console.log(`  ok   ${label}`);
    passed += 1;
  } else {
    console.log(`  FAIL ${label}`);
    console.log(`       მოველოდი: ${JSON.stringify(expected)}`);
    console.log(`       მივიღე:   ${JSON.stringify(actual)}`);
    failed += 1;
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(test, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await test().catch(() => false)) return true;
    await wait(250);
  }
  return false;
}

if (!process.env.VAPID_PRIVATE_KEY) {
  console.error("VAPID_PRIVATE_KEY აკლია. გაუშვი --env-file=.env.local");
  process.exit(1);
}

const vapidKeys = {
  publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY.trim(),
  privateKey: process.env.VAPID_PRIVATE_KEY.trim(),
  subject: process.env.VAPID_SUBJECT?.trim() || "mailto:info@all4kids.ge",
};

/* ==========================================================================
   1. დაშიფვრა RFC 8291-ის მაგალითზე
   ========================================================================== */

console.log("\n1. დაშიფვრა (RFC 8291-ის ოფიციალური მაგალითი)");

/* სტანდარტის მე-5 თავიდან, უცვლელად. მიმღების გასაღები, გამგზავნის
   ერთჯერადი გასაღები, მარილი და მოსალოდნელი შედეგი. */
const VECTOR = {
  plaintext: "When I grow up, I want to be a watermelon",
  p256dh:
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  ephemeralPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  expected:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

const encrypted = encryptPayload(
  { p256dh: VECTOR.p256dh, auth: VECTOR.auth },
  Buffer.from(VECTOR.plaintext),
  { salt: VECTOR.salt, ephemeralPrivate: VECTOR.ephemeralPrivate }
);

check(
  "დაშიფრული შედეგი სტანდარტის მაგალითს ბაიტამდე ემთხვევა",
  encrypted.toString("base64url"),
  VECTOR.expected
);

/* შემთხვევითობა მართლა შემთხვევითია: ორი გაშვება ერთსა და იმავეს არ
   უნდა იძლეოდეს, თორემ მარილი ან ერთჯერადი გასაღები სადმე გაიყინა. */
const first = encryptPayload({ p256dh: VECTOR.p256dh, auth: VECTOR.auth }, Buffer.from("x"));
const second = encryptPayload({ p256dh: VECTOR.p256dh, auth: VECTOR.auth }, Buffer.from("x"));
check("ორი გაშვება სხვადასხვა შედეგს იძლევა", first.equals(second), false);

/* ==========================================================================
   2. VAPID ხელმოწერა
   ========================================================================== */

console.log("\n2. VAPID ხელმოწერა");

const header = vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", vapidKeys);
check("ფორმატი სწორია", /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/.test(header), true);

const token = header.slice("vapid t=".length).split(", k=")[0];
const [headerPart, claimsPart, signaturePart] = token.split(".");
const claims = JSON.parse(Buffer.from(claimsPart, "base64url").toString());

check("მიმღები endpoint-ის დომენია", claims.aud, "https://fcm.googleapis.com");
check("საკონტაქტო მისამართი ჩაწერილია", claims.sub, vapidKeys.subject);
check("ვადა მომავალშია", claims.exp > Math.floor(Date.now() / 1000), true);
check("ვადა 24 საათს არ სცილდება", claims.exp - Math.floor(Date.now() / 1000) <= 86400, true);

/* ხელმოწერა ჩვენივე საჯარო გასაღებით უნდა მოწმდებოდეს: push სერვისი
   ზუსტად ამას აკეთებს, და თუ ეს ვერ გავიდა, გაგზავნა 401-ით დაბრუნდება. */
const publicBytes = Buffer.from(vapidKeys.publicKey, "base64url");
const publicKey = createPublicKey({
  key: {
    kty: "EC",
    crv: "P-256",
    x: publicBytes.subarray(1, 33).toString("base64url"),
    y: publicBytes.subarray(33, 65).toString("base64url"),
  },
  format: "jwk",
});
check(
  "ხელმოწერა საჯარო გასაღებით მოწმდება",
  verify(
    "sha256",
    Buffer.from(`${headerPart}.${claimsPart}`),
    { key: publicKey, dsaEncoding: "ieee-p1363" },
    Buffer.from(signaturePart, "base64url")
  ),
  true
);

/* ==========================================================================
   3. მარშრუტი, ბაზა და worker
   ========================================================================== */

if (!getApps().length) {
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

function listenersOn(port) {
  return new Promise((resolve) => {
    const netstat = spawn("netstat", ["-ano", "-p", "tcp"], {
      stdio: ["ignore", "pipe", "ignore"],
    });
    let out = "";
    netstat.stdout.on("data", (chunk) => (out += chunk));
    netstat.on("close", () => {
      const pids = new Set();
      for (const line of out.split(/\r?\n/)) {
        if (!/LISTENING/i.test(line)) continue;
        const parts = line.trim().split(/\s+/);
        if ((parts[1] ?? "").endsWith(`:${port}`)) {
          const pid = Number(parts[parts.length - 1]);
          if (pid > 0) pids.add(pid);
        }
      }
      resolve([...pids]);
    });
    netstat.on("error", () => resolve([]));
  });
}

async function killPort(port) {
  for (const pid of await listenersOn(port)) {
    await new Promise((resolve) => {
      const kill = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
      });
      kill.on("close", resolve);
      kill.on("error", resolve);
    });
  }
}

let nextId = 1;
const pending = new Map();
function send(ws, method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error(`${method}: პასუხი არ მოვიდა`));
    }, 20000);
  });
}
async function evaluate(ws, expression, awaitPromise = false) {
  const result = await send(ws, "Runtime.evaluate", {
    expression,
    awaitPromise,
    returnByValue: true,
  });
  return result.result.value;
}

const profile = mkdtempSync(join(tmpdir(), "a4k-push-"));
let server = null;
let chrome = null;
let ws = null;
let uid = null;

try {
  if ((await listenersOn(DEBUG_PORT)).length > 0) {
    throw new Error(`პორტი ${DEBUG_PORT} დაკავებულია, დახურეთ სხვა Chrome`);
  }

  console.log("\n3. მარშრუტი და ბაზა");
  server = spawn(
    process.execPath,
    [
      join("node_modules", "next", "dist", "bin", "next"),
      "start",
      "-p",
      String(PORT),
      "-H",
      "127.0.0.1",
    ],
    { stdio: "ignore" }
  );
  if (!(await until(async () => (await fetch(BASE + "/")).ok))) {
    throw new Error("სერვერი ვერ აეშვა");
  }

  const stamp = Date.now();
  const user = await auth.createUser({
    email: `e2e-push-${stamp}@example.com`,
    password: `pw-${stamp}`,
  });
  uid = user.uid;
  await db.collection("users").doc(uid).set({
    uid,
    email: user.email,
    displayName: `${TAG} push`,
    role: "customer",
    createdAt: stamp,
    updatedAt: stamp,
  });

  const custom = await auth.createCustomToken(uid);
  const exchange = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: custom, returnSecureToken: true }),
    }
  ).then((r) => r.json());
  const idToken = exchange.idToken;

  const subscription = {
    endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${stamp}`,
    keys: { p256dh: VECTOR.p256dh, auth: VECTOR.auth },
  };

  const anonymous = await fetch(BASE + "/api/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription),
  });
  check("ავტორიზაციის გარეშე არ გადის", anonymous.status, 401);

  const incomplete = await fetch(BASE + "/api/push", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  });
  check("გასაღებების გარეშე არ გადის", incomplete.status, 400);

  const foreign = await fetch(BASE + "/api/push", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ ...subscription, endpoint: "http://evil.example/x" }),
  });
  check("არა-https მისამართი არ გადის", foreign.status, 400);

  const saved = await fetch(BASE + "/api/push", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(subscription),
  });
  check("გამოწერა შეინახა", saved.status, 200);

  const subsRef = db.collection("users").doc(uid).collection("pushSubscriptions");
  check("ჩანაწერი ბაზაშია", (await subsRef.get()).size, 1);

  // იმავე მისამართის ხელახლა გაგზავნა დუბლიკატს არ უნდა ქმნიდეს
  await fetch(BASE + "/api/push", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(subscription),
  });
  check("ხელახლა გამოწერა დუბლიკატს არ ქმნის", (await subsRef.get()).size, 1);

  /* მოწყობილობების ჭერი: ყოველი შეტყობინება ყველა ჩანაწერზე ერთ HTTP
     მოთხოვნას ნიშნავს, ანუ შეუზღუდავი სია დროთა განმავლობაში ხარჯად
     იქცევა. */
  for (let index = 0; index < 6; index += 1) {
    await fetch(BASE + "/api/push", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({
        ...subscription,
        endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${stamp}-${index}`,
      }),
    });
  }
  check("მოწყობილობების ჭერი მუშაობს", (await subsRef.get()).size, 5);

  const removed = await fetch(BASE + "/api/push", {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${stamp}-5` }),
  });
  check("გამორთვა შლის ჩანაწერს", [removed.status, (await subsRef.get()).size], [200, 4]);

  /* --- worker --- */
  console.log("\n4. worker იღებს და ხატავს");

  chrome = spawn(
    CHROME,
    [
      "--headless=new",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--disable-gpu",
      "about:blank",
    ],
    { stdio: "ignore" }
  );
  if (
    !(await until(async () =>
      (await fetch(`http://localhost:${DEBUG_PORT}/json/version`)).ok
    ))
  ) {
    throw new Error("Chrome ვერ აეშვა");
  }

  const targets = await (await fetch(`http://localhost:${DEBUG_PORT}/json/list`)).json();
  ws = new WebSocket(targets.find((item) => item.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  ws.addEventListener("message", (message) => {
    const data = JSON.parse(message.data);
    if (!data.id || !pending.has(data.id)) return;
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(JSON.stringify(data.error)));
    else resolve(data.result);
  });

  await send(ws, "Page.enable");
  await send(ws, "Runtime.enable");
  await send(ws, "ServiceWorker.enable");
  await send(ws, "Browser.grantPermissions", {
    origin: BASE,
    permissions: ["notifications"],
  });

  await send(ws, "Page.navigate", { url: BASE + "/" });
  await wait(3500);
  const workerReady = await until(async () => {
    const value = await evaluate(
      ws,
      `navigator.serviceWorker.getRegistration('/').then(r => !!(r && r.active))`,
      true
    );
    return value === true;
  }, 20000);
  check("worker აქტიურია", workerReady, true);

  /* რეგისტრაციის id CDP-ს სჭირდება, რომ შეტყობინება ზუსტად ამ worker-ს
     მიაწოდოს. FCM-ს გვერდი განზრახ ევლება: headless Chrome push
     სერვისთან რეგისტრაციას ვერ ახერხებს, ხოლო `sw.js`-ის ქცევა სწორედ
     ის ნაწილია, რომელიც ჩვენ დავწერეთ. */
  const registrations = await send(ws, "ServiceWorker.enable").then(() =>
    new Promise((resolve) => {
      const handler = (message) => {
        const data = JSON.parse(message.data);
        if (data.method === "ServiceWorker.workerRegistrationUpdated") {
          const found = data.params.registrations.find((item) =>
            item.scopeURL.startsWith(BASE)
          );
          if (found) {
            ws.removeEventListener("message", handler);
            resolve(found.registrationId);
          }
        }
      };
      ws.addEventListener("message", handler);
      // მოვლენა უკვე შეიძლება გავიდა, ამიტომ ხელახლა ვრთავთ
      send(ws, "ServiceWorker.disable").then(() => send(ws, "ServiceWorker.enable"));
    })
  );

  await send(ws, "ServiceWorker.deliverPushMessage", {
    origin: BASE,
    registrationId: registrations,
    data: JSON.stringify({
      title: `${TAG} ახალი შეკვეთა`,
      body: `${TAG} შეამოწმეთ პანელი`,
      href: "/vendor/orders",
      tag: "order.paid",
    }),
  });

  const shown = await until(async () => {
    const value = await evaluate(
      ws,
      `navigator.serviceWorker.ready
        .then(r => r.getNotifications())
        .then(list => list.length)`,
      true
    );
    return value > 0;
  }, 15000);
  check("შეტყობინება დაიხატა", shown, true);

  const details = JSON.parse(
    await evaluate(
      ws,
      `navigator.serviceWorker.ready
        .then(r => r.getNotifications())
        .then(list => {
          const n = list[0];
          return JSON.stringify(n ? { title: n.title, body: n.body, tag: n.tag, href: n.data && n.data.href } : null);
        })`,
      true
    )
  );
  check("სათაური სწორია", details?.title, `${TAG} ახალი შეკვეთა`);
  check("ტექსტი სწორია", details?.body, `${TAG} შეამოწმეთ პანელი`);
  check("ბმული გადმოვიდა", details?.href, "/vendor/orders");
  check("tag გადმოვიდა", details?.tag, "order.paid");

  /* გაფუჭებული შიგთავსი worker-ს არ უნდა ტეხდეს: push სერვისიდან
     ნებისმიერი ბაიტი შეიძლება მოვიდეს. */
  await send(ws, "ServiceWorker.deliverPushMessage", {
    origin: BASE,
    registrationId: registrations,
    data: "არა JSON",
  });
  await wait(1500);
  const stillAlive = await evaluate(
    ws,
    `navigator.serviceWorker.getRegistration('/').then(r => !!(r && r.active))`,
    true
  );
  check("არასწორი შიგთავსი worker-ს არ ტეხს", stillAlive, true);
} finally {
  if (ws) ws.close();
  if (chrome) chrome.kill();
  if (server) {
    server.kill("SIGKILL");
    await killPort(PORT);
  }
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // პროფილის ნარჩენი შედეგს არ ცვლის
  }

  if (uid) {
    const subs = await db.collection("users").doc(uid).collection("pushSubscriptions").get();
    for (const doc of subs.docs) await doc.ref.delete();
    await db.collection("users").doc(uid).delete();
    await auth.deleteUser(uid).catch(() => {});
    console.log("\nსატესტო მონაცემები წაიშალა");
  }
}

console.log(`\nჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);
process.exit(failed > 0 ? 1 : 0);
