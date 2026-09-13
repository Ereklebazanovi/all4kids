/**
 * მორბენალი სტრიქონის შემოწმება ნამდვილ ბრაუზერში (ROADMAP C4).
 *
 * `npm run build` ამ ზოლზე ვერაფერს ამბობს: ანიმაცია, კურსორზე გაჩერება,
 * ფოკუსით გაჩერება, დაწკაპუნება მოძრავ ჩიპზე და `prefers-reduced-motion`
 * მხოლოდ ბრაუზერში არსებობს. ტიპების შემოწმება მათ ვერ ხედავს, ანუ
 * გატეხილი ზოლი ჩუმად გავიდოდა.
 *
 * რას ამოწმებს:
 *   1. ცარიელ სიაზე ზოლი საერთოდ არ არსებობს (არც placeholder, არც ცარიელი ყუთი)
 *   2. ჩანაწერები თეთრ კაფსულებად ჩნდება, ლენტას საკუთარი ფონი არ აქვს
 *   3. ლენტა უწყვეტია: ერთი რიგი ეკრანზე განიერია, ორივე ასლი ტოლია
 *   4. მხოლოდ მთავარ გვერდზეა (/products, /community და /blog სუფთაა)
 *   5. კურსორზე ჩერდება, ისარი მუქდება და დაწკაპუნება მისამართზე მიდის
 *   6. დაწკაპუნების შემდეგ ლენტა **არ** იყინება (ნამდვილი ბაგის რეგრესია)
 *   7. კლავიატურა: Tab ზოლამდე აღწევს, შემდეგი Tab ნამდვილ ბმულზე დგება
 *      და ლენტა უძრავ სიად იქცევა
 *   8. `prefers-reduced-motion`-ზე ლენტა ქრება და ჩიპები უძრავად ეწყობა
 *   9. მობილურზე ჩანს და გვერდს ჰორიზონტალურ სქროლს არ უჩენს
 *  10. ძველი ფორმატი (`string[]`) ავტომატურად ახალში გადადის, წაკითხვაზეც
 *      და შენახვაზეც
 *  11. ბრაუზერიდან დაკოპირებული სრული ბმული შიდა გზად ჩაიწერება, უცხო
 *      დომენი კი უარყოფილია
 *
 * გაშვება (**ბილდის შემდეგ**, პორტი 3100 თავისუფალი უნდა იყოს):
 *   npm run build
 *   node --env-file=.env.local marquee-check.mjs
 *
 * ტექსტებს ის დროებით ცვლის ნამდვილ ბაზაში და ბოლოს იმავეს აბრუნებს.
 * ჩაწერა API-ით ხდება და არა პირდაპირ Firestore-ში: `refreshCopy()` მხოლოდ
 * სერვერზე გამოიძახება, პირდაპირი ჩაწერა კი მთავარ გვერდს ნახევარი საათი
 * ძველ ტექსტს აჩვენებდა და შემოწმება არარსებულ ხარვეზს დაიჭერდა. ერთი
 * გამონაკლისი მეათე პუნქტია და ის განზრახაა, იხილეთ იქ.
 */

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

/* 127.0.0.1 და არა localhost: Windows-ზე localhost ორ მისამართად იშლება,
   Node IPv4-ს ცდის, Chrome კი IPv6-ს, და ისინი სხვადასხვა სერვერს ხვდებიან. */
const PORT = Number(process.env.PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DEBUG_PORT = Number(process.env.DEBUG_PORT ?? 9334);
const CHROME =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const SHOTS = process.env.SHOT_DIR ?? ".";

/* სატესტო ჩანაწერები. თუ სკრიპტი შუაზე გაწყდა და აღდგენა ვერ მოხერხდა,
   ჭდე მაშინვე ამბობს, რომ ისინი შემოწმებისაა და არა ადმინის.

   სამივე ჯიში განზრახ ერთად დგას: ბეიჯიანი ბმული, უბრალო ტექსტი
   ბეიჯისა და ბმულის გარეშე, და ბეიჯიანი ბმული სხვა მისამართზე. */
const TAG = "[e2e]";
const SAMPLE = [
  { text: `${TAG} უფასო მიტანა 100 ლარიდან`, badge: "მიტანა", href: "/products" },
  { text: `${TAG} ახალი მაღაზია: ნანუკას სათამაშოები` },
  { text: `${TAG} დაფაზე 12 ნივთი ელოდება პატრონს`, badge: "დაფა", href: "/community" },
];
const LEGACY = [`${TAG} ძველი ფორმატის ჩანაწერი`];

/* გატეხილი მილი სკრიპტს არ კლავს.

   ეს არ არის სიფრთხილე მარაგში: `node marquee-check.mjs | head -32` ერთხელ
   უკვე მოკლა სკრიპტი შუა გზაზე (EPIPE stdout-ზე), `finally` ბლოკამდე ვერ
   მივიდა და სატესტო ჩანაწერები ნამდვილ ბაზაში დარჩა. მომდევნო გაშვებამ
   ისინი „ძველ ტექსტებად" ჩათვალა და ბოლოს ისევ ჩაწერა. სკრიპტი, რომელიც
   ცოცხალ მონაცემს ცვლის, დაბეჭდვის ჩავარდნით არ უნდა კვდებოდეს. */
process.stdout.on("error", () => {});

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

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(test, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await test().catch(() => false)) return true;
    await wait(250);
  }
  return false;
}

/* ---------- სერვერი ---------- */

let server = null;

/** ვინ უსმენს ამ პორტს. `netstat`, რომ დამატებითი დამოკიდებულება არ გაჩნდეს */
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
        if (!(parts[1] ?? "").endsWith(`:${port}`)) continue;
        const pid = Number(parts[parts.length - 1]);
        if (Number.isInteger(pid) && pid > 0) pids.add(pid);
      }
      resolve([...pids]);
    });
    netstat.on("error", () => resolve([]));
  });
}

async function killPid(pid) {
  await new Promise((resolve) => {
    const kill = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
    kill.on("close", resolve);
    kill.on("error", resolve);
  });
}

async function startServer() {
  /* `node next` პირდაპირ და არა `npx` shell-ით: shell-ის შემთხვევაში
     `server.pid` cmd.exe-ს ეკუთვნის და ნამდვილი სერვერი ობლად რჩება. */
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
  const up = await until(async () => (await fetch(BASE_URL + "/")).ok);
  if (!up) throw new Error("სერვერი ვერ აეშვა");
}

async function stopServer() {
  if (!server) return;
  const child = server;
  server = null;
  await killPid(child.pid);
  child.kill("SIGKILL");
  for (const pid of await listenersOn(PORT)) await killPid(pid);
}

/* ---------- ბრაუზერი ---------- */

let ws = null;
let nextId = 1;
const pending = new Map();

function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error(`${method}: პასუხი არ მოვიდა`));
    }, 20000);
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {
    expression: `JSON.stringify((() => { ${expression} })())`,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? "შეცდომა გვერდზე");
  }
  return JSON.parse(result.result.value ?? "null");
}

async function goto(path) {
  await send("Page.navigate", { url: BASE_URL + path });
  await wait(1200);
  await until(async () => evaluate("return document.readyState === 'complete'"), 15000);
}

async function pressTab() {
  const key = { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 };
  await send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...key });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
}

async function moveMouse(x, y) {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none" });
  await wait(150);
}

async function clickAt(x, y) {
  const base = { x, y, button: "left", clickCount: 1 };
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...base });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...base });
  await wait(1500);
}

async function shot(name) {
  const data = await send("Page.captureScreenshot", { format: "png" });
  const file = join(SHOTS, name);
  writeFileSync(file, Buffer.from(data.data, "base64"));
  return file;
}

/** ზოლი ეკრანის შუაში, ანიმაციის გარეშე.

    `behavior: "instant"` აუცილებელია: `globals.css` html-ს `scroll-behavior:
    smooth`-ს აძლევს, ანუ ჩვეულებრივი `scrollIntoView` სქროლს ანიმაციით
    აკეთებს. კოორდინატები მაშინ სქროლის შუაში იზომება, კურსორი კი უკვე სხვა
    ადგილას ეშვება: ზოლი არ ჩერდება და მიზეზი CSS-ს მიეწერება. */
async function scrollToMarquee() {
  await evaluate(`
    document.querySelector(".marquee")?.scrollIntoView({ block: "center", behavior: "instant" });
    return true;
  `);
  await wait(300);
}

/** ზოლის მდგომარეობა ერთი გამოძახებით */
const STATE = `
  const root = document.querySelector(".marquee");
  if (!root) {
    return {
      present: false,
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  }
  const track = root.querySelector("[data-track]");
  const plain = root.querySelector("[data-plain]");
  const rows = [...track.children];
  const trackStyle = getComputedStyle(track);
  const pill = track.querySelector("li > *");
  const pillStyle = pill ? getComputedStyle(pill) : null;
  const active = document.activeElement;
  /* ბეიჯი ფერადი ფონით იცნობა და არა პოზიციით: ჩიპში ტექსტიც span-ია, ანუ
     „პირველი span" უბეიჯო ჩიპსაც დათვლიდა. ძებნა ჩიპის შიგნით მიდის
     (li > * > span), თორემ თავად ჩიპის თეთრი გარსიც ფონიანი span-ია. */
  const badges = [...root.querySelectorAll("[data-plain] li > * > span")].filter(
    (node) => getComputedStyle(node).backgroundColor !== "rgba(0, 0, 0, 0)"
  );
  return {
    present: true,
    height: Math.round(root.getBoundingClientRect().height),
    bandBackground: getComputedStyle(root).backgroundColor,
    label: root.getAttribute("aria-label"),
    tabIndex: root.tabIndex,
    trackAriaHidden: track.getAttribute("aria-hidden"),
    trackDisplay: trackStyle.display,
    playState: trackStyle.animationPlayState,
    duration: trackStyle.animationDuration,
    rows: rows.length,
    rowsEqual: rows.length === 2 && rows[0].scrollWidth === rows[1].scrollWidth,
    rowCoversViewport: rows.length > 0 && rows[0].scrollWidth >= root.clientWidth,
    pillBackground: pillStyle ? pillStyle.backgroundColor : null,
    pillRadius: pillStyle ? Math.round(parseFloat(pillStyle.borderTopLeftRadius)) : 0,
    pillShadow: pillStyle ? pillStyle.boxShadow !== "none" : false,
    /* ბეიჯი ფერადი ფონით იცნობა და არა პოზიციით: ჩიპში ტექსტიც span-ია,
       ანუ „პირველი span" უბეიჯო ჩიპსაც დათვლიდა. უკუტირე აქ არ ეწერება,
       ეს ბლოკი თავად template literal-ის შიგნითაა. */
    badges: badges.length,
    badgeBackground: badges.length ? getComputedStyle(badges[0]).backgroundColor : null,
    plainLinks: [...plain.querySelectorAll("a")].map((link) => ({
      href: link.getAttribute("href"),
      tabIndex: link.tabIndex,
    })),
    trackLinkTabIndexes: [
      ...new Set([...track.querySelectorAll("a")].map((link) => link.tabIndex)),
    ],
    plainVisible: plain.getBoundingClientRect().height > 4,
    plainText: plain.innerText.replace(/\\s+/g, " ").trim(),
    text: root.innerText.replace(/\\s+/g, " ").trim(),
    focusedTag: active ? active.tagName.toLowerCase() : null,
    focusedHref: active ? active.getAttribute("href") : null,
    focusInPlain: Boolean(active && plain.contains(active)),
    pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
  };
`;

const state = () => evaluate(STATE);

/* ---------- Firebase ---------- */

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
const copyDoc = db.collection("settings").doc("copy");

async function idTokenFor(uid) {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const customToken = await auth.createCustomToken(uid);
  const data = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    }
  ).then((response) => response.json());
  if (!data.idToken) throw new Error("ტოკენი ვერ მივიღე");
  return data.idToken;
}

/** დროებითი ადმინი: შემოწმებას ნამდვილი უფლება სჭირდება და არა ღიობი */
async function makeAdmin() {
  const stamp = Date.now();
  const email = `e2e-marquee-${stamp}@example.com`;
  const user = await auth.createUser({ email, password: `Pw-${stamp}!` });
  await db.collection("users").doc(user.uid).set({
    uid: user.uid,
    email,
    displayName: `${TAG} ზოლი`,
    role: "superadmin",
    createdAt: stamp,
    updatedAt: stamp,
  });
  return { uid: user.uid, token: await idTokenFor(user.uid) };
}

/** შენახვის ცდა, რომელსაც უარიც პასუხად მიაჩნია */
async function saveCopyRaw(bearer, copy) {
  const response = await fetch(`${BASE_URL}/api/admin/copy`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
    body: JSON.stringify(copy),
  });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, error: body.error ?? "" };
}

/** ტექსტების შენახვა API-ით, ანუ ისე, როგორც ადმინი ინახავს */
async function saveCopy(bearer, copy) {
  const response = await fetch(`${BASE_URL}/api/admin/copy`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
    body: JSON.stringify(copy),
  });
  if (!response.ok) {
    throw new Error(`ტექსტები ვერ შეინახა: ${response.status} ${await response.text()}`);
  }
  await wait(600);
}

/* ---------- გაშვება ---------- */

const profile = mkdtempSync(join(tmpdir(), "a4k-marquee-"));
let chrome = null;
let admin = null;
let original = null;
let token = null;

try {
  if ((await listenersOn(DEBUG_PORT)).length > 0) {
    throw new Error(`პორტი ${DEBUG_PORT} დაკავებულია. დახურეთ სხვა Chrome.`);
  }

  /* ძველი ტექსტები ჯერ ვინახავთ: ბოლოს ზუსტად ისინი ბრუნდება */
  const snap = await copyDoc.get();
  const current = snap.exists ? snap.data() : {};
  original = {
    heroTitleLine1: current.heroTitleLine1 ?? "",
    heroTitleLine2: current.heroTitleLine2 ?? "",
    heroSubtitle: current.heroSubtitle ?? "",
    communityTitle: current.communityTitle ?? "",
    communityDescription: current.communityDescription ?? "",
    categoriesSectionTitle: current.categoriesSectionTitle ?? "",
    latestProductsSectionTitle: current.latestProductsSectionTitle ?? "",
    catalogDefaultTitle: current.catalogDefaultTitle ?? "",
    marqueeItems: Array.isArray(current.marqueeItems) ? current.marqueeItems : [],
  };
  console.log(`ძველი ჩანაწერები: ${JSON.stringify(original.marqueeItems)}`);

  console.log("სერვერი იშვება");
  await startServer();
  admin = await makeAdmin();
  token = admin.token;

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
  const ready = await until(
    async () => (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)).ok
  );
  if (!ready) throw new Error("Chrome ვერ აეშვა");

  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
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
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  /* ბრაუზერის ქეში გამორთული უნდა იყოს, თორემ შემოწმება ცრუდ ვარდება.

     მთავარი გვერდი ISR-ია და `cache-control`-ით მიდის, ანუ Chrome-ს მისი
     ასლი უკვე უდევს. ტექსტების შენახვის შემდეგ სერვერი უკვე ახალ HTML-ს
     გასცემს, ბრაუზერი კი იმავე მისამართზე ძველს ხატავს: ზოლი „არ ჩანს"
     და მიზეზი კომპონენტს მიეწერება, რომელსაც არაფერი სჭირს. */
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  /* --- 1. ცარიელი სია --- */
  console.log("\n1. ცარიელი სია");
  await saveCopy(token, { ...original, marqueeItems: [] });
  await goto("/");
  check("ზოლი არ არსებობს", (await state()).present, false);
  check(
    "ცარიელი ყუთიც არ დარჩა",
    await evaluate("return document.querySelectorAll('[data-track]').length"),
    0
  );

  /* --- 2. ჩანაწერები კაფსულებად --- */
  console.log("\n2. სამი ჩანაწერი");
  await saveCopy(token, { ...original, marqueeItems: SAMPLE });
  await goto("/");
  const live = await state();
  check("ზოლი ჩანს", live.present, true);
  check("ანიმაცია მიდის", live.playState, "running");
  /* ხანგრძლივობას სერვერი ითვლის ჩანაწერების სიგრძიდან. `30s` აქ ჩავარდნაა
     და არა დამთხვევა: ზუსტად ის რიცხვია, რომელიც `globals.css`-ში დგას
     მაშინ, როცა `--marquee-seconds` საერთოდ არ მოვიდა. */
  check(
    "ხანგრძლივობა სერვერიდან მოვიდა",
    live.present && live.duration !== "30s" && live.duration !== "0s",
    true
  );
  check("ლენტას საკუთარი ფონი არ აქვს", live.bandBackground, "rgba(0, 0, 0, 0)");
  check("ჩიპი თეთრია", live.pillBackground, "rgb(255, 255, 255)");
  check("ჩიპი სრულად მომრგვალებულია", live.pillRadius >= 100, true);
  check("ჩიპს ჩრდილი აქვს", live.pillShadow, true);
  check("ორი ბეიჯი", live.badges, 2);
  check("ბეიჯი leaf-100-ზეა", live.badgeBackground, "rgb(228, 248, 201)");
  check("ორი ასლი", live.rows, 2);
  check("ასლები ტოლია (ნახტომი არ იქნება)", live.rowsEqual, true);
  check("ერთი რიგი ეკრანზე განიერია", live.rowCoversViewport, true);
  check("ლენტა წამკითხველისთვის დამალულია", live.trackAriaHidden, "true");
  check("ლენტის ბმულები კლავიატურის რიგში არ დგანან", live.trackLinkTabIndexes, [-1]);
  check("ნამდვილი ბმულები ორია და რიგში დგანან", live.plainLinks, [
    { href: "/products", tabIndex: 0 },
    { href: "/community", tabIndex: 0 },
  ]);
  check("სექციას სახელი აქვს", live.label, "საიტის სიახლეები");
  check("კლავიატურით მისაწვდომია", live.tabIndex, 0);
  check("ნამდვილი სია უხილავია (ლენტა ხატავს)", live.plainVisible, false);
  check(
    "ნამდვილი სია სამივე ჩანაწერს შეიცავს",
    SAMPLE.every((item) => live.plainText.includes(item.text)),
    true
  );
  check("ბეიჯი ეკრანზე იკითხება", live.text.includes("მიტანა"), true);
  check("გვერდს ჰორიზონტალური სქროლი არ გაუჩნდა", live.pageOverflow, false);

  await scrollToMarquee();
  console.log(`   სკრინშოტი: ${await shot("marquee-desktop.png")}`);

  /* --- 3. მხოლოდ მთავარ გვერდზე --- */
  console.log("\n3. სხვა გვერდები");
  for (const path of ["/products", "/community", "/blog"]) {
    await goto(path);
    check(`${path} სუფთაა`, (await state()).present, false);
  }

  /* --- 4. კურსორი --- */
  console.log("\n4. კურსორზე ჩერდება");
  await goto("/");
  await scrollToMarquee();
  const box = await evaluate(`
    const root = document.querySelector(".marquee");
    const rect = root.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + rect.height / 2);
    return { x, y, onTarget: root.contains(document.elementFromPoint(x, y)) };
  `);
  check("კურსორის წერტილი ზოლზე მოდის", box.onTarget, true);
  await moveMouse(box.x, box.y);
  check("კურსორის ქვეშ გაჩერდა", (await state()).playState, "paused");

  /* --- 5. დაწკაპუნება ---
     ჩიპი ლენტაშია, ანუ `aria-hidden`-ის შიგნით და `tabindex="-1"`-ით.
     ეს თაგვს არ ეხება: ვინც ხედავს, ის უნდა აწკაპუნებდეს. სამიზნე
     გაჩერების შემდეგ იზომება, თორემ ის კოორდინატებიდან გაირბენს.

     სამიზნე ნებისმიერი ბმულია და არა კონკრეტული მისამართი. ერთ მისამართზე
     დაჟინება შემოწმებას ციკლის ფაზაზე აბამდა: ბოლო გაშვებაზე ერთადერთი
     კანდიდატი ეკრანის კიდიდან ექვს პიქსელში იდგა და გამოირიცხა, ანუ
     ტესტი ჩავარდა იქ, სადაც პროდუქტს არაფერი სჭირდა. ორ სხვადასხვა
     ბმულს შორის მანძილი რიგის სიგრძეზე მცირეა, ანუ ნებისმიერ ფაზაზე
     ერთი მაინც სრულად ჩანს. */
  console.log("\n5. მოძრავ ჩიპზე დაწკაპუნება");
  const target = await evaluate(`
    const root = document.querySelector(".marquee");
    const band = root.getBoundingClientRect();
    const links = [...root.querySelectorAll("[data-track] a[href]")];
    for (const link of links) {
      const rect = link.getBoundingClientRect();
      if (rect.width === 0 || rect.left < band.left || rect.right > band.right) continue;
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);
      const hit = document.elementFromPoint(x, y);
      // ნიშანი, რომ იმავე ბმულს მოგვიანებით ისრის ფერისთვის მივწვდეთ
      link.setAttribute("data-check-target", "");
      /* „მოსვენებული" ფერი სხვა ჩიპზე იზომება და არა ამაზე: კურსორი ამ
         წუთში ზოლზე დგას (გაჩერებისთვის), ანუ სამიზნე ჩიპი შეიძლება
         სწორედ მის ქვეშ იყოს. პირველმა გაზომვამ ზუსტად ეს აჩვენა. */
      const other = links.find((item) => item !== link);
      return {
        x,
        y,
        href: link.getAttribute("href"),
        onTarget: link === hit || link.contains(hit),
        arrowRest: other ? getComputedStyle(other.querySelector("svg")).color : null,
      };
    }
    /* ვერ მოძებნა: დიაგნოსტიკა და არა უბრალოდ null. ჩავარდნა უნდა ამბობდეს,
       რა ნახა, თორემ მიზეზის ძებნა თავიდან იწყება. */
    return {
      found: false,
      band: { left: Math.round(band.left), right: Math.round(band.right) },
      links: links.map((link) => {
        const rect = link.getBoundingClientRect();
        return {
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
        };
      }),
    };
  `);
  check("ხილული ბმული მოიძებნა", target?.found !== false, true);
  if (target?.found === false) console.log(`       ${JSON.stringify(target)}`);
  if (target && target.found !== false) {
    check("დაწკაპუნების წერტილი ბმულზე მოდის", target.onTarget, true);
    check("უჰოვერო ჩიპის ისარი gray-400-ია", target.arrowRest, "rgb(154, 166, 182)");
    await moveMouse(target.x, target.y);
    check(
      "კურსორის ქვეშ ისარი primary-600-ზე გადადის",
      await evaluate(
        'return getComputedStyle(document.querySelector("[data-check-target] svg")).color'
      ),
      "rgb(92, 36, 188)"
    );
    await clickAt(target.x, target.y);
    check(
      `ბმულმა ${target.href}-ზე გადაიყვანა`,
      await evaluate("return location.pathname"),
      target.href
    );
  }

  /* --- 6. დაწკაპუნების შემდეგ ისევ მიდის ---

     ნამდვილი ბაგის რეგრესია. თაგვით დაწკაპუნება ფოკუსს ტოვებს: ჩიპის
     ბმულზე ან თავად სექციაზე, რადგან მას `tabindex` აქვს და ბრაუზერი
     არაფოკუსირებად ადგილზე დაწკაპუნებისას უახლოეს ფოკუსირებად წინაპარს
     აფოკუსებს. `:focus-within`-ზე დამოკიდებული პაუზა ამას კლავიატურად
     კითხულობდა და ლენტა ერთი დაწკაპუნების შემდეგ სამუდამოდ იყინებოდა.

     შემოწმება უბმულო ჩიპზე აწკაპუნებს განზრახ: ბმული გვერდს შეცვლიდა და
     გაყინვას ვერავინ დაინახავდა. ორივე მტკიცება ერთად აზრიანია: ფოკუსი
     მართლა სექციაზეა (ანუ ძველი წესი აქ ჩავარდებოდა) და მაინც მიდის. */
  console.log("\n6. დაწკაპუნების შემდეგ ლენტა არ იყინება");
  await goto("/");
  await scrollToMarquee();
  const plainPill = await evaluate(`
    const root = document.querySelector(".marquee");
    const band = root.getBoundingClientRect();
    for (const pill of root.querySelectorAll("[data-track] li > span")) {
      const rect = pill.getBoundingClientRect();
      if (rect.width === 0 || rect.left < band.left || rect.right > band.right) continue;
      return {
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
      };
    }
    return null;
  `);
  check("უბმულო ჩიპი მოიძებნა", plainPill !== null, true);
  if (plainPill) {
    await moveMouse(plainPill.x, plainPill.y);
    await clickAt(plainPill.x, plainPill.y);
    check("დაწკაპუნებამ გვერდი არ შეცვალა", await evaluate("return location.pathname"), "/");
    check(
      "ფოკუსი სექციაზე დარჩა (ძველი წესი სწორედ ამას იჭერდა)",
      await evaluate('return document.activeElement === document.querySelector(".marquee")'),
      true
    );
    await moveMouse(5, 5);
    check("კურსორის მოშორების შემდეგ ისევ მიდის", (await state()).playState, "running");
  }

  /* --- 7. კლავიატურა ---
     ნამდვილი Tab და არა `focus()`: კითხვა ისაა, მიაღწევს თუ არა მას
     კლავიატურით მოსიარულე ადამიანი, და არა ის, აქვს თუ არა CSS-ს წესი. */
  console.log("\n7. კლავიატურა");
  await goto("/");
  await scrollToMarquee();
  await evaluate("document.activeElement?.blur(); return true");
  let reached = false;
  const trail = [];
  for (let i = 0; i < 90 && !reached; i += 1) {
    await pressTab();
    const step = await evaluate(`
      const active = document.activeElement;
      return {
        hit: active === document.querySelector(".marquee"),
        tag: active ? active.tagName.toLowerCase() : null,
        label: active ? (active.getAttribute("aria-label") ?? active.textContent ?? "").slice(0, 24) : "",
        scrollY: Math.round(scrollY),
      };
    `);
    trail.push(step);
    reached = step.hit === true;
  }
  check("Tab-ით ზოლამდე მივდივართ", reached, true);
  if (!reached) console.log(`       ბოლო ნაბიჯები: ${JSON.stringify(trail.slice(-5))}`);
  check("ფოკუსზე გაჩერდა", (await state()).playState, "paused");

  await pressTab();
  const onLink = await state();
  check("შემდეგი Tab ნამდვილ ბმულზე დგება", onLink.focusedTag, "a");
  check("ბმული ნამდვილი სიიდანაა", onLink.focusInPlain, true);
  check("პირველი ბმული კატალოგისაა", onLink.focusedHref, "/products");
  check("ლენტა გაქრა", onLink.trackDisplay, "none");
  check("ჩიპები უძრავად ჩანს", onLink.plainVisible, true);
  /* ფოკუსირებული ბმული ნამდვილი, დახატული ჩიპი უნდა იყოს და არა ის ერთი
     პიქსელი, რომელშიც სია უფოკუსოდ ზის: სწორედ ეს ერთი პიქსელია ის
     ხაფანგი, რომლისთვისაც `:focus-within` დაიწერა.

     ეკრანის ხილვადობა („viewport-ში ჩანს თუ არა") აქ განზრახ არ იზომება:
     headless Chrome სინთეზურ Tab-ზე ფოკუსირებულ ელემენტამდე არ ასქროლებს
     (გაზომილია: ვიტრინის ჩიპებზე ფოკუსის დროსაც კი scrollY 2974-ზე იდგა),
     ანუ ასეთი მტკიცება ბრაუზერის ემულაციას ამოწმებდა და არა გვერდს. */
  const focusBox = await evaluate(`
    const band = document.querySelector(".marquee").getBoundingClientRect();
    const rect = document.activeElement.getBoundingClientRect();
    return {
      insideBand:
        rect.width > 20 &&
        rect.height > 10 &&
        rect.top >= band.top - 1 &&
        rect.bottom <= band.bottom + 1,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  `);
  check("ფოკუსირებული ბმული ნამდვილი ჩიპია ზოლის შიგნით", focusBox.insideBand, true);
  if (!focusBox.insideBand) console.log(`       ${JSON.stringify(focusBox)}`);
  await scrollToMarquee();
  console.log(`   სკრინშოტი: ${await shot("marquee-keyboard.png")}`);

  /* --- 8. მოძრაობის გამორთვა --- */
  console.log("\n8. prefers-reduced-motion");
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await goto("/");
  const still = await state();
  check("ზოლი ისევ ჩანს", still.present, true);
  check("ლენტა გამორთულია", still.trackDisplay, "none");
  check("ჩიპები უძრავად ჩანს", still.plainVisible, true);
  check(
    "სამივე ჩანაწერი ეკრანზეა",
    SAMPLE.every((item) => still.plainText.includes(item.text)),
    true
  );
  await scrollToMarquee();
  console.log(`   სკრინშოტი: ${await shot("marquee-reduced-motion.png")}`);
  await send("Emulation.setEmulatedMedia", { features: [] });

  /* --- 9. მობილური --- */
  console.log("\n9. მობილური (390x844)");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    mobile: true,
  });
  await goto("/");
  const mobile = await state();
  check("ზოლი ჩანს", mobile.present, true);
  check("ანიმაცია მიდის", mobile.playState, "running");
  check("ერთი რიგი ეკრანზე განიერია", mobile.rowCoversViewport, true);
  check("გვერდს ჰორიზონტალური სქროლი არ გაუჩნდა", mobile.pageOverflow, false);
  await scrollToMarquee();
  console.log(`   სკრინშოტი: ${await shot("marquee-mobile.png")}`);
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  /* --- 10. ძველი ფორმატი ---

     ორი გზა უნდა უძლებდეს `string[]`-ს და ორივე აქ იზომება.

     წაკითხვა: ჩანაწერები პირდაპირ Firestore-ში იწერება, API-ის გვერდის
     ავლით. ეს ერთადერთი ადგილია, სადაც ეს გამართლებულია: API ჩაწერისას
     ისედაც გადაიყვანდა ფორმატს და შემოწმებას სათქმელი აღარ ექნებოდა.
     ქეში წინა შენახვამ უკვე ჩამოაგდო, ანუ მომდევნო მოთხოვნა ბაზას
     დაელოდება და სწორედ ამ დოკუმენტს წაიკითხავს.

     შენახვა: იგივე მასივი API-ს მიდის და ბაზაში ობიექტებად ჯდება. */
  console.log("\n10. ძველი ფორმატი (string[])");
  await saveCopy(token, { ...original, marqueeItems: SAMPLE });
  await copyDoc.update({ marqueeItems: LEGACY });
  await goto("/");
  const legacy = await state();
  check("ძველი ჩანაწერი გამოჩნდა", legacy.plainText.includes(LEGACY[0]), true);
  check("ის ჩვეულებრივი ჩიპია", legacy.pillBackground, "rgb(255, 255, 255)");
  check("ბმული არ გამოუგონია", legacy.plainLinks, []);

  await saveCopy(token, { ...original, marqueeItems: LEGACY });
  const stored = (await copyDoc.get()).data().marqueeItems;
  check("შენახვისას ობიექტად გადავიდა", stored, [{ text: LEGACY[0] }]);

  /* --- 11. ბმულის გასწორება ---

     ჩანაწერს ფაუნდერი წერს და ბრაუზერიდან სრულ ბმულს აკოპირებს. სამივე
     ფორმა ერთსა და იმავე გვერდზე მიდის, ანუ სამივე უნდა მუშაობდეს, ხოლო
     შეცდომა მხოლოდ მაშინ, როცა ბმული სხვა საიტზე მიდის. */
  console.log("\n11. ბმულის გასწორება");
  await saveCopy(token, {
    ...original,
    marqueeItems: [
      { text: `${TAG} სრული მისამართი`, href: "https://all4kids.ge/products" },
      { text: `${TAG} დომენი სქემის გარეშე`, href: "all4kids.ge/community" },
      { text: `${TAG} მხოლოდ სახელი`, href: "products" },
    ],
  });
  check(
    "სამივე ფორმა შიდა გზად ჩაიწერა",
    (await copyDoc.get()).data().marqueeItems.map((item) => item.href),
    ["/products", "/community", "/products"]
  );
  await goto("/");
  check(
    "ეკრანზეც იგივე ბმულებია",
    (await state()).plainLinks.map((link) => link.href),
    ["/products", "/community", "/products"]
  );

  const foreign = await saveCopyRaw(token, {
    ...original,
    marqueeItems: [{ text: `${TAG} უცხო ბმული`, href: "https://google.com/search" }],
  });
  check("უცხო დომენი უარყოფილია", foreign.status, 400);
  check("შეცდომა ამბობს, რა უნდა გაკეთდეს", foreign.error.includes("all4kids.ge"), true);
} catch (error) {
  console.error("\nშემოწმება გაწყდა:", error.message);
  failed += 1;
} finally {
  /* ტექსტები ყოველთვის ბრუნდება. სანამ სერვერი დგას, API-ით: პირდაპირი
     ჩაწერა ქეშს გვერდს აუვლიდა და სატესტო ზოლი ნახევარ საათს დარჩებოდა. */
  if (original) {
    try {
      if (token && server) await saveCopy(token, original);
      else await copyDoc.update({ marqueeItems: original.marqueeItems });
      console.log("\nძველი ტექსტები დაბრუნდა");
    } catch (error) {
      console.error(
        "ტექსტები ვერ დაბრუნდა, დააბრუნეთ ხელით:",
        JSON.stringify(original.marqueeItems),
        error.message
      );
      failed += 1;
    }
  }
  if (admin) {
    await auth.deleteUser(admin.uid).catch(() => {});
    await db.collection("users").doc(admin.uid).delete().catch(() => {});
  }
  if (ws) ws.close();
  if (chrome) {
    chrome.kill("SIGKILL");
    for (const pid of await listenersOn(DEBUG_PORT)) await killPid(pid);
  }
  await stopServer();
  rmSync(profile, { recursive: true, force: true });
}

console.log(`\nგავიდა: ${passed}, ჩავარდა: ${failed}`);
process.exit(failed > 0 ? 1 : 0);
