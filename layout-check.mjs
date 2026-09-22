/* ==========================================================================
   განივი სქროლის შემოწმება: არცერთი გვერდი არცერთ სიგანეზე არ უნდა
   სცდებოდეს ეკრანს.

   გაშვება (**ბილდის შემდეგ**, პორტი 3100 და 9336 თავისუფალი უნდა იყოს):

     npm run build
     node --env-file=.env.local layout-check.mjs

   არჩევითი არგუმენტები:
     --public-only     მხოლოდ გამოსული მომხმარებელი, Firebase-ის გასაღებების გარეშე
     --reload          ყოველ სიგანეზე გვერდის ხელახლა ჩატვირთვა (ნელი, იხ. ქვემოთ)
     products cart     კონკრეტული მისამართები სიის ნაცვლად

   მისამართი წინა დახრილის გარეშე იწერება განზრახ: Git Bash-ზე
   `/products` ავტომატურად გზად ითარგმნება („C:/Program Files/Git/products")
   და სკრიპტამდე დამახინჯებული მოდის. `products` ორივე გარსში მუშაობს.

   --------------------------------------------------------------------------
   რატომ არსებობს ეს ფაილი

   `npm run build` განლაგებას ვერ ხედავს: ეკრანს გადაცდენილი ღილაკი
   სრულიად სწორი TypeScript-ია. განივი სქროლი კი ტელეფონზე ყველაზე
   უსიამოვნო ხარვეზია, რადგან ის ჟესტს ჰგავს: მომხმარებელი ფიქრობს, რომ
   გვერდი გვერდით გადაფურცლა, და უკან ვეღარ ბრუნდება.

   E1-მა (15 სექტემბერი) სამი გაკვეთილი დატოვა და სამივე აქ წერია.

   **პირველი: სქროლბარი 15 პიქსელს იღებს.** ROADMAP-ში ეწერა „35px და
   5px", ნამდვილი რიცხვები კი 57 და 27 იყო. `window.innerWidth` ეკრანის
   სიგანეა, `documentElement.clientWidth` კი შიგთავსის ნამდვილი ბიუჯეტი.
   შედარება მხოლოდ მეორეზე მუშაობს.

   **მეორე: ავტორიზაცია განლაგების ცალკე განზომილებაა.** შესულ და
   გამოსულ მომხმარებელს ჰედერში სხვადასხვა ელემენტი უდგას და ისინი ერთ
   ეკრანზე არასდროს ხვდებიან. E1 ჯერ მხოლოდ გამოსულს ასწორებდა და
   შესულთან 52 პიქსელი გადაჭარბება ხელუხლებელი დარჩა. ამიტომ ეს
   შემოწმება ნამდვილ ანგარიშს ქმნის, ნამდვილად შედის ფორმიდან და ბოლოს
   ანგარიშს შლის.

   **მესამე: დამნაშავის სია უნდა იყოს სანდო.** გვერდზე ბევრი რამ ეკრანზე
   განზრახ არის განიერი: მორბენალი ლენტა, კატალოგის ჩიპების რიგი. ისინი
   საკუთარ `overflow-x` კონტეინერში სქროლავენ და გვერდს არ სცდენენ.
   პირველი ვერსია მათ „დამნაშავეებად" ბეჭდავდა (+3780px) და ნამდვილ
   მიზეზს ნაგავში მალავდა. ახლა ასეთი კვანძები ფილტრდება.

   --------------------------------------------------------------------------
   ორი დათქმა

   **სიგანე იცვლება გვერდის ხელახლა ჩატვირთვის გარეშე.** CSS-ის media
   query-ები ზომის შეცვლაზე თავისით გადაითვლება, ანუ 10 სიგანე 10
   ჩატვირთვას არ საჭიროებს და შემოწმება წუთებით ჩქარდება. თუ ოდესმე
   გაჩნდება კომპონენტი, რომელიც სიგანეს მხოლოდ ერთხელ, mount-ზე კითხულობს,
   ის ასე ვერ გაიზომება: მაშინ `--reload`.

   **`/cart` და `/checkout` აქ ცარიელია.** მათი ნამდვილი განლაგება კალათაში
   ნივთს მოითხოვს, ანუ E3-ის დროს ისინი ცალკე უნდა გაიზომოს. აქ ისინი
   ჰედერის და ცარიელი მდგომარეობის გამო დგანან.
   ========================================================================== */

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

/* 127.0.0.1 და არა localhost: Windows-ზე localhost ორ მისამართად იშლება,
   Node IPv4-ს ცდის, Chrome კი IPv6-ს, და ისინი სხვადასხვა სერვერს ხვდებიან. */
const PORT = Number(process.env.PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DEBUG_PORT = Number(process.env.DEBUG_PORT ?? 9336);
const CHROME =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const args = process.argv.slice(2);
const PUBLIC_ONLY = args.includes("--public-only");
const RELOAD = args.includes("--reload");
/* დროშების გარდა ყველაფერი მისამართია. წინა დახრილი თავად ემატება,
   რადგან Git Bash-ზე მისი ხელით დაწერა მისამართს გზად აქცევს. */
const ASKED = args
  .filter((arg) => !arg.startsWith("--"))
  .map((arg) => (arg.startsWith("/") ? arg : `/${arg}`));

/* ტელეფონი, პატარა ტაბლეტი, ტაბლეტი, ლეპტოპი. 640 და 768 განზრახ ორივეა:
   სწორედ იქ იცვლება ჰედერის შემადგენლობა (`sm` და `md`). */
const WIDTHS = [360, 390, 414, 640, 700, 768, 900, 1024, 1280, 1440];

/** საჯარო გვერდები. `/shops/{slug}` ცოცხალი ბაზიდან ემატება */
const PUBLIC_PATHS = [
  "/",
  "/products",
  "/community",
  "/services",
  "/blog",
  "/cart",
  "/checkout",
];

/** მხოლოდ შესულისთვის */
const PRIVATE_PATHS = ["/orders"];

const TAG = "[e2e]";

/* გატეხილი მილი სკრიპტს არ კლავს: `node layout-check.mjs | head` სხვა
   შემოწმებას უკვე მოუკლავს შუა გზაზე, `finally`-მდე მისვლის გარეშე. */
process.stdout.on("error", () => {});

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

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(test, timeoutMs = 40000) {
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
  if (!(await until(async () => (await fetch(BASE_URL + "/")).ok))) {
    throw new Error("სერვერი ვერ აეშვა. ჯერ `npm run build` გაიარა?");
  }
}

/* ---------- ბრაუზერი ---------- */

let chrome = null;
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

async function setWidth(width) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height: 900,
    deviceScaleFactor: 1,
    mobile: width < 640,
  });
  await wait(250);
}

async function goto(path) {
  await send("Page.navigate", { url: BASE_URL + path });
  await wait(900);
  await until(async () => evaluate("return document.readyState === 'complete'"), 20000);
  /* ჰიდრაციის პირდაპირი სიგნალი React 19-ში აღარ არსებობს (`__reactProps$`
     წაშლილია), ამიტომ ვიცდით: ჰედერის ავტორიზაციის ნაწილი და
     „ჩემი განცხადებები" ორივე კლიენტზე ჩნდება, ანუ ადრეული გაზომვა
     სკელეტს ზომავს და არა ნამდვილ ღილაკებს. */
  await wait(1200);
}

/* გაზომვა ერთი გამოძახებით.

   `documentElement.clientWidth` და არა `window.innerWidth`: მეორეში
   ვერტიკალური სქროლბარის 15 პიქსელიც ითვლება და გადაჭარბება იმაზე
   პატარა ჩანს, ვიდრე არის.

   დამნაშავეთა სიიდან ამოდის ყველაფერი, რაც საკუთარ სქროლის კონტეინერშია:
   მორბენალი ლენტა და ჩიპების რიგები განზრახ არიან ეკრანზე განიერი და
   გვერდს არ სცდენენ. */
const MEASURE = `
  const doc = document.documentElement;
  const limit = doc.clientWidth;

  const scrolls = (node) => {
    for (let p = node.parentElement; p && p !== doc; p = p.parentElement) {
      const overflow = getComputedStyle(p).overflowX;
      if (overflow === "auto" || overflow === "scroll" || overflow === "hidden") return true;
    }
    return false;
  };

  const guilty = [];
  for (const node of document.querySelectorAll("body *")) {
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    if (rect.right <= limit + 0.5) continue;
    const style = getComputedStyle(node);
    if (style.visibility === "hidden" || style.display === "none") continue;
    if (scrolls(node)) continue;
    guilty.push({
      tag: node.tagName.toLowerCase(),
      cls: (node.className || "").toString().slice(0, 48),
      text: (node.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 26),
      over: Math.round(rect.right - limit),
    });
  }
  guilty.sort((a, b) => b.over - a.over);

  return {
    over: doc.scrollWidth - doc.clientWidth,
    clientWidth: limit,
    guilty: guilty.slice(0, 3),
  };
`;

/* ---------- Firebase ---------- */

const NEEDS_AUTH = !PUBLIC_ONLY;

if (NEEDS_AUTH) {
  const missing = [
    "FIREBASE_ADMIN_PROJECT_ID",
    "FIREBASE_ADMIN_CLIENT_EMAIL",
    "FIREBASE_ADMIN_PRIVATE_KEY",
  ].filter((name) => !process.env[name]);
  /* ჩუმად გამოტოვება აქ აკრძალულია: შემოწმება, რომელიც ნახევარს ამოწმებს
     და მაინც „გავიდა"-ს ბეჭდავს, არარსებობაზე უარესია. */
  if (missing.length > 0) {
    console.error(`Firebase-ის გასაღებები აკლია: ${missing.join(", ")}`);
    console.error("გაუშვით `node --env-file=.env.local layout-check.mjs`");
    console.error("ან მხოლოდ საჯარო ნაწილისთვის: `--public-only`");
    process.exit(1);
  }
}

if (NEEDS_AUTH && getApps().length === 0) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}

const db = NEEDS_AUTH ? getFirestore() : null;
const auth = NEEDS_AUTH ? getAuth() : null;

/** ცოცხალი ვიტრინა ბაზიდან: მისამართი ხელით ჩაწერილი ერთ დღეს მოკვდება */
async function findShopPath() {
  if (!db) return null;
  const snap = await db
    .collection("vendors")
    .where("status", "==", "approved")
    .limit(5)
    .get();
  for (const doc of snap.docs) {
    const slug = doc.data().slug;
    if (typeof slug === "string" && slug.length > 0) return `/shops/${slug}`;
  }
  return null;
}

/* ---------- გაზომვის გავლა ---------- */

/**
 * ერთი მისამართი ყველა სიგანეზე.
 *
 * ერთი მტკიცება თითო გვერდზე და არა თითო სიგანეზე: ჩავარდნისას მაინც
 * ყველა ცუდი სიგანე იბეჭდება, გამსვლელი კი ერთ ხაზად რჩება და ოცდაათი
 * „ok" ნამდვილ შედეგს არ მალავს.
 */
async function sweepPath(path) {
  await goto(path);
  const bad = [];
  const seen = [];

  for (const width of WIDTHS) {
    await setWidth(width);
    if (RELOAD) await goto(path);
    const m = await evaluate(MEASURE);
    seen.push(`${width}:${m.over}`);
    if (m.over > 0) {
      bad.push({ width, ...m });
    }
  }

  check(`${path}  (${seen.join(", ")})`, bad.length === 0);
  for (const entry of bad) {
    console.log(`       ${entry.width}px: გადაჭარბება ${entry.over}px`);
    for (const g of entry.guilty) {
      console.log(`         +${g.over}px  ${g.tag}.${g.cls}  "${g.text}"`);
    }
    if (entry.guilty.length === 0) {
      console.log("         დამნაშავე ვერ მოიძებნა: სქროლი ჰედერს გარეთაა");
    }
  }
}

/**
 * FAQ მეგზური დახურულ მდგომარეობაში მხოლოდ პატარა ღილაკია. განივი
 * შემოწმება მის ნამდვილ სიგანეს მხოლოდ გახსნის შემდეგ ხედავს, ამიტომ
 * მობილურის საკვანძო ზომაზე თემასა და პასუხსაც ვხსნით.
 */
async function checkFaqWidget() {
  await setWidth(390);
  await goto("/");

  const launcherFound = await evaluate(`
    const launcher = document.querySelector('[aria-controls="faq-guide"]');
    launcher?.click();
    return Boolean(launcher);
  `);
  await wait(350);

  const topicFound = await evaluate(`
    const dialog = document.querySelector('#faq-guide');
    const topic = [...(dialog?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent.includes('მაღაზიის გახსნა')
    );
    topic?.click();
    return Boolean(topic);
  `);
  await wait(100);

  const questionFound = await evaluate(`
    const dialog = document.querySelector('#faq-guide');
    const question = [...(dialog?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent.includes('პლატფორმის საკომისიო')
    );
    question?.click();
    return Boolean(question);
  `);
  await wait(500);

  const result = await evaluate(`
    const doc = document.documentElement;
    const dialog = document.querySelector('#faq-guide');
    const flow = dialog?.querySelector('.overflow-y-auto');
    if (!dialog || !flow) return null;
    const rect = dialog.getBoundingClientRect();
    return {
      pageOver: doc.scrollWidth - doc.clientWidth,
      flowOver: flow.scrollWidth - flow.clientWidth,
      left: Math.round(rect.left),
      right: Math.round(rect.right),
      clientWidth: doc.clientWidth,
    };
  `);

  const fits =
    launcherFound &&
    topicFound &&
    questionFound &&
    result &&
    result.pageOver === 0 &&
    result.flowOver === 0 &&
    result.left >= 0 &&
    result.right <= result.clientWidth;

  const detail = result
    ? "გვერდი:" + result.pageOver + ", დიალოგი:" + result.flowOver
    : "ვერ გაიხსნა";
  check("FAQ მეგზური ღია პასუხით, 390px  (" + detail + ")", Boolean(fits));
}

/* ---------- შესვლა ---------- */

/**
 * ნამდვილი შესვლა ფორმიდან.
 *
 * ჰიდრაციამდე გაგზავნილი ფორმა ჩვეულებრივ GET-ს აკეთებს: გვერდი თავიდან
 * იტვირთება, ველები იცლება და ეკრანზე არც შესვლაა და არც შეცდომა.
 * სიგნალი არ არსებობს, ამიტომ მოქმედება მეორდება, სანამ არ გაივლის.
 */
async function signIn(email, password) {
  await goto("/login");

  async function fill(selector, text) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus(); return true;`);
    if (await evaluate(`return document.querySelector(${JSON.stringify(selector)}).value !== ""`)) {
      await evaluate('document.execCommand("selectAll"); return true;');
    }
    /* ნამდვილი აკრეფა და არა `value`-ს ჩაწერა: `Input.insertText` ისეთ
       მოვლენებს აგზავნის, როგორსაც კლავიატურა, ანუ React-ის
       კონტროლირებად ველზეც მუშაობს. */
    await send("Input.insertText", { text });
  }

  for (let attempt = 1; attempt <= 5; attempt++) {
    await until(async () =>
      evaluate('return Boolean(document.querySelector("input[type=email]"))')
    );
    await fill("input[type=email]", email);
    await fill("input[type=password]", password);

    /* ფორმა პაროლის ველიდან და არა `querySelector("form")`-ით: ჰედერის
       ძებნაც ფორმაა და ის მარკირებაში ადრე დგას, ანუ `requestSubmit()`
       ცარიელ ძებნას აგზავნიდა და შესვლის ფორმას არავინ ეხებოდა. */
    await evaluate(
      'document.querySelector("input[type=password]").form.requestSubmit(); return true;'
    );

    const moved = await until(
      async () => evaluate('return location.pathname !== "/login"'),
      8000
    );
    if (moved) return true;
  }
  return false;
}

/* ---------- გაშვება ---------- */

const profile = mkdtempSync(join(tmpdir(), "layout-"));
let account = null;

try {
  if ((await listenersOn(DEBUG_PORT)).length > 0) {
    throw new Error(`პორტი ${DEBUG_PORT} დაკავებულია. დახურეთ სხვა Chrome.`);
  }
  for (const pid of await listenersOn(PORT)) await killPid(pid);

  console.log("სერვერი იშვება");
  await startServer();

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
  if (!(await until(async () => (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)).ok))) {
    throw new Error("Chrome ვერ აეშვა. გზა: CHROME_PATH");
  }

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
  /* ქეში გამორთული: ISR-ის გვერდები `cache-control`-ით მიდიან, ანუ
     მეორე ვიზიტი ცვლილებამდელ HTML-ს ხატავს და ბრალი კომპონენტს ედება. */
  await send("Network.setCacheDisabled", { cacheDisabled: true });

  const shopPath = ASKED.length > 0 ? null : await findShopPath();
  const paths =
    ASKED.length > 0 ? ASKED : [...PUBLIC_PATHS, ...(shopPath ? [shopPath] : [])];

  if (!shopPath && ASKED.length === 0 && db) {
    console.log("შენიშვნა: დამტკიცებული ვიტრინა slug-ით ვერ მოიძებნა, /shops გამოტოვებულია");
  }

  console.log(`\nარაავტორიზებული (${WIDTHS.length} სიგანე: ${WIDTHS.join(", ")})`);
  for (const path of paths) await sweepPath(path);
  await checkFaqWidget();

  if (!PUBLIC_ONLY) {
    const stamp = Date.now();
    const email = `e2e-layout-${stamp}@example.com`;
    const password = `Pw-${stamp}!`;
    const user = await auth.createUser({ email, password });
    account = user.uid;
    await db.collection("users").doc(user.uid).set({
      uid: user.uid,
      email,
      displayName: `${TAG} მშობელი`,
      role: "user",
      createdAt: stamp,
      updatedAt: stamp,
    });

    console.log("\nშესვლა ნამდვილი ანგარიშით");
    const ok = await signIn(email, password);
    check("შესვლა გაიარა", ok);
    if (!ok) throw new Error("შესვლა ვერ მოხერხდა ხუთი ცდის შემდეგ");

    console.log("\nავტორიზებული");
    for (const path of [...paths, ...PRIVATE_PATHS]) await sweepPath(path);

    /* ეს ერთი მტკიცება განლაგებაზე არ არის და მაინც აქ დგას: შესვლა უკვე
       გადახდილია, ხოლო „ჩემი განცხადებები" (E2) ერთადერთი გზაა
       `/community/mine`-ზე. მისი ჩუმად გაქრობა ვადის მექანიზმს კლავს. */
    await setWidth(1280);
    await goto("/community");
    const mine = await evaluate(`
      const links = [...document.querySelectorAll("a")].filter(
        (a) => new URL(a.href).pathname === "/community/mine"
      );
      return links.filter((a) => a.getBoundingClientRect().width > 0).length;
    `);
    check("„ჩემი განცხადებები\u201c ბმული ადგილზეა", mine === 1, `ნაპოვნია ${mine}`);
  }

  console.log(`\nსულ: ${passed} გავიდა, ${failed} ჩავარდა`);
  process.exitCode = failed > 0 ? 1 : 0;
} catch (error) {
  console.error("\nჩავარდა:", error.message);
  process.exitCode = 1;
} finally {
  if (ws) ws.close();
  if (chrome) chrome.kill("SIGKILL");
  if (server) {
    await killPid(server.pid);
    server.kill("SIGKILL");
  }
  for (const pid of await listenersOn(PORT)) await killPid(pid);
  if (account) {
    await auth.deleteUser(account).catch(() => {});
    await db.collection("users").doc(account).delete().catch(() => {});
    console.log("სატესტო ანგარიში წაშლილია");
  }
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {}
}
