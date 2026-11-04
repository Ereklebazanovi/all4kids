/** J6-ის ეკრანები ნამდვილ Chrome-ში. ქმნის და შლის მხოლოდ საკუთარ მონაცემებს. */
import { spawn } from "node:child_process";
import { randomInt } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { v2 as cloudinary } from "cloudinary";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const PORT = 9348;
/* ნამდვილ Cloudinary-ზე ატვირთული ფაილები: ბოლოს იშლება */
const cloudIds = [];
cloudinary.config({ cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
const stamp = Date.now(), tag = `[e2e] J6 ${stamp}`, password = `J6fixes-${stamp}`;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
initializeApp({ credential: cert({ projectId: process.env.FIREBASE_ADMIN_PROJECT_ID, clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL, privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n") }) });
const db = getFirestore(), auth = getAuth(), refs = [], accounts = [], tokens = new Map();
let passed = 0, failed = 0, skipped = 0, chrome, profile, ws, nextId = 0, mock = null, mockStatus = 503;
const pending = new Map();
/* PNG ხელით, ნებისმიერ ზომაზე: ატვირთვის ველს ნამდვილი ფაილი სჭირდება */
function pngOf(width, height) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
  const row = width * 3 + 1, raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) raw.fill(Math.round(255 * y / height), y * row + 1, (y + 1) * row);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
function check(label, ok) { console.log(`${ok ? "✓" : "✗"} ${label}`); if (ok) passed++; else failed++; }
async function own(collection, id, data) { const ref = db.collection(collection).doc(id); refs.push(ref); await ref.set(data); return ref; }
async function account(role) {
  const user = await auth.createUser({ email: `e2e-j6-${role}-${stamp}@example.com`, password, displayName: `${tag} ${role}` });
  accounts.push(user);
  await own("users", user.uid, { uid: user.uid, email: user.email, displayName: user.displayName, role, createdAt: stamp, updatedAt: stamp, unreadNotifications: 0 });
  const custom = await auth.createCustomToken(user.uid);
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: custom, returnSecureToken: true }) });
  const data = await response.json(); if (!data.idToken) throw new Error("სატესტო ტოკენი ვერ მივიღე"); tokens.set(user.uid, data.idToken);
  return user;
}
async function api(user, path, method = "GET", body) {
  const response = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(user ? { Authorization: `Bearer ${tokens.get(user.uid)}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}
async function until(test, timeout = 35_000) { const end = Date.now() + timeout; do { if (await test().catch(() => false)) return true; await wait(200); } while (Date.now() < end); return false; }
function send(method, params = {}) { const id = ++nextId; return new Promise((resolve, reject) => { const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method}: timeout`)); }, 30_000); pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params })); }); }
async function evaluate(code) { const r = await send("Runtime.evaluate", { expression: `(async()=>{${code}})()`, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "შეცდომა ბრაუზერში"); return r.result.value; }
async function text() { return evaluate("return document.querySelector('main')?.innerText ?? ''; "); }
async function goto(path) { await send("Page.navigate", { url: BASE + path }); if (!await until(() => evaluate(`return location.pathname === ${JSON.stringify(path.split('?')[0])} && document.readyState === 'complete' && !!document.querySelector('main');`))) throw new Error(`გვერდი არ გაიხსნა: ${path}`); await wait(500); await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='გასაგებია')?.click();return true;"); }
async function clickText(label, scope = "main") {
  return evaluate(`const root=document.querySelector(${JSON.stringify(scope)}); if(!root)return false; const button=[...root.querySelectorAll('button,a,summary')].find(el=>el.textContent.trim()===${JSON.stringify(label)}); if(!button)return false; button.scrollIntoView({block:'center',behavior:'instant'}); button.click(); return true;`);
}
async function fill(selector, value) { await evaluate(`const el=document.querySelector(${JSON.stringify(selector)}); el.focus(); el.select(); return true;`); await send("Input.insertText", { text: value }); }
async function login(user, next = "/orders") {
  await send("Network.setBlockedURLs", { urls: [] }); await send("Fetch.disable");
  await send("Page.navigate", { url: "about:blank" }); await wait(100);
  await send("Storage.clearDataForOrigin", { origin: BASE, storageTypes: "all" });
  await goto(`/login?next=${encodeURIComponent(next)}`);
  if (!await until(() => evaluate("return !!document.querySelector('input[type=password]');"))) throw new Error("შესვლის ფორმა ვერ მოიძებნა");
  for (let attempt = 0; attempt < 4; attempt++) {
    await fill('input[type=email]', user.email); await fill('input[type=password]', password);
    await evaluate("document.querySelector('input[type=password]').form.requestSubmit();return true;");
    if (await until(() => evaluate(`return location.pathname === ${JSON.stringify(next)} && !document.querySelector('input[type=password]');`), 12_000)) { await wait(1500); return; }
  }
  throw new Error("სატესტო ანგარიშით შესვლა ვერ დასრულდა");
}
async function mockRequest(pattern, body = { error: "სატესტო მოქმედება ვერ შესრულდა. სცადეთ ხელახლა." }, status = 503) { mock = body; mockStatus = status; await send("Fetch.enable", { patterns: [{ urlPattern: pattern, requestStage: "Request" }] }); }
async function noOverflow() { return evaluate("return document.documentElement.scrollWidth === document.documentElement.clientWidth;"); }
async function layoutSweep(label) {
  for (const width of [360, 390, 640, 1280]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await wait(100);
    const fits = await noOverflow();
    check(`${label}: ${width}px`, fits);
    /* ჩავარდნისას ვინ გადის გარეთ: მის გარეშე ჩავარდნა მხოლოდ ამბობს, რომ
       რაღაც ფართოა, და მიზეზი თვალით უნდა მოიძებნოს. */
    if (!fits) console.log("    გარეთ გადის:", await evaluate("const w=document.documentElement.clientWidth;return 'scroll '+document.documentElement.scrollWidth+'/'+w+': '+[...document.querySelectorAll('body *')].filter(el=>(el.getBoundingClientRect().right>w||el.scrollWidth>el.clientWidth+1&&getComputedStyle(el).overflowX==='visible')&&!(()=>{for(let p=el.parentElement;p;p=p.parentElement){const o=getComputedStyle(p).overflowX;if(o==='auto'||o==='scroll')return true;}return false;})()).slice(-3).map(el=>el.tagName+'.'+String(el.className).slice(0,60)+' '+Math.round(el.getBoundingClientRect().right)+'px '+el.textContent.slice(0,30)).join(' | ');"));
  }
  await send("Emulation.setDeviceMetricsOverride", { width:390,height:700,deviceScaleFactor:1,mobile:false });
}
async function screenshot(label) { const shot = await send("Page.captureScreenshot", { format:"png" }); await writeFile(`.tmp-j6-fixes-${label}.png`,Buffer.from(shot.data,"base64")); }
async function clickInCard(marker, label) { return evaluate(`const card=[...document.querySelectorAll('main li,main article')].find(el=>el.textContent.includes(${JSON.stringify(marker)}));const b=card&&[...card.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(label)}); b?.scrollIntoView({block:'center',behavior:'instant'});b?.click();return !!b;`); }

async function chip(label) {
  if (!await until(()=>evaluate(`const b=[...document.querySelectorAll('main button')].find(el=>el.textContent.trim().startsWith(${JSON.stringify(label)}));b?.click();return !!b;`))) return false;
  return until(()=>evaluate(`return [...document.querySelectorAll('main button[aria-pressed=true]')].some(el=>el.textContent.trim().startsWith(${JSON.stringify(label)}));`));
}
async function shop(value) {
  if (!await until(()=>evaluate(`const el=document.querySelector('main select');return el && [...el.options].some(option=>option.value===${JSON.stringify(value)});`))) throw new Error("მაღაზიის არჩევანი ვერ ჩაიტვირთა");
  await evaluate(`const el=document.querySelector('main select');el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}));return true;`);
}
async function stepOrder(marker, action, confirm) {
  if (!await until(()=>clickInCard(marker,action))) throw new Error(`ღილაკი ვერ მოიძებნა: ${action}`);
  if (!await until(()=>evaluate(`const d=document.querySelector('dialog[open]');return d && [...d.querySelectorAll('button')].some(b=>b.textContent.trim()===${JSON.stringify(confirm)}&&!b.disabled);`))) {
    console.log("ფანჯარა:",await evaluate("return [...document.querySelectorAll('dialog')].map(d=>({open:d.open,text:d.innerText}));"));
    throw new Error(`დადასტურება ვერ მოიძებნა: ${confirm}`);
  }
  await clickText(confirm,"dialog[open]");
  if (!await until(()=>evaluate("return !document.querySelector('dialog[open]');"))) {
    console.log("მოქმედება:",await evaluate("return document.querySelector('dialog[open]')?.innerText;"));
    throw new Error(`მოქმედება ვერ დასრულდა: ${action}`);
  }
}
async function liveSweep(label, inspect) {
  for (const width of [360,390,640,1280]) {
    await send("Emulation.setDeviceMetricsOverride",{width,height:800,deviceScaleFactor:1,mobile:false}); await wait(150);
    await evaluate(`const main=document.querySelector('main');let target=main;
      if(${JSON.stringify(label)}==='admin-return-age')target=[...main.querySelectorAll('p')].find(p=>p.textContent.startsWith('მოთხოვნიდან 10 დღე'))?.closest('li')??main;
      const header=document.querySelector('header')?.getBoundingClientRect().height??0;
      window.scrollTo({top:Math.max(0,window.scrollY+target.getBoundingClientRect().top-header-16),behavior:'instant'});return true;`);
    check(`${label}: ${width}px`,await noOverflow() && await inspect());
    await screenshot(`live-${label.replace(/[^a-z0-9-]/gi,"_")}-${width}`);
  }
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:700,deviceScaleFactor:1,mobile:false});
}
async function panels(label) {
  await liveSweep(label,()=>evaluate(`
    const lists=[...document.querySelectorAll('main ul.panel-list')];
    const probe=document.createElement('span');probe.style.borderColor='var(--color-gray-300)';document.body.append(probe);
    const color=getComputedStyle(probe).borderTopColor;probe.remove();
    return lists.length>0 && lists.every(list=>getComputedStyle(list).gap==='24px' && [...list.children].every(row=>{
      const s=getComputedStyle(row);return s.borderTopColor===color && s.boxShadow==='none' && s.overflowX==='hidden' && s.opacity==='1';
    }));
  `));
  console.log(label,await evaluate("return [...document.querySelectorAll('main ul.panel-list')].map(ul=>({count:ul.children.length,gap:getComputedStyle(ul).gap,border:ul.firstElementChild&&getComputedStyle(ul.firstElementChild).borderColor}));"));
}

async function liveFixes({admin,vendor,buyer,product,productBody,service,serviceBody,orderRefs,longOrder}) {
  const sub = index=>orderRefs[index].collection("subOrders").doc(vendor.uid);
  const returnText="გსურთ ნივთის დაბრუნება? ჩაბარებიდან 14 დღის განმავლობაში შეგიძლიათ მოითხოვოთ.";
  const sentText="დაბრუნების მოთხოვნა გაგზავნილია. როგორ დაბრუნდება ნივთი, ქვემოთ, მიმოწერაში შევთანხმდებით.";
  const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const code=Array.from({length:8},()=>alphabet[randomInt(alphabet.length)]).join("");
  await own("orderLinks",code,{orderId:orderRefs[3].id,createdAt:stamp});
  await orderRefs[3].update({linkCode:code});
  await login(buyer,"/orders");
  await until(async()=> (await text()).includes(returnText));
  await liveSweep("buyer-return",async()=> (await text()).includes(returnText));
  await goto(`/o/${code}`); await until(()=>clickText("ნივთის დაბრუნება"));
  await liveSweep("return-dialog",()=>evaluate("const d=document.querySelector('dialog[open]');return !!d && d.textContent.includes('ნივთს მაღაზიას თავად უგზავნით') && d.textContent.includes('უკან წაღებას და ხარჯს მაღაზია უზრუნველყოფს') && d.textContent.includes('კანონით დადგენილი გამონაკლისები') && !d.textContent.includes('30 ლარ') && d.querySelector('textarea')?.placeholder==='მაგალითად: ნივთი დაზიანებული მივიღე';"));
  await fill('dialog[open] textarea',`${tag} ნივთი დაზიანებული მივიღე`); await clickText("მოთხოვნის გაგზავნა","dialog[open]");
  check("live: მოთხოვნის გაგზავნის ტექსტი",await until(async()=> (await text()).includes(sentText)) && (await sub(3).get()).data().returnRequested===true);
  await goto(`/o/${code}`); await until(async()=> (await text()).includes(sentText));
  await liveSweep("return-sent",async()=> (await text()).includes(sentText));
  for (const [index,days] of [[1,10],[2,9],[4,14]]) await sub(index).update({returnRequested:true,returnRequestedAt:stamp-days*86400000,returnReason:`${tag} ${days} დღე`});
  await sub(5).update({status:"cancelled"});
  const batchOrders=[];
  for(let i=0;i<4;i++) {
    const parent=await own("orders",`e2e-j6-live-batch-${stamp}-${i}`,{...(await orderRefs[6].get()).data(),createdAt:stamp+2+i});
    await own(`orders/${parent.id}/subOrders`,vendor.uid,{...(await sub(6).get()).data(),orderId:parent.id,status:"new",items:[{productId:product.id,name:`${tag} ზედიზედ ${i}`,price:10,quantity:1,image:"sample"}],createdAt:stamp+2+i});
    batchOrders.push(`${tag} ზედიზედ ${i}`);
  }
  await login(vendor,"/vendor/orders"); await chip("დასრულებული");
  await until(async()=> (await text()).includes("ადმინისტრაცია დაგიკავშირდებათ"));
  await liveSweep("vendor-return",()=>evaluate("const p=[...document.querySelectorAll('main p[role=status]')].find(el=>el.textContent.includes('მყიდველმა ნივთის დაბრუნება მოითხოვა'));return !!p && p.classList.contains('border-accent-200') && p.textContent.includes('ბალანსიც მხოლოდ მაშინ შემცირდება') && [...document.querySelectorAll('main button')].some(el=>el.textContent.trim()==='ნივთი დამიბრუნდა');"));
  await panels("vendor-done");
  await evaluate("const list=document.querySelector('main ul.panel-list');window.scrollTo({top:window.scrollY+list.firstElementChild.getBoundingClientRect().bottom-430,behavior:'instant'});return true;");
  await screenshot("after-vendor-done-boundary");
  await chip("გასაკეთებელი");
  await until(()=>clickInCard(productBody.name.repeat(6),"შეკვეთის დადასტურება"));
  await until(()=>evaluate("return !!document.querySelector('dialog[open]');"));
  await send("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
  await send("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
  check("live: Escape ხურავს ფანჯარას და შეკვეთას არ ცვლის",await until(()=>evaluate("return !document.querySelector('dialog[open]');")) && (await longOrder.collection("subOrders").doc(vendor.uid).get()).data().status==="new");
  await stepOrder(productBody.name.repeat(6),"შეკვეთის დადასტურება","დიახ, ვადასტურებ");
  check("live: დადასტურება იმავე ბარათშია",await until(async()=> (await longOrder.collection("subOrders").doc(vendor.uid).get()).data().status==="confirmed" && (await text()).includes("გაგზავნილად მონიშვნა")));
  await stepOrder(productBody.name.repeat(6),"გაგზავნილად მონიშვნა","დიახ, გაგზავნილია");
  await until(async()=> (await text()).includes("გადავიდა ჩანართში"));
  for(const name of batchOrders) {
    await stepOrder(name,"შეკვეთის დადასტურება","დიახ, ვადასტურებ");
    await stepOrder(name,"გაგზავნილად მონიშვნა","დიახ, გაგზავნილია");
    await until(()=>evaluate(`return [...document.querySelectorAll('main ul.panel-list>li')].find(row=>row.textContent.includes(${JSON.stringify(name)}))?.textContent.includes('გადავიდა ჩანართში');`));
  }
  await liveSweep("vendor-retained",()=>evaluate("const selected=document.querySelector('main button[aria-pressed=true]');const rows=[...document.querySelectorAll('main ul.panel-list>li')];return selected?.textContent.includes('გასაკეთებელი') && selected.textContent.includes('0') && rows.length===5 && rows.every(row=>row.textContent.includes('გადავიდა ჩანართში'));"));
  check("live: ჩანართის რიცხვი მაშინვე ახლდება",await evaluate("return [...document.querySelectorAll('main button')].some(b=>b.textContent.replace(/\\s/g,'')==='გზაშია5');"));
  await goto("/vendor/orders");
  check("live: განახლებაზე ძველ ჩანართში ბარათი აღარ რჩება",await until(()=>evaluate("return !document.querySelector('main ul.panel-list>li')?.textContent.includes('გადავიდა ჩანართში');")));
  await chip("გზაშია"); await stepOrder(batchOrders[3],"მიწოდებულად მონიშვნა","დიახ, ჩაბარდა");
  check("live: დასრულების შემდეგაც ბარათი ადგილზეა",await until(async()=> (await text()).includes("გადავიდა ჩანართში")) && await evaluate("return document.querySelector('main button[aria-pressed=true]')?.textContent.includes('გზაშია');"));
  await evaluate("document.querySelector('main ul.panel-list>li button.underline')?.click();return true;");
  check("live: მინიშნება სწორ ჩანართს ხსნის",await until(()=>evaluate("return document.querySelector('main button[aria-pressed=true]')?.textContent.includes('დასრულებული') && !document.querySelector('main ul.panel-list>li button.underline');")));

  await login(admin,"/admin/orders"); await until(async()=> (await text()).includes("მოთხოვნიდან 10 დღე"));
  await liveSweep("admin-return-age",()=>evaluate("const t=document.querySelector('main').innerText;const overdue=[...document.querySelectorAll('main p')].find(p=>p.textContent.startsWith('მოთხოვნიდან 10 დღე'));const young=[...document.querySelectorAll('main p')].find(p=>p.textContent.startsWith('მოთხოვნიდან 9 დღე'));return t.includes('მოთხოვნიდან 14 დღე') && overdue?.classList.contains('text-accent-800') && overdue.textContent.includes('თანხა მოთხოვნიდან 14 დღეში უნდა დაბრუნდეს') && young?.classList.contains('text-gray-600') && !young.textContent.includes('14 დღეში');"));
  await panels("admin-queue"); await clickInCard(`${tag} 10 დღე`,"დაბრუნების დადასტურება");
  check("live: ადმინი მაღაზიის დასტურს ელოდება",await until(()=>evaluate("const d=document.querySelector('dialog[open]');return d?.textContent.includes('მაღაზიის თანხმობის გარეშე ვაბრუნებ') && [...d.querySelectorAll('button')].some(b=>b.disabled&&b.textContent.includes('თანხის დაბრუნება მყიდველისთვის'));"))); await clickText("დახურვა","dialog[open]");
  for (const path of ["categories","vendors","payouts","reviews","community","blog"]) {
    await goto(`/admin/${path}`); await until(()=>evaluate("return document.querySelectorAll('main ul.panel-list>li').length>0;"));
    await panels(`admin-${path}`);
  }

  for (const [kind,body,original] of [["products",productBody,product],["services",serviceBody,service]]) {
    const created=[];
    for (const status of ["pending","approved","rejected","suspended"]) {
      const amount=["pending","approved"].includes(status)?21:1;
      for(let i=0;i<amount;i++) created.push(await own(kind,`e2e-j6-live-${stamp}-${kind}-${status}-${String(i).padStart(2,"0")}`,{...body,vendorId:vendor.uid,status,name:`${tag} ${kind} ${status} ${i}`,slug:`e2e-j6-live-${stamp}-${kind}-${status}-${i}`,createdAt:status==="pending"?stamp-300*86400000:stamp+100,updatedAt:stamp}));
    }
    await goto(`/admin/${kind}`); await until(()=>evaluate("return document.querySelectorAll('main ul.panel-list>li').length===20;"));
    check(`live ${kind}: მოდერაცია ნაგულისხმევია და პირველი გვერდი 20-ია`,await evaluate("return document.querySelector('main [aria-label=\"სტატუსის ფილტრი\"] button[aria-pressed=true]')?.textContent.startsWith('მოდერაციაზე') && document.querySelectorAll('main ul.panel-list>li').length===20;"));
    await clickText("მეტი ჩანაწერის ჩვენება");
    check(`live ${kind}: თანაბარ თარიღზე კურსორი არაფერს კარგავს`,await until(()=>evaluate(`const rows=[...document.querySelectorAll('main ul.panel-list>li')].filter(row=>row.textContent.includes(${JSON.stringify(tag+" "+kind+" pending")}));return rows.length===21 && new Set(rows.map(row=>row.querySelector('p')?.textContent)).size===21;`)));
    await liveSweep(`${kind}-pending`,()=>evaluate("return !!document.querySelector('main details') && [...document.querySelectorAll('main button')].some(b=>b.textContent==='გამოქვეყნება');"));
    await panels(`${kind}-cards`);
    await shop(vendor.uid); await until(()=>evaluate("return !!document.querySelector('main [aria-label=\"სტატუსის ფილტრი\"]');"));
    const q=db.collection(kind).where("status","==","pending").where("vendorId","==",vendor.uid).orderBy("createdAt","asc").limit(20);
    const ready=await q.get().then(()=>true).catch(error=>{if(error.code!==9)throw error;return false;});
    if (ready) check(`live ${kind}: მაღაზიით მოდერაციაც გვერდებადაა`,await until(()=>evaluate("return document.querySelectorAll('main ul.panel-list>li').length===20;")));
    else { skipped++;console.log(`SKIP ${kind}: მაღაზიით მოდერაცია, ინდექსი გამოსაქვეყნებელია`);check(`live ${kind}: ინდექსის შეცდომა ცარიელ სიად არ ჩანს`,await until(async()=> (await text()).includes("ხელახლა ცდა")) && !(await text()).includes("მოდერაციის რიგი ცარიელია")); }
    for (const [status,label] of [["approved","საიტზეა"],["rejected","უარყოფილი"],["suspended","დამალულია"]]) {
      await chip(label); await until(()=>evaluate(`return [...document.querySelectorAll('main ul.panel-list>li')].some(row=>row.textContent.includes(${JSON.stringify(tag+" "+kind+" "+status)}));`));
      const count=(await db.collection(kind).where("status","==",status).where("vendorId","==",vendor.uid).count().get()).data().count;
      check(`live ${kind}/${status}: count ბაზას ემთხვევა`,await evaluate(`return [...document.querySelectorAll('main [aria-label="სტატუსის ფილტრი"] button')].find(b=>b.textContent.startsWith(${JSON.stringify(label)}))?.textContent.trim()===${JSON.stringify(label+" "+count)};`));
      await liveSweep(`${kind}-${status}`,()=>evaluate(`const rows=[...document.querySelectorAll('main ul.panel-list>li')];return rows.length>0 && rows.every(row=>!!row.querySelector('a[href="/admin/vendors/${vendor.uid}"]') && !!row.querySelector('time') && !!row.querySelector('img') && !!row.querySelector('a[href^="/${kind}/"]') && !row.querySelector('details') && !row.querySelector('button'));`));
      if(status==="approved") {
        check(`live ${kind}: საიტზე მყოფის გვერდი 20-იანია`,await evaluate("return document.querySelectorAll('main ul.panel-list>li').length===20;"));
        await clickText("მეტი ჩანაწერის ჩვენება");
        check(`live ${kind}: 21-ე საჯარო ჩანაწერიც ჩანს`,await until(()=>evaluate(`return [...document.querySelectorAll('main ul.panel-list>li')].filter(row=>row.textContent.includes(${JSON.stringify(tag+" "+kind+" approved")})).length===21;`)));
      }
    }
    await shop(""); await until(()=>evaluate("return document.querySelectorAll('main ul.panel-list>li').length===20;"));
    await clickInCard(`${tag} ${kind} pending 0`,"გამოქვეყნება");
    await until(async()=> (await created[0].get()).data().status==="approved");
    const pendingCount=(await db.collection(kind).where("status","==","pending").count().get()).data().count;
    const approvedCount=(await db.collection(kind).where("status","==","approved").count().get()).data().count;
    check(`live ${kind}: გამოქვეყნება რიცხვსაც აახლებს`,await until(()=>evaluate(`const chips=[...document.querySelectorAll('main [aria-label="სტატუსის ფილტრი"] button')];return chips.find(b=>b.textContent.startsWith('მოდერაციაზე'))?.textContent.trim()===${JSON.stringify("მოდერაციაზე "+pendingCount)} && chips.find(b=>b.textContent.startsWith('საიტზეა'))?.textContent.trim()===${JSON.stringify("საიტზეა "+approvedCount)};`)));
    await clickInCard(`${tag} ${kind} pending 1`,"უარყოფა"); await fill('dialog[open] textarea',`${tag} შეასწორეთ აღწერა`); await clickText("უარყოფა","dialog[open]");
    check(`live ${kind}: უარყოფის არსებული მოქმედება შენარჩუნებულია`,await until(async()=> (await created[1].get()).data().status==="rejected"));
    for(const ref of created.slice(2,21)) await ref.update({status:"approved"});
    await original.update({status:"approved"}); await goto(`/admin/${kind}`); await shop(vendor.uid);
    check(`live ${kind}: ცარიელ მოდერაციაზე საიტზე მყოფი იხსნება`,await until(()=>evaluate("return document.querySelector('main [aria-label=\"სტატუსის ფილტრი\"] button[aria-pressed=true]')?.textContent.startsWith('საიტზეა') && document.querySelectorAll('main ul.panel-list>li').length===20;")));
  }
  await goto("/admin/orders");
  if (!await until(()=>evaluate("return !!document.querySelector('a[href=\"/admin/settings\"]');"))) throw new Error("ადმინის მენიუ ვერ ჩაიტვირთა");
}

try {
  if (!/^(127\.0\.0\.1|localhost)$/.test(new URL(BASE).hostname)) throw new Error("ტესტი მხოლოდ ადგილობრივ სერვერზე მუშაობს");
  const admin = await account("superadmin"), vendor = await account("vendor"), buyer = await account("customer");
  await own("vendors", vendor.uid, { id: vendor.uid, ownerUid: vendor.uid, businessName: `${tag} მაღაზია`, slug: `e2e-j6-${stamp}`, status: "approved", contacts: { phone: "555000000" }, delivery: { tbilisi: 5, regions: null }, payout: { iban: "GE00TB0000000000000000", accountHolder: tag }, pendingBalance: 294, payoutDebt: 0, createdAt: stamp, updatedAt: stamp });
  const parent = await own("categories", `e2e-j6-parent-${stamp}`, { name: `${tag} განყოფილება`, slug: `e2e-j6-parent-${stamp}`, parentId: null, kind: "product", sortOrder: 1000 });
  const category = await own("categories", `e2e-j6-child-${stamp}`, { name: `${tag} კატეგორია`, slug: `e2e-j6-child-${stamp}`, parentId: parent.id, kind: "product", sortOrder: 0 });
  const serviceCategory = await own("categories", `e2e-j6-service-${stamp}`, { name: `${tag} სერვისის კატეგორია`, slug: `e2e-j6-service-${stamp}`, parentId: null, kind: "service", sortOrder: 1000 });
  const productBody = { name: `${tag} პროდუქტი`, description: `${tag} სრული აღწერა `.repeat(12), price: 10, salePrice: null, stock: 100, categoryId: category.id, images: ["sample", "sample", "sample", "sample"], ageGroups: ["3-6"], gender: "unisex", tags: [], warrantyMonths: 12, safetyWarning: `${tag} უსაფრთხოების გაფრთხილება` };
  /* რედაქტირება მარაგს ცვლილებად აგზავნის: სერვერი `stockSeen`-ის გარეშე შენახვაზე უარს ამბობს (მარაგის ფორმის გასწორება, e47696e). */
  const editBody = { ...productBody, stockSeen: productBody.stock };
  const product = await own("products", `e2e-j6-product-${stamp}`, { ...productBody, vendorId: vendor.uid, status: "approved", slug: `e2e-j6-product-${stamp}`, parentCategoryId: parent.id, ratingCount: 0, ratingAvg: 0, createdAt: stamp, updatedAt: stamp });
  const serviceBody = { name: `${tag} სერვისი`, description: `${tag} სერვისის სრული აღწერა `.repeat(12), priceInfo: "10 ₾", categoryId: serviceCategory.id, images: ["sample", "sample", "sample", "sample"], ageGroups: ["3-6"], cities: ["თბილისი"], tags: [] };
  const service = await own("services", `e2e-j6-service-${stamp}`, { ...serviceBody, vendorId: vendor.uid, slug: `e2e-j6-service-${stamp}`, parentCategoryId: null, status: "rejected", rejectionReason: "შეცვალეთ აღწერა", ratingCount: 0, ratingAvg: 0, createdAt: stamp, updatedAt: stamp });
  const orderRefs = [];
  for (let i = 0; i < 21; i++) {
    const order = await own("orders", `e2e-j6-${stamp}-${String(i).padStart(2,"0")}`, { customerUid: buyer.uid, customerName: buyer.displayName, customerPhone: "555000000", customerEmail: buyer.email, city: "თბილისი", deliveryAddress: tag, itemsTotal: 10, deliveryTotal: 5, totalAmount: 15, vendorIds: [vendor.uid], vendorCount: 1, paymentStatus: "paid", createdAt: stamp, updatedAt: stamp }); orderRefs.push(order);
    await own(`orders/${order.id}/subOrders`, vendor.uid, { orderId: order.id, vendorId: vendor.uid, customerName: buyer.displayName, customerPhone: "555000000", city: "თბილისი", deliveryAddress: tag, paymentStatus: "paid", items: [{ productId: product.id, name: `${tag} ${"გრძელი ტექსტი ".repeat(15)}`, price: 10, quantity: 1, image: "sample" }], itemsTotal: 10, deliveryFee: 5, commissionPercent: 10, commissionAmount: 1, vendorEarnings: 14, status: i === 0 ? "new" : "delivered", ...(i === 0 ? { cancelRequested: true, cancelRequestedBy: "vendor", cancelRequestedAt: stamp, cancelReason: tag } : { deliveredAt: stamp - 1000 }), awaitingPayout: true, payoutEligibleAt: stamp - 1000, createdAt: stamp, updatedAt: stamp });
    await own(`vendors/${vendor.uid}/payouts`, `p${String(i).padStart(2,"0")}`, { vendorId: vendor.uid, amount: 1, grossSales: 10, commissionAmount: 1, orderCount: 1, note: `${tag} გადარიცხვა ${i}`, createdAt: stamp });
    await own("categoryRequests", `e2e-j6-${stamp}-${String(i).padStart(2,"0")}`, { vendorId: vendor.uid, vendorName: `${tag} მაღაზია`, suggestedName: `${tag} მოთხოვნა ${i}`, parentCategoryId: parent.id, kind: "product", status: "pending", createdAt: stamp });
  }
  const refunded = await own("orders", `e2e-j6-refunded-${stamp}`, { customerUid: buyer.uid, customerName: buyer.displayName, customerPhone: "555000000", paymentStatus: "refunded", totalAmount: 15, refundedAmount: 15, vendorIds: [], vendorCount: 0, createdAt: stamp - 1 });
  const booking = await own("bookingRequests", `e2e-j6-booking-${stamp}`, { customerUid: buyer.uid, customerName: `${tag} ${"გრძელი სახელი ".repeat(10)}`, customerPhone: "555000000", serviceId: service.id, serviceName: serviceBody.name, vendorId: vendor.uid, status: "new", note: `${tag} ${"ჯავშნის გრძელი ტექსტი ".repeat(18)}`, createdAt: stamp, updatedAt: stamp });
  const review = await own("reviews", `e2e-j6-review-${stamp}`, { authorUid: buyer.uid, authorName: buyer.displayName, targetType: "product", targetId: product.id, targetName: productBody.name, vendorId: vendor.uid, rating: 5, comment: tag, createdAt: stamp });
  const blog = await own("blogPosts", `e2e-j6-blog-${stamp}`, { title: `${tag} სტატია`, slug: `e2e-j6-blog-${stamp}`, excerpt: tag, contentHtml: `<p>${tag}</p>`, published: false, publishedAt: null, readMinutes: 1, authorName: admin.displayName, createdAt: stamp, updatedAt: stamp });
  const post = await own("communityPosts", `e2e-j6-post-${stamp}`, { title: `${tag} განცხადება`, authorUid: buyer.uid, authorName: buyer.displayName, kind: "giveaway", status: "active", isHidden: true, description: tag, images: [], city: "თბილისი", createdAt: stamp, bumpedAt: stamp, expiresAt: stamp + 86400000 });
  await own(`users/${buyer.uid}/notifications`, "j6", { title: `${tag} მყიდველის შეტყობინება`, body: tag, read: false, createdAt: stamp, type: "order.paid", href: "/orders" });
  await db.collection("users").doc(buyer.uid).update({ unreadNotifications: 1 });

  const summary = await api(vendor, "/api/vendor/payout-summary");
  check("V13: ჯამი მთელ ისტორიას ითვლის", summary.status === 200 && summary.data.totalSales === 210 && summary.data.totalCommission === 21 && summary.data.totalPaidOut === 21 && summary.data.payoutCount === 21);
  check("AD15: გამოყენებული ტოტი არ იშლება", (await api(admin, `/api/admin/categories/${parent.id}`, "DELETE")).status === 409);
  check("AD15: სერვისიც ბლოკავს კატეგორიის წაშლას", (await api(admin, `/api/admin/categories/${serviceCategory.id}`, "DELETE")).status === 409);
  check("AD15: გამოყენების სერვერული რაოდენობა", (await api(admin, "/api/admin/categories/usage", "POST", { categoryIds: [category.id, serviceCategory.id] })).data.count === 2);
  check("AD15: ვენდორი კატეგორიას ვერ შლის", (await api(vendor, `/api/admin/categories/${parent.id}`, "DELETE")).status === 403);
  const unused = await own("categories", `e2e-j6-unused-${stamp}`, { name: tag, slug: tag, parentId: null, kind: "product", sortOrder: 0 });
  check("AD15: გამოუყენებელი კატეგორია იშლება", (await api(admin, `/api/admin/categories/${unused.id}`, "DELETE")).status === 200 && !(await unused.get()).exists);
  const deletedWrite = await api(vendor, "/api/vendor/products", "POST", { ...productBody, categoryId: unused.id });
  check("AD15: წაშლილ კატეგორიაში პროდუქტი არ იწერება", deletedWrite.status === 400);
  await product.update({ status: "rejected", rejectionReason: "შეცვალეთ აღწერა" });
  check("V8: პროდუქტი ხელახლა იგზავნება", (await api(vendor, `/api/vendor/products/${product.id}`, "POST", editBody)).data.backToModeration === true && (await product.get()).data().status === "pending" && !(await product.get()).data().rejectionReason);
  check("V8: სერვისი ხელახლა იგზავნება", (await api(vendor, `/api/vendor/services/${service.id}`, "POST", serviceBody)).data.backToModeration === true && (await service.get()).data().status === "pending" && !(await service.get()).data().rejectionReason);

  profile = await mkdtemp(join(tmpdir(),"all4kids-j6-fixes-"));
  if (await fetch(`http://127.0.0.1:${PORT}/json/version`).then(()=>true).catch(()=>false)) throw new Error("Chrome-ის სატესტო პორტი დაკავებულია");
  chrome = spawn(process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore", windowsHide: true });
  if (!await until(async () => (await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok)) throw new Error("Chrome ვერ გაეშვა");
  const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); ws = new WebSocket(targets.find(t=>t.type==="page").webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true});});
  ws.addEventListener("message", event => { const data=JSON.parse(event.data); if(data.method==="Fetch.requestPaused") { void send("Fetch.fulfillRequest", {requestId:data.params.requestId,responseCode:mockStatus,responseHeaders:[{name:"Content-Type",value:"application/json"},{name:"Access-Control-Allow-Origin",value:"*"}],body:Buffer.from(JSON.stringify(mock)).toString("base64")}).catch(()=>{}); } if(!pending.has(data.id))return; const p=pending.get(data.id);pending.delete(data.id);clearTimeout(p.timer);if(data.error)p.reject(new Error(JSON.stringify(data.error)));else p.resolve(data.result); });
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable"); await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 700, deviceScaleFactor: 1, mobile: false });
  await login(buyer);
  check("A3: პირველი გვერდი 20 შეკვეთაა", await until(()=>evaluate("return document.querySelectorAll('main ul.mt-8 > li').length === 20;")));
  await clickText("ძველი შეკვეთების ჩვენება");
  check("A3: ერთნაირი თარიღის ძველი შეკვეთებიც ჩანს", await until(()=>evaluate("return document.querySelectorAll('main ul.mt-8 > li').length === 22;")));
  await review.delete();
  await goto("/orders"); await until(()=>clickText("შეფასების დატოვება")); await clickText("გაუქმება");
  check("A4: დახურვა შეფასებას არ წერს", !(await text()).includes("შეფასებულია") && (await text()).includes("შეფასების დატოვება"));
  await goto(`/checkout/success/${refunded.id}`);
  check("A6: დაბრუნებას საკუთარი შედეგი აქვს", await until(async()=> (await text()).includes("თანხა დაბრუნებულია")) && !(await text()).includes("გადახდა ვერ შესრულდა"));
  await goto(`/checkout/success/${orderRefs[0].id}`);
  check("A8: ზარის ნიშანი ყურადღების ფერია", await until(()=>evaluate("return !!document.querySelector('button[aria-label^=შეტყობინებები] .bg-accent-200');")));
  await send("Network.setBlockedURLs", { urls: ["*firestore.googleapis.com*"] }); await goto("/orders");
  check("A2: კავშირის შეცდომა სიცარიელედ არ ჩანს", await until(async()=> (await text()).includes("ხელახლა ცდა")) && !(await text()).includes("შეკვეთები ჯერ არ არის"));
  await send("Network.setBlockedURLs", { urls: [] }); await clickText("ხელახლა ცდა");
  check("A2: ხელახალი ცდა სიას აბრუნებს", await until(()=>evaluate("return document.querySelectorAll('main ul.mt-8 > li').length === 20;")));
  await evaluate("document.querySelector('button[aria-label^=შეტყობინებები]')?.click();return true;");
  await until(()=>evaluate(`return document.body.innerText.includes(${JSON.stringify(tag+" მყიდველის შეტყობინება")});`));
  const firstSocket = ws;
  const second = await send("Target.createTarget", { url:"about:blank" });
  const allTargets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  ws = new WebSocket(allTargets.find(target=>target.id===second.targetId).webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true});});
  ws.addEventListener("message",event=>{const data=JSON.parse(event.data);if(!pending.has(data.id))return;const p=pending.get(data.id);pending.delete(data.id);clearTimeout(p.timer);if(data.error)p.reject(new Error(JSON.stringify(data.error)));else p.resolve(data.result);});
  await send("Page.enable");await send("Runtime.enable");await goto("/orders");
  await until(()=>evaluate("const b=document.querySelector('button[aria-label=გასვლა]');b?.click();return !!b;"));
  await wait(800);await goto("/login?next=%2Fvendor%2Ffinance");
  await until(()=>evaluate("return !!document.querySelector('input[type=password]');"));
  await fill('input[type=email]',vendor.email);await fill('input[type=password]',password);
  await evaluate("document.querySelector('input[type=password]').form.requestSubmit();return true;");
  await until(()=>evaluate("return location.pathname==='/vendor/finance';"));
  const secondSocket = ws; ws = firstSocket;
  check("A1: მეორე ჩანართში ანგარიშის შეცვლა ძველ შეკვეთებს შლის",await until(async()=> (await text()).includes("შეკვეთები ჯერ არ არის")) && !await evaluate(`return document.body.innerText.includes(${JSON.stringify(tag+" მყიდველის შეტყობინება")}) || document.body.innerText.includes(${JSON.stringify(buyer.displayName)});`));
  await send("Target.closeTarget",{targetId:second.targetId});secondSocket.close();
  await goto("/vendor/finance");
  check("V13: გადარიცხვების პირველი გვერდი შეზღუდულია", await until(()=>evaluate(`return [...document.querySelectorAll('main li')].filter(el=>el.textContent.includes(${JSON.stringify(tag+" გადარიცხვა")})).length===20;`)));
  await clickText("ძველი გადარიცხვების ჩვენება");
  check("V13: 21-ე გადარიცხვა ჩანს", await until(()=>evaluate(`return [...document.querySelectorAll('main li')].filter(el=>el.textContent.includes(${JSON.stringify(tag+" გადარიცხვა")})).length===21;`)));
  await product.update({ status: "approved" }); await goto(`/vendor/products/${product.id}`);
  check("V7: გაფრთხილება ფორმაში შენარჩუნებულია", await until(()=>evaluate(`return [...document.querySelectorAll('textarea,input')].some(el=>el.value===${JSON.stringify(productBody.safetyWarning)});`)));
  /* 64 პიქსელიანი ხატულა პროდუქტის გვერდზე ბუნდოვან ლაქად ჩანს: ფორმა მას
     ატვირთვამდე აჩერებს, ხელმოწერამდეც, ანუ დღიურ ლიმიტს არ ხარჯავს */
  const tinyFile = join(profile, "j6-tiny.png");
  await writeFile(tinyFile, pngOf(64, 64));
  {const dom = await send("DOM.getDocument"); const input = await send("DOM.querySelector", { nodeId:dom.root.nodeId, selector:'main input[type=file]' }); await send("DOM.setFileInputFiles", {nodeId:input.nodeId,files:[tinyFile]});}
  check("V12: პატარა ფოტო უარდება და ზომას ასახელებს", await until(async()=> (await text()).includes("ძალიან პატარაა (64×64 პიქსელი)")));
  check("V12: პატარა ფოტოზე ხელმოწერა არ მოთხოვნილა", !(await db.collection("uploadQuota").doc(`uid:${vendor.uid}`).get()).exists);
  check("V12: ფორმა ზღვარს წინასწარ ასახელებს", (await text()).includes("მინიმუმ 500 პიქსელი"));
  const uploadFile = join(profile, "j6-upload.png");
  await writeFile(uploadFile, pngOf(600, 600));
  await mockRequest("*api.cloudinary.com*");
  const dom = await send("DOM.getDocument"); const fileInput = await send("DOM.querySelector", { nodeId:dom.root.nodeId, selector:'main input[type=file]' });
  const confirmFrame = async () => { await until(()=>evaluate("return !!document.querySelector('dialog[open][aria-label=\"ფოტოს ჩარჩო\"]');")); await evaluate("[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()==='დადასტურება')?.click();return true;"); await until(()=>evaluate("return !document.querySelector('dialog[open]');")); };
  await send("DOM.setFileInputFiles", {nodeId:fileInput.nodeId,files:[uploadFile]});
  await confirmFrame();
  check("V12: ატვირთვის ჩავარდნა ქართულად ჩანს", await until(async()=> (await text()).includes("ვერ აიტვირთა")));
  await mockRequest("*api.cloudinary.com*", {public_id:"j6-preview",secure_url:"https://res.cloudinary.com/demo/image/upload/sample.jpg"}, 200);
  await send("DOM.setFileInputFiles", {nodeId:fileInput.nodeId,files:[uploadFile]});
  await confirmFrame();
  check("V12: ფოტოს განმეორებით არჩევა მუშაობს", await until(()=>evaluate("return [...document.querySelectorAll('main img')].filter(i=>!i.closest('dialog')).length===5;"))); await send("Fetch.disable");
  const uploadQuota = db.collection("uploadQuota").doc(`uid:${vendor.uid}`); refs.push(uploadQuota);
  check("V12: ორივე ატვირთვას სერვერმა მოაწერა ხელი", (await uploadQuota.get()).data()?.count===2);
  /* ფოტოს ჩარჩო (04.11.2026): ნამდვილი ატვირთვა ნამდვილ Cloudinary-ზე,
     რადგან რა დაიხატა, მხოლოდ შენახული ფაილი ამბობს. 1200×800 ფოტო
     ჩვეულებრივი ტელეფონის ფოტოს ფორმაა, რომელსაც საიტი კვადრატად ჭრიდა. */
  const wide = join(profile, "j6-wide.png"); await writeFile(wide, pngOf(1200, 800));
  /* სატესტო ნივთის ოთხივე ფოტო ერთი და იგივე id-ია („sample“): ერთი
     „ფოტოს წაშლა“ ყველას შლის, და დუბლირებული გასაღებით React-ის დახატული
     რაოდენობა ზუსტად ვერ განისაზღვრება. ნამდვილ ფორმას დუბლიკატი არ აქვს
     (`onAdd` იმეორებს მხოლოდ ახალს), ამიტომ აქ მხოლოდ კლება მოწმდება. */
  const removable = "return document.querySelectorAll('main button[aria-label=\"ფოტოს წაშლა\"]').length;";
  const beforeRemove = await evaluate(removable);
  await evaluate("document.querySelector('main button[aria-label=\"ფოტოს წაშლა\"]')?.click();return true;");
  check("ჩარჩო: ფორმაში ადგილი გათავისუფლდა", await until(async()=> (await evaluate(removable)) < beforeRemove));
  const shownIds = "return [...document.querySelectorAll('main img')].map(i=>(i.currentSrc||i.src).match(/uploads\\/[a-f0-9]{20}/)?.[0]).filter(Boolean);";
  const dialogOpen = "return !!document.querySelector('dialog[open][aria-label=\"ფოტოს ჩარჩო\"]');";
  const pressInDialog = (label) => evaluate(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})?.click();return true;`);
  const pick = async () => { const d = await send("DOM.getDocument"); const input = await send("DOM.querySelector", { nodeId:d.root.nodeId, selector:'main input[type=file]' }); await send("DOM.setFileInputFiles", { nodeId:input.nodeId, files:[wide] }); };
  const framedUpload = async (setup) => {
    const before = await evaluate(shownIds);
    await pick();
    const opened = await until(()=>evaluate(dialogOpen));
    if (setup) await setup();
    await pressInDialog("დადასტურება");
    let id = null;
    await until(async()=>{ id = (await evaluate(shownIds)).find(x=>!before.includes(x)) ?? null; return !!id; }, 60_000);
    if (id) cloudIds.push(id);
    return { opened, id };
  };
  const imageLeft = "return parseFloat(document.querySelector('dialog[open] [role=img] img')?.style.left ?? 'NaN');";

  const filled = await framedUpload(async () => {
    await screenshot("framer-desktop");
    const before = await evaluate(imageLeft);
    const box = await evaluate("const r=document.querySelector('dialog[open] [role=img]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};");
    await send("Input.dispatchMouseEvent", { type:"mousePressed", x:box.x, y:box.y, button:"left", clickCount:1 });
    for (let step = 1; step <= 5; step++) await send("Input.dispatchMouseEvent", { type:"mouseMoved", x:box.x + step * 20, y:box.y, button:"left", buttons:1 });
    await send("Input.dispatchMouseEvent", { type:"mouseReleased", x:box.x + 100, y:box.y, button:"left", clickCount:1 });
    check("ჩარჩო: მაუსით გადაადგილება ფოტოს ამოძრავებს", (await evaluate(imageLeft)) > before);
  });
  check("ჩარჩო: ფოტოს არჩევისას ფანჯარა იხსნება", filled.opened);
  if (filled.id) {
    const stored = await cloudinary.api.resource(filled.id);
    check("ჩარჩო: ნაგულისხმევი შევსება კვადრატს ტვირთავს, მოკლე მხარის ზომით", [stored.width, stored.height], [800, 800]);
  } else check("ჩარჩო: შევსებული ფოტო აიტვირთა", false);

  const fitted = await framedUpload(async () => {
    await pressInDialog("მთლიანად ჩატევა");
    check("ჩარჩო: „მთლიანად ჩატევა“ მასშტაბს მინიმუმზე სვამს", await until(()=>evaluate("const r=document.querySelector('dialog[open] input[type=range]');return Math.abs(Number(r.value)-Number(r.min))<1e-6;")));
  });
  if (fitted.id) {
    const stored = await cloudinary.api.resource(fitted.id);
    check("ჩარჩო: მთლიანად ჩატეული ფოტო კვადრატია, გრძელი მხარის ზომით", [stored.width, stored.height], [1200, 1200]);
  } else check("ჩარჩო: ჩატეული ფოტო აიტვირთა", false);

  /* ორი თითით მასშტაბი ტელეფონზე, ნამდვილი შეხებით და არა მაუსით */
  /* ყველაზე დაბალი გავრცელებული ტელეფონი (iPhone SE): ღილაკები გადახვევის გარეშე უნდა ჩანდეს */
  await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 667, deviceScaleFactor: 1, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  await pick();
  check("ჩარჩო: ტელეფონზეც იხსნება", await until(()=>evaluate(dialogOpen)));
  await wait(400); await screenshot("framer-phone");
  check("ჩარჩო: ტელეფონზე ფანჯარა ეკრანში ეტევა", await evaluate("const r=document.querySelector('dialog[open]').getBoundingClientRect();return r.left>=0 && r.right<=window.innerWidth;"));
  check("ჩარჩო: დაბალ ტელეფონზე „დადასტურება“ გადახვევის გარეშე ჩანს", await evaluate("const b=[...document.querySelectorAll('dialog[open] button')].find(x=>x.textContent.trim()==='დადასტურება');const r=b.getBoundingClientRect();return r.bottom<=window.innerHeight && r.top>=0;"));
  const zoomBefore = await evaluate("return Number(document.querySelector('dialog[open] input[type=range]').value);");
  const centre = await evaluate("const r=document.querySelector('dialog[open] [role=img]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};");
  await send("Input.dispatchTouchEvent", { type:"touchStart", touchPoints:[{ x:centre.x-30, y:centre.y, id:1 }, { x:centre.x+30, y:centre.y, id:2 }] });
  for (let step = 1; step <= 5; step++) await send("Input.dispatchTouchEvent", { type:"touchMove", touchPoints:[{ x:centre.x-30-step*15, y:centre.y, id:1 }, { x:centre.x+30+step*15, y:centre.y, id:2 }] });
  await send("Input.dispatchTouchEvent", { type:"touchEnd", touchPoints:[] });
  check("ჩარჩო: ორი თითის გაშლა ადიდებს", (await evaluate("return Number(document.querySelector('dialog[open] input[type=range]').value);")) > zoomBefore);
  const quotaBeforeSkip = (await uploadQuota.get()).data()?.count;
  await pressInDialog("ამ ფოტოს გამოტოვება");
  check("ჩარჩო: გამოტოვება ფანჯარას ხურავს", await until(()=>evaluate("return !document.querySelector('dialog[open]');")));
  await wait(800);
  check("ჩარჩო: გამოტოვებული ფოტო არ იტვირთება და ლიმიტს არ ხარჯავს", (await uploadQuota.get()).data()?.count === quotaBeforeSkip && (await evaluate(shownIds)).length === 2);
  await send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  /* პროდუქტის გალერეა (03.11.2026): ადრე მეორე ფოტო 80 პიქსელიან სურათად
     იდგა და მასზე ვერაფერს დააჭერდი. ახლა მინიატურა, თითის გასმა, ისარი,
     კლავიატურა და სრული ეკრანი ერთ ზოლს ახვევს. */
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await goto(`/products/e2e-j6-product-${stamp}`);
  const strip = "document.querySelector('main [aria-roledescription=\"ფოტოების გალერეა\"]')";
  const counter = `return ${strip}?.parentElement.querySelector('[aria-live]')?.textContent.replace(/\\s+/g,' ').trim();`;
  const thumbs = "[...document.querySelectorAll('main button')].filter(b=>/^ფოტო \\d+$/.test(b.getAttribute('aria-label')??''))";
  check("G: ოთხი ფოტო და ოთხი მინიატურა", await until(()=>evaluate(`return ${strip}?.children.length===4 && ${thumbs}.length===4;`)));
  check("G: მრიცხველი 1 / 4", await evaluate(counter)==="1 / 4");
  await evaluate(`${thumbs}[2].click();return true;`);
  check("G: მინიატურა მთავარ ფოტოს ცვლის", await until(async()=> await evaluate(counter)==="3 / 4" && await evaluate(`return ${thumbs}[2].getAttribute('aria-current')==='true' && Math.abs(${strip}.scrollLeft-2*${strip}.clientWidth)<2;`)));
  await evaluate(`const s=${strip};s.scrollTo({left:s.clientWidth,behavior:'instant'});return true;`);
  check("G: თითის გასმა (ზოლის გადახვევა) მრიცხველს აახლებს", await until(async()=> await evaluate(counter)==="2 / 4"));
  await evaluate(`${strip}.focus();return true;`);
  await send("Input.dispatchKeyEvent", { type:"keyDown", key:"ArrowRight", code:"ArrowRight", windowsVirtualKeyCode:39 }); await send("Input.dispatchKeyEvent", { type:"keyUp", key:"ArrowRight", code:"ArrowRight", windowsVirtualKeyCode:39 });
  check("G: კლავიატურის ისარი შემდეგზე გადადის", await until(async()=> await evaluate(counter)==="3 / 4"));
  await evaluate("document.querySelector('main button[aria-label=\"შემდეგი ფოტო\"]').click();return true;");
  check("G: ისარი ბოლო ფოტოზე მიდის და იქ ქრება", await until(async()=> await evaluate(counter)==="4 / 4") && await until(()=>evaluate("return !document.querySelector('main button[aria-label=\"შემდეგი ფოტო\"]') && !!document.querySelector('main button[aria-label=\"წინა ფოტო\"]');")));
  await evaluate(`${strip}.children[3].click();return true;`);
  check("G: მთავარ ფოტოზე დაჭერა სრულ ეკრანს ხსნის, იმავე ფოტოზე", await until(()=>evaluate("const d=document.querySelector('dialog[open]');return !!d && d.querySelectorAll('img').length===4 && d.textContent.replace(/\\s+/g,' ').includes('4 / 4');")));
  check("G: სრული ეკრანი გვერდის გადახვევას აჩერებს", await evaluate("return document.documentElement.style.overflow==='hidden';"));
  await send("Input.dispatchKeyEvent", { type:"keyDown", key:"Escape", code:"Escape", windowsVirtualKeyCode:27 }); await send("Input.dispatchKeyEvent", { type:"keyUp", key:"Escape", code:"Escape", windowsVirtualKeyCode:27 });
  check("G: Escape ხურავს და გვერდი ისევ ტრიალებს", await until(()=>evaluate("return !document.querySelector('dialog[open]') && document.documentElement.style.overflow!=='hidden';")));
  check("G: დახურვის შემდეგ მთავარი ფოტო იმავეზე დგას", await evaluate(counter)==="4 / 4");
  await layoutSweep("G: პროდუქტის გალერეა");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  const result = await api(vendor, `/api/vendor/products/${product.id}`, "POST", { ...editBody, price: 11 });
  check("V7: ფასის ცვლილება გაფრთხილებას არ შლის", result.status===200 && result.data.backToModeration===false && (await product.get()).data().safetyWarning===productBody.safetyWarning);
  const large = 123456789.99, earnings = Math.round((large * 0.9 + 5) * 100) / 100;
  const longOrder = await own("orders", `e2e-j6-long-${stamp}`, { customerUid:buyer.uid,customerName:buyer.displayName,customerPhone:"555000000",city:"თბილისი",deliveryAddress:tag,totalAmount:large+5,itemsTotal:large,deliveryTotal:5,vendorIds:[vendor.uid],vendorCount:1,paymentStatus:"paid",createdAt:stamp+1 });
  await own(`orders/${longOrder.id}/subOrders`,vendor.uid,{orderId:longOrder.id,vendorId:vendor.uid,customerName:buyer.displayName,customerPhone:"555000000",city:"თბილისი",deliveryAddress:tag,paymentStatus:"paid",items:[{productId:product.id,name:productBody.name.repeat(6),price:large,quantity:1,image:"sample"}],itemsTotal:large,deliveryFee:5,commissionAmount:Math.round(large*0.1*100)/100,vendorEarnings:earnings,status:"new",awaitingPayout:true,payoutEligibleAt:stamp+30*86400000,createdAt:stamp+1});
  await db.collection("vendors").doc(vendor.uid).update({pendingBalance:FieldValue.increment(earnings)});
  await goto("/vendor/orders"); await until(async()=> (await text()).includes("123")); await layoutSweep("V10: შეკვეთის დიდი ფასი");
  await goto("/vendor/bookings"); await until(async()=> (await text()).includes(booking.id) || (await text()).includes("დავუკავშირდი"));
  check("V10: ჯავშნის ტექსტს სრული სიგანე აქვს", await evaluate("const el=document.querySelector('main li > div');return el && el.getBoundingClientRect().width>200;") && await noOverflow());
  await screenshot("vendor-bookings"); await layoutSweep("V10: ჯავშანი");
  await mockRequest("*/api/vendor/bookings/status"); await clickText("დავუკავშირდი");
  check("V11: შეცდომა ჯავშნის ბარათშივეა", await until(()=>evaluate("return !!document.querySelector('main li [role=alert]');"))); await send("Fetch.disable");
  await clickText("არ შედგა");
  check("ჯავშნის დახურვას დადასტურება სჭირდება", await until(()=>evaluate("return !!document.querySelector('dialog[open]');")) && (await db.collection("bookingRequests").doc(booking.id).get()).data().status === "new"); await clickText("დახურვა","dialog[open]");
  await send("Network.setBlockedURLs", { urls: ["*firestore.googleapis.com*"] }); await goto("/vendor/finance");
  check("V4: ფინანსების შეცდომა გაყიდვების ნულს არ აჩვენებს", await until(async()=> (await text()).includes("ხელახლა ცდა")) && !(await text()).includes("გაყიდვები ჯერ არ არის"));
  await login(admin,"/admin/products"); await product.update({ status: "pending" }); await goto("/admin/products");
  await until(()=>evaluate(`const card=[...document.querySelectorAll('main li')].find(el=>el.textContent.includes(${JSON.stringify(productBody.name)}));const summary=card?.querySelector('summary');summary?.click();return !!summary;`));
  check("AD9: სრული აღწერა და უსაფრთხოება ჩანს", await evaluate(`const details=[...document.querySelectorAll('main details[open]')].find(el=>el.textContent.includes(${JSON.stringify(productBody.safetyWarning)}));return !!details && details.textContent.includes(${JSON.stringify(productBody.description.trim())});`));
  check("AD9: ოთხივე ფოტო ჩანს", await evaluate("return document.querySelectorAll('main details img').length>=4;"));
  await screenshot("moderation");
  await goto("/admin/services"); await until(()=>evaluate(`const card=[...document.querySelectorAll('main li')].find(el=>el.textContent.includes(${JSON.stringify(serviceBody.name)}));const summary=card?.querySelector('summary');summary?.click();return !!summary;`));
  check("AD9: სერვისის სრული აღწერა ჩანს", await evaluate(`return [...document.querySelectorAll('main details[open]')].some(el=>el.textContent.includes(${JSON.stringify(serviceBody.description.trim())}));`));
  await goto("/admin/categories"); await until(async()=> (await text()).includes(tag+" მოთხოვნა"));
  check("AD10: მოთხოვნის ტექსტი მობილურზე იკითხება", await evaluate(`const card=[...document.querySelectorAll('main li')].find(el=>el.textContent.includes(${JSON.stringify(tag+" მოთხოვნა")}));return !!card && card.querySelector('div').getBoundingClientRect().width>200;`) && await noOverflow());
  await layoutSweep("AD10: კატეგორიის მოთხოვნა");
  check("AD15: მოთხოვნების ისტორია გვერდებადაა", await clickText("მეტი მოთხოვნის ჩვენება") && await until(async()=> (await text()).includes(tag+" მოთხოვნა 20")));
  await goto("/admin/vendors"); await until(async()=> (await text()).includes(tag+" მაღაზია"));
  check("AD10: ვენდორის ტექსტი მობილურზე იკითხება", await evaluate(`const card=[...document.querySelectorAll('main li')].find(el=>el.textContent.includes(${JSON.stringify(tag+" მაღაზია")}));return !!card && card.querySelector('div').getBoundingClientRect().width>200;`) && await noOverflow());
  await layoutSweep("AD10: ვენდორი");
  await goto(`/admin/vendors/${vendor.uid}`);
  check("მაღაზიის გვერდი ფულს და შეკვეთებს აჩვენებს", await until(async()=>{ const t=await text(); return t.includes("შემდეგი გადარიცხვა") && t.includes("ბოლო შეკვეთები") && t.includes(tag+" მაღაზია"); }));
  await layoutSweep("მაღაზიის გვერდი");
  await clickText("შეჩერება");
  check("შეჩერებას დადასტურება სჭირდება", await until(()=>evaluate("return !!document.querySelector('dialog[open]');")) && (await db.collection("vendors").doc(vendor.uid).get()).data().status === "approved"); await clickText("დახურვა","dialog[open]");
  await goto("/admin/community"); await until(()=>clickInCard(tag+" განცხადება","წაშლა"));
  check("AD11: წაშლას დადასტურება სჭირდება", await until(()=>evaluate("return !!document.querySelector('dialog[open]');")) && (await post.get()).exists); await clickText("გაუქმება","dialog[open]");
  await review.set({ authorUid: buyer.uid, authorName: buyer.displayName, targetType:"product", targetId:product.id, targetName:productBody.name, vendorId:vendor.uid, rating:5, comment:tag, createdAt:stamp });
  await goto("/admin/reviews"); await until(()=>evaluate(`const card=[...document.querySelectorAll('main li')].find(el=>el.textContent.includes(${JSON.stringify(tag)}));card?.querySelector('button')?.click();return !!card;`));
  await mockRequest("*/api/admin/reviews/delete"); await clickText("წაშლა","dialog[open]");
  check("AD7: შეფასების შეცდომა ფანჯარაში ჩანს", await until(()=>evaluate("return document.querySelector('dialog[open]')?.textContent.includes('სატესტო მოქმედება');"))); await send("Fetch.disable"); await clickText("დახურვა","dialog[open]");
  await goto("/admin/payouts"); await until(()=>clickInCard(tag+" მაღაზია","გადარიცხვის დაფიქსირება")); await mockRequest("*/api/admin/payouts"); await clickText("დაფიქსირება","dialog[open]");
  check("AD7: გადარიცხვის შეცდომა ფანჯარაში ჩანს", await until(()=>evaluate("return document.querySelector('dialog[open]')?.textContent.includes('სატესტო მოქმედება');"))); await send("Fetch.disable"); await clickText("დახურვა","dialog[open]");
  await goto("/admin/blog"); await until(()=>evaluate(`const button=document.querySelector('button[aria-label='+CSS.escape(${JSON.stringify(tag+" სტატია წაშლა")})+']');button?.click();return !!button;`));
  if (await evaluate("return !!document.querySelector('dialog[open]');")) { await clickText("წაშლა","dialog[open]"); }
  check("AD14: წაშლის შემდეგ ფანჯარა იხურება", await until(()=>evaluate("return !document.querySelector('dialog[open]');")) && !(await blog.get()).exists);
  await goto("/admin/orders"); await until(async()=> (await text()).includes(tag));
  /* ჯამი სიაზე გვიან იტვირთება: ადრე წაკითხული ცარიელი იყო, და შემოწმება
     დროზე დამოკიდებულად ვარდებოდა, თუმცა დაბრუნება სწორად მუშაობდა. */
  let paidBefore;
  await until(async()=>{ paidBefore = await evaluate("const label=[...document.querySelectorAll('main p.label-caps')].find(el=>el.textContent==='გადახდილი');return Number(label?.nextElementSibling?.textContent);"); return Number.isFinite(paidBefore); });
  const returnedBefore = await evaluate("return [...document.querySelectorAll('main tbody > tr')].filter(row=>row.textContent.includes('დაბრუნებული')).length;");
  await until(()=>clickText("გაუქმების დადასტურება")); await clickText("დადასტურება","dialog[open]");
  const ad4Refunded = await until(async()=> (await orderRefs[0].get()).data()?.paymentStatus==="refunded");
  const ad4Ui = ad4Refunded && await until(()=>evaluate(`const label=[...document.querySelectorAll('main p.label-caps')].find(el=>el.textContent==='გადახდილი');return Number(label?.nextElementSibling?.textContent)===${paidBefore-1} && [...document.querySelectorAll('main tbody > tr')].filter(row=>row.textContent.includes('დაბრუნებული')).length===${returnedBefore+1};`));
  if (!ad4Refunded || !ad4Ui) console.log("    AD4:", { refunded: ad4Refunded, paymentStatus: (await orderRefs[0].get()).data()?.paymentStatus, paidBefore, returnedBefore, dialogOpen: await evaluate("return document.querySelector('dialog[open]')?.textContent.slice(0,200) ?? null;") });
  check("AD4: დაბრუნება მთავარი სიის მდგომარეობასაც ცვლის", ad4Ui);
  /* ჯერ ვტვირთავთ პარამეტრების გვერდის კოდს: სრული გათიშვა მის კოდსაც
     შეწყვეტდა და ფორმის შეცდომის ნაცვლად შესვლის ბარიერს გაზომავდა. */
  const settingsLink = await evaluate("const link=document.querySelector('a[href=\"/admin/settings\"]');link.scrollIntoView({block:'center',inline:'center',behavior:'instant'});const r=link.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};");
  await send("Input.dispatchMouseEvent",{type:"mouseMoved",...settingsLink}); await wait(2000);
  await send("Network.emulateNetworkConditions", {offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1});await wait(12_000);
  await send("Network.setBlockedURLs", { urls: ["*firestore.googleapis.com*"] });
  await evaluate("document.querySelector('a[href=\"/admin/settings\"]').click();return true;");
  const settingsError = await until(async()=> (await text()).includes("ხელახლა ცდა"));
  const settingsState = await evaluate("return {path:location.pathname,online:navigator.onLine,form:!!document.querySelector('main form'),text:document.querySelector('main')?.innerText.slice(0,180)};");
  check("AD8: პარამეტრების შეცდომაზე ფორმა არ იხსნება", settingsError && settingsState.path==='/admin/settings' && !settingsState.online && !settingsState.form);
  if (!settingsError || settingsState.path!=="/admin/settings" || settingsState.online || settingsState.form) console.log("AD8 მდგომარეობა:",settingsState);
  await send("Network.emulateNetworkConditions", {offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await send("Network.setBlockedURLs", { urls: [] });
  await send("Page.navigate", { url:"about:blank" }); await wait(100); await send("Storage.clearDataForOrigin", { origin:BASE, storageTypes:"all" }); await goto(`/checkout/success/${refunded.id}`);
  check("A7: გასულ მომხმარებელს შესვლის გზა აქვს", await until(async()=> (await text()).includes("შესვლა საჭიროა")) && await evaluate(`return document.querySelector('main a')?.getAttribute('href').includes(${JSON.stringify(encodeURIComponent(`/checkout/success/${refunded.id}`))});`));
  await liveFixes({admin,vendor,buyer,product,productBody,service,serviceBody,orderRefs,longOrder});
} catch (error) { console.error(error); failed++; }
finally {
  ws?.close(); chrome?.kill(); await wait(500);
  if(profile?.startsWith(join(tmpdir(), "all4kids-j6-fixes-"))) await rm(profile,{recursive:true,force:true,maxRetries:6,retryDelay:300});
  for (const user of accounts) { await db.recursiveDelete(db.collection("users").doc(user.uid)); await auth.deleteUser(user.uid).catch(()=>{}); }
  for (const id of cloudIds) await cloudinary.uploader.destroy(id, { invalidate: true }).catch(() => {});
  for (const ref of refs.reverse()) {
    if (ref.parent.id === "orders") { const links = await db.collection("orderLinks").where("orderId","==",ref.id).get(); for(const link of links.docs) await link.ref.delete(); }
    await db.recursiveDelete(ref);
  }
  const remaining = await db.getAll(...new Map(refs.map(ref=>[ref.path,ref])).values());
  check("საკუთარი Firestore მონაცემები გასუფთავებულია",remaining.every(snap=>!snap.exists));
  const deletedAccounts = await Promise.all(accounts.map(user=>auth.getUser(user.uid).then(()=>false).catch(error=>error.code==="auth/user-not-found")));
  check("საკუთარი Auth ანგარიშები გასუფთავებულია",deletedAccounts.every(Boolean));
  const admins = await db.collection("users").where("role","==","superadmin").get();
  for(const admin of admins.docs) { const notes=await admin.ref.collection("notifications").orderBy("createdAt","desc").limit(200).get(); let unread=0; for(const note of notes.docs) if(String(note.data().body).includes(tag)){if(note.data().read===false)unread++;await note.ref.delete();} if(unread)await admin.ref.update({unreadNotifications:FieldValue.increment(-unread)}); }
  console.log(`J6 fixes: ${passed} passed, ${failed} failed, ${skipped} skipped. Own fixtures cleaned.`);
  process.exitCode=failed?1:0;
}
