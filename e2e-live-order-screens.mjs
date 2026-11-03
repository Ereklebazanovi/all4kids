/** შეკვეთის ეკრანები ნამდვილ Chrome-ში. ქმნის და შლის მხოლოდ საკუთარ მონაცემებს. */
import { spawn } from "node:child_process";
import { createHash, randomInt } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { v2 as cloudinary } from "cloudinary";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const PORT = 9349;
const stamp = Date.now(), tag = `[e2e] Screens ${stamp}`, password = `J6fixes-${stamp}`;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
initializeApp({ credential: cert({ projectId: process.env.FIREBASE_ADMIN_PROJECT_ID, clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL, privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n") }) });
const db = getFirestore(), auth = getAuth(), refs = [], accounts = [], tokens = new Map();
let passed = 0, failed = 0, chrome, profile, ws, nextId = 0, mock = null, mockStatus = 503, guestOrder = null, holdResponse = false, releaseResponse = null, postFailure = null;
const pending = new Map();
/* ბოლო ჩანაცვლებული POST-ის სხეული: რა გაგზავნა ეკრანმა, მაგალითად ფოტოების სია */
let lastPost = null;
/* 1x1 PNG ფოტოს ატვირთვის ველისთვის; Cloudinary-მდე არ მიდის, ის ჩანაცვლებულია */
const TINY_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
/* ნამდვილ Cloudinary-ზე ატვირთული ფაილები: ბოლოს იშლება */
const cloudIds = [];
cloudinary.config({ cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
/* დიდი PNG ხელით: ტელეფონის ფოტოს ზომა (30 მეგაპიქსელი), რომელსაც უფასო
   გეგმა ორიგინალად უარყოფს. ზოლებიანია, ამიტომ დისკზე პატარაა. */
function bigPng(width, height) {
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
  const user = await auth.createUser({ email: `e2e-screens-${role}-${stamp}@example.com`, password, displayName: `${tag} ${role}` });
  accounts.push(user);
  await own("users", user.uid, { uid: user.uid, email: user.email, displayName: user.displayName, role, createdAt: stamp, updatedAt: stamp, unreadNotifications: 0 });
  const custom = await auth.createCustomToken(user.uid);
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: custom, returnSecureToken: true }) });
  const data = await response.json(); if (!data.idToken) throw new Error("სატესტო ტოკენი ვერ მივიღე"); tokens.set(user.uid, data.idToken);
  return user;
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

async function sweep(label) {
  for (const width of [360, 390, 640, 1280]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await wait(100);
    check(`${label}, ${width}px`, await evaluate("return document.documentElement.scrollWidth===document.documentElement.clientWidth;"));
  }
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  await writeFile(`docs/audit/live-order-screens/${label}.png`, Buffer.from(shot.data,"base64"));
}

async function clickOwnRow(index,label) {
  return evaluate(`const row=[...document.querySelectorAll('#requests > ul > li')].find(el=>el.textContent.includes(${JSON.stringify(`${tag} ნივთი ${index}`)}));const b=row&&[...row.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(label)});b?.click();return !!b;`);
}

async function paused(params) {
  if(holdResponse) await new Promise(resolve=>{releaseResponse=resolve;});
  if (guestOrder && params.request.url.endsWith("/api/orders")) {
    const header=Object.entries(params.request.headers).find(([name])=>name.toLowerCase()==="authorization")?.[1];
    const payload=JSON.parse(Buffer.from(header.split(" ")[1].split(".")[1],"base64url"));
    check("სტუმრის სესია ნამდვილი ანონიმური სესიაა",payload.firebase.sign_in_provider==="anonymous");
    accounts.push(await auth.getUser(payload.user_id));
    await auth.updateUser(payload.user_id,{displayName:`${tag} სტუმარი`});
    await guestOrder.update({customerUid:payload.user_id});
  }
  const failure=params.request.method==="POST"?postFailure:null;
  if(params.request.method==="POST")lastPost=params.request.postData??null;
  /* Cloudinary სხვა დომენია: პასუხს CORS ჰედერი სჭირდება, თორემ ბრაუზერი მას ვერ წაიკითხავს */
  const cors=params.request.url.includes("api.cloudinary.com")?[{name:"Access-Control-Allow-Origin",value:"*"}]:[];
  await send("Fetch.fulfillRequest",{requestId:params.requestId,responseCode:failure?502:mockStatus,responseHeaders:[{name:"Content-Type",value:"application/json"},...cors],body:Buffer.from(JSON.stringify(failure??mock)).toString("base64")});
}

try {
  if (!/^(127\.0\.0\.1|localhost)$/.test(new URL(BASE).hostname)) throw new Error("ტესტი მხოლოდ ადგილობრივ სერვერზე მუშაობს");
  const admin = await account("superadmin"), vendor = await account("vendor"), buyer = await account("customer");
  await own("vendors", vendor.uid, { id:vendor.uid, ownerUid:vendor.uid, businessName:tag, slug:`e2e-screens-${stamp}`, status:"approved", contacts:{phone:"555000000"}, delivery:{tbilisi:0,regions:0}, payout:{iban:"GE00TB0000000000000000",accountHolder:tag}, pendingBalance:240, payoutDebt:0, createdAt:stamp,updatedAt:stamp });
  const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const codes=Array.from({length:7},()=>Array.from({length:8},()=>alphabet[randomInt(alphabet.length)]).join(""));
  const orderRefs=[], subs=[];
  for(let i=0;i<7;i++) {
    const status=["new","delivered","delivered","cancelled","cancelled","new","delivered"][i];
    const order=await own("orders",`S${i}e2e-${stamp}`,{customerUid:buyer.uid,customerName:buyer.displayName,customerPhone:"555000000",city:"თბილისი",deliveryAddress:tag,paymentStatus:"paid",totalAmount:59.98,itemsTotal:59.98,deliveryTotal:0,vendorIds:[vendor.uid],vendorCount:1,createdAt:stamp+i,updatedAt:stamp,linkCode:codes[i]});
    orderRefs.push(order);
    subs.push(await own(`orders/${order.id}/subOrders`,vendor.uid,{orderId:order.id,vendorId:vendor.uid,customerName:buyer.displayName,customerPhone:"555000000",city:"თბილისი",deliveryAddress:tag,paymentStatus:"paid",items:[{productId:`e2e-${stamp}`,name:`${tag} ნივთი ${i}`,price:29.99,quantity:2,image:""}],itemsTotal:59.98,deliveryFee:0,commissionPercent:10,commissionAmount:6,vendorEarnings:53.98,status,awaitingPayout:status!=="cancelled",payoutEligibleAt:i===6?stamp-1000:Date.UTC(2030,10,2,21),...(status==="delivered"?{deliveredAt:stamp-1000}:{}),...(i===0?{cancelRequested:true,cancelRequestedBy:"buyer",cancelRequestedAt:stamp,cancelReason:tag}:{}),...(i===1?{returnRequested:true,returnRequestedAt:stamp,returnReason:tag}:{}),...(i===3?{returnReceivedAt:stamp,refund:{amount:59.98,method:"test",at:stamp}}:{}),createdAt:stamp+i,updatedAt:stamp}));
    await own("orderLinks",codes[i],{orderId:order.id,createdAt:stamp});
  }
  /* მიმოწერა დაბრუნების ნაწილზე (1): მყიდველი და ადმინი. პირდაპირ ბაზაში,
     რომ ნამდვილმა წერილმა ნამდვილ ადმინებს შეტყობინება არ გაუგზავნოს. */
  /* ფოტოს საჩვენებლად ნამდვილი, უკვე ატვირთული სურათი: კატალოგის პირველივე ფოტო */
  const realPhoto=(await db.collection("products").where("status","==","approved").limit(5).get()).docs.map(d=>d.data().images?.[0]).find(Boolean)??null;
  await own("requestThreads",`${orderRefs[1].id}__${vendor.uid}`,{orderId:orderRefs[1].id,vendorId:vendor.uid,messages:[{id:"m1",at:stamp,from:"buyer",text:`${tag} სად გამოვაგზავნო?`},{id:"m2",at:stamp+1,from:"admin",text:`${tag} კურიერი ხვალ მოვა`,...(realPhoto?{photos:[realPhoto]}:{})}],authors:[null,admin.uid],updatedAt:stamp});
  await subs[1].update({messageCount:2});
  let initialRows=[];
  for(let i=0;i<3;i++) {
    const start=performance.now();
    const response=await fetch(`${BASE}/api/admin/orders/cancellations`,{headers:{Authorization:`Bearer ${tokens.get(admin.uid)}`}});
    const data=await response.json();
    initialRows=data.rows;
    console.log(`queue timing ${i}: ${Math.round(performance.now()-start)}ms; ${response.headers.get("server-timing")}`);
    check("რიგის API საკუთარ ორ მოთხოვნას აბრუნებს",response.ok && data.rows.filter(row=>row.customerName===buyer.displayName).length===2 && !data.incomplete);
  }
  profile=await mkdtemp(join(tmpdir(),"all4kids-screens-"));
  if(await fetch(`http://127.0.0.1:${PORT}/json/version`).then(()=>true).catch(()=>false))throw new Error("სატესტო პორტი დაკავებულია");
  chrome=spawn(process.env.CHROME_PATH??"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",["--headless=new",`--remote-debugging-port=${PORT}`,`--user-data-dir=${profile}`,"--no-first-run","--disable-gpu","about:blank"],{stdio:"ignore",windowsHide:true});
  if(!await until(async()=>(await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok))throw new Error("Chrome ვერ გაეშვა");
  const targets=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();ws=new WebSocket(targets.find(t=>t.type==="page").webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true});});
  ws.addEventListener("message",event=>{const data=JSON.parse(event.data);if(data.method==="Fetch.requestPaused")void paused(data.params).catch(console.error);if(!pending.has(data.id))return;const p=pending.get(data.id);pending.delete(data.id);clearTimeout(p.timer);if(data.error)p.reject(new Error(JSON.stringify(data.error)));else p.resolve(data.result);});
  await send("Page.enable");await send("Runtime.enable");await send("Network.enable");await send("Network.setCacheDisabled",{cacheDisabled:true});

  await login(vendor,"/vendor");
  check("L1-01: მხოლოდ მოქმედებადი ახალი შეკვეთა ითვლება",await until(async()=>(await text()).includes("1 ახალი, საჭიროა დადასტურება")));
  check("L2-01: მომწიფებული თანხა ახალ ლოდინს არ ჰპირდება",(await text()).includes("ვადა დამდგარია, გადაირიცხება უახლოეს ანგარიშსწორებაზე"));
  await subs[5].update({returnRequested:true});await goto("/vendor");
  check("L1-01: მოთხოვნიანი ახალი შეკვეთები არ ითვლება",await until(async()=>(await text()).includes("შემდეგი გადარიცხვა") && !(await text()).includes("საჭიროა დადასტურება")));
  await subs[5].update({returnRequested:false});
  await goto("/vendor/orders");await until(()=>evaluate("const b=[...document.querySelectorAll('main button')].find(el=>el.textContent.startsWith('ყველა'));b?.click();return !!b;"));
  check("L4-01: ჩაბარებულზე პატარა ბმული მხოლოდ მოთხოვნას ასახელებს",await until(()=>evaluate("return [...document.querySelectorAll('button.text-xs')].some(b=>b.textContent.trim()==='გაუქმების მოთხოვნა');")));
  check("L4-02: თარიღი თბილისის სარტყელზეა",(await text()).includes("გადარიცხვისთვის ხელმისაწვდომი გახდება 3 ნოემბერს, თუ მყიდველი ნივთს არ დააბრუნებს."));
  check("L7-01: დაბრუნებული და გაუქმებული სხვადასხვა ბეჯია",await evaluate("const badges=[...document.querySelectorAll('main span')];return badges.some(b=>b.textContent==='დაბრუნებული'&&b.classList.contains('bg-gray-100'))&&badges.some(b=>b.textContent==='გაუქმებული');"));
  await sweep("vendor-orders");
  /* მაღაზიის დასტური დაბრუნებულ ნივთზე. API ჩანაცვლებულია: ნამდვილი გამოძახება
     ნამდვილ ადმინებს შეტყობინებას დაუწერდა, ეს ტესტი კი მათ ყუთს არ ასუფთავებს.
     სერვერის მხარე e2e-orders-ის მე-10 სცენარშია. */
  mock={ok:true};mockStatus=200;await send("Fetch.enable",{patterns:[{urlPattern:"*/api/vendor/orders/return-received",requestStage:"Request"}]});
  check("მაღაზიას დაბრუნებაზე „ნივთი დამიბრუნდა“ აქვს",await until(()=>clickText("ნივთი დამიბრუნდა")));
  check("მდგომარეობის არჩევამდე დადასტურება დაკეტილია",await until(()=>evaluate("return [...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent.trim()==='დადასტურება'&&b.disabled) && !document.querySelector('dialog[open] input[type=radio]:checked');")));
  await evaluate("document.querySelectorAll('dialog[open] input[type=radio]')[1].click();return true;");
  check("უთანხმოებაზე შენიშვნის გარეშე დაკეტილია",await until(()=>evaluate("return [...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent.trim()==='დადასტურება'&&b.disabled) && !!document.querySelector('dialog[open] input[type=radio]:checked');")));
  await fill('dialog[open] textarea',`${tag} ეკრანი მყიდველთან გატყდა`);
  check("შენიშვნის შემდეგ დადასტურება იხსნება",await until(()=>evaluate("return [...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent.trim()==='დადასტურება'&&!b.disabled);")));
  await sweep("vendor-return-confirm");
  await clickText("დადასტურება","dialog[open]");
  check("უთანხმოების შემდეგ ბარათი თარიღს და საკუთარ პასუხს აჩვენებს, ღილაკი ქრება",await until(async()=>(await text()).includes("ნივთის მიღება დაადასტურეთ")&&(await text()).includes("ადმინისტრაცია მიმოწერაში ორივე მხარეს მოისმენს")&&(await text()).includes("თქვენი პასუხი:")&&(await text()).includes("მყიდველის მიზეზი:") && !await evaluate("return !!document.querySelector('dialog[open]') || [...document.querySelectorAll('main button')].some(b=>b.textContent.trim()==='ნივთი დამიბრუნდა');")));
  await send("Fetch.disable");
  check("მაღაზიას მიმოწერის ღილაკი რაოდენობით აქვს",await until(()=>clickText("მიმოწერა (2)")));
  check("მაღაზია მიმოწერას ხსნის და ორივე წერილს ხედავს",await until(()=>evaluate("const s=document.querySelector('section[aria-label=მიმოწერა]');return !!s && [...document.querySelectorAll('section[aria-label=მიმოწერა] ol[role=log] > li')].length===2 && s.textContent.includes('all4kids') && s.textContent.includes('customer') && !!s.querySelector('textarea');")));
  check("მაღაზიას ეწერება, რომ მყიდველს ფოსტა არ აქვს",(await text()).includes("მყიდველს ელფოსტა არ მიუთითებია"));
  mock={messages:[{id:"m1",at:stamp,from:"buyer",text:`${tag} სად გამოვაგზავნო?`},{id:"m2",at:stamp+1,from:"admin",text:`${tag} კურიერი ხვალ მოვა`},{id:"m3",at:stamp+2,from:"vendor",text:`${tag} ნივთი მივიღე`}],open:true,buyerHasEmail:false};mockStatus=200;
  await send("Fetch.enable",{patterns:[{urlPattern:"*/api/vendor/orders/messages",requestStage:"Request"}]});
  await fill('section[aria-label=მიმოწერა] textarea',`${tag} ნივთი მივიღე`);
  await clickText("გაგზავნა","section[aria-label=მიმოწერა]");
  check("მაღაზიის წერილი სიაში ჩნდება და ველი სუფთავდება",await until(()=>evaluate("const s=document.querySelector('section[aria-label=მიმოწერა]');return [...document.querySelectorAll('section[aria-label=მიმოწერა] ol[role=log] > li')].length===3 && [...s.querySelectorAll('ol li')].at(-1).textContent.includes('თქვენ') && s.querySelector('textarea').value==='';")));
  await send("Fetch.disable");await sweep("vendor-thread");

  await login(buyer,"/orders");
  check("L0-03: ისტორიის ნომერი რვა სიმბოლოა",await until(()=>evaluate(`return [...document.querySelectorAll('main .font-mono')].some(el=>el.textContent.trim()===${JSON.stringify(orderRefs[0].id.slice(0,8))});`)));
  check("L7-01: მყიდველის ისტორიაში დაბრუნებულია",(await text()).includes("დაბრუნებული"));await sweep("buyer-orders");
  await goto(`/checkout/pay/${orderRefs[0].id}`);
  check("L0-03: სატესტო გადახდაზე ნომერი რვა სიმბოლოა",await evaluate(`return document.querySelector('main .font-mono')?.textContent.trim()===${JSON.stringify(orderRefs[0].id.slice(0,8))};`));
  await goto(`/checkout/success/${orderRefs[0].id}`);await until(async()=>(await text()).includes("რა მოხდება შემდეგ"));
  check("L0-01/L0-02: პირობები კანონის გამონაკლისებს ახსენებს და პირად გვერდს უთითებს",await evaluate("const t=document.querySelector('main').innerText;return t.includes('კანონით დადგენილი გამონაკლისების გარდა')&&!t.includes('30 ლარ')&&t.includes('ნაკლის მქონე')&&t.includes('შეკვეთის პირადი გვერდიდან')&&!t.includes('უპირობოდ შეგიძლიათ');"));
  check("L0-03: წარმატების ნომერიც რვა სიმბოლოა",await evaluate(`return document.querySelector('main .font-mono')?.textContent.trim()===${JSON.stringify(orderRefs[0].id.slice(0,8))};`));await sweep("success");
  await goto(`/o/${codes[3]}`);check("L7-01: პირადი გვერდი დაბრუნებას ნეიტრალური ბეჯით აჩვენებს",await until(()=>evaluate("return [...document.querySelectorAll('main span.bg-gray-100')].some(el=>el.textContent==='დაბრუნებული');")));
  await goto(`/o/${codes[1]}`);check("L5-03: გაგზავნილი მოთხოვნის ტექსტი ერთხელაა",(await text()).split("დაბრუნების მოთხოვნა გაგზავნილია").length===2);await sweep("buyer-link");
  check("მყიდველის გვერდზე მიმოწერა გახსნილია",await until(()=>evaluate("const s=document.querySelector('section[aria-label=მიმოწერა]');return !!s && [...document.querySelectorAll('section[aria-label=მიმოწერა] ol[role=log] > li')].length===2 && s.textContent.includes('თქვენ') && s.textContent.includes('all4kids') && !!s.querySelector('textarea');")));
  check("მყიდველს ფოსტის მინიშნება არ ეწერება",!(await text()).includes("მყიდველს ელფოსტა არ მიუთითებია"));
  if(realPhoto){
    check("წერილის ფოტო მინიატურად ჩანს და სრულ ზომაზე მიდის",await until(()=>evaluate(`const log=document.querySelector('section[aria-label=მიმოწერა] ol[role=log]');return !!log && log.querySelectorAll('img').length>=1 && [...log.querySelectorAll('a')].some(a=>a.href.includes(${JSON.stringify(realPhoto)}) && a.target==='_blank');`)));
    /* ატვირთვა: ფაილი ნამდვილი ველით, Cloudinary ჩანაცვლებულია */
    check("ფოტოს დართვის ღილაკი ჩანს და მისამართზე აფრთხილებს",await evaluate("const s=document.querySelector('section[aria-label=მიმოწერა]');return [...s.querySelectorAll('button')].some(b=>b.textContent.trim()==='ფოტოს დართვა') && s.textContent.includes('ფოტოზე მისამართი და ტელეფონი არ უნდა ჩანდეს');"));
    /* ნამდვილი ატვირთვა ნამდვილ Cloudinary-ზე, ნამდვილი ხელმოწერით: 30
       მეგაპიქსელი, რასაც უფასო გეგმა ორიგინალად უარყოფს. გადის მხოლოდ
       იმიტომ, რომ ბრაუზერი ჯერ აპატარავებს, და სწორედ ასეთ ფოტოს იღებს
       ბევრი ტელეფონი. */
    /* JPEG ტელეფონის ჩვეულებრივი ფოტოა და კოდში სხვა გზით მიდის, ვიდრე PNG
       (PNG WebP-ად ინახავს გამჭვირვალობას), ამიტომ ორივე მოწმდება. JPEG-ს
       თავად ბრაუზერი ხატავს, რადგან Node-ს JPEG-ის ჩამწერი არ აქვს. */
    const jpegData=await evaluate("const c=document.createElement('canvas');c.width=6000;c.height=5000;const x=c.getContext('2d');const g=x.createLinearGradient(0,0,6000,5000);g.addColorStop(0,'#3366cc');g.addColorStop(1,'#cc6633');x.fillStyle=g;x.fillRect(0,0,6000,5000);return c.toDataURL('image/jpeg',0.92).split(',')[1];");
    const bigFiles=[{path:join(profile,"e2e-big.png"),data:bigPng(6000,5000),format:"webp"},{path:join(profile,"e2e-big.jpg"),data:Buffer.from(jpegData,"base64"),format:"jpg"}];
    for(const file of bigFiles){
      const kind=file.format==="jpg"?"JPEG":"PNG";
      await writeFile(file.path,file.data);
      {const {root}=await send("DOM.getDocument",{depth:-1});const {nodeId}=await send("DOM.querySelector",{nodeId:root.nodeId,selector:"section[aria-label=მიმოწერა] input[type=file]"});await send("DOM.setFileInputFiles",{files:[file.path],nodeId});}
      let bigId=null;
      check(`30 მეგაპიქსელიანი ${kind} აიტვირთა`,await until(async()=>{bigId=await evaluate("const img=document.querySelector('section[aria-label=მიმოწერა] button[aria-label=\"ფოტოს მოხსნა\"]')?.parentElement?.querySelector('img');return img?.src.match(/evidence\\/[a-f0-9]{20}/)?.[0]??null;");return !!bigId;},90_000));
      if(bigId){
        cloudIds.push(bigId);
        const stored=await cloudinary.api.resource(bigId);
        check(`${kind}: Cloudinary-ში 2560 პიქსელამდე დაპატარავებული ჩავიდა, პროპორციით`,Math.max(stored.width,stored.height)===2560&&Math.abs(stored.width/stored.height-1.2)<0.01);
        check(`${kind}: ფორმატი ${file.format}, 2 MB-ზე ნაკლები`,stored.format===file.format&&stored.bytes<2*1024*1024);
      }
      check(`${kind}: ეკრანზე ჩავარდნის შეტყობინება არ ჩანს`,!(await evaluate("return document.querySelector('section[aria-label=მიმოწერა] [role=alert]')?.textContent??'';")).includes("ვერ"));
      await evaluate("document.querySelector('section[aria-label=მიმოწერა] button[aria-label=\"ფოტოს მოხსნა\"]')?.click();return true;");
      check(`${kind}: მოხსნილი ფოტო გაგზავნამდე ქრება`,await until(()=>evaluate("return !document.querySelector('section[aria-label=მიმოწერა] button[aria-label=\"ფოტოს მოხსნა\"]');")));
    }
    const png=join(profile,"e2e-photo.png");await writeFile(png,Buffer.from(TINY_PNG,"base64"));
    mock={public_id:realPhoto,secure_url:"https://res.cloudinary.com/e2e/image/upload/e2e.png"};mockStatus=200;
    await send("Fetch.enable",{patterns:[{urlPattern:"*api.cloudinary.com*",requestStage:"Request"}]});
    const {root}=await send("DOM.getDocument",{depth:-1});
    const {nodeId}=await send("DOM.querySelector",{nodeId:root.nodeId,selector:"section[aria-label=მიმოწერა] input[type=file]"});
    await send("DOM.setFileInputFiles",{files:[png],nodeId});
    check("ატვირთული ფოტო გაგზავნამდე ჩანს და მოხსნა შეიძლება",await until(()=>evaluate("return !!document.querySelector('section[aria-label=მიმოწერა] button[aria-label=\"ფოტოს მოხსნა\"]');")));
    /* ხელმოწერა ნამდვილ სერვერზე მოხდა, ბმულის კოდით და არა ანგარიშით */
    const quota=db.collection("uploadQuota").doc(`link:${createHash("sha256").update(codes[1]).digest("hex")}`);refs.push(quota);
    check("ატვირთვას სერვერმა ბმულის კოდით მოაწერა ხელი",(await quota.get()).data()?.count===3);
  }
  mock={messages:[{id:"m1",at:stamp,from:"buyer",text:`${tag} სად გამოვაგზავნო?`},{id:"m2",at:stamp+1,from:"admin",text:`${tag} კურიერი ხვალ მოვა`},{id:"m4",at:stamp+3,from:"buyer",text:`${tag} კარგი`,...(realPhoto?{photos:[realPhoto]}:{})}],open:true};mockStatus=200;lastPost=null;
  await send("Fetch.enable",{patterns:[{urlPattern:`*/api/o/${codes[1]}/messages`,requestStage:"Request"}]});
  await fill('section[aria-label=მიმოწერა] textarea',`${tag} კარგი`);
  await clickText("გაგზავნა","section[aria-label=მიმოწერა]");
  check("მყიდველის წერილი სიაში ჩნდება",await until(()=>evaluate("return [...document.querySelectorAll('section[aria-label=მიმოწერა] ol[role=log] > li')].length===3;")));
  if(realPhoto){
    check("ეკრანმა ფოტო წერილთან ერთად გაგზავნა",JSON.parse(lastPost??"{}").photos?.[0]===realPhoto);
    check("გაგზავნის შემდეგ მომლოდინე ფოტო გასუფთავდა",await until(()=>evaluate("return !document.querySelector('section[aria-label=მიმოწერა] button[aria-label=\"ფოტოს მოხსნა\"]');")));
  }
  await send("Fetch.disable");await sweep("buyer-thread");
  mock={ok:true};mockStatus=200;await send("Fetch.enable",{patterns:[{urlPattern:`*/api/o/${codes[2]}`,requestStage:"Request"}]});
  await goto(`/o/${codes[2]}`);await until(()=>clickText("ნივთის დაბრუნება"));await until(()=>evaluate("return !!document.querySelector('dialog[open] textarea');"));await fill('dialog[open] textarea',tag);await clickText("მოთხოვნის გაგზავნა","dialog[open]");
  check("L5-03: უშუალოდ გაგზავნის შემდეგ ტექსტიც ერთხელაა",await until(async()=>(await text()).split("დაბრუნების მოთხოვნა გაგზავნილია").length===2 && !await evaluate("return !!document.querySelector('dialog[open]');")));
  await send("Fetch.disable");

  await login(admin,"/admin");
  check("L6-06: მიმოხილვაში მოთხოვნები ჩანს",await until(async()=>(await text()).includes("პასუხს ელოდება")));
  const before=await evaluate("return performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/api/admin/orders/cancellations')).length;");
  check("L6-06: მენიუს ბეჯი accent ფერს იყენებს",await evaluate("return !!document.querySelector('a[href=\"/admin/orders\"] .bg-accent-100');"));await sweep("admin-overview");
  await clickText("მოთხოვნების ნახვა");await until(()=>evaluate("return location.pathname==='/admin/orders'&&!!document.querySelector('#requests');"));
  check("L6-06: მენიუ, მიმოხილვა და რიგი ერთ მოთხოვნას იყენებს",before===1 && await evaluate("return performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/api/admin/orders/cancellations')).length===1;"));
  check("30-ლარიანი ზღვარი ადმინის რიგში აღარ ჩანს",!(await text()).includes("ლარამდე ნივთი უმიზეზოდ არ ბრუნდება"));
  await clickOwnRow(1,"დაბრუნების დადასტურება");
  check("L6-04/L6-05: ფანჯრის სახელი და ღილაკი სწორია",await until(()=>evaluate("return document.querySelector('dialog[open]')?.textContent.includes('თანხის დაბრუნება მყიდველისთვის');")));
  check("მაღაზიის დასტურის გარეშე თანხა დაკეტილია",await evaluate("return [...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent==='თანხის დაბრუნება მყიდველისთვის'&&b.disabled);"));
  check("რიგში ჩანს, რომ მაღაზიას ჯერ არ დაუდასტურებია",(await text()).includes("მაღაზიას ნივთის მიღება ჯერ არ დაუდასტურებია."));
  await evaluate("document.querySelector('dialog[open] input[type=checkbox]').click();return true;");
  check("გამონაკლისი მიზეზის გარეშე დაკეტილია",await until(()=>evaluate("return !!document.querySelector('dialog[open] input:not([type])') && [...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent==='თანხის დაბრუნება მყიდველისთვის'&&b.disabled);")));
  await fill('dialog[open] input:not([type])',`${tag} მყიდველს ქვითარი აქვს`);
  check("მიზეზის შემდეგ გამონაკლისი იხსნება",await until(()=>evaluate("return [...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent==='თანხის დაბრუნება მყიდველისთვის'&&!b.disabled);")));
  await clickText("დახურვა","dialog[open]");
  check("ადმინს რიგში მიმოწერის ღილაკი აქვს",await until(()=>clickOwnRow(1,"მიმოწერა (2)")));
  check("ადმინი მიმოწერას ხსნის, საკუთარი წერილი ასე ჩანს",await until(()=>evaluate("const s=document.querySelector('#requests section[aria-label=მიმოწერა]');return !!s && [...s.querySelectorAll('ol li')].length===2 && s.textContent.includes('all4kids (თქვენ)') && !!s.querySelector('textarea');")));
  await sweep("admin-queue");
  await clickOwnRow(0,"უარი");await until(()=>evaluate("return !!document.querySelector('dialog[open] textarea');"));await fill('dialog[open] textarea',`${tag} სატესტო უარი`);await clickText("უარის გაგზავნა","dialog[open]");
  check("L6-06: მოქმედება რიგს და მენიუს აახლებს",await until(async()=>!(await subs[0].get()).data().cancelRequested) && await until(()=>evaluate("return performance.getEntriesByType('resource').filter(r=>r.name.endsWith('/api/admin/orders/cancellations')).length===2;")));
  await evaluate(`const row=[...document.querySelectorAll('main tbody tr')].find(el=>el.textContent.includes(${JSON.stringify(orderRefs[3].id.slice(0,8))}));row?.querySelector('button')?.click();return !!row;`);
  check("L7-01: ადმინის დეტალშიც დაბრუნებულია",await until(async()=>(await text()).includes("დაბრუნებული")));
  await subs[1].update({items:[{productId:`e2e-${stamp}`,name:`${tag} ნივთი 1`,price:30,quantity:2,image:""}]});await goto("/admin/orders");
  check("ფასზე დამოკიდებული მინიშნება რიგში არ ჩნდება",await until(()=>evaluate(`const row=[...document.querySelectorAll('#requests > ul > li')].find(el=>el.textContent.includes(${JSON.stringify(`${tag} ნივთი 1`)}));return row&&!row.textContent.includes('უმიზეზოდ არ ბრუნდება');`)));
  await subs[1].update({returnRequested:false});
  mock={rows:[]};mockStatus=200;await send("Fetch.enable",{patterns:[{urlPattern:"*/api/admin/orders/cancellations",requestStage:"Request"}]});await goto("/admin");await wait(600);
  check("L6-06: ნულზე ბლოკი და ბეჯი იმალება",!(await text()).includes("პასუხს ელოდება") && await evaluate("return !document.querySelector('a[href=\"/admin/orders\"] .bg-accent-100');"));
  mock={rows:initialRows.filter(row=>row.vendorId===vendor.uid&&row.kind==="return").map(row=>({...row,bankPaid:true,refundStarted:false,returnConfirmation:{at:stamp,verdict:"agree",note:""}})),limited:true};holdResponse=true;await goto("/admin/orders");
  check("L6-06: დაგვიანებულ პასუხამდე ჩატვირთვა ჩანს",await until(async()=>(await text()).includes("მოთხოვნები იტვირთება")));
  holdResponse=false;releaseResponse?.();
  check("L6-06: შეზღუდულ პასუხს სრული რაოდენობა არ ეწერება",await until(()=>evaluate("return document.querySelector('a[href=\"/admin/orders\"] .bg-accent-100')?.textContent==='1+';")));
  postFailure={error:"სატესტო საბანკო მოთხოვნა ვერ შესრულდა. გადაამოწმეთ ბანკში."};await clickOwnRow(1,"დაბრუნების დადასტურება");
  check("მაღაზიის დასტურით თანხა გამონაკლისის გარეშე იხსნება",await until(()=>evaluate("const d=document.querySelector('dialog[open]');return !!d && d.textContent.includes('თანხის დაბრუნებას ეთანხმება') && !d.querySelector('input[type=checkbox]') && [...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent==='თანხის დაბრუნება მყიდველისთვის'&&!b.disabled);")));
  await clickText("თანხის დაბრუნება მყიდველისთვის","dialog[open]");
  check("ბანკის შეცდომა დაწყებულ დაბრუნებად არ ცხადდება, ხელით აღრიცხვის გზა რჩება",await until(()=>evaluate("const d=document.querySelector('dialog[open]');return d?.textContent.includes('თანხა უკვე დავაბრუნე ხელით manager.bog.ge-ზე.')&&!d.textContent.includes('ბანკს ეს დაბრუნება უკვე გაეგზავნა');")));postFailure=null;await clickText("დახურვა","dialog[open]");
  mock={rows:[],incomplete:true};await goto("/admin/orders");check("L6-06: ნაწილობრივ ჩავარდნილი პასუხი არ იმალება",await until(async()=>(await text()).includes("მოთხოვნები სრულად ვერ ჩაიტვირთა")));
  mockStatus=503;await goto("/admin/orders");check("L6-06: შეცდომა ცარიელ რიგად არ იმალება",await until(async()=>(await text()).includes("მოთხოვნები სრულად ვერ ჩაიტვირთა")));

  await send("Fetch.disable");await send("Page.navigate",{url:"about:blank"});await wait(150);await send("Storage.clearDataForOrigin",{origin:BASE,storageTypes:"all"});await goto("/cart");
  const cart={state:{city:"თბილისი",items:[{productId:`e2e-${stamp}`,vendorId:vendor.uid,vendorName:tag,name:`${tag} ნივთი 0`,slug:`e2e-${stamp}`,price:29.99,quantity:2,image:""}]},version:0};
  await evaluate(`localStorage.setItem('all4kids-cart',${JSON.stringify(JSON.stringify(cart))});return true;`);await goto("/checkout");
  await until(()=>evaluate("return !!document.querySelector('input[autocomplete=name]');"));
  await fill('input[autocomplete=name]',`${tag} სტუმარი`);await fill('input[type=tel]',"555000000");await fill('main textarea',tag);
  await evaluate("document.querySelector('main input[type=checkbox]').click();return true;");
  guestOrder=orderRefs[0];mock={orderId:guestOrder.id};mockStatus=200;
  await send("Fetch.enable",{patterns:[{urlPattern:"*/api/orders",requestStage:"Request"}]});
  await evaluate("document.querySelector('input[autocomplete=name]').form.requestSubmit();return true;");
  if(!await until(()=>evaluate(`return location.pathname===${JSON.stringify(`/checkout/pay/${guestOrder.id}`)};`)))throw new Error("სტუმრის შეკვეთის სატესტო გზა ვერ დასრულდა");
  await send("Fetch.disable");await goto(`/checkout/success/${guestOrder.id}`);
  check("L0-02: სტუმარს პირადი ბმული აქვს და ისტორიის ღილაკი არ ეჩვენება",await until(()=>evaluate(`return !!document.querySelector('main a[href="/o/${codes[0]}"]')&&!document.querySelector('main a[href="/orders"]');`)));await sweep("guest-success");
} catch(error) {failed++;console.error(error);}
finally {
  ws?.close();chrome?.kill();await wait(500);
  if(profile?.startsWith(join(tmpdir(),"all4kids-screens-")))await rm(profile,{recursive:true,force:true,maxRetries:6,retryDelay:300});
  for(const user of accounts){await db.recursiveDelete(db.collection("users").doc(user.uid));await auth.deleteUser(user.uid).catch(()=>{});}
  for(const ref of refs.reverse())await db.recursiveDelete(ref);
  for(const id of cloudIds)await cloudinary.uploader.destroy(id,{invalidate:true}).catch(()=>{});
  check("საკუთარი მონაცემები გასუფთავებულია",refs.length===0||(await db.getAll(...refs)).every(s=>!s.exists));
  console.log(`Screens: ${passed} passed, ${failed} failed. Own fixtures cleaned.`);process.exitCode=failed?1:0;
}
