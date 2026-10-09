/**
 * ფასდაკლების ფილტრი ნამდვილ ბაზასა და Chrome-ში, 390 და 1280 პიქსელზე.
 * production build და დაცული სერვერი პორტზე 3100 უნდა მუშაობდეს.
 * node --env-file=.env.local e2e-sale-filter.mjs
 * ქმნის საკუთარ [e2e] კატეგორიებსა და პროდუქტებს, ბოლოს მხოლოდ მათ შლის.
 * settings/copy მხოლოდ იკითხება, ლენტის უცვლელობაც მოწმდება.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { buildSearchTokens } from "./src/lib/search-tokens.mjs";
import { isProductOnSale } from "./src/lib/product-sale.mjs";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const PORT = Number(process.env.DEBUG_PORT ?? 9337);
const CHROME = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
initializeApp({ credential: cert({
  projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
  clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
}) });
const db = getFirestore();
const stamp = Date.now();
const prefix = `e2e-sale-${stamp}`;
const parent = db.collection("categories").doc(`${prefix}-parent`);
const child = db.collection("categories").doc(`${prefix}-child`);
const vendor = db.collection("vendors").doc(prefix);
const products = [];
const pending = new Map();
const errors = [];
let chrome, profile, ws;
let nextId = 0, passed = 0, failed = 0;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
function check(label, ok) {
  console.log(`  ${ok ? "✓" : "✗"} ${label}`);
  if (ok) passed++;
  else failed++;
}
async function until(test) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (await test().catch(() => false)) return true;
    await wait(200);
  }
  return false;
}
function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolveMessage, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method}: პასუხის ვადა ამოიწურა`)); }, 20000);
    pending.set(id, { resolveMessage, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(code) {
  const result = await send("Runtime.evaluate", { expression: `(async () => { ${code} })()`, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "შეცდომა ბრაუზერში");
  return result.result.value;
}
async function goto(params) {
  const url = `${BASE}/products?${new URLSearchParams(params)}`;
  await send("Page.navigate", { url });
  if (!(await until(() => evaluate(`return location.href === ${JSON.stringify(url)} && Boolean(document.querySelector('main h1')) && document.readyState === 'complete';`)))) {
    throw new Error(`კატალოგი არ ჩაიტვირთა: ${new URLSearchParams(params)}`);
  }
  await wait(700);
}
async function state() {
  return evaluate(`return {
    params: Object.fromEntries(new URLSearchParams(location.search)),
    title: document.querySelector('main h1')?.textContent.trim(),
    text: document.querySelector('main')?.innerText,
    cards: [...document.querySelectorAll('main a[href^="/products/${prefix}-p-"]')].map(a => a.getAttribute('href')),
    overflow: document.documentElement.scrollWidth > innerWidth,
  };`);
}
async function click(label) {
  await evaluate(`const a = [...document.querySelectorAll('main a')].find(a => a.textContent.trim() === ${JSON.stringify(label)} && a.getClientRects().length); if (!a) throw new Error('ბმული ვერ მოიძებნა'); a.click(); return true;`);
  await wait(700);
}
async function awaitParams(expected) {
  if (!(await until(() => evaluate(`const p = new URLSearchParams(location.search); return Object.entries(${JSON.stringify(expected)}).every(([k,v]) => p.get(k) === v);`)))) {
    throw new Error("ფილტრის ნავიგაცია ვერ შესრულდა");
  }
  await wait(700);
}
async function addProduct(number, extra = {}) {
  const ref = db.collection("products").doc(`${prefix}-p-${number}`);
  products.push(ref);
  const data = {
    vendorId: vendor.id, name: `[e2e] ფასდაკლების ნივთი ${number}`,
    slug: ref.id, description: "[e2e] ფილტრის შემოწმება", images: [],
    price: 100, salePrice: 20 + Number(number), stock: 5,
    categoryId: child.id, parentCategoryId: parent.id,
    ageGroups: ["3-6"], gender: "unisex", brand: "[e2e] Sale A",
    tags: [], status: "approved", ratingAvg: 0, ratingCount: 0,
    createdAt: stamp - 100000 + Number(number), updatedAt: stamp,
    ...extra,
  };
  data.effectivePrice = data.salePrice ?? data.price;
  data.inStock = data.stock > 0;
  data.onSale = isProductOnSale(data);
  data.searchTokens = buildSearchTokens({ name: data.name, brand: data.brand, tags: [], categoryName: "[e2e] ფასდაკლება" });
  await ref.set(data);
}
const copyBefore = JSON.stringify((await db.collection("settings").doc("copy").get()).data());
try {
  if (!(await fetch(BASE + "/login")).ok) throw new Error("სატესტო სერვერი არ მუშაობს");
  if (await fetch(`http://127.0.0.1:${PORT}/json/version`).then(() => true).catch(() => false)) throw new Error("Chrome-ის სატესტო პორტი დაკავებულია");
  await parent.set({ name: "[e2e] ფასდაკლება", slug: parent.id, parentId: null, kind: "product", sortOrder: 999 });
  await child.set({ name: "[e2e] ფასდაკლების შვილი", slug: child.id, parentId: parent.id, kind: "product", sortOrder: 999 });
  await vendor.set({ ownerUid: vendor.id, businessName: "[e2e] ფასდაკლების მაღაზია", status: "approved", contacts: {}, createdAt: stamp, updatedAt: stamp });
  for (let i = 0; i < 26; i++) await addProduct(i, { brand: i === 0 ? "[e2e] Sale B" : "[e2e] Sale A" });
  await addProduct(26, { stock: 0 });
  await addProduct(27, { ageGroups: ["6-9"], gender: "boy" });
  await addProduct(28, { salePrice: null, createdAt: stamp });
  await addProduct(29, { salePrice: null, createdAt: stamp + 1 });
  await addProduct(30, { status: "pending", createdAt: stamp + 2 });

  // ინდექსების გაერთიანება ყველა მოქმედ კომბინაციაზე, მცირე მიზნობრივი წაკითხვებით.
  for (const field of [null, "parentCategoryId", "categoryId"]) {
    for (const age of [false, true]) for (const gender of [false, true]) for (const stock of [false, true]) {
      let q = db.collection("products").where("status", "==", "approved").where("onSale", "==", true);
      if (field) q = q.where(field, "==", field === "categoryId" ? child.id : parent.id);
      if (age) q = q.where("ageGroups", "array-contains-any", ["3-6", "6-9"]);
      if (gender) q = q.where("gender", "in", ["girl", "unisex"]);
      if (stock) q = q.where("inStock", "==", true);
      for (const [sortField, direction] of [["createdAt", "desc"], ["effectivePrice", "asc"], ["effectivePrice", "desc"]]) {
        const snap = await q.orderBy(sortField, direction).limit(1).get();
        check(`ინდექსი ${field ?? "ყველა"}/${age}/${gender}/${stock}/${sortField}/${direction}`, snap.size === 1);
      }
      const count = (await q.count().get()).data().count;
      check(`რაოდენობა ${field ?? "ყველა"}/${age}/${gender}/${stock}`, field ? count === (gender ? 27 : 28) - (stock ? 1 : 0) : count >= 26);
    }
    for (const [sortField, direction] of [["createdAt", "desc"], ["effectivePrice", "asc"], ["effectivePrice", "desc"]]) {
      let q = db.collection("products").where("status", "==", "approved").where("onSale", "==", true).where("searchTokens", "array-contains-any", ["ფასდაკლებ"]);
      if (field) q = q.where(field, "==", field === "categoryId" ? child.id : parent.id);
      check(`ძებნის ინდექსი ${field ?? "ყველა"}/${sortField}/${direction}`, (await q.orderBy(sortField, direction).limit(1).get()).size === 1);
    }
  }

  profile = await mkdtemp(join(tmpdir(), "all4kids-sale-"));
  chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore", windowsHide: true });
  chrome.on("error", (error) => errors.push(error.message));
  if (!(await until(async () => (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok))) throw new Error("Chrome ვერ გაეშვა");
  const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  ws = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise((done, reject) => { ws.addEventListener("open", done, { once: true }); ws.addEventListener("error", reject, { once: true }); });
  ws.addEventListener("message", (message) => {
    const data = JSON.parse(message.data);
    if (data.method === "Runtime.exceptionThrown") errors.push(data.params.exceptionDetails.text);
    if (!pending.has(data.id)) return;
    const item = pending.get(data.id); pending.delete(data.id); clearTimeout(item.timer);
    if (data.error) item.reject(new Error(JSON.stringify(data.error)));
    else item.resolveMessage(data.result);
  });
  await send("Page.enable"); await send("Runtime.enable");
  for (const width of [390, 1280]) {
    console.log(`\nChrome ${width}px`);
    await send("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: false });
    const base = { category: parent.id, sale: "1" };
    await goto({ category: parent.id, page: "2" });
    let s = await state();
    check("ჩვეულებრივი კატალოგის რაოდენობა 30", s.text.includes("30 ნივთი"));
    if (width < 1024) await evaluate("document.querySelector('main button[aria-expanded]').click(); return true;");
    await click("მხოლოდ ფასდაკლებული");
    await awaitParams({ sale: "1", category: parent.id, page: null });
    s = await state();
    check("ფილტრის არჩევა პირველ გვერდზე აბრუნებს", s.params.page === undefined);
    check("სათაური ფასდაკლებას ასახელებს", s.title === "ფასდაკლებული ნივთები");
    check("28 ფასდაკლებული, პირველი გვერდი 24", s.text.includes("28 ნივთი") && s.cards.length === 24);
    check("ჩვეულებრივი და pending ნივთები არ ჩანს", !s.cards.some(href => /-p-(28|29|30)$/.test(href)));
    check("ჰორიზონტალური გადაცდენა არ არის", !s.overflow);
    await click("2"); await awaitParams({ sale: "1", page: "2" }); s = await state();
    check("მეორე გვერდი ინახავს ფილტრს და ძველ ფასდაკლებას", s.cards.length === 4 && s.cards.includes(`/products/${prefix}-p-0`));
    await goto({ ...base, sort: "price-asc" }); s = await state();
    check("იაფიდან დალაგება მოქმედ ფასზეა", s.cards[0] === `/products/${prefix}-p-0`);
    await evaluate("const s = document.querySelector('select[aria-label=დალაგება]'); s.value = 'price-desc'; s.dispatchEvent(new Event('change', { bubbles: true })); return true;");
    await awaitParams({ sale: "1", sort: "price-desc" }); s = await state();
    check("დალაგების შეცვლა ინახავს ფასდაკლებას", s.cards[0] === `/products/${prefix}-p-27`);
    await goto({ ...base, stock: "1", age: "3-6", gender: "girl" }); s = await state();
    check("ასაკი, სქესი და მარაგი ერთად მუშაობს", s.text.includes("26 ნივთი") && !s.cards.some(h => /-p-(26|27|28|29|30)$/.test(h)));
    await goto({ ...base, category: child.id, brand: "[e2e] Sale B", min: "19", max: "21" }); s = await state();
    check("შვილი კატეგორია, ბრენდი და ფასი ერთად მუშაობს", s.cards.length === 1 && s.cards[0] === `/products/${prefix}-p-0`);
    check("ფასის ფორმა ინახავს ფასდაკლებას", await evaluate("return [...document.querySelectorAll('form[action=\"/products\"]')].every(f => f.querySelector('input[name=sale]')?.value === '1');"));
    await goto({ ...base, q: "ფასდაკლების", stock: "1", age: "3-6", gender: "girl" }); s = await state();
    check("ტექსტური ძებნა ინახავს ფასდაკლებას", s.text.includes("26 ნივთი") && !s.cards.some(h => /-p-(26|27|28|29|30)$/.test(h)));
    await goto({ ...base, q: "არარსებულისაძიებოსიტყვა" }); s = await state();
    check("ცარიელ ძებნაში სიტყვის მოხსნა ფასდაკლებას ტოვებს", await evaluate("const a = [...document.querySelectorAll('main a')].find(a => a.textContent.includes('ძებნის გარეშე ჩვენება')); return a && new URL(a.href).searchParams.get('sale') === '1' && !new URL(a.href).searchParams.has('q');"));
    await goto({ ...base, age: "0-1" }); s = await state();
    check("ცარიელი არჩევანი გასუფთავების გზას აჩვენებს", s.cards.length === 0 && s.text.includes("ამ ფილტრით ჯერ არაფერია") && s.text.includes("ფილტრების გასუფთავება"));
    await goto({ ...base, stock: "1", sort: "price-asc" });
    await click("ფასდაკლებული"); await awaitParams({ sale: null, stock: "1", sort: "price-asc" }); s = await state();
    check("ფასდაკლების მოხსნა სხვა არჩევანს ინახავს", s.params.sale === undefined && s.params.stock === "1" && s.text.includes("29 ნივთი"));
    await goto({ ...base, stock: "1", sort: "price-asc" });
    await click("ყველა ფილტრის მოხსნა"); await awaitParams({ sale: null, category: null, stock: null, sort: "price-asc" });
    check("ყველა ფილტრის მოხსნა ფასდაკლებასაც ხსნის", (await state()).params.sale === undefined);
    await goto({ category: parent.id, sale: "0" }); s = await state();
    check("მხოლოდ sale=1 რთავს ფილტრს", s.text.includes("30 ნივთი") && s.title !== "ფასდაკლებული ნივთები");
  }
  check("ბრაუზერში შესრულების შეცდომები არ არის", errors.length === 0);
} catch (error) {
  failed++; console.error(error.message);
} finally {
  ws?.close(); for (const item of pending.values()) clearTimeout(item.timer);
  if (chrome?.pid) await new Promise((done) => {
    const kill = spawn("taskkill", ["/PID", String(chrome.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    kill.on("close", done); kill.on("error", done);
  });
  const batch = db.batch();
  for (const ref of [...products, parent, child, vendor]) batch.delete(ref);
  await batch.commit();
  check("საკუთარი სატესტო ჩანაწერები წაიშალა", (await parent.get()).exists === false && (await child.get()).exists === false && (await vendor.get()).exists === false && (await db.getAll(...products)).every(s => !s.exists));
  check("ცოცხალი ლენტის მთელი ჩანაწერი უცვლელია", JSON.stringify((await db.collection("settings").doc("copy").get()).data()) === copyBefore);
  if (profile && dirname(resolve(profile)) === resolve(tmpdir()) && basename(profile).startsWith("all4kids-sale-")) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  console.log(`\n${passed} გაიარა, ${failed} ჩავარდა`);
  process.exitCode = failed ? 1 : 0;
}
