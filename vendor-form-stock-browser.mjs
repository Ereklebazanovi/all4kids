/**
 * ფორმის მარაგის შემოწმება ნამდვილ Chrome-ში, CDP-ით.
 * გაშვება ბილდისა და სატესტო სერვერის შემდეგ:
 * E2E_BASE_URL=http://127.0.0.1:3100 node --env-file=.env.local e2e-listings.mjs browser-stock
 * მონაცემებს e2e-listings-ის საერთო გასუფთავება შლის, Chrome აქ იხურება.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, relative, isAbsolute } from "node:path";

export async function browserFormStockScenario({ ctx, db, api, productBody, check, baseUrl }) {
  const debugPort = Number(process.env.DEBUG_PORT ?? 9335);
  // დაკავებული პორტი სხვა Chrome-ს ეკუთვნის და შემოწმება უნდა გაჩერდეს.
  await new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(debugPort, "127.0.0.1", () => probe.close(resolve));
  });
  const root = realpathSync(tmpdir());
  const profile = mkdtempSync(join(root, "a4k-stock-"));
  const binary = [process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Google Chrome\\Application\\chrome.exe",
  ].find((path) => path && existsSync(path));
  if (!binary) throw new Error("Chrome ვერ მოიძებნა. მიუთითეთ CHROME_PATH.");
  let chrome;
  let socket;
  let sessionId;
  let nextId = 1;
  const pending = new Map();
  const requests = [];
  const responses = [];
  const errors = [];
  const endpoint = `/api/vendor/products/`;

  function send(method, params = {}, session = sessionId) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 20_000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
  }

  async function evaluate(expression) {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }

  async function until(test, message, timeout = 30_000) {
    const end = Date.now() + timeout;
    let lastError;
    while (Date.now() < end) {
      try {
        if (await test()) return;
      } catch (error) {
        lastError = error;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error(`${message}. ${lastError?.message ?? ""} ბრაუზერის შეცდომები: ${errors.join("; ")}`);
  }

  async function fill(selector, value) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus(); document.execCommand('selectAll')`);
    await send("Input.insertText", { text: value });
  }

  try {
    const created = await api("/api/vendor/products", {
      token: ctx.vendorToken, method: "POST", body: productBody(ctx, { name: "[e2e] ფორმის ბრაუზერის პროდუქტი" }),
    });
    if (created.status !== 200) throw new Error(`პროდუქტი ვერ შეიქმნა: ${JSON.stringify(created.data)}`);
    const productId = created.data.id;
    const ref = db.collection("products").doc(productId);
    await ref.update({ status: "approved" });

    chrome = spawn(binary, ["--headless=new", `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
      "--disable-gpu", "--window-size=1400,1000", "about:blank"], { stdio: "ignore", windowsHide: true });
    let launchError;
    chrome.once("error", (error) => { launchError = error; });
    let version;
    await until(async () => {
      if (launchError) throw launchError;
      version = await fetch(`http://127.0.0.1:${debugPort}/json/version`).then((res) => res.json()).catch(() => null);
      return !!version;
    }, "Chrome-ის გამართვის ინტერფეისი ვერ გაიხსნა");
    socket = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    socket.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const item = pending.get(msg.id);
        clearTimeout(item.timer);
        pending.delete(msg.id);
        if (msg.error) item.reject(new Error(JSON.stringify(msg.error)));
        else item.resolve(msg.result);
      }
      if (msg.method === "Network.requestWillBeSent" && msg.params.request.method === "POST" && msg.params.request.url.includes(endpoint)) {
        requests.push(JSON.parse(msg.params.request.postData));
      }
      if (msg.method === "Network.responseReceived" && msg.params.response.url.includes(endpoint)) responses.push(msg.params);
      if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
    });
    const { targetId } = await send("Target.createTarget", { url: "about:blank" });
    ({ sessionId } = await send("Target.attachToTarget", { targetId, flatten: true }));
    await send("Page.enable");
    await send("Runtime.enable");
    await send("Network.enable");
    await send("Network.setCacheDisabled", { cacheDisabled: true });

    console.log("\nChrome: შესვლა და პროდუქტის რედაქტირება");
    await send("Page.navigate", { url: `${baseUrl}/login` });
    await until(() => evaluate("!!document.querySelector('input[type=password]')"), "შესვლის ფორმა ვერ ჩაიტვირთა");
    let signedIn = false;
    for (let attempt = 0; attempt < 5 && !signedIn; attempt++) {
      await fill("input[type=email]", ctx.vendorEmail);
      await fill("input[type=password]", ctx.vendorPassword);
      await evaluate("document.querySelector('input[type=password]').form.requestSubmit()");
      try {
        await until(() => evaluate("location.pathname !== '/login'"), "შესვლა ვერ მოხერხდა", 6000);
        signedIn = true;
      } catch {
        if (attempt === 4) throw new Error("შესვლა ხუთი ცდის შემდეგ ვერ მოხერხდა");
      }
    }
    await send("Page.navigate", { url: `${baseUrl}/vendor/products/${productId}` });
    // გარანტიის ველიც მთელ რიცხვს იღებს, მარაგს კი ნულის მინიმუმი გამოარჩევს.
    const stockSelector = 'input[type="number"][min="0"][step="1"]';
    await until(() => evaluate(`document.querySelector(${JSON.stringify(stockSelector)})?.value === '5'`), "მარაგის ველი ვერ ჩაიტვირთა");
    check("Chrome-ში ფორმა გაიხსნა მარაგით 5", true, true);

    const order = await api("/api/orders", {
      token: ctx.otherVendorToken, method: "POST",
      body: { items: [{ productId, quantity: 1 }], customerName: "[e2e] ფორმის ბრაუზერის მყიდველი",
        customerPhone: "555000000", customerEmail: "e2e@example.com", city: "თბილისი",
        deliveryAddress: "სატესტო ქუჩა 1", termsAccepted: true },
    });
    check("გახსნილი ფორმის შემდეგ checkout გადის", order.status, 200);
    check("ბაზაში checkout-მა მარაგი 4-მდე შეამცირა", (await ref.get()).data().stock, 4);
    await fill(stockSelector, "8");
    await evaluate(`document.querySelector(${JSON.stringify(stockSelector)}).form.requestSubmit()`);
    await until(() => Promise.resolve(responses.length > 0), "ფორმის პასუხი არ მივიღეთ");
    check("Chrome-მა stockSeen და შეყვანილი მარაგი გაგზავნა", [requests[0]?.stockSeen, requests[0]?.stock], [5, 8]);
    check("Chrome-ის შენახვა წარმატებულია", responses[0].response.status, 200);
    await until(() => evaluate(`document.querySelector(${JSON.stringify(stockSelector)})?.value === '7'`), "ფორმამ რეალური მარაგი არ აჩვენა");
    const response = await send("Network.getResponseBody", { requestId: responses[0].requestId });
    check("API-მ რეალური მარაგი დააბრუნა", JSON.parse(response.body).stock, 7);
    check("ფორმა განმარტებას აჩვენებს", await evaluate("document.body.innerText.includes('ფორმის გახსნის შემდეგ მარაგი შეიცვალა და ახლა 7 ცალია.')"), true);
    check("ბაზაში დარჩა 7", (await ref.get()).data().stock, 7);

    await evaluate(`document.querySelector(${JSON.stringify(stockSelector)}).form.requestSubmit()`);
    await until(() => evaluate("location.pathname === '/vendor/products'"), "სია ვერ გაიხსნა");
    check("მეორე შენახვის საწყისი მარაგიც განახლდა", [requests[1]?.stockSeen, requests[1]?.stock], [7, 7]);
    const rowStock = `document.querySelector('a[href="/vendor/products/${productId}"]')?.closest('li')?.querySelector('span.tnum')?.textContent?.trim()`;
    await until(async () => (await evaluate(rowStock)) === "7", "სიამ რეალური მარაგი არ აჩვენა");
    check("პროდუქტების სიაში მარაგია 7", await evaluate(rowStock), "7");
    check("ბრაუზერში JavaScript-ის შეცდომა არ ყოფილა", errors, []);
  } catch (error) {
    if (socket?.readyState === WebSocket.OPEN) {
      console.error("ბრაუზერის მდგომარეობა:", await evaluate(`JSON.stringify({
        url: location.href,
        text: document.body.innerText.slice(0, 5000),
        fields: [...document.querySelectorAll('input')].map(input => ({ type: input.type, step: input.step, value: input.type === 'password' ? '' : input.value }))
      })`).catch(() => "გვერდი მიუწვდომელია"));
    }
    throw error;
  } finally {
    if (socket?.readyState === WebSocket.OPEN) {
      await send("Browser.close", {}, null).catch(() => {});
      socket.close();
    }
    if (chrome && chrome.exitCode === null) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 3000);
        chrome.once("close", () => { clearTimeout(timer); resolve(); });
      });
    }
    if (chrome && chrome.exitCode === null) {
      await new Promise((resolve) => {
        const kill = spawn("taskkill", ["/pid", String(chrome.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
        kill.once("close", resolve);
        kill.once("error", resolve);
      });
    }
    for (const item of pending.values()) { clearTimeout(item.timer); item.reject(new Error("Chrome დაიხურა")); }
    // წასაშლელი გზა შექმნილი დროებითი პროფილი უნდა იყოს tmpdir-ის შიგნით.
    const tail = relative(root, realpathSync(profile));
    if (!tail || tail.startsWith("..") || isAbsolute(tail) || !tail.startsWith("a4k-stock-")) throw new Error("დროებითი პროფილის გზა არასწორია");
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}
