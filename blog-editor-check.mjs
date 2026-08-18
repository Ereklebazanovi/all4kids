/**
 * ბლოგის რედაქტორის შემოწმება ნამდვილ ბრაუზერში.
 *
 * `npm run build` რედაქტორზე ვერაფერს ამბობს, `e2e-blog.mjs` კი მხოლოდ API-ს
 * ამოწმებს. თავად რედაქტორი მთლიანად ბრაუზერის მოვლენაა: `contentEditable`
 * მხოლოდ იქ არსებობს, ხელსაწყოს ღილაკები მხოლოდ იქ მოქმედებენ, და ერთადერთი
 * პასუხი კითხვაზე „მუშაობს თუ არა" ბრაუზერიდან მოდის.
 *
 * რას ამოწმებს:
 *   1. ადმინი შედის და /admin/blog/new იხსნება
 *   2. რედაქტორი მართლა აეწყო (ProseMirror-ის არე არსებობს და რედაქტირებადია)
 *   3. ტექსტის აკრეფა მუშაობს და სიმბოლოების მრიცხველი მიჰყვება
 *   4. ხელსაწყოს ღილაკები მუშაობს: მსხვილი, სათაური, სია
 *   5. `article-body` კლასი რედაქტორზეა, ანუ სტილი ისეთია, როგორიც გვერდზე
 *   6. ხელსაწყოში `h1` არ არსებობს
 *   7. ატვირთვის ვიჯეტების ფენები დასვენებისას უხილავია და გვერდს არ ფარავს
 *   8. ჩანახატის შენახვა გადის და მისამართი რედაქტირებაზე გადადის
 *   9. არსებული სტატიის გახსნისას სიმბოლოების მრიცხველი ნული არ არის
 *
 * მეშვიდე და მეცხრე ორ ნამდვილ ბაგს იცავს, რომლებიც დამკვეთმა იპოვა და
 * არც ბილდი და არც API-ს შემოწმება მათ ვერ ხედავდა. იხ.
 * `src/components/UploadWidget.tsx` და `onCreate` რედაქტორში.
 *
 * გაშვება (**ბილდის შემდეგ**, პორტი 3100 თავისუფალი უნდა იყოს):
 *   npm run build
 *   node --env-file=.env.local blog-editor-check.mjs
 *
 * რატომ `next start` და არა `npm run dev`. dev სერვერი HMR-ის ვებსოკეტს
 * უშვებს და ეს შემოწმება სწორედ მასზე ჩავარდა: სოკეტი ვერ დგება
 * (`ERR_INVALID_HTTP_RESPONSE`), კლიენტის კოდი კი მასზე ელოდება და ჰიდრაცია
 * არ სრულდება. გვერდი ამ დროს ჩვეულებრივ გამოიყურება, რადგან მარკირება
 * სერვერიდან მოვიდა, უბრალოდ ვერაფერი მოქმედებს. `pwa-check.mjs`-ს და
 * `push-check.mjs`-ს იმავე მიზეზით აქვთ საკუთარი სერვერი: ისინი ამოწმებენ
 * იმას, რაც პროდაქშენში გაეშვება, და არა იმას, რაც ლოკალურად მოხერხდა.
 */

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
const DEBUG_PORT = Number(process.env.DEBUG_PORT ?? 9333);
const CHROME =
  process.env.CHROME_PATH ??
  "C:\\Program Files\\Google Chrome\\Application\\chrome.exe";
const CHROME_FALLBACK =
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const TAG = "[e2e]";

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

/* ---------- პორტები და სერვერი ---------- */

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

function killPid(pid) {
  return new Promise((resolve) => {
    const kill = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
      stdio: "ignore",
    });
    kill.on("close", resolve);
    kill.on("error", resolve);
  });
}

async function until(test, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      if (await test()) return true;
    } catch {
      /* ჯერ არ აეშვა */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

let server = null;

async function startServer() {
  /* `node next` პირდაპირ და არა `npx` shell-ით: shell-ის შემთხვევაში
     `server.pid` cmd.exe-ს ეკუთვნის, ნამდვილი სერვერი კი მისი შვილია და
     მოკვლის შემდეგ ობლად რჩება პორტზე. */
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

  const up = await until(async () => (await fetch(`${BASE_URL}/`)).ok);
  if (!up) {
    throw new Error(
      `სერვერი ვერ აეშვა პორტ ${PORT}-ზე. გაუშვი npm run build ამ შემოწმებამდე.`
    );
  }
}

/**
 * სერვერის გაჩერება პორტის მიხედვით.
 *
 * `next start` მუშა პროცესს ქმნის და სწორედ ის უსმენს პორტს: მშობლის მოკვლა
 * მას ობლად ტოვებს და გვერდები ისევ გაიცემა. ჩუმად გაგრძელება აქ დაუშვებელია,
 * თორემ შემდეგი გაშვება ძველ სერვერს დაუბრუნდება.
 */
async function stopServer() {
  if (!server) return;
  const child = server;
  server = null;

  await killPid(child.pid);
  child.kill("SIGKILL");
  for (const pid of await listenersOn(PORT)) await killPid(pid);

  const down = await until(async () => {
    try {
      await fetch(`${BASE_URL}/`);
      return false;
    } catch {
      return true;
    }
  }, 15_000);

  if (!down) {
    throw new Error(
      `სერვერი პორტ ${PORT}-ზე ვერ გაჩერდა. მისი ცოცხლად დატოვება ნიშნავს, რომ შემდეგი შემოწმება ძველ კოდს შეამოწმებს.`
    );
  }
}

/* ---------- CDP ---------- */

let socket;
let nextId = 1;
const pending = new Map();
const events = [];

function send(method, params = {}, sessionId) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }
    }, 30_000);
  });
}

async function connect(wsUrl) {
  socket = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(new Error("WebSocket ვერ გაიხსნა")), {
      once: true,
    });
  });

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    } else {
      events.push(message);
    }
  });
}

/** JavaScript გვერდზე. აბრუნებს მნიშვნელობას, შეცდომას კი ხმამაღლა აგდებს */
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(
      `გვერდზე შეცდომა: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`
    );
  }
  return result.result.value;
}

async function navigate(url) {
  await send("Page.navigate", { url });
  await waitFor(
    "document.readyState === 'complete'",
    `${url} ვერ ჩაიტვირთა`
  );
}

/** ლოდინი პირობაზე. ვადის გასვლა ჩავარდნაა და არა გაგრძელების საბაბი */
async function waitFor(expression, message, timeout = 20_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      if (await evaluate(`Boolean(${expression})`)) return true;
    } catch {
      /* გვერდი ჯერ ინავიგირებს, ვცდით ხელახლა */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`ლოდინი ამოიწურა: ${message}`);
}

/** ნამდვილი აკრეფა კლავიატურიდან: `insertText` IME-ის მსგავსად მუშაობს */
async function typeText(text) {
  await send("Input.insertText", { text });
}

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

/** ნამდვილი idToken, რომ გასუფთავებამ API-ს მიმართოს და ქეში განაახლოს */
async function idTokenFor(uid) {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) return null;

  const customToken = await auth.createCustomToken(uid);
  const data = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    }
  )
    .then((response) => response.json())
    .catch(() => ({}));

  return data.idToken ?? null;
}

async function makeAdmin() {
  const stamp = Date.now();
  const email = `e2e-editor-${stamp}@example.com`;
  const password = `Pw-${stamp}!`;

  const user = await auth.createUser({ email, password });
  await db.collection("users").doc(user.uid).set({
    uid: user.uid,
    email,
    displayName: `${TAG} რედაქტორი`,
    role: "superadmin",
    createdAt: stamp,
    updatedAt: stamp,
  });

  sweepToken = await idTokenFor(user.uid);
  return { uid: user.uid, email, password };
}

/** ბოლო ადმინის ტოკენი, გასუფთავებისთვის. `makeAdmin()` ავსებს */
let sweepToken = null;

async function sweep() {
  let posts = 0;
  const snap = await db.collection("blogPosts").limit(200).get();
  for (const doc of snap.docs) {
    if (!String(doc.data().title ?? "").includes(TAG)) continue;

    /* წაშლა API-ით, სანამ სერვერი ჯერ დგას.

       პირდაპირ ბაზიდან წაშლა `refreshBlog()`-ს გვერდს უვლის, ანუ ბლოგის ქეში
       წაშლილ სტატიას კიდევ ხუთი წუთი აჩვენებდა: სია სატესტო სათაურს, ბმული კი
       404-ს. `.next/cache` dev სერვერსაც იმავე საქაღალდიდან ემსახურება, ანუ
       ეს ნაგავი შემოწმების დასრულების შემდეგაც რჩებოდა. */
    if (sweepToken && server) {
      const ok = await fetch(`${BASE_URL}/api/admin/blog`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sweepToken}`,
        },
        body: JSON.stringify({ id: doc.id }),
      })
        .then((response) => response.ok)
        .catch(() => false);
      if (ok) {
        posts += 1;
        continue;
      }
    }

    await doc.ref.delete();
    posts += 1;
  }

  let users = 0;
  const list = await auth.listUsers(1000);
  for (const user of list.users) {
    if (!user.email?.startsWith("e2e-editor-")) continue;
    await db.collection("users").doc(user.uid).delete().catch(() => {});
    await auth.deleteUser(user.uid).catch(() => {});
    users += 1;
  }
  console.log(`გასუფთავება: ${posts} სტატია, ${users} ანგარიში`);
}

/* ---------- გაშვება ---------- */

let chrome;
let profileDir;

async function main() {
  if (process.argv[2] === "clean") {
    await sweep();
    return;
  }

  await sweep();

  /* ორივე პორტი თავისუფალი უნდა იყოს, და ეს შემოწმება არჩევითი არ არის.

     თუ გამართვის პორტზე ძველი Chrome დგას, ჩვენი ინსტანცია მას ვერ დაიკავებს,
     `/json/version` კი იმ სხვის სამიზნეებს დაგვიბრუნებს: შემოწმება ჩუმად
     ძველ ბრაუზერზე გადადის, ძველი ქეშითა და ძველი კოდით. სწორედ ამან
     „ჩააგდო" ოფლაინის ტესტი სამჯერ ისე, რომ კოდი წესრიგში იყო. */
  if ((await listenersOn(PORT)).length > 0) {
    throw new Error(
      `პორტი ${PORT} დაკავებულია. დახურეთ იქ მდგარი სერვერი: ჩვენი ბილდის ნაცვლად ის შემოწმდებოდა.`
    );
  }
  if ((await listenersOn(DEBUG_PORT)).length > 0) {
    throw new Error(
      `პორტი ${DEBUG_PORT} დაკავებულია. დახურეთ სხვა Chrome: შემოწმება ჩუმად მასზე გადავიდოდა.`
    );
  }

  const admin = await makeAdmin();
  await startServer();
  profileDir = mkdtempSync(join(tmpdir(), "a4k-editor-"));

  const binary = (await import("node:fs")).existsSync(CHROME)
    ? CHROME
    : CHROME_FALLBACK;

  chrome = spawn(
    binary,
    [
      "--headless=new",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "--window-size=1400,1000",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  // გამართვის ინტერფეისის ლოდინი
  let version;
  for (let i = 0; i < 60; i++) {
    version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)
      .then((r) => r.json())
      .catch(() => null);
    if (version) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!version) throw new Error("Chrome-ის გამართვის ინტერფეისი ვერ გაიხსნა");

  await connect(version.webSocketDebuggerUrl);

  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", {
    targetId,
    flatten: true,
  });

  /* ერთ სესიაზე მიბმული გამოძახებები: `send`-ს გადავაწერთ, რომ ყოველ ჯერზე
     sessionId-ის ხელით წერა არ გვჭირდებოდეს. */
  const raw = send;
  const bound = (method, params) => raw(method, params, sessionId);
  globalThis.__send = bound;
  send = bound;

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");

  /* ბრაუზერის კონსოლი ჩავარდნის ერთადერთი გასაღებია.

     კლიენტის კოდის შეცდომა სერვერის ჟურნალში არ ჩანს და გვერდიც ჩვეულებრივ
     გამოიყურება: მარკირება სერვერიდან მოვიდა, უბრალოდ ვერაფერი მოქმედებს.
     ამის გარეშე „ღილაკმა არ იმუშავა" ერთადერთი ინფორმაციაა, რაც გვაქვს. */
  const consoleErrors = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
      consoleErrors.push(message.params.entry.text);
    }
    if (message.method === "Runtime.exceptionThrown") {
      consoleErrors.push(
        message.params.exceptionDetails.exception?.description ??
          message.params.exceptionDetails.text
      );
    }
  });
  globalThis.__consoleErrors = consoleErrors;

  /* ---------- 1. შესვლა ---------- */
  console.log("\nშესვლა");
  await navigate(`${BASE_URL}/login`);
  await waitFor("document.querySelector('input[type=email]')", "შესვლის ფორმა");

  /* ფორმის შევსება და გაგზავნა, ცდის გამეორებით.

     პირველი ვერსია ერთხელ ავსებდა და აგზავნიდა, და ჩუმად ვარდებოდა. მიზეზი
     ჰიდრაციაა: ველები სერვერის მარკირებაშივე დგას, ანუ `querySelector`
     მაშინვე პასუხობს, მაგრამ სანამ React არ მიება, `onSubmit` არავის უსმენს.
     `requestSubmit()` ასეთ მომენტში ჩვეულებრივ GET-ს აგზავნის: გვერდი
     თავიდან იტვირთება, ველები იცლება და ეკრანზე არც შესვლაა, არც შეცდომა.

     ჰიდრაციის პირდაპირი სიგნალი არ არსებობს. React 18-ში DOM-ის კვანძს
     `__reactProps$` ეწერა, React 19-ში კი ის აღარ ჩანს (`Object.keys` და
     `getOwnPropertyNames` ორივე ცარიელს აბრუნებს, შემოწმებულია). ამიტომ
     სიგნალის ძებნის ნაცვლად მოქმედება მეორდება, სანამ ის არ გაივლის, ხოლო
     ცდების ამოწურვა ხმამაღალი ჩავარდნაა და არა გაგრძელების საბაბი. */
  let lastState = "";

  /**
   * ველის შევსება ნულიდან.
   *
   * არსებული ტექსტი ჯერ მოინიშნება: მეორე ცდაზე `insertText` მას თავზე
   * აწერდა და ველში ხუთი ელფოსტა ეწერა ერთმანეთის მიყოლებით. სწორედ ამ
   * დაგროვებამ დაფარა ნამდვილი მიზეზი პირველ ცდებზე.
   */
  async function fill(selector, text) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
    if (await evaluate(`document.querySelector(${JSON.stringify(selector)}).value !== ''`)) {
      await evaluate("document.execCommand('selectAll')");
    }
    await typeText(text);
  }

  async function fillAndSubmit() {
    /* ნამდვილი აკრეფა და არა `value`-ს ჩაწერა: `Input.insertText` ისეთ
       მოვლენებს აგზავნის, როგორსაც კლავიატურა, ანუ ის React-ის
       კონტროლირებად ველზეც მუშაობს. */
    await fill("input[type=email]", admin.email);
    await fill("input[type=password]", admin.password);

    const typed = await evaluate("document.querySelector('input[type=email]').value");
    if (typed !== admin.email) {
      lastState = `ველში ჩაიწერა: ${JSON.stringify(typed)}, უნდა იყოს: ${JSON.stringify(admin.email)}`;
      return false;
    }
    /* ფორმა პაროლის ველიდან და არა `querySelector('form')`-ით.

       ეს იყო ნამდვილი მიზეზი: ზედა ზოლში ძებნის ველიც ფორმაა და ის
       მარკირებაში ადრე დგას, ანუ `querySelector('form')` მას აბრუნებდა.
       `requestSubmit()` ცარიელ ძებნას აგზავნიდა, შესვლის ფორმას კი არავინ
       ეხებოდა: არც შეცდომა, არც გადასვლა, არც კონსოლში ჩანაწერი. */
    await evaluate("document.querySelector('input[type=password]').form.requestSubmit()");

    // ან შევედით, ან შეცდომა გამოჩნდა: ორივე პასუხია
    for (let i = 0; i < 24; i++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const state = await evaluate(`
        JSON.stringify({
          path: location.pathname,
          error: document.querySelector('[role=status]')?.innerText ?? '',
          button: [...document.querySelectorAll('button')].map(b => b.textContent).join('|')
        })
      `).catch(() => null);
      if (!state) continue;
      const { path, error, button } = JSON.parse(state);
      lastState = `მისამართი: ${path}, შეცდომა: ${JSON.stringify(error)}, ღილაკები: ${button}`;
      if (path !== "/login") return true;
      if (error) throw new Error(`შესვლა უარყოფილია: ${error}`);
    }
    return false;
  }

  let signedIn = false;
  for (let attempt = 1; attempt <= 5 && !signedIn; attempt++) {
    signedIn = await fillAndSubmit();
    if (!signedIn) {
      await waitFor("document.querySelector('input[type=email]')", "შესვლის ფორმა");
    }
  }

  if (!signedIn) {
    const errors = globalThis.__consoleErrors ?? [];
    throw new Error(
      `შესვლა ვერ მოხერხდა ხუთი ცდის შემდეგ.\n` +
        `ბოლო მდგომარეობა: ${lastState || "უცნობი"}\n` +
        `ბრაუზერის კონსოლი (${errors.length}):\n${errors.slice(0, 8).join("\n") || "  ცარიელია"}`
    );
  }
  check("ადმინი შევიდა", signedIn, true);

  /* ---------- 2. რედაქტორი ---------- */
  console.log("\nრედაქტორი");
  await navigate(`${BASE_URL}/admin/blog/new`);

  /* Tiptap-ს `immediatelyRender: false` აქვს, ანუ ის ჰიდრაციის შემდეგ ჩნდება.
     სწორედ ამიტომ ვიცდით და არა ერთხელ ვამოწმებთ. */
  await waitFor(
    "document.querySelector('.ProseMirror')",
    "რედაქტორი არ აეწყო (.ProseMirror არ გამოჩნდა)",
    25_000
  );
  check("რედაქტორი აეწყო", true, true);

  check(
    "რედაქტორი რედაქტირებადია",
    await evaluate(
      "document.querySelector('.ProseMirror').getAttribute('contenteditable')"
    ),
    "true"
  );

  checkTrue(
    "article-body კლასი რედაქტორზეა",
    await evaluate(
      "document.querySelector('.ProseMirror').classList.contains('article-body')"
    )
  );

  /* ---------- 3. ხელსაწყო ---------- */
  const labels = await evaluate(`
    [...document.querySelectorAll('button[aria-label]')].map(b => b.getAttribute('aria-label'))
  `);
  checkTrue("მსხვილის ღილაკი არსებობს", labels.includes("მსხვილი"));
  checkTrue("სათაურის ღილაკი არსებობს", labels.includes("სათაური"));
  checkTrue("ბმულის ღილაკი არსებობს", labels.includes("ბმული"));
  checkTrue("სურათის ღილაკი არსებობს", labels.includes("სურათი"));
  checkTrue("სურათის აღწერის ღილაკი არსებობს", labels.includes("სურათის აღწერა"));
  /* აღწერა მხოლოდ სურათზე მოქმედებს: ტექსტში ის უაზროა და ჩართული ღილაკი
     ადმინს აიძულებდა, გამოეცადა და მიეხვედრა. */
  check(
    "სურათის აღწერა ტექსტში გამორთულია",
    await evaluate(
      `document.querySelector('button[aria-label="სურათის აღწერა"]').disabled`
    ),
    true
  );
  /* `h1` არ უნდა იყოს: სტატიის სათაური გვერდის `h1`-ია */
  check(
    "h1-ის ღილაკი არ არსებობს",
    labels.some((label) => label === "მთავარი სათაური"),
    false
  );

  /* ---------- 4. აკრეფა ---------- */
  console.log("\nაკრეფა");
  await evaluate("document.querySelector('.ProseMirror').focus()");
  await typeText("პირველი აბზაცი");
  await new Promise((resolve) => setTimeout(resolve, 400));

  checkTrue(
    "აკრეფილი ტექსტი რედაქტორშია",
    (await evaluate("document.querySelector('.ProseMirror').textContent")).includes(
      "პირველი აბზაცი"
    )
  );
  checkTrue(
    "სიმბოლოების მრიცხველი მიჰყვება",
    (await evaluate("document.body.textContent")).includes("14 სიმბოლო")
  );

  /* ---------- 5. ღილაკები მოქმედებენ ---------- */
  console.log("\nფორმატირება");

  async function clickTool(label) {
    await evaluate(
      `document.querySelector('button[aria-label=${JSON.stringify(label)}]').click()`
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  // მთელი აბზაცის მონიშვნა და მსხვილად ქცევა
  await evaluate(`
    (() => {
      const node = document.querySelector('.ProseMirror p');
      const range = document.createRange();
      range.selectNodeContents(node);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return true;
    })()
  `);
  await clickTool("მსხვილი");
  checkTrue(
    "მსხვილი მუშაობს",
    (await evaluate("document.querySelector('.ProseMirror').innerHTML")).includes(
      "<strong>"
    )
  );

  await clickTool("სათაური");
  checkTrue(
    "სათაური h2-ს აწყობს",
    (await evaluate("document.querySelector('.ProseMirror').innerHTML")).includes(
      "<h2"
    )
  );
  await clickTool("სათაური");

  await clickTool("ნიშნებიანი სია");
  checkTrue(
    "სია მუშაობს",
    (await evaluate("document.querySelector('.ProseMirror').innerHTML")).includes(
      "<ul"
    )
  );
  await clickTool("ნიშნებიანი სია");

  /* ---------- 5.5. ატვირთვის ვიჯეტი და სქროლი ---------- */
  console.log("\nატვირთვის ვიჯეტი");

  const scrollState = () =>
    evaluate(`
      JSON.stringify({
        bodyOverflow: document.body.style.overflow,
        htmlOverflow: document.documentElement.style.overflow,
        bodyPosition: document.body.style.position,
        bodyTop: document.body.style.top,
        computedBody: getComputedStyle(document.body).overflowY,
        computedHtml: getComputedStyle(document.documentElement).overflowY,
        bodyClass: document.body.className,
        htmlClass: document.documentElement.className
      })
    `);

  /* ვინ დგას გვერდის შუაგულში. თუ ეს IFRAME-ია, მომხმარებელი ვეღარაფერს
     აკეთებს: ვერც სქროლს, ვერც დაწკაპუნებას. ეს ერთი ხაზი უფრო ზუსტია,
     ვიდრე ყველა სტილის შემოწმება ერთად. */
  const atCenter = () =>
    evaluate(`
      (() => {
        const el = document.elementFromPoint(
          Math.floor(window.innerWidth / 2),
          Math.floor(window.innerHeight / 2)
        );
        return el ? el.tagName : 'null';
      })()
    `);

  /**
   * ატვირთვის ვიჯეტების ფენები დასვენების მდგომარეობაში.
   *
   * ეს არის ის შემოწმება, რომელიც ნამდვილ ბაგს იჭერს. ვიჯეტი სრულეკრანიან
   * `fixed` iframe-ს ქმნის `z-index: 1000000`-ით და დახურულ მდგომარეობაში ის
   * უნდა იყოს უხილავი და ნულოვანი ზომის. თუ რომელიმე მათგანი ღიაა მაშინ,
   * როცა ვიჯეტი არავის გაუხსნია, ეს ნიშნავს, რომ ფენა ობლად დარჩა და
   * გვერდი დაბლოკილია.
   */
  const restingOverlays = () =>
    evaluate(`
      JSON.stringify([...document.querySelectorAll('iframe')]
        .filter(el => (el.src || '').includes('cloudinary'))
        .map(el => ({
          visibility: getComputedStyle(el).visibility,
          w: el.offsetWidth,
          h: el.offsetHeight
        })))
    `);

  /* სკრიპტი გარედან მოდის და `next/script`-ით ჩაიტვირთება, ანუ მისი დაცდა
     აუცილებელია: ერთხელ გაზომვამ აქ ცრუ ჩავარდნა მოგვცა მხოლოდ იმიტომ, რომ
     იმ წამს ის ჯერ გზაში იყო. ხმამაღლა ვარდება და ჩუმად არ გვერდდება:
     ჩატვირთვის ჩავარდნა ან ქსელია, ან ვიჯეტი აღარ არის, და ორივე უნდა ჩანდეს. */
  try {
    await waitFor(
      "typeof window.cloudinary === 'object'",
      "Cloudinary-ის სკრიპტი",
      30_000
    );
    check("Cloudinary-ის სკრიპტი ჩაიტვირთა", true, true);
  } catch {
    check(
      "Cloudinary-ის სკრიპტი ჩაიტვირთა (შეამოწმე ქსელი)",
      await evaluate("typeof window.cloudinary"),
      "object"
    );
  }

  /* iframe-ებს სკრიპტი ქმნის, ანუ ისინიც ჩნდებიან დაგვიანებით */
  await waitFor(
    `[...document.querySelectorAll('iframe')].filter(el => (el.src || '').includes('cloudinary')).length === 2`,
    "ორივე ატვირთვის ვიჯეტი",
    20_000
  ).catch(() => {});

  /* ორივე ვიჯეტი მიმაგრებულია: ერთი რედაქტორში, ერთი მთავარ ფოტოზე.
     სწორედ ეს არის შესწორების არსი, რომ ისინი ატვირთვისას აღარ ეშვებიან. */
  const resting = JSON.parse(await restingOverlays());
  check("ორივე ატვირთვის ვიჯეტი მიმაგრებულია", resting.length, 2);
  check(
    "დასვენებისას ფენები უხილავია",
    resting.every((item) => item.visibility === "hidden" && item.w === 0),
    true
  );
  check("გვერდის ცენტრი თავისუფალია", await atCenter() !== "IFRAME", true);

  /* სქროლი: ვიჯეტი body-ს არ ეხება და ეს ასეც უნდა დარჩეს */
  const scroll = JSON.parse(await scrollState());
  check("body-ს სქროლი დაკეტილი არ არის", scroll.computedBody, "visible");

  /* ---------- 6. შენახვა ---------- */
  console.log("\nშენახვა");

  /* სათაურის ველი სტატიის ფორმიდან და არა გვერდიდან: ზედა ზოლში ძებნის
     ველიც ტექსტურია და მარკირებაში ადრე დგას. */
  await evaluate(`
    (() => {
      const form = document.querySelector('.ProseMirror').closest('form');
      /* type=text სელექტორი აქ არ გამოდგება: Input კომპონენტი type-ს არ
         წერს, თუ ის არ გადმოეცა, ხოლო ატრიბუტის გარეშე სელექტორი არ
         ემთხვევა. სათაური ფორმის პირველი ველია. */
      const input = form.querySelector('input');
      if (!input) throw new Error('სათაურის ველი ვერ მოიძებნა');
      input.focus();
      return true;
    })()
  `);
  await typeText(`${TAG} ბრაუზერიდან დაწერილი`);

  // საკმარისი სიგრძე ჩანახატს არ სჭირდება, ანუ პირდაპირ ვინახავთ
  await evaluate(`
    (() => {
      const button = [...document.querySelectorAll('button')]
        .find(b => b.textContent.includes('შენახვა ჩანახატად'));
      button.click();
      return true;
    })()
  `);

  /* რეგულარული გამოსახულების გარეშე: ის ორმაგ ეკრანირებას გადის (Node-ის
     სტრიქონი, მერე გვერდზე გაშვებული კოდი) და პირველ ვერსიაში სწორედ ამან
     დამალა ის, რომ შენახვა მუშაობდა და მხოლოდ შემოწმება იყო გატეხილი. */
  await waitFor(
    "location.pathname.startsWith('/admin/blog/') && location.pathname !== '/admin/blog/new'",
    "შენახვის შემდეგ მისამართი რედაქტირებაზე არ გადავიდა",
    25_000
  );
  check("ჩანახატი შეინახა და მისამართი გადავიდა", true, true);

  const saved = await db
    .collection("blogPosts")
    .where("title", "==", `${TAG} ბრაუზერიდან დაწერილი`)
    .limit(1)
    .get();

  check("სტატია ბაზაშია", saved.empty, false);
  if (!saved.empty) {
    const html = saved.docs[0].data().contentHtml;
    checkTrue("ტექსტი ჩაიწერა", html.includes("პირველი აბზაცი"));
    checkTrue("ფორმატირება ჩაიწერა", html.includes("<strong>"));
    check("ჩანახატია", saved.docs[0].data().published, false);
  }

  /* ---------- 7. არსებული სტატიის გახსნა ---------- */
  console.log("\nარსებულის გახსნა");

  /* შენახვის შემდეგ ვართ რედაქტირების გვერდზე, ანუ ტექსტი უკვე გარედან
     მოვიდა. სწორედ აქ იმალებოდა ბაგი: მრიცხველი ნულზე რჩებოდა, რადგან
     `onUpdate` არ ეშვება მაშინ, როცა ტექსტი თავიდანვე მოცემულია, და
     „ცვლილების გამოქვეყნება" უარს ამბობდა სრულიად ნორმალურ სტატიაზე. */
  await navigate(await evaluate("location.href"));
  await waitFor(
    "document.querySelector('.ProseMirror')",
    "რედაქტორი არ აეწყო არსებულ სტატიაზე",
    25_000
  );
  await waitFor(
    "document.body.innerText.includes('სიმბოლო')",
    "სიმბოლოების მრიცხველი არ გამოჩნდა"
  );

  const counter = await evaluate(`
    (document.body.innerText.match(/(\\d+)\\s+სიმბოლო/) || [])[1] ?? 'არ მოიძებნა'
  `);
  check("არსებულ სტატიაზე მრიცხველი ნული არ არის", counter !== "0", true);
  checkTrue(
    "ტექსტი რედაქტორში ჩაიტვირთა",
    (await evaluate("document.querySelector('.ProseMirror').textContent")).includes(
      "პირველი აბზაცი"
    )
  );

  /* ---------- 8. ჩანახატის წინასწარი ნახვა ---------- */
  console.log("\nწინასწარი ნახვა");

  const editUrl = await evaluate("location.pathname");
  await navigate(`${BASE_URL}${editUrl}/preview`);
  await waitFor(
    "document.querySelector('article')",
    "წინასწარი ნახვა არ აიწყო",
    25_000
  );

  const previewText = await evaluate("document.body.innerText");
  checkTrue(
    "ჩანახატი ღიად წერია, რომ გამოქვეყნებული არ არის",
    previewText.includes("ჯერ გამოქვეყნებული არ არის")
  );
  checkTrue("სათაური ნახვაშია", previewText.includes("ბრაუზერიდან დაწერილი"));
  checkTrue("ტექსტი ნახვაშია", previewText.includes("პირველი აბზაცი"));
  /* იგივე უტილიტა, რითაც საჯარო გვერდი ხატავს: სწორედ ეს იცავს ნახვას
     ნამდვილისგან დაშორებისგან. */
  checkTrue(
    "ტექსტი იმავე სტილით იხატება",
    await evaluate("Boolean(document.querySelector('article .article-body'))")
  );

  /* ჩანახატის საჯარო მისამართი კი ისევ დახურულია */
  const draftSlug = saved.empty ? "" : saved.docs[0].data().slug;
  if (draftSlug) {
    const publicStatus = await fetch(`${BASE_URL}/blog/${draftSlug}`).then(
      (response) => response.status
    );
    check("ჩანახატის საჯარო მისამართი ისევ 404-ია", publicStatus, 404);
  }

  console.log(`\nშედეგი: ${passed} გავიდა, ${failed} ჩავარდა`);
}

main()
  .catch((error) => {
    console.error(`\nსკრიპტი ჩავარდა: ${error.message}`);
    failed += 1;
  })
  .finally(async () => {
    try {
      socket?.close();
    } catch {
      /* დახურვა უკვე მოხდა */
    }
    chrome?.kill();

    /* გასუფთავება სერვერის გაჩერებამდე: წაშლა API-ს გადის, რომ ბლოგის ქეში
       განახლდეს, ხოლო გაჩერებული სერვერი ამას ვეღარ გააკეთებდა. */
    await sweep().catch((error) =>
      console.error("გასუფთავება ვერ დასრულდა:", error.message)
    );

    await stopServer().catch((error) => {
      console.error(error.message);
      failed += 1;
    });
    if (profileDir) {
      try {
        rmSync(profileDir, { recursive: true, force: true });
      } catch {
        /* Windows ფაილს ხანდახან ჯერ ინახავს, პროფილი დროებითი საქაღალდეშია */
      }
    }
    process.exit(failed > 0 ? 1 : 0);
  });
