/* HTML → PDF headless Chrome-ით: ქართული ფონტები PDF-ში ჩაჯდება.
   გამოყენება: node print.mjs <html> <pdf> */
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [input, output] = process.argv.slice(2);
const PORT = 9371;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = await mkdtemp(join(tmpdir(), "all4kids-print-"));
const chrome = spawn("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
let ws, id = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((ok, fail) => { const n = ++id; pending.set(n, { ok, fail }); ws.send(JSON.stringify({ id: n, method, params })); });
try {
  for (let i = 0; i < 50; i++) { if (await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.ok, () => false)) break; await wait(200); }
  const target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page");
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.fail(new Error(m.error.message)) : p.ok(m.result); } });
  await send("Page.enable");
  await send("Page.navigate", { url: pathToFileURL(resolve(input)).href });
  await wait(1500);
  const fonts = await send("Runtime.evaluate", { expression: "document.fonts.ready.then(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + ' ' + f.weight).join(', '))", awaitPromise: true, returnByValue: true });
  console.log("fonts loaded:", fonts.result.value || "(none)");
  const pdf = await send("Page.printToPDF", { printBackground: true, preferCSSPageSize: true });
  await writeFile(output, Buffer.from(pdf.data, "base64"));
  console.log("pdf written");
} finally {
  ws?.close(); chrome.kill(); await wait(500);
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
  process.exitCode = 0;
}
