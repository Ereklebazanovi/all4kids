/**
 * J6 მობილურის განლაგება და კატეგორიის ჩარჩოები ნამდვილ Chrome-ში.
 * production build და დაცული სერვერი 3100-ზე წინასწარ უნდა მუშაობდეს.
 * node --env-file=.env.local e2e-mobile-layout.mjs
 * მხოლოდ საკუთარ სატესტო სესიას, მომსახურებას და შეკვეთებს ქმნის და შლის.
 * ბანკსა და შეტყობინებების არხებს არ მიმართავს.
 */
import { spawn } from "node:child_process";
import { randomInt } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const PORT = Number(process.env.DEBUG_PORT ?? 9337);
const CHROME = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const stamp = Date.now();
const wait = (ms) => new Promise(done => setTimeout(done, ms));
let passed = 0, failed = 0, chrome, profile, ws, guestUid;
let nextId = 0;
const pending = new Map(), errors = [], owned = [];
if (!getApps().length) initializeApp({ credential: cert({
  projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
  clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
}) });
const db = getFirestore(), auth = getAuth();
const vendor = db.collection("vendors").doc(`e2e-mobile-${stamp}`);
const service = db.collection("services").doc();
const servicePath = `/services/e2e-mobile-${stamp}`;
const orders = {};
const copyBefore = JSON.stringify((await db.collection("settings").doc("copy").get()).data());

function check(label, ok) {
  console.log(`  ${ok ? "✓" : "✗"} ${label}`);
  if (ok) passed++; else failed++;
}
async function until(test, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await test().catch(() => false)) return true; await wait(200); }
  return false;
}
function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((done, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method}: პასუხის ვადა ამოიწურა`)); }, 20000);
    pending.set(id, { done, reject, timer }); ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(code) {
  const r = await send("Runtime.evaluate", { expression: `(async () => { ${code} })()`, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "შეცდომა ბრაუზერში");
  return r.result.value;
}
async function goto(path, selector = "main h1") {
  await send("Page.navigate", { url: BASE + path });
  if (!await until(() => evaluate(`return location.href === ${JSON.stringify(new URL(BASE + path).href)} && document.readyState === 'complete' && Boolean(document.querySelector(${JSON.stringify(selector)}));`))) throw new Error(`ვერ ჩაიტვირთა: ${path}`);
  await evaluate("await document.fonts.ready; return true;");
  await wait(700);
  // ინსტალაციის დამოუკიდებელი შეთავაზება ვხურავთ, როგორც მშობელი.
  await evaluate("document.querySelector('button[aria-label=\"დახურვა\"]')?.click(); return true;");
  await wait(100);
}
async function click(selector, scroll = true) {
  if (scroll) await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'}); return true;`);
  await wait(100);
  const p = await evaluate(`const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...p });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...p });
}
async function screenshot(label) {
  await evaluate("await Promise.all(document.querySelector('#faq-guide')?.getAnimations().map(a=>a.finished.catch(()=>{}))??[]);return true;");
  const shot = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(`.tmp-j6-mobile-${label}.png`, Buffer.from(shot.data, "base64"));
}
async function noOverflow() {
  const m=await evaluate("const root=document.documentElement;return {width:root.clientWidth,scroll:root.scrollWidth,inner:innerWidth,rootStyle:root.style.cssText,bodyOverflow:getComputedStyle(document.body).overflowX,body:document.body.getBoundingClientRect().width,main:document.querySelector('main').getBoundingClientRect().width,outside:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>root.clientWidth+1).slice(0,8).map(e=>({tag:e.tagName,class:e.getAttribute('class'),right:e.getBoundingClientRect().right}))};");
  if(m.width!==m.scroll)console.log('  width metrics',JSON.stringify(m));
  return m.width===m.scroll;
}
async function helpVisible() {
  return evaluate("const b=document.querySelector('#faq-help'),r=b.getBoundingClientRect(); return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=document.documentElement.clientWidth && b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));");
}
async function categoryRingsVisible() {
  return evaluate("const row=[...document.querySelectorAll('main a')].find(a=>a.textContent.includes('ყველა განყოფილება'))?.parentElement;if(!row)return false;const chips=[...row.querySelectorAll('a.ring-1')],r=row.getBoundingClientRect();return chips.length>0 && chips.every(a=>{const c=a.getBoundingClientRect();return getComputedStyle(row).overflowY==='visible'||c.top-1>=r.top && c.bottom+1<=r.bottom;});");
}
async function wheel(x, y, deltaY) {
  await send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY });
  await wait(350);
}
async function swipe(point) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  for (let step = 1; step <= 8; step++) {
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x, y: point.y - step * 15 }] });
    await wait(40);
  }
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(350);
}
async function longFaqBody() {
  return evaluate("const b=document.querySelector('#faq-guide [aria-live=polite]'),p=document.createElement('p');p.textContent='[e2e] გრძელი პასუხის სქროლის შემოწმება. '.repeat(160);b.append(p);b.scrollTop=0;const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};");
}

try {
  if (!new URL(BASE).hostname.match(/^(127\.0\.0\.1|localhost)$/)) throw new Error("ტესტი მხოლოდ ადგილობრივ სერვერზე მუშაობს");
  if (!(await fetch(BASE + "/login")).ok) throw new Error("სატესტო სერვერი არ მუშაობს");
  if (await fetch(`http://127.0.0.1:${PORT}/json/version`).then(() => true).catch(() => false)) throw new Error("Chrome-ის სატესტო პორტი დაკავებულია");
  profile = await mkdtemp(join(tmpdir(), "all4kids-mobile-"));
  chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore", windowsHide: true });
  chrome.on("error", error => errors.push(error.message));
  if (!await until(async () => (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok)) throw new Error("Chrome ვერ გაეშვა");
  const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  ws = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise((done, reject) => { ws.addEventListener("open", done, { once: true }); ws.addEventListener("error", reject, { once: true }); });
  ws.addEventListener("message", event => {
    const data = JSON.parse(event.data);
    if (data.method === "Runtime.exceptionThrown") errors.push(data.params.exceptionDetails.text);
    if (!pending.has(data.id)) return;
    const p = pending.get(data.id); pending.delete(data.id); clearTimeout(p.timer);
    if (data.error) p.reject(new Error(JSON.stringify(data.error))); else p.done(data.result);
  });
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 700, deviceScaleFactor: 1, mobile: false });
  await goto("/register", 'main input[type="password"]');
  await evaluate("const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='გასაგებია'); b?.click(); return true;");

  owned.push(vendor, service);
  await vendor.set({ ownerUid: vendor.id, businessName: "[e2e] მობილურის მაღაზია", status: "approved", contacts: { phone: "555000000" }, createdAt: stamp, updatedAt: stamp });
  await service.set({ vendorId: vendor.id, name: "[e2e] მობილურის მომსახურება", slug: servicePath.split('/').pop(), description: "[e2e] სტუმრის სესიის შემოწმება", priceInfo: "შეთანხმებით", images: [], categoryId: "e2e-mobile", parentCategoryId: null, cities: [], ageGroups: [], tags: [], searchTokens: [], status: "approved", ratingAvg: 0, ratingCount: 0, createdAt: stamp, updatedAt: stamp });
  await goto(`/login?${new URLSearchParams({ next: servicePath + '#booking' })}`, 'main input[type="password"]');
  if (!await until(() => evaluate("return [...document.querySelectorAll('main button')].some(b=>b.textContent.trim()==='გაგრძელება სტუმრად' && !b.disabled);"))) throw new Error("სტუმრის ღილაკი არ გააქტიურდა");
  await evaluate("[...document.querySelectorAll('main button')].find(b=>b.textContent.trim()==='გაგრძელება სტუმრად').click(); return true;");
  if (!await until(() => evaluate(`return location.pathname === ${JSON.stringify(servicePath)} && Boolean(document.querySelector('main form input[type=text]'));`))) throw new Error("სტუმრის ფორმა ვერ გაიხსნა");
  guestUid = await evaluate(`return await new Promise((done,reject)=>{
    const request=indexedDB.open('firebaseLocalStorageDb'); request.onerror=()=>reject(new Error('სესიის კითხვა ვერ შესრულდა'));
    request.onsuccess=()=>{const database=request.result; const rows=database.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); rows.onsuccess=()=>{database.close();done(rows.result.find(r=>r.value?.uid)?.value.uid);};};
  });`);
  if (!guestUid || (await auth.getUser(guestUid)).providerData.length) throw new Error("საკუთარი სტუმრის სესია ვერ დადასტურდა");
  check("შეკვეთები ნამდვილ სტუმრის სესიას ეკუთვნის", !(await db.collection("users").doc(guestUid).get()).exists);

  for (const status of ["paid", "pending", "failed"]) {
    const ref = db.collection("orders").doc(); owned.push(ref); orders[status] = ref;
    const data = { id: ref.id, customerUid: guestUid, customerName: "[e2e] მობილურის მშობელი", customerPhone: "555000000", customerEmail: "", city: "თბილისი", deliveryAddress: "[e2e] სატესტო მისამართი", totalAmount: 123.45, refundedAmount: 0, vendorIds: [vendor.id], paymentStatus: status, createdAt: stamp, updatedAt: stamp };
    if (status === "paid") {
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
      let code, link;
      do { code = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join(''); link = db.collection("orderLinks").doc(code); } while ((await link.get()).exists);
      owned.push(link); await link.create({ orderId: ref.id, createdAt: stamp }); data.linkCode = code;
    }
    await ref.set(data);
    const sub = ref.collection("subOrders").doc(vendor.id); owned.push(sub);
    await sub.set({ id: vendor.id, orderId: ref.id, vendorId: vendor.id, customerUid: guestUid, customerName: data.customerName, customerPhone: data.customerPhone, city: data.city, deliveryAddress: data.deliveryAddress, paymentStatus: status, status: "new", items: [{ productId: `e2e-mobile-${stamp}`, name: "[e2e] მობილურის ნივთი", image: "", price: 123.45, quantity: 1 }], itemsTotal: 123.45, deliveryFee: 0, deliveryDays: "1-2", commissionPercent: 0, commissionAmount: 0, vendorEarnings: 123.45, paidOutAt: null, createdAt: stamp, updatedAt: stamp });
  }

  const widths=process.env.E2E_WIDTHS?.split(',').map(Number)??[360,390,414,640,1280];
  if(widths.some(width=>![360,390,414,640,1280].includes(width)))throw new Error('Unknown test width');
  for (const width of widths) {
    console.log(`\nგანლაგება ${width}px`);
    await send("Emulation.setDeviceMetricsOverride", { width, height: width < 640 ? 700 : 900, deviceScaleFactor: 1, mobile: false });
    await goto("/register", 'main button[type="submit"]');
    await evaluate("document.querySelector('main button[type=submit]').scrollIntoView({block:'center',behavior:'instant'}); return true;");
    check("დახმარება რეგისტრაციის ღილაკს არ ფარავს", await evaluate("const b=document.querySelector('main button[type=submit]'),r=b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.right-4,r.y+r.height/2));"));
    check("რეგისტრაცია ეკრანის სიგანეში ეტევა", await noOverflow());
    if (width === 390) await screenshot("register-390");
    check("დახმარება სქროლის დროსაც ჩანს", await helpVisible());
    await evaluate("window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});return true;");
    check("დახმარება გვერდის ბოლოშიც ხილული და დასაჭერია", await helpVisible());
    check("დახმარება კომპაქტურია", await evaluate(`const r=document.querySelector('#faq-help').getBoundingClientRect();return r.width===${width < 640 ? 40 : 48} && r.height===r.width;`));
    if (width < 640) {
      check("დახმარება ჰედერშია და ძებნას არ ფარავს", await evaluate("const b=document.querySelector('#faq-help'),r=b.getBoundingClientRect(),h=b.closest('header').getBoundingClientRect(),s=[...document.querySelectorAll('header input[type=search]')].find(s=>s.getBoundingClientRect().width)?.getBoundingClientRect();return r.top>=h.top && r.bottom<=h.bottom && s?.width>180 && s.right<=r.left;"));
      await click('button[aria-label="მენიუ"]');
      await click('#faq-help');
      check("დახმარების გახსნა მენიუს ხურავს და ფონს აჩერებს", await until(() => evaluate("return Boolean(document.querySelector('#faq-guide')) && !document.querySelector('button[aria-label=\"მენიუს დახურვა\"]') && document.documentElement.style.overflowY==='hidden';")));
      await click('button[aria-label="მეგზურის დახურვა"]');
    } else check("დიდ ეკრანზე დახმარება ეკრანის ქვედა კუთხეშია", await evaluate("const b=document.querySelector('#faq-help'),r=b.getBoundingClientRect();return getComputedStyle(b).position==='fixed' && Math.abs(innerHeight-r.bottom-16)<1;"));
    await evaluate("window.scrollTo({top:(document.documentElement.scrollHeight-innerHeight)/2,behavior:'instant'});return true;");
    const beforeHelp = await evaluate("return {y:scrollY,width:document.querySelector('main').getBoundingClientRect().width,overflow:document.documentElement.style.overflowY,gutter:document.documentElement.style.scrollbarGutter};");
    await click("#faq-help", false);
    check("მეგზური იხსნება", await until(() => evaluate("return Boolean(document.querySelector('#faq-guide button')) && document.querySelector('#faq-help').getAttribute('aria-expanded')==='true';")));
    await evaluate("await Promise.all(document.querySelector('#faq-guide').getAnimations().map(a=>a.finished.catch(()=>{})));return true;");
    check("მეგზური ეკრანში ეტევა და მობილურის ჰედერს არ ფარავს", await evaluate(`const r=document.querySelector('#faq-guide').getBoundingClientRect(),h=document.querySelector('#faq-help').closest('header').getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=document.documentElement.clientWidth && (${width}>=640 || r.top>=h.bottom);`));
    check("მეგზურის ფანჯარა კომპაქტურია", await evaluate(`const r=document.querySelector('#faq-guide').getBoundingClientRect();return r.height<=420.5 && r.width<=${width < 640 ? 320.5 : 360.5};`));
    check("გახსნისას გვერდის მდებარეობა და სიგანე არ იცვლება", await evaluate(`return Math.abs(scrollY-${beforeHelp.y})<1 && Math.abs(document.querySelector('main').getBoundingClientRect().width-${beforeHelp.width})<1 && getComputedStyle(document.body).overflowX==='clip';`));
    if (width === 390) await screenshot("help-390");
    const bodyPoint = await longFaqBody();
    await wheel(bodyPoint.x, bodyPoint.y, 400);
    check("გრძელი პასუხი შიგნით სქროლავს, ფონი უძრავია", await evaluate(`return document.querySelector('#faq-guide [aria-live=polite]').scrollTop>0 && Math.abs(scrollY-${beforeHelp.y})<1;`));
    await evaluate("const b=document.querySelector('#faq-guide [aria-live=polite]');b.scrollTop=b.scrollHeight;return true;");
    await wheel(bodyPoint.x, bodyPoint.y, 400);
    check("პასუხის ბოლოში სქროლი ფონზე არ გადადის", await evaluate(`return Math.abs(scrollY-${beforeHelp.y})<1;`));
    await evaluate("document.querySelector('#faq-guide [aria-live=polite]').scrollTop=0;return true;");
    await wheel(bodyPoint.x, bodyPoint.y, -400);
    await wheel(8, width < 640 ? 650 : 850, 250);
    check("პასუხის დასაწყისში და ფანჯრის გარეთ ფონი არ სქროლავს", await evaluate(`return Math.abs(scrollY-${beforeHelp.y})<1;`));
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    check("Escape მეგზურს ხურავს და ფოკუსს აბრუნებს", await until(() => evaluate("return !document.querySelector('#faq-guide') && document.activeElement.id==='faq-help';")));
    check("დახურვისას სქროლის პარამეტრები და ადგილი აღდგება", await until(() => evaluate(`return document.documentElement.style.overflowY===${JSON.stringify(beforeHelp.overflow)} && document.documentElement.style.scrollbarGutter===${JSON.stringify(beforeHelp.gutter)} && Math.abs(scrollY-${beforeHelp.y})<1;`)));
    await wheel(8, width < 640 ? 650 : 850, 250);
    check("დახურვის შემდეგ გვერდი კვლავ სქროლავს", await evaluate(`return scrollY>${beforeHelp.y}+1;`));

    if (width < 640) {
      await click('#faq-help', false);
      await click('button[aria-label="მენიუ"]', false);
      await click('button[aria-label="მეგზურის დახურვა"]', false);
      check("დახმარების დახურვა ღია მენიუს ჩაკეტვას არ აუქმებს", await until(() => evaluate("return !document.querySelector('#faq-guide') && Boolean(document.querySelector('button[aria-label=\"მენიუს დახურვა\"]')) && document.documentElement.style.overflowY==='hidden';")));
      await click('button[aria-label="მენიუს დახურვა"]', false);
      check("ბოლო ფანჯრის დახურვა ფონის სქროლს აღადგენს", await until(() => evaluate("return document.documentElement.style.overflowY!=='hidden';")));
    }
    if (width === 390) {
      await click('#faq-help', false);
      await click('header a[href="/"]', false);
      check("გვერდის შეცვლა მეგზურს ხურავს და სქროლს ათავისუფლებს", await until(() => evaluate("return location.pathname==='/' && !document.querySelector('#faq-guide') && document.documentElement.style.overflowY!=='hidden';")));
    }

    for (const path of ["/products", "/products?sale=1&stock=1", "/products?q=არარსებულისაძიებოსიტყვა"]) {
      await goto(path);
      check(`${path}: რაოდენობის ტექსტი სრულად ჩანს`, await evaluate("const p=document.querySelector('select[aria-label=დალაგება]').parentElement.parentElement.querySelector('p'); return p.scrollWidth<=p.clientWidth && p.scrollHeight<=p.clientHeight && (p.textContent.includes('ნივთი') || p.textContent.includes('შედეგი არ არის'));"));
      check(`${path}: ფილტრი და დალაგება ერთმანეთს არ ფარავს`, await evaluate("const s=document.querySelector('select[aria-label=დალაგება]'),r=s.getBoundingClientRect(),f=s.parentElement.parentElement.querySelector('button[aria-expanded]')?.getBoundingClientRect(); return r.left>=0 && r.right<=document.documentElement.clientWidth && (!f || !f.width || f.right<=r.left || f.bottom<=r.top || r.bottom<=f.top);"));
      check(`${path}: გვერდი ეკრანის სიგანეში ეტევა`, await noOverflow());
      if (width === 390 && path === "/products") { await evaluate("document.querySelector('select[aria-label=დალაგება]').scrollIntoView({block:'center',behavior:'instant'}); return true;"); await screenshot("catalog-390"); }
    }
    await goto('/products?category=clothing');
    check("ქვეკატეგორიების ზედა და ქვედა ჩარჩოები სრულად ჩანს", await categoryRingsVisible());
    await evaluate("const row=[...document.querySelectorAll('main a')].find(a=>a.textContent.includes('ყველა განყოფილება')).parentElement;row.scrollLeft=row.scrollWidth;return true;");
    check("გადასაფურცლ რიგშიც ჩარჩოები არ იჭრება", await categoryRingsVisible());
    check("ქვეკატეგორიები გვერდს განივად არ ზრდის", await noOverflow());
    if (width === 390) await screenshot("category-390");
    for (const status of ["paid", "pending", "failed"]) {
      await goto(`/checkout/success/${orders[status].id}`);
      const title = { paid: "შეკვეთა მიღებულია", pending: "გადახდა მოწმდება", failed: "გადახდა ვერ შესრულდა" }[status];
      check(`${status}: შედეგის სათაური სწორია`, await until(() => evaluate(`return document.querySelector('main h1')?.textContent.trim()===${JSON.stringify(title)};`)));
      check(`${status}: თანხა და შედეგი პირველ ეკრანზე ჩანს`, await evaluate("const title=document.querySelector('main h1').getBoundingClientRect(); const sum=[...document.querySelectorAll('main span')].find(s=>s.textContent.includes('123,45')||s.textContent.includes('123.45'))?.getBoundingClientRect(); return title.top>=0 && title.bottom<innerHeight && sum?.top>=0 && sum.bottom<innerHeight;"));
      check(`${status}: განივი გადაცდენა არ არის`, await noOverflow());
      if (status === "paid") {
        check("შეკვეთის პირადი ბმული მობილურის პირველ ეკრანზეა", await evaluate(`const a=document.querySelector('main a[href^="/o/"]'),r=a?.getBoundingClientRect(); return Boolean(a) && (${width}>=640 || r.top>=0 && r.bottom<innerHeight);`));
        check("ნაყიდი ნივთი და მაღაზია ადგილზეა", await evaluate("return document.querySelector('main').innerText.includes('[e2e] მობილურის ნივთი') && document.querySelector('main').innerText.includes('[e2e] მობილურის მაღაზია');"));
        check("სტუმრის ანგარიშის შეთავაზება თანხის შემდეგაა", await evaluate("return document.querySelector('main input[type=email]').getBoundingClientRect().top > document.querySelector('main a[href^=\"/o/\"]').getBoundingClientRect().bottom;"));
        if (width === 390) await screenshot("paid-390");
      } else check(`${status}: მიღებულ შეკვეთას არ ჰპირდება`, await evaluate("return !document.querySelector('main a[href^=\"/o/\"]') && !document.querySelector('main input[type=email]');"));
      if (width === 390 && status !== "paid") await screenshot(`${status}-390`);
    }
    await goto(`/o/${(await orders.paid.get()).data().linkCode}`);
    check("პირად გვერდზე თანხა დახმარებით არ იფარება", await evaluate("const amount=[...document.querySelectorAll('main span,main p')].find(s=>s.textContent.trim().match(/^123[.,]45/)); if(!amount)return false; amount.scrollIntoView({block:'end',behavior:'instant'}); const r=amount.getBoundingClientRect(); return amount.contains(document.elementFromPoint(r.right-2,r.y+r.height/2));"));
    check("პირადი გვერდი სიგანეში ეტევა", await noOverflow());
  }
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 500, deviceScaleFactor: 1, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await goto('/register', 'main button[type="submit"]');
  await evaluate("window.scrollTo({top:(document.documentElement.scrollHeight-innerHeight)/2,behavior:'instant'});return true;");
  const touchY = await evaluate("return scrollY;");
  await click('#faq-help', false);
  await evaluate("await Promise.all(document.querySelector('#faq-guide').getAnimations().map(a=>a.finished.catch(()=>{})));return true;");
  check("დაბალ მობილურის ეკრანზეც ფანჯარა და დახურვა ეტევა", await evaluate("const r=document.querySelector('#faq-guide').getBoundingClientRect(),c=document.querySelector('button[aria-label=\"მეგზურის დახურვა\"]').getBoundingClientRect();return r.top>=152 && r.bottom<=innerHeight && c.bottom<=innerHeight && c.height>0;"));
  const touchPoint = await longFaqBody();
  await swipe(touchPoint);
  check("თითის ჟესტი პასუხს ასქროლებს და ფონს არ ამოძრავებს", await evaluate(`return document.querySelector('#faq-guide [aria-live=polite]').scrollTop>0 && Math.abs(scrollY-${touchY})<1;`));
  await evaluate("const b=document.querySelector('#faq-guide [aria-live=polite]');b.scrollTop=b.scrollHeight;return true;");
  await swipe(touchPoint);
  check("თითის ჟესტიც პასუხის ბოლოში ჩერდება", await evaluate(`return Math.abs(scrollY-${touchY})<1;`));
  await click('button[aria-label="მეგზურის დახურვა"]', false);
  check("მობილურზე X დახურვა სქროლს აღადგენს", await until(() => evaluate("return !document.querySelector('#faq-guide') && document.documentElement.style.overflowY!=='hidden';")));
  check("ბრაუზერში შესრულების შეცდომები არ არის", errors.length === 0);
} catch (error) { failed++; console.error(error.stack ?? error.message); }
finally {
  ws?.close(); for (const p of pending.values()) clearTimeout(p.timer);
  if (chrome?.pid) await new Promise(done => { const kill=spawn("taskkill",["/PID",String(chrome.pid),"/T","/F"],{stdio:"ignore",windowsHide:true}); kill.on("close",done);kill.on("error",done); });
  if (profile && dirname(resolve(profile))===resolve(tmpdir()) && basename(profile).startsWith("all4kids-mobile-")) await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  if (owned.length) { const batch=db.batch(); for (const ref of owned) batch.delete(ref); await batch.commit(); check("საკუთარი სატესტო ჩანაწერები წაიშალა", (await db.getAll(...owned)).every(s=>!s.exists)); }
  if (guestUid) {
    try {
      for (let attempt=0; attempt<2; attempt++) {
        try { await auth.deleteUser(guestUid); break; }
        catch (error) { if(error.code==='auth/user-not-found')break; if(attempt===1)throw error; await wait(500); }
      }
      check("საკუთარი სტუმრის სესია წაიშალა", await auth.getUser(guestUid).then(()=>false,error=>error.code==='auth/user-not-found'));
    } catch (error) { failed++; console.error('guest cleanup failed', guestUid, error.code, error.message); }
  }
  check("ცოცხალი ლენტის ჩანაწერი უცვლელია", JSON.stringify((await db.collection("settings").doc("copy").get()).data())===copyBefore);
  console.log(`\n${passed} გაიარა, ${failed} ჩავარდა`); process.exitCode=failed?1:0;
}
