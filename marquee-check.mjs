/**
 * მორბენალი სტრიქონის შემოწმება ნამდვილ ბრაუზერში (ROADMAP C4).
 *
 * `npm run build` ამ ზოლზე ვერაფერს ამბობს: ანიმაცია, კურსორზე გაჩერება,
 * ფოკუსით გაჩერება და `prefers-reduced-motion` მხოლოდ ბრაუზერში არსებობს.
 * ტიპების შემოწმება მათ ვერ ხედავს, ანუ გატეხილი ზოლი ჩუმად გავიდოდა.
 *
 * რას ამოწმებს:
 *   1. ცარიელ სიაზე ზოლი საერთოდ არ არსებობს (არც placeholder, არც ცარიელი ყუთი)
 *   2. ჩანაწერების შენახვის შემდეგ ის მთავარ გვერდზე ჩნდება და მოძრაობს
 *   3. ლენტა უწყვეტია: ერთი რიგი ეკრანზე განიერია, ორივე ასლი ტოლია
 *   4. მხოლოდ მთავარ გვერდზეა (/products, /community და /blog სუფთაა)
 *   5. კურსორზე ჩერდება და კურსორის გაშვებაზე ისევ იწყებს
 *   6. კლავიატურით მიიღწევა Tab-ით და ფოკუსზე ჩერდება
 *   7. `prefers-reduced-motion`-ზე ლენტა ქრება და ტექსტი უძრავად ჩანს
 *   8. მობილურზე ჩანს და გვერდს ჰორიზონტალურ სქროლს არ უჩენს
 *
 * გაშვება (**ბილდის შემდეგ**, პორტი 3100 თავისუფალი უნდა იყოს):
 *   npm run build
 *   node --env-file=.env.local marquee-check.mjs
 *
 * ტექსტებს ის დროებით ცვლის ნამდვილ ბაზაში და ბოლოს იმავეს აბრუნებს.
 * ჩაწერა API-ით ხდება და არა პირდაპირ Firestore-ში: `refreshCopy()` მხოლოდ
 * სერვერზე გამოიძახება, პირდაპირი ჩაწერა კი მთავარ გვერდს ნახევარი საათი
 * ძველ ტექსტს აჩვენებდა და შემოწმება არარსებულ ხარვეზს დაიჭერდა.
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
   ჭდე მაშინვე ამბობს, რომ ისინი შემოწმებისაა და არა ადმინის. */
const TAG = "[e2e]";
const SAMPLE = [
  `${TAG} უფასო მიტანა 100 ლარიდან`,
  `${TAG} ახალი მაღაზია: ნანუკას სათამაშოები`,
  `${TAG} დაფაზე 12 ნივთი ელოდება პატრონს`,
];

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
  return JSON.parse(result.result.value);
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

async function shot(name) {
  const data = await send("Page.captureScreenshot", { format: "png" });
  const file = join(SHOTS, name);
  writeFileSync(file, Buffer.from(data.data, "base64"));
  return file;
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
  const style = getComputedStyle(track);
  const box = root.getBoundingClientRect();
  return {
    present: true,
    height: Math.round(box.height),
    label: root.getAttribute("aria-label"),
    tabIndex: root.tabIndex,
    trackAriaHidden: track.getAttribute("aria-hidden"),
    trackDisplay: style.display,
    playState: style.animationPlayState,
    duration: style.animationDuration,
    rows: rows.length,
    rowsEqual: rows.length === 2 && rows[0].scrollWidth === rows[1].scrollWidth,
    rowCoversViewport: rows.length > 0 && rows[0].scrollWidth >= root.clientWidth,
    plainVisible: plain.getBoundingClientRect().height > 4,
    plainText: plain.innerText.replace(/\\s+/g, " ").trim(),
    text: root.innerText.replace(/\\s+/g, " ").trim(),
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
  const snap = await db.collection("settings").doc("copy").get();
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

  /* --- 2. ჩანაწერებით --- */
  console.log("\n2. სამი ჩანაწერი");
  await saveCopy(token, { ...original, marqueeItems: SAMPLE });
  await goto("/");
  const live = await state();
  check("ზოლი ჩანს", live.present, true);
  check("სიმაღლე გონივრულია (30-64px)", live.height >= 30 && live.height <= 64, true);
  check("ანიმაცია მიდის", live.playState, "running");
  /* ხანგრძლივობას სერვერი ითვლის ჩანაწერების სიგრძიდან. `30s` აქ ჩავარდნაა
     და არა დამთხვევა: ზუსტად ის რიცხვია, რომელიც `globals.css`-ში დგას
     მაშინ, როცა `--marquee-seconds` საერთოდ არ მოვიდა. */
  check(
    "ხანგრძლივობა სერვერიდან მოვიდა",
    live.present && live.duration !== "30s" && live.duration !== "0s",
    true
  );
  check("ორი ასლი", live.rows, 2);
  check("ასლები ტოლია (ნახტომი არ იქნება)", live.rowsEqual, true);
  check("ერთი რიგი ეკრანზე განიერია", live.rowCoversViewport, true);
  check("ლენტა წამკითხველისთვის დამალულია", live.trackAriaHidden, "true");
  check("სექციას სახელი აქვს", live.label, "საიტის სიახლეები");
  check("კლავიატურით მისაწვდომია", live.tabIndex, 0);
  check("ნამდვილი სია უხილავია (ლენტა ხატავს)", live.plainVisible, false);
  check(
    "ნამდვილი სია სამივე ჩანაწერს შეიცავს",
    SAMPLE.every((item) => live.plainText.includes(item)),
    true
  );
  check("ჩანაწერი ეკრანზე იკითხება", live.text.includes(SAMPLE[0]), true);
  check("გვერდს ჰორიზონტალური სქროლი არ გაუჩნდა", live.pageOverflow, false);

  await evaluate(`
    document.querySelector(".marquee").scrollIntoView({ block: "center", behavior: "instant" });
    return true;
  `);
  await wait(400);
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
  /* `behavior: "instant"` აუცილებელია: `globals.css` html-ს `scroll-behavior:
     smooth`-ს აძლევს, ანუ ჩვეულებრივი `scrollIntoView` სქროლს ანიმაციით
     აკეთებს. კოორდინატები მაშინ სქროლის შუაში იზომება, კურსორი კი უკვე სხვა
     ადგილას ეშვება: ზოლი არ ჩერდება და მიზეზი CSS-ს მიეწერება. */
  await evaluate(`
    document.querySelector(".marquee").scrollIntoView({ block: "center", behavior: "instant" });
    return true;
  `);
  await wait(300);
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
  await moveMouse(5, 5);
  check("კურსორის გაშვებაზე ისევ მიდის", (await state()).playState, "running");

  /* --- 5. კლავიატურა ---
     ნამდვილი Tab და არა `focus()`: კითხვა ისაა, მიაღწევს თუ არა მას
     კლავიატურით მოსიარულე ადამიანი, და არა ის, აქვს თუ არა CSS-ს წესი. */
  console.log("\n5. ფოკუსზე ჩერდება");
  await evaluate("document.activeElement?.blur(); return true");
  let reached = false;
  for (let i = 0; i < 90 && !reached; i += 1) {
    await pressTab();
    reached =
      (await evaluate(
        'return document.activeElement === document.querySelector(".marquee")'
      )) === true;
  }
  check("Tab-ით მიიღწევა", reached, true);
  check("ფოკუსზე გაჩერდა", (await state()).playState, "paused");

  /* --- 6. მოძრაობის გამორთვა --- */
  console.log("\n6. prefers-reduced-motion");
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await goto("/");
  const still = await state();
  check("ზოლი ისევ ჩანს", still.present, true);
  check("ლენტა გამორთულია", still.trackDisplay, "none");
  check("ტექსტი უძრავად ჩანს", still.plainVisible, true);
  check(
    "სამივე ჩანაწერი ეკრანზეა",
    SAMPLE.every((item) => still.plainText.includes(item)),
    true
  );
  await evaluate(`
    document.querySelector(".marquee").scrollIntoView({ block: "center", behavior: "instant" });
    return true;
  `);
  await wait(400);
  console.log(`   სკრინშოტი: ${await shot("marquee-reduced-motion.png")}`);
  await send("Emulation.setEmulatedMedia", { features: [] });

  /* --- 7. მობილური --- */
  console.log("\n7. მობილური (390x844)");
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
  await evaluate(
    'document.querySelector(".marquee").scrollIntoView({ block: "center" }); return true'
  );
  await wait(300);
  console.log(`   სკრინშოტი: ${await shot("marquee-mobile.png")}`);
} catch (error) {
  console.error("\nშემოწმება გაწყდა:", error.message);
  failed += 1;
} finally {
  /* ტექსტები ყოველთვის ბრუნდება. სანამ სერვერი დგას, API-ით: პირდაპირი
     ჩაწერა ქეშს გვერდს აუვლიდა და სატესტო ზოლი ნახევარ საათს დარჩებოდა. */
  if (original) {
    try {
      if (token && server) await saveCopy(token, original);
      else {
        await db
          .collection("settings")
          .doc("copy")
          .update({ marqueeItems: original.marqueeItems });
      }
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
