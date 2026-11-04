/* იწყობს HTML-ს (PDF-ის წყაროს) და Word-ს ერთი შიგთავსიდან.
   გამოყენება: node build.mjs <out-dir> <docx-lib-dir> */
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { BLOCKS, META, WHO } from "./content.mjs";

const [outDir, libDir] = process.argv.slice(2);
const require = createRequire(join(libDir, "package.json"));
const D = require("docx");

/* ---------- HTML ---------- */
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
  .replace(/\[\[(.+?)\]\]/g, '<span class="btn">„$1“</span>');
const whoHtml = (keys) => keys.map((k) => `<span class="who ${k}">${WHO[k]}</span>`).join("");

function blockHtml(block) {
  switch (block.type) {
    case "h2": return `<h2${block.pageBreak ? ' class="page-break"' : ""}>${inline(block.text)}</h2>`;
    case "h3": return `<h3>${inline(block.text)}</h3>`;
    case "p": return `<p>${inline(block.text)}</p>`;
    case "ul": return `<ul>${block.items.map((i) => `<li>${inline(i)}</li>`).join("")}</ul>`;
    case "steps": return `<ol class="steps">${block.items.map((i) => `<li>${whoHtml(i.who)} ${inline(i.text)}</li>`).join("")}</ol>`;
    case "table": return `<table><tr>${block.head.map((h) => `<th>${inline(h)}</th>`).join("")}</tr>${block.rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</table>`;
    case "box": return `<div class="box ${block.tone}">${block.title ? `<h3>${inline(block.title)}</h3>` : ""}${block.items ? `<ul>${block.items.map((i) => `<li>${inline(i)}</li>`).join("")}</ul>` : ""}${(block.paragraphs ?? []).map((p) => `<p>${inline(p)}</p>`).join("")}</div>`;
    default: throw new Error(`unknown block ${block.type}`);
  }
}

const CSS = `
  :root { --primary: #5c24bc; --primary-soft: #efe8fb; --accent-soft: #fef3c7; --accent-ink: #92400e;
    --mint-soft: #d1fae5; --mint-ink: #065f46; --ink: #1e2533; --muted: #4b5563; --line: #d7dce5; --soft: #f5f7fa; }
  @page { size: A4; margin: 16mm 16mm 18mm; }
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; background: #ffffff; color: var(--ink); font-family: "Noto Sans Georgian", "Sylfaen", sans-serif; font-size: 10.5pt; line-height: 1.6; }
  h1, h2, h3 { font-family: "Noto Serif Georgian", "Sylfaen", serif; color: var(--ink); line-height: 1.3; }
  h1 { font-size: 21pt; margin: 0 0 4pt; }
  h2 { font-size: 13.5pt; margin: 20pt 0 8pt; padding-bottom: 4pt; border-bottom: 2px solid var(--primary-soft); color: var(--primary); break-after: avoid; }
  h3 { font-size: 11pt; margin: 14pt 0 6pt; break-after: avoid; }
  p { margin: 0 0 7pt; }
  .eyebrow { font-size: 8.5pt; letter-spacing: .08em; text-transform: uppercase; color: var(--primary); font-weight: 600; margin-bottom: 6pt; }
  .lead { font-size: 11pt; color: var(--muted); margin-bottom: 14pt; }
  .meta { font-size: 8.5pt; color: var(--muted); }
  .box { border: 1px solid var(--line); border-radius: 6px; padding: 10pt 12pt; margin: 10pt 0; break-inside: avoid; }
  .box.key { background: var(--primary-soft); border-color: #d9c9f5; }
  .box.warn { background: var(--accent-soft); border-color: #f6dd8b; }
  .box.ok { background: var(--mint-soft); border-color: #a7e8cd; }
  .box h3 { margin-top: 0; }
  .box.warn h3 { color: var(--accent-ink); }
  .box.ok h3 { color: var(--mint-ink); }
  .box p:last-child, .box ul:last-child { margin-bottom: 0; }
  ul, ol { margin: 0 0 8pt; padding-left: 16pt; }
  li { margin-bottom: 3pt; }
  ol.steps { list-style: none; padding-left: 0; counter-reset: s; }
  ol.steps > li { counter-increment: s; position: relative; padding: 6pt 0 6pt 26pt; border-bottom: 1px solid var(--soft); margin: 0; break-inside: avoid; }
  ol.steps > li::before { content: counter(s); position: absolute; left: 0; top: 6pt; width: 17pt; height: 17pt; border-radius: 50%;
    background: var(--primary); color: #fff; font-size: 8.5pt; font-weight: 600; display: flex; align-items: center; justify-content: center; }
  .who { display: inline-block; font-size: 8pt; font-weight: 600; padding: 0 6pt; border-radius: 9pt; margin-right: 4pt; vertical-align: 1px; }
  .who.b { background: #dbeafe; color: #1e40af; }
  .who.v { background: #fce7f3; color: #9d174d; }
  .who.a { background: var(--primary-soft); color: var(--primary); }
  .who.s { background: var(--mint-soft); color: var(--mint-ink); }
  table { width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; font-size: 9.5pt; }
  tr { break-inside: avoid; }
  th, td { text-align: left; vertical-align: top; padding: 5pt 7pt; border: 1px solid var(--line); }
  th { background: var(--soft); font-weight: 600; }
  td:first-child { font-weight: 500; width: 30%; }
  .btn { font-weight: 600; color: var(--primary); }
  .page-break { break-before: page; }
  footer { margin-top: 18pt; padding-top: 8pt; border-top: 1px solid var(--line); font-size: 8.5pt; color: var(--muted); }
`;

const html = `<!doctype html>
<html lang="ka">
<head>
<meta charset="utf-8">
<title>${esc(META.title)} all4kids.ge-ზე</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Georgian:wght@400;500;600;700&family=Noto+Serif+Georgian:wght@600;700&display=block" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
<!-- ეს ფაილი build.mjs-ით იწყობა content.mjs-დან, ხელით ნუ შეცვლით: Word-ის ვერსიაც იმავე წყაროდანაა -->
<div class="eyebrow">${esc(META.eyebrow)}</div>
<h1>${esc(META.title)}</h1>
<p class="lead">${inline(META.lead)}</p>
<p class="meta">${inline(META.meta)}</p>
${BLOCKS.map(blockHtml).join("\n")}
<footer>${esc(META.footer)}</footer>
</body>
</html>
`;
await writeFile(join(outDir, "gauqmeba-da-dabruneba.html"), html);

/* ---------- Word ---------- */
const FONT = "Noto Sans Georgian";
const HEAD_FONT = "Noto Serif Georgian";
const COLOR = { primary: "5C24BC", ink: "1E2533", muted: "4B5563", line: "D7DCE5", soft: "F5F7FA",
  key: "EFE8FB", warn: "FEF3C7", warnInk: "92400E", ok: "D1FAE5", okInk: "065F46" };
const WHO_STYLE = { b: ["DBEAFE", "1E40AF"], v: ["FCE7F3", "9D174D"], a: ["EFE8FB", "5C24BC"], s: ["D1FAE5", "065F46"] };
/* A4 და 16 მმ კიდეები, DXA-ში (1 მმ = 56.7) */
const PAGE = { width: 11906, height: 16838, margin: 907 };
const CONTENT = PAGE.width - 2 * PAGE.margin;

function runs(text, base = {}) {
  const out = [];
  const pattern = /\*\*(.+?)\*\*|\[\[(.+?)\]\]/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) out.push(new D.TextRun({ text: text.slice(last, match.index), ...base }));
    if (match[1] !== undefined) out.push(new D.TextRun({ text: match[1], bold: true, ...base }));
    else out.push(new D.TextRun({ text: `„${match[2]}“`, bold: true, color: COLOR.primary, ...base }));
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(new D.TextRun({ text: text.slice(last), ...base }));
  return out;
}

const para = (text, options = {}) => new D.Paragraph({ children: runs(text, options.run), spacing: { after: 120 }, ...options.paragraph });
const bullet = (text, ref = "bullets") => new D.Paragraph({ children: runs(text), numbering: { reference: ref, level: 0 }, spacing: { after: 60 } });

const border = { style: D.BorderStyle.SINGLE, size: 4, color: COLOR.line };
const cellBorders = { top: border, bottom: border, left: border, right: border };

function cell(children, width, fill) {
  return new D.TableCell({
    children,
    width: { size: width, type: D.WidthType.DXA },
    borders: cellBorders,
    margins: { top: 80, bottom: 80, left: 120, right: 120 },
    ...(fill ? { shading: { type: D.ShadingType.CLEAR, color: "auto", fill } } : {}),
  });
}

function table(block) {
  const widths = [Math.round(CONTENT * 0.3), CONTENT - Math.round(CONTENT * 0.3)];
  const row = (cells, head) => new D.TableRow({
    cantSplit: true,
    tableHeader: head,
    children: cells.map((text, index) => cell(
      [new D.Paragraph({ children: runs(text, { size: 19, ...(head || index === 0 ? { bold: true } : {}) }) })],
      widths[index], head ? COLOR.soft : undefined)),
  });
  return new D.Table({
    width: { size: CONTENT, type: D.WidthType.DXA },
    columnWidths: widths,
    rows: [row(block.head, true), ...block.rows.map((r) => row(r, false))],
  });
}

let stepsInstance = 0;
function steps(block) {
  stepsInstance += 1;
  return block.items.map((item) => new D.Paragraph({
    numbering: { reference: "steps", level: 0, instance: stepsInstance },
    spacing: { after: 100 },
    keepLines: true,
    children: [
      ...item.who.flatMap((key) => [
        new D.TextRun({ text: ` ${WHO[key]} `, bold: true, size: 16, color: WHO_STYLE[key][1],
          shading: { type: D.ShadingType.CLEAR, color: "auto", fill: WHO_STYLE[key][0] } }),
        new D.TextRun({ text: " " }),
      ]),
      ...runs(item.text),
    ],
  }));
}

function box(block) {
  const fill = { key: COLOR.key, warn: COLOR.warn, ok: COLOR.ok }[block.tone];
  const titleColor = { key: COLOR.ink, warn: COLOR.warnInk, ok: COLOR.okInk }[block.tone];
  const inner = [
    ...(block.title ? [new D.Paragraph({ children: [new D.TextRun({ text: block.title, bold: true, font: HEAD_FONT, size: 22, color: titleColor })], spacing: { after: 100 } })] : []),
    ...(block.items ?? []).map((item) => bullet(item)),
    ...(block.paragraphs ?? []).map((text) => para(text)),
  ];
  return [
    new D.Table({
      width: { size: CONTENT, type: D.WidthType.DXA },
      columnWidths: [CONTENT],
      rows: [new D.TableRow({ cantSplit: true, children: [cell(inner, CONTENT, fill)] })],
    }),
    new D.Paragraph({ children: [], spacing: { after: 120 } }),
  ];
}

function blockDocx(block) {
  switch (block.type) {
    case "h2": return [new D.Paragraph({ heading: D.HeadingLevel.HEADING_1, pageBreakBefore: !!block.pageBreak, children: [new D.TextRun(block.text)] })];
    case "h3": return [new D.Paragraph({ heading: D.HeadingLevel.HEADING_2, children: [new D.TextRun(block.text)] })];
    case "p": return [para(block.text)];
    case "ul": return block.items.map((item) => bullet(item));
    case "steps": return steps(block);
    case "table": return [table(block), new D.Paragraph({ children: [], spacing: { after: 120 } })];
    case "box": return box(block);
    default: throw new Error(`unknown block ${block.type}`);
  }
}

const doc = new D.Document({
  creator: "all4kids.ge",
  title: META.title,
  styles: {
    default: { document: { run: { font: FONT, size: 21, color: COLOR.ink }, paragraph: { spacing: { line: 300 } } } },
    paragraphStyles: [
      { id: "Title", name: "Title", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: HEAD_FONT, size: 42, bold: true, color: COLOR.ink }, paragraph: { spacing: { before: 0, after: 80 }, keepNext: true } },
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: HEAD_FONT, size: 27, bold: true, color: COLOR.primary },
        paragraph: { spacing: { before: 400, after: 160 }, keepNext: true, outlineLevel: 0,
          border: { bottom: { style: D.BorderStyle.SINGLE, size: 12, color: COLOR.key, space: 4 } } } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: HEAD_FONT, size: 22, bold: true, color: COLOR.ink }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: {
    config: [
      { reference: "bullets", levels: [{ level: 0, format: D.LevelFormat.BULLET, text: "•", alignment: D.AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 360, hanging: 260 } } } }] },
      { reference: "steps", levels: [{ level: 0, format: D.LevelFormat.DECIMAL, text: "%1.", alignment: D.AlignmentType.LEFT,
        style: { run: { bold: true, color: COLOR.primary }, paragraph: { indent: { left: 400, hanging: 400 } } } }] },
    ],
  },
  sections: [{
    properties: { page: { size: { width: PAGE.width, height: PAGE.height }, margin: { top: PAGE.margin, bottom: 1020, left: PAGE.margin, right: PAGE.margin } } },
    footers: { default: new D.Footer({ children: [new D.Paragraph({ children: [
      new D.TextRun({ text: `${META.footer} · `, size: 16, color: COLOR.muted }),
      new D.TextRun({ children: [D.PageNumber.CURRENT], size: 16, color: COLOR.muted }),
    ] })] }) },
    children: [
      new D.Paragraph({ children: [new D.TextRun({ /* მხოლოდ ლათინური ნაწილი: ქართულის დიდი ასოები (მთავრული) ფონტების უმეტესობაში არ არის და Word-ში ცარიელ კვადრატებად ჩანდა */
        text: META.eyebrow.replace(/[a-z0-9.]+/g, (w) => w.toUpperCase()), bold: true, size: 17, color: COLOR.primary })], spacing: { after: 80 } }),
      new D.Paragraph({ heading: D.HeadingLevel.TITLE, children: [new D.TextRun(META.title)] }),
      para(META.lead, { run: { size: 22, color: COLOR.muted } }),
      para(META.meta, { run: { size: 17, color: COLOR.muted }, paragraph: { spacing: { after: 240 } } }),
      ...BLOCKS.flatMap(blockDocx),
    ],
  }],
});
await writeFile(join(outDir, "gauqmeba-da-dabruneba.docx"), await D.Packer.toBuffer(doc));
console.log("built html + docx");
