/**
 * PWA-ს შემოწმება ნამდვილ ბრაუზერში.
 *
 *   npm run build
 *   node pwa-check.mjs
 *
 * რატომ ბრაუზერით და არა curl-ით: ინსტალაციის შესაძლებლობას Chrome
 * წყვეტს და არა ჩვენ. მანიფესტი შეიძლება უნაკლო ჩანდეს, ხატულა 200-ს
 * აბრუნებდეს, და ბრაუზერი მაინც ამბობდეს, რომ დაყენება შეუძლებელია.
 * ერთადერთი გზა, ეს წინასწარ გავიგოთ, თავად ბრაუზერის კითხვაა.
 *
 * რატომ ვკლავთ სერვერს ოფლაინის შესამოწმებლად: CDP-ის ქსელის ემულაცია
 * მხოლოდ გვერდის კონტექსტში მოქმედებს და service worker-ის საკუთარ
 * მოთხოვნებს არ ეხება. ანუ „გავთიშოთ ქსელი" ცრუ დადებითს იძლეოდა:
 * worker-ი ჩვეულებრივ იღებდა გვერდს და ტესტი გადიოდა ისე, რომ ოფლაინ
 * გვერდი საერთოდ არ დახატულა. ნამდვილი გათიშვა ერთადერთი პატიოსანი
 * შემოწმებაა.
 *
 * სერვერს თავად უშვებს და თავად კლავს, რომ გაშვება ერთი ბრძანება იყოს.
 * `npm run build` წინასწარ არის საჭირო: dev-ში worker განზრახ არ ირთვება.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = 3100;
/* `127.0.0.1` და არა `localhost` განზრახ. Windows-ზე `localhost` ორ
   მისამართად იშლება (`::1` და `127.0.0.1`), Node და Chrome კი მათ სხვადასხვა
   რიგით ცდიან. შედეგად შემოწმება ცრუდ გადიოდა: Node-ს სერვერი გამორთული
   ეგონა (IPv4 უარყოფდა), ბრაუზერი კი იმავე წამს IPv6-ზე პასუხს იღებდა. */
const BASE = `http://127.0.0.1:${PORT}`;
const DEBUG_PORT = 9222;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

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
    const netstat = spawn("netstat", ["-ano", "-p", "tcp"], { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    netstat.stdout.on("data", (chunk) => (out += chunk));
    netstat.on("close", () => {
      const pids = new Set();
      for (const line of out.split(/\r?\n/)) {
        if (!/LISTENING/i.test(line)) continue;
        const parts = line.trim().split(/\s+/);
        const local = parts[1] ?? "";
        if (!local.endsWith(`:${port}`)) continue;
        const pid = Number(parts[parts.length - 1]);
        if (Number.isInteger(pid) && pid > 0) pids.add(pid);
      }
      resolve([...pids]);
    });
    netstat.on("error", () => resolve([]));
  });
}

async function startServer() {
  /* `node next` პირდაპირ და არა `npx` shell-ით: shell-ის შემთხვევაში
     `server.pid` cmd.exe-ს ეკუთვნის, ნამდვილი სერვერი კი მისი შვილია და
     მოკვლის შემდეგ ობლად რჩება პორტზე. ეს არ არის თეორია: სწორედ ასეთმა
     ობოლმა სერვერმა გაატარა ოფლაინის შემოწმება, რომელიც სინამდვილეში
     ჩავარდნილი იყო. */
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
  const up = await until(async () => (await fetch(BASE + "/")).ok);
  if (!up) throw new Error("სერვერი ვერ აეშვა");
}

async function stopServer() {
  if (!server) return;
  const child = server;
  server = null;

  /* პორტის მიხედვით და არა პროცესის მიხედვით.

     `next start` მუშა პროცესს ქმნის და სწორედ ის უსმენს პორტს, ხოლო
     პროცესების ხე Windows-ზე ყოველთვის არ იჭერს მას: მშობელი კვდებოდა,
     მუშა კი ობლად რჩებოდა და გვერდებს ისევ გასცემდა. პორტზე მჯდომის
     პირდაპირ პოვნა ერთადერთი საიმედო გზაა. */
  await new Promise((resolve) => {
    const kill = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
    kill.on("close", resolve);
    kill.on("error", resolve);
  });
  child.kill("SIGKILL");
  for (const pid of await listenersOn(PORT)) {
    await new Promise((resolve) => {
      const kill = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
      });
      kill.on("close", resolve);
      kill.on("error", resolve);
    });
  }

  const down = await until(async () => {
    try {
      await fetch(BASE + "/");
      return false;
    } catch {
      return true;
    }
  }, 15000);

  /* ხმამაღლა ვარდება და ჩუმად არ აგრძელებს. სწორედ ეს ჩუმი გაგრძელება
     იყო მიზეზი, რის გამოც ოფლაინის შემოწმება რამდენჯერმე „ჩავარდა"
     არასწორი მიზეზით: სერვერი ცოცხალი რჩებოდა, გვერდი ჩვეულებრივ
     იტვირთებოდა და ტესტი ხარვეზს worker-ს აბრალებდა. */
  if (!down) throw new Error("სერვერი ვერ გაჩერდა, ოფლაინის შემოწმება უაზროა");
}

/* ---------- ბრაუზერი ---------- */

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

/** გვერდის შიგთავსი ერთი გამოძახებით */
async function pageState(ws) {
  const result = await send(ws, "Runtime.evaluate", {
    expression: `JSON.stringify({
      path: location.pathname,
      controlled: !!navigator.serviceWorker.controller,
      text: document.body.innerText
    })`,
    returnByValue: true,
  });
  return JSON.parse(result.result.value);
}

async function goto(ws, path) {
  await send(ws, "Page.navigate", { url: BASE + path });
  await wait(2500);
}

/* ---------- გაშვება ---------- */

const profile = mkdtempSync(join(tmpdir(), "a4k-pwa-"));
let chrome = null;
let ws = null;

try {
  /* გამართვის პორტი თავისუფალი უნდა იყოს.

     თუ იქ სხვა Chrome დგას, ჩვენი ინსტანცია პორტს ვერ დაიკავებს, ხოლო
     `/json/list` იმ სხვას დაუბრუნებს სამიზნეებს: შემოწმება ჩუმად სხვა
     ბრაუზერზე გადავა, ძველი worker-ითა და ძველი ქეშით. ზუსტად ამან
     მაჩვენა ოფლაინის ჩავარდნა მაშინ, როცა ის სინამდვილეში მუშაობდა. */
  if ((await listenersOn(DEBUG_PORT)).length > 0) {
    throw new Error(
      `პორტი ${DEBUG_PORT} დაკავებულია. დახურეთ სხვა Chrome და ხელახლა გაუშვით.`
    );
  }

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

  const ready = await until(
    async () => (await fetch(`http://localhost:${DEBUG_PORT}/json/version`)).ok
  );
  if (!ready) throw new Error("Chrome ვერ აეშვა");

  const targets = await (
    await fetch(`http://localhost:${DEBUG_PORT}/json/list`)
  ).json();
  const target = targets.find((item) => item.type === "page");

  ws = new WebSocket(target.webSocketDebuggerUrl);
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
  await send(ws, "Network.enable");

  /* --- 1. მანიფესტი Chrome-ის თვალით --- */
  console.log("\n1. მანიფესტი");
  await goto(ws, "/");
  const manifest = await send(ws, "Page.getAppManifest");
  check("მისამართი მიბმულია", manifest.url.endsWith("/manifest.webmanifest"), true);
  check("პარსინგის შეცდომა არ არის", manifest.errors ?? [], []);

  const parsed = JSON.parse(manifest.data);
  check("standalone რეჟიმი", parsed.display, "standalone");
  check("ენა ქართულია", parsed.lang, "ka-GE");
  check("სამი ხატულა", parsed.icons.length, 3);
  /* ინსტალაციის ზღვარი: Chrome-ს სჭირდება მინიმუმ ერთი 192 პიქსელზე
     დიდი კვადრატული ხატულა, Android-ს კი ცალკე maskable ვარიანტი. */
  check(
    "192 ხატულა არსებობს",
    parsed.icons.some((icon) => icon.sizes === "192x192"),
    true
  );
  check(
    "maskable ვარიანტი არსებობს",
    parsed.icons.some((icon) => icon.purpose === "maskable"),
    true
  );

  console.log("\n2. ხატულები");
  for (const icon of parsed.icons) {
    const response = await fetch(BASE + icon.src);
    check(
      `${icon.src} (${icon.sizes})`,
      [response.status, response.headers.get("content-type")],
      [200, "image/png"]
    );
  }

  /* --- 3. worker --- */
  console.log("\n3. Service worker");
  const active = await until(async () => {
    const result = await send(ws, "Runtime.evaluate", {
      expression: `navigator.serviceWorker.getRegistration('/').then(r => !!(r && r.active))`,
      awaitPromise: true,
      returnByValue: true,
    });
    return result.result.value === true;
  }, 15000);
  check("worker გააქტიურდა", active, true);

  const cached = await send(ws, "Runtime.evaluate", {
    expression: `caches.open('all4kids-v1').then(c => c.match('/offline')).then(m => m ? m.status : 0)`,
    awaitPromise: true,
    returnByValue: true,
  });
  check("ოფლაინ გვერდი ქეშშია", cached.result.value, 200);

  // გვერდი უკვე worker-ის კონტროლშია, თორემ ოფლაინ ჩანაცვლება არ იმუშავებს
  await goto(ws, "/products");
  const online = await pageState(ws);
  check("კატალოგი worker-ის კონტროლშია", online.controlled, true);
  check("კატალოგი ჩვეულებრივ იხსნება", online.path, "/products");

  /* --- 4. სერვერის გათიშვა --- */
  console.log("\n4. სერვერის გარეშე");
  await stopServer();

  /* გვერდი, რომელიც ამ სესიაზე არ გახსნილა.

     ეს ბრაუზერის საკუთარ ქეშს გვერდს უვლის: ნანახი მისამართი შეიძლება
     HTTP ქეშიდან გაიცეს გამორთულ სერვერზეც კი, და ოფლაინ განშტოება
     საერთოდ არ შესრულდეს. `Network.clearBrowserCache` იგივეს აკეთებდა,
     მაგრამ სერვერის გაჩერების შემდეგ პასუხს აღარ აბრუნებდა. */
  await goto(ws, "/services");
  const offline = await pageState(ws);
  check(
    /* ტექსტი თავად ლეიბლშია: ჩავარდნისას „მოველოდი true, მივიღე false"
       არაფერს გვეუბნება, ხოლო რეალურად დახატული გვერდი ყველაფერს. */
    `ოფლაინ გვერდი გამოჩნდა (დაიხატა: ${JSON.stringify(offline.text.slice(0, 120))})`,
    offline.text.includes("ინტერნეტთან კავშირი არ არის"),
    true
  );
  check(
    "ბრაუზერის ინგლისური შეცდომა არ ჩანს",
    /ERR_|No internet|This site can/i.test(offline.text),
    false
  );
  /* აპლიკაციის საკუთარი შეცდომის გვერდიც ჩავარდნაა: სწორედ ის ჩნდებოდა,
     როცა worker-ი ოფლაინ HTML-ს სხვის მისამართზე აბრუნებდა. */
  check(`„შეცდომა" ეკრანი არ ჩანს`, offline.text.includes("შეცდომა"), false);
  check("მისამართიც ოფლაინ გვერდისაა", offline.path, "/offline");

  /* --- 5. დაბრუნება --- */
  console.log("\n5. სერვერის დაბრუნების შემდეგ");
  await startServer();
  await goto(ws, "/products");
  const back = await pageState(ws);
  check("კატალოგი ისევ იხსნება", back.path, "/products");
  check(
    "ოფლაინ გვერდი აღარ ჩანს",
    back.text.includes("ინტერნეტთან კავშირი არ არის"),
    false
  );

  /* --- 6. დაყენების გვერდი მოწყობილობის მიხედვით ---

     Chrome-ის მისამართის ზოლში მდგარი ხატულა პრაქტიკულად უხილავია,
     ამიტომ `/app` არის ის ადგილი, სადაც ადამიანი რჩევას ეძებს. აქ ერთი
     ტექსტი ყველასთვის არასწორია: iPhone-ზე ღილაკი არ არსებობს, ხოლო
     Instagram-ის შიდა ბრაუზერში დაყენება საერთოდ შეუძლებელია.

     რას **ვერ** ამოწმებს ეს ნაწილი და რატომ: Chrome-ს ჩვენი მანიფესტი
     ვალიდურად მიაჩნია და ინსტალაციას სთავაზობს headless რეჟიმშიც კი, ანუ
     ღილაკიანი განშტოება ყოველთვის იმარჯვებს. iOS-ის და Android-ის ხელით
     ინსტრუქციები მხოლოდ იმ ბრაუზერებში ჩნდება, რომლებიც ასეთ შეთავაზებას
     არ იძლევიან, და მათ Chrome-ით ვერ გავიმეორებთ. ამიტომ აქ ორი რამ
     მოწმდება: რომ ღილაკი მართლა ჩნდება, როცა ბრაუზერი ამის საშუალებას
     იძლევა, და რომ შიდა ბრაუზერი ამ ღილაკზე მაღლა დგას. სწორედ ეს რიგი
     არის ის ადგილი, სადაც შეცდომა რეალურად დაჯდებოდა: iPhone-ის
     Instagram-ს ორივე ნიშანი აქვს ერთდროულად. */
  console.log("\n6. დაყენების გვერდი მოწყობილობების მიხედვით");

  const agents = [
    {
      label: "iPhone Safari",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
      expect: "ერთი შეხებით",
    },
    {
      label: "Android Chrome",
      ua: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
      expect: "ერთი შეხებით",
    },
    {
      label: "კომპიუტერი",
      ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      expect: "ერთი შეხებით",
    },
    {
      /* ყველაზე მნიშვნელოვანი: ამ სააგენტოს „iPhone"-იც აწერია და
         „Instagram"-იც. თუ რიგი აირევა, მომხმარებელი ისეთ ინსტრუქციას
         წაიკითხავს, რომლის შესრულებაც შიდა ბრაუზერში შეუძლებელია. */
      label: "iPhone-ის Instagram",
      ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 302.0.0.23.113",
      expect: "ჩვეულებრივ ბრაუზერში",
    },
  ];

  for (const agent of agents) {
    await send(ws, "Emulation.setUserAgentOverride", { userAgent: agent.ua });
    await goto(ws, "/app");
    const state = await pageState(ws);
    check(`${agent.label}: სწორი ინსტრუქცია`, state.text.includes(agent.expect), true);
  }
  await send(ws, "Emulation.setUserAgentOverride", { userAgent: "" });
} finally {
  if (ws) ws.close();
  if (chrome) chrome.kill();
  await stopServer();
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // პროფილის ნარჩენი შემოწმების შედეგს არ ცვლის
  }
}

console.log(`\nჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);
process.exit(failed > 0 ? 1 : 0);
