/**
 * შესვლა და რეგისტრაცია ნამდვილ Chrome-ში, 390 და 1280 პიქსელზე.
 *
 * ჯერ production build და დაცული სატესტო სერვერი პორტზე 3100:
 * node --env-file=.env.local e2e-auth-flow.mjs
 *
 * ამოწმებს საწყისი მისამართის შენარჩუნებას ბმულებში და წარმატებული
 * შესვლისა და რეგისტრაციის შემდეგ, სტუმრის გზას და გარე მისამართის უარყოფას.
 * ქმნის მხოლოდ საკუთარ [e2e] ანგარიშებს და ბოლოს მათაც შლის.
 * სერვერს თავად არ უშვებს და უკვე გაშვებულ Chrome-ს არ ეხება.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const DEBUG_PORT = Number(process.env.DEBUG_PORT ?? 9337);
const CHROME = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const stamp = Date.now();
const emails = [];
let chrome;
let profile;
let ws;
let nextId = 0;
const pending = new Map();
let passed = 0;
let failed = 0;
const browserErrors = [];
const wait = (ms) => new Promise((resolveWait) => setTimeout(resolveWait, ms));

if (getApps().length === 0) initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
    clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  }),
});
const auth = getAuth();
const db = getFirestore();
const guestUids = new Set();
const serviceRef = db.collection("services").doc();
const vendorRef = db.collection("vendors").doc(`e2e-auth-flow-${stamp}`);
const servicePath = `/services/e2e-auth-flow-${stamp}`;

function check(label, ok) {
  console.log(`  ${ok ? "✓" : "✗"} ${label}`);
  if (ok) passed += 1;
  else failed += 1;
}

async function until(test, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await test().catch(() => false)) return true;
    await wait(200);
  }
  return false;
}

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolveMessage, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${method}: პასუხის ვადა ამოიწურა`));
    }, 20000);
    pending.set(id, { resolveMessage, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(code) {
  const result = await send("Runtime.evaluate", {
    expression: `(async () => { ${code} })()`,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "შეცდომა ბრაუზერში");
  return result.result.value;
}

async function goto(path, selector = "main") {
  const url = new URL(BASE + path).href;
  await send("Page.navigate", { url });
  if (!(await until(() => evaluate(`return location.href === ${JSON.stringify(url)} && Boolean(document.querySelector(${JSON.stringify(selector)})) && document.readyState === 'complete';`)))) {
    throw new Error(`გვერდი არ ჩაიტვირთა: ${path}`);
  }
  await wait(700);
}

async function resetSession() {
  await send("Page.navigate", { url: "about:blank" });
  await wait(150);
  await send("Storage.clearDataForOrigin", { origin: BASE, storageTypes: "all" });
}

async function fill(selector, text) {
  await evaluate(`const input = document.querySelector(${JSON.stringify(selector)}); input.focus(); input.select(); return true;`);
  await send("Input.insertText", { text });
}

async function submitAuth(email, password, name) {
  if (name) await fill('input[autocomplete="name"]', name);
  await fill('input[type="email"]', email);
  await fill('input[type="password"]', password);
  await evaluate('document.querySelector("input[type=password]").form.requestSubmit(); return true;');
}

async function browserUid() {
  return evaluate(`return await new Promise((resolveUid, reject) => {
    const open = indexedDB.open('firebaseLocalStorageDb');
    open.onerror = () => reject(new Error('სტუმრის შენახული სესია ვერ წავიკითხე'));
    open.onsuccess = () => {
      const database = open.result;
      const request = database.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll();
      request.onerror = () => { database.close(); reject(new Error('სესიის ჩანაწერი ვერ წავიკითხე')); };
      request.onsuccess = () => { database.close(); resolveUid(request.result.find(row => row.value?.uid)?.value.uid ?? null); };
    };
  });`);
}

async function authLink(path) {
  return evaluate(`const link = [...document.querySelectorAll('main a')].find(a => new URL(a.href).pathname === ${JSON.stringify(path)}); return link?.href ?? null;`);
}

async function clickAuthLink(path) {
  await evaluate(`const link = [...document.querySelectorAll('main a')].find(a => new URL(a.href).pathname === ${JSON.stringify(path)}); link.click(); return true;`);
  const title = path === "/login" ? "შესვლა" : "რეგისტრაცია";
  if (!(await until(() => evaluate(`return location.pathname === ${JSON.stringify(path)} && document.querySelector('main h1')?.textContent.trim() === ${JSON.stringify(title)} && Boolean(document.querySelector('input[type=password]'));`)))) {
    throw new Error(`ფორმაზე გადასვლა ვერ შესრულდა: ${path}`);
  }
}

try {
  if (!(await fetch(BASE + "/login")).ok) throw new Error("სატესტო სერვერი არ მუშაობს");
  if (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then(() => true).catch(() => false)) {
    throw new Error(`Chrome-ის პორტი ${DEBUG_PORT} დაკავებულია`);
  }
  profile = await mkdtemp(join(tmpdir(), "all4kids-auth-"));
  chrome = spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank",
  ], { stdio: "ignore", windowsHide: true });
  chrome.on("error", (error) => browserErrors.push(error.message));
  if (!(await until(async () => (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)).ok))) {
    throw new Error("Chrome ვერ გაეშვა");
  }
  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  ws = new WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
  await new Promise((resolveOpen, reject) => {
    ws.addEventListener("open", resolveOpen, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  ws.addEventListener("message", (message) => {
    const data = JSON.parse(message.data);
    if (data.method === "Runtime.exceptionThrown") browserErrors.push(data.params.exceptionDetails.text);
    if (!pending.has(data.id)) return;
    const item = pending.get(data.id);
    pending.delete(data.id);
    clearTimeout(item.timer);
    if (data.error) item.reject(new Error(JSON.stringify(data.error)));
    else item.resolveMessage(data.result);
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await vendorRef.set({
    ownerUid: vendorRef.id, businessName: "[e2e] მომსახურების შემსრულებელი",
    status: "approved", contacts: {}, createdAt: stamp, updatedAt: stamp,
  });
  await serviceRef.set({
    vendorId: vendorRef.id, name: "[e2e] ავტორიზაციის მომსახურება",
    slug: servicePath.split("/").pop(), description: "[e2e] სტუმრის გზის შემოწმება",
    priceInfo: "შეთანხმებით", images: [], categoryId: "e2e-auth-flow",
    parentCategoryId: null, cities: [], ageGroups: [], tags: [], searchTokens: [],
    status: "approved", ratingAvg: 0, ratingCount: 0, createdAt: stamp, updatedAt: stamp,
  });

  for (const width of [390, 1280]) {
    console.log(`\nავტორიზაციის გზა, ${width}px`);
    await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 640 });
    await resetSession();
    await goto("/login", 'input[type="password"]');
    check("ჩვეულებრივი შესვლა სტუმრის ყიდვას არ კეტავს", await evaluate("return document.querySelector('main').innerText.includes('ყიდვა რეგისტრაციის გარეშეც შეგიძლიათ.');"));
    check("ძებნას ასორტიმენტისგან დამოუკიდებელი მინიშნება აქვს", await evaluate("return document.querySelector('input[aria-label=\"პროდუქტების ძებნა\"]').placeholder === 'მოძებნეთ ნივთი ან ბრენდი';"));
    check("შესვლის გვერდს განივი გადაცდენა არ აქვს", await evaluate("return document.documentElement.scrollWidth === document.documentElement.clientWidth;"));

    for (const target of [`${servicePath}?day=1#booking`, "/checkout?from=cart#details"]) {
      await goto(`/login?${new URLSearchParams({ next: target })}`, 'input[type="password"]');
      const link = await authLink("/register");
      check(`${target.split('?')[0]}: რეგისტრაციის ბმულში მთელი მისამართი რჩება`, Boolean(link) && new URL(link).searchParams.get("next") === target);
      check("სტუმრის გაგრძელების მოქმედება ჩანს", await evaluate(`return [...document.querySelectorAll('main a, main button')].some(a => a.textContent.trim() === 'გაგრძელება სტუმრად');`));
      await clickAuthLink("/register");
      const back = await authLink("/login");
      check("შესვლაზე დაბრუნების ბმულიც მისამართს ინახავს", Boolean(back) && new URL(back).searchParams.get("next") === target);
      await clickAuthLink("/login");
      check("ფორმებს შორის რეალური გადასვლისას მისამართი არ იკარგება", await evaluate(`return new URLSearchParams(location.search).get('next') === ${JSON.stringify(target)};`));
      if (target.startsWith(servicePath)) {
        const ready = await until(() => evaluate("return [...document.querySelectorAll('main button')].some(button => button.textContent.trim() === 'გაგრძელება სტუმრად' && !button.disabled);"));
        if (!ready) throw new Error("სტუმრის გაგრძელების ღილაკი არ გააქტიურდა");
        await evaluate("[...document.querySelectorAll('main button')].find(button => button.textContent.trim() === 'გაგრძელება სტუმრად').click(); return true;");
        const opened = await until(() => evaluate(`return location.pathname + location.search + location.hash === ${JSON.stringify(target)} && Boolean(document.querySelector('main form input[type=text]'));`));
        const uid = await browserUid();
        if (uid) guestUids.add(uid);
        check("გამოსული მშობელი სტუმრად ჯავშნის ნამდვილ ფორმას ხსნის", opened);
        check("ეს სტუმრის სესიაა, ანგარიშის პროფილი არ შექმნილა", Boolean(uid) && !(await db.collection("users").doc(uid).get()).exists && (await auth.getUser(uid)).providerData.length === 0);
        if (!opened || !uid) throw new Error("სტუმრის ჯავშნის გზა ვერ დასრულდა");
      } else {
        await evaluate("[...document.querySelectorAll('main a')].find(a => a.textContent.trim() === 'გაგრძელება სტუმრად').click(); return true;");
        check("სტუმრის ყიდვის გზა checkout-ზე აბრუნებს", await until(() => evaluate(`return location.pathname + location.search + location.hash === ${JSON.stringify(target)};`)));
      }
    }

    const target = "/community/mine?view=mine&label=%E1%83%A9%E1%83%94%E1%83%9B%E1%83%98#entries";
    const email = `e2e-auth-flow-${stamp}-${width}@example.com`;
    const password = `Pw-${stamp}!`;
    emails.push(email);
    await goto(`/login?${new URLSearchParams({ next: target })}`, 'input[type="password"]');
    check("საკუთარი განცხადებების კონტექსტი სწორად აიხსნება", await evaluate("return document.querySelector('main').innerText.includes('თქვენი განცხადებების სანახავად შედით ანგარიშში.');"));
    await clickAuthLink("/register");
    await submitAuth(email, password, `[e2e] მშობელი ${width}`);
    const registered = await until(() => evaluate(`return location.pathname + location.search + location.hash === ${JSON.stringify(target)};`));
    check("ნამდვილი რეგისტრაცია საწყის გვერდზე აბრუნებს, პარამეტრებითა და ნიშნულით", registered);
    if (!registered) throw new Error("რეგისტრაციიდან დაბრუნება ვერ შესრულდა");
    const account = await auth.getUserByEmail(email);
    check("რეგისტრაციამ საკუთარი მომხმარებლის ჩანაწერი შექმნა", (await db.collection("users").doc(account.uid).get()).data()?.displayName === `[e2e] მშობელი ${width}`);
    await goto(`/login?${new URLSearchParams({ next: servicePath })}`, 'input[type="password"]');
    await until(() => evaluate("return [...document.querySelectorAll('main button')].some(button => button.textContent.trim() === 'გაგრძელება სტუმრად' && !button.disabled);"));
    await evaluate("[...document.querySelectorAll('main button')].find(button => button.textContent.trim() === 'გაგრძელება სტუმრად').click(); return true;");
    const returned = await until(() => evaluate(`return location.pathname === ${JSON.stringify(servicePath)} && Boolean(document.querySelector('main form input[type=text]'));`));
    check("არსებული ანგარიში გაგრძელებისას სტუმრის სესიით არ ჩანაცვლდება", returned && await browserUid() === account.uid);

    await resetSession();
    await goto(`/register?${new URLSearchParams({ next: target })}`, 'input[type="password"]');
    await clickAuthLink("/login");
    await submitAuth(email, password);
    const loggedIn = await until(() => evaluate(`return location.pathname + location.search + location.hash === ${JSON.stringify(target)};`));
    check("რეგისტრაციიდან შესვლაზე გადასვლის შემდეგ ნამდვილი შესვლაც საწყის გვერდზე აბრუნებს", loggedIn);
    if (!loggedIn) throw new Error("შესვლიდან დაბრუნება ვერ შესრულდა");

    for (const invalid of ["https://example.com/", "//example.com/", "javascript:alert(1)", "/\\example.com/"]) {
      for (const page of ["login", "register"]) {
        await goto(`/${page}?${new URLSearchParams({ next: invalid })}`, 'input[type="password"]');
        const href = await authLink(page === "login" ? "/register" : "/login");
        check(`${page}: არალოკალური მისამართი არ გადადის მეორე ფორმაში`, Boolean(href) && new URL(href).origin === BASE && new URL(href).searchParams.get("next") === "/");
      }
    }
    await resetSession();
    await goto(`/login?${new URLSearchParams({ next: "/\\example.com/" })}`, 'input[type="password"]');
    await submitAuth(email, password);
    check("არალოკალური მისამართით ნამდვილი შესვლა საიტის მთავარზე აბრუნებს", await until(() => evaluate(`return location.origin === ${JSON.stringify(BASE)} && location.pathname === '/';`)));

    await goto("/privacy");
    check("პოლიტიკა ელფოსტას არჩევითად ასახელებს", await evaluate("return document.querySelector('main').innerText.includes('ელექტრონული ფოსტა და კურიერისთვის დატოვებული კომენტარი არჩევითია.');"));
    check("პოლიტიკა სტუმრის ბმულის სხვა მოწყობილობიდან გახსნას განმარტავს", await evaluate("return document.querySelector('main').innerText.includes('სხვა მოწყობილობიდანაც იხსნება, ანგარიშში შესვლის გარეშე.');"));
  }
  check("ბრაუზერში შესრულების შეცდომები არ დაფიქსირდა", browserErrors.length === 0);
} catch (error) {
  failed += 1;
  console.error(error.message);
} finally {
  ws?.close();
  for (const item of pending.values()) clearTimeout(item.timer);
  if (chrome?.pid) await new Promise((resolveKill) => {
    const child = spawn("taskkill", ["/PID", String(chrome.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    child.on("close", resolveKill);
    child.on("error", resolveKill);
  });
  for (const email of emails) {
    try {
      const account = await auth.getUserByEmail(email);
      await db.recursiveDelete(db.collection("users").doc(account.uid));
      await auth.deleteUser(account.uid);
      console.log(`წაიშალა საკუთარი სატესტო ანგარიში: ${email}`);
    } catch (error) {
      if (error.code !== "auth/user-not-found") { failed += 1; console.error("ანგარიშის გასუფთავება ვერ შესრულდა:", error.message); }
    }
  }
  for (const uid of guestUids) {
    await auth.deleteUser(uid);
  }
  await serviceRef.delete();
  await vendorRef.delete();
  console.log(`წაიშალა საკუთარი სატესტო მომსახურება, შემსრულებელი და ${guestUids.size} სტუმრის სესია`);
  if (profile && dirname(resolve(profile)) === resolve(tmpdir()) && basename(profile).startsWith("all4kids-auth-")) {
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(`\n${passed} გაიარა, ${failed} ჩავარდა`);
  process.exitCode = failed ? 1 : 0;
}
