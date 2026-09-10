import { readFile } from "node:fs/promises";
import { join } from "node:path";

/* ==========================================================================
   ფერების კონტრასტის შემოწმება.

   `AGENTS.md` ითხოვს, რომ ტოკენების ყოველი წყვილი WCAG AA-ს (4.5:1) გადიოდეს
   და ახალი წყვილი გაშვებამდე იყოს გაზომილი. აქამდე ეს გაზომვა ხელით ხდებოდა
   და კომენტარებში რიცხვად ილექებოდა, ანუ პირველივე შესწორების შემდეგ
   კომენტარი მართალი რჩებოდა მხოლოდ შემთხვევით.

   სკრიპტი `globals.css`-ს კითხულობს და არა ასლს: სწორედ ეს არის აზრი.
   ტოკენის შეცვლა აქ ჩავარდნას ნიშნავს და არა ჩუმად გაფერმკრთალებულ ტექსტს,
   რომელსაც მხოლოდ მაშინ შეამჩნევდი, როცა მშობელი ტელეფონით მზეზე დგას და
   ფასს ვეღარ კითხულობს.

   ორი სახის მტკიცება აქვს.

   პირველი, AA ახალი წყვილებისთვის. მეორე, რეგრესია: ფონის ტოკენი გრილიდან
   მომწვანოზე გადავიდა და ერთადერთი, რაც უნდა შეცვლილიყო, ტემპერატურაა.
   ამიტომ ძველი ფონი (#f8fafc) აქ საზომად რჩება და ყოველი ნაცრისფერი ორივეზე
   იზომება: თუ ახალმა ფონმა თუნდაც ერთი ტონი გააუარესა, ეს ჩავარდნაა.

   რატომ ცალკე `.mjs` და არა ნაწილი `npm run build`-ისა: build ტიპებს
   ამოწმებს, ფერს კი ვერ ხედავს. მწვანე ტექსტი მწვანე ფონზე სრულიად
   სწორი TypeScript-ია.
   ========================================================================== */

const GLOBALS = join(process.cwd(), "src", "app", "globals.css");
const MANIFEST = join(process.cwd(), "src", "app", "manifest.ts");

/** ძველი, გრილი ფონი. საზომად რჩება, რომ რეგრესია გამოჩნდეს. */
const OLD_PAGE = "#f8fafc";

/** WCAG AA ჩვეულებრივი ზომის ტექსტისთვის */
const AA = 4.5;

/* --- გაზომვა ---
   WCAG 2.1-ის ფორმულა უცვლელად: არხი გამა-კორექციიდან წრფივში, შემდეგ
   ნათება, შემდეგ ორი ნათების შეფარდება 0.05-ის დამატებით. */

function channel(value) {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  const [hi, lo] = x > y ? [x, y] : [y, x];
  return (hi + 0.05) / (lo + 0.05);
}

/* --- ტოკენების წაკითხვა ---
   იმავე ხერხით, რითიც `og-theme.ts` კითხულობს: ერთი წყარო, ორი მკითხველი.
   არარსებული ტოკენი ხმამაღლა ვარდება, რადგან ჩუმი „თუ არა, მაშინ შავი"
   თავად შემოწმებას გააფუჭებდა. */
async function readTokens() {
  const css = await readFile(GLOBALS, "utf8");
  const tokens = new Map();

  for (const m of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)) {
    tokens.set(m[1], m[2]);
  }

  const page = css.match(/--page:\s*(#[0-9a-fA-F]{6})/);
  if (!page) throw new Error("globals.css-ში --page ვერ მოიძებნა");
  tokens.set("page", page[1]);

  return (name) => {
    if (name === "white") return "#ffffff";
    const value = tokens.get(name);
    if (!value) throw new Error(`ტოკენი „${name}" globals.css-ში ვერ მოიძებნა`);
    return value;
  };
}

/* --- შესამოწმებელი წყვილები ---
   მხოლოდ ის, რაც ინტერფეისში მართლა ერთმანეთზე დევს. სრული ჯვარედინი
   ნამრავლი აქ ცუდი იქნებოდა: ის ისეთ წყვილებსაც ჩააგდებდა, რომლებიც
   არსად ხვდება, და ჩავარდნა აზრს დაკარგავდა. */
function pairs(color) {
  const list = [];
  const add = (label, fg, bg) =>
    list.push({ label, ratio: contrast(color(fg), color(bg)) });

  /* დეკორატიული მწვანე, თეთრი ტექსტით. 600-ით იწყება, რადგან
     დიზაინ-სისტემის წესი ზუსტად ასე წერია: თეთრი ტექსტი 600-იდან.
     სწორედ ეს მტკიცება აიძულებს `leaf-600`-ს იმაზე მუქი იყოს, ვიდრე
     მწვანე „ბუნებრივად" გამოვიდოდა. */
  for (const step of [600, 700, 800, 900]) {
    add(`თეთრი ტექსტი leaf-${step}-ზე`, "white", `leaf-${step}`);
  }

  // მუქი მწვანე წარწერა ღია მწვანე ზედაპირზე: ასაკის ჩიპი, დაფის ფილა, ბეჯი
  add("leaf-700 leaf-50-ზე", "leaf-700", "leaf-50");
  add("leaf-700 leaf-100-ზე", "leaf-700", "leaf-100");
  add("leaf-800 leaf-100-ზე", "leaf-800", "leaf-100");
  add("leaf-800 leaf-200-ზე", "leaf-800", "leaf-200");

  // მწვანე წარწერა თეთრ ბარათზე და გვერდის ფონზე
  add("leaf-700 თეთრზე", "leaf-700", "white");
  add("leaf-700 გვერდის ფონზე", "leaf-700", "page");

  // ნაცრისფერი ტექსტი ღია მწვანე ზედაპირზე: ჩიპის „წელი", ბარათის მეტამონაცემი
  for (const surface of ["leaf-50", "leaf-100"]) {
    add(`gray-900 ${surface}-ზე`, "gray-900", surface);
    add(`gray-700 ${surface}-ზე`, "gray-700", surface);
    add(`gray-600 ${surface}-ზე`, "gray-600", surface);
  }

  // ტექსტი ახალ ფონზე
  for (const g of ["gray-900", "gray-700", "gray-600"]) {
    add(`${g} გვერდის ფონზე`, g, "page");
  }

  /* ფერადი ფილები: დაპირებების ზოლის ხატულები და ასაკის ჩიპები.
     ხატულა ტექნიკურად 3:1-ს საჭიროებს და არა 4.5-ს, მაგრამ აქ იმავე
     ზღვარზე იზომება: ეს ფილები ხვალ წარწერასაც დაიტევს, და მაშინ ვერავინ
     გაიხსენებს, რომ მათთვის სხვა ზღვარი იყო შერჩეული. */
  for (const [fg, bg] of [
    ["leaf-700", "leaf-100"],
    ["berry-700", "berry-100"],
    ["accent-800", "accent-100"],
  ]) {
    add(`${fg} ${bg}-ზე (ხატულის ფილა)`, fg, bg);
  }

  /* ასაკის ექვსი ჩიპი: მუქი წარწერა ღია ტონზე. ექვსივე ღერძი ერთ ადგილას
     ხვდება, ანუ ერთი ფერმკრთალი ტონიც კმარა, რომ რიგი წაუკითხავი გახდეს. */
  for (const tint of [
    "leaf-50",
    "accent-50",
    "berry-50",
    "primary-50",
    "secondary-50",
    "mint-50",
  ]) {
    add(`gray-900 ${tint}-ზე (ასაკის ჩიპი)`, "gray-900", tint);
    add(`gray-600 ${tint}-ზე (ასაკის ჩიპი)`, "gray-600", tint);
  }

  return list;
}

async function main() {
  const color = await readTokens();
  let failed = 0;

  console.log("--- AA (4.5:1) ---");
  for (const p of pairs(color)) {
    const ok = p.ratio >= AA;
    if (!ok) failed += 1;
    console.log(
      `${ok ? "OK  " : "FAIL"}  ${p.ratio.toFixed(2).padStart(5)}  ${p.label}`
    );
  }

  /* --- რეგრესია: ფონმა ტემპერატურა შეცვალა და არა კონტრასტი ---
     დაშვებულია 0.02-ის ცდომილება, რადგან ორი სხვადასხვა ფერის ნათება
     ზუსტად ვერ დაემთხვევა. ამაზე მეტი ნიშნავს, რომ ფონი მართლა გამუქდა. */
  console.log("\n--- რეგრესია ძველ ფონთან (#f8fafc) ---");
  const page = color("page");
  for (const g of ["gray-400", "gray-500", "gray-600", "gray-700", "gray-900"]) {
    const before = contrast(color(g), OLD_PAGE);
    const after = contrast(color(g), page);
    const ok = after >= before - 0.02;
    if (!ok) failed += 1;
    console.log(
      `${ok ? "OK  " : "FAIL"}  ${g}: ${before.toFixed(2)} -> ${after.toFixed(2)}`
    );
  }

  /* ბარათის გამოკვეთა: გვერდსა და თეთრს შორის ის ერთი საფეხური უნდა დარჩეს,
     რომელზეც დიზაინ-სისტემა ჰაეროვნებას აშენებს. თანაბრობა ნიშნავს, რომ
     თეთრი ბარათი თეთრ გვერდზე ქრება. */
  const separation = contrast(page, "#ffffff");
  const sepOk = separation >= 1.03 && separation <= 1.09;
  if (!sepOk) failed += 1;
  console.log(
    `\n${sepOk ? "OK  " : "FAIL"}  ბარათის გამოკვეთა ფონზე: ${separation.toFixed(3)} (სამიზნე 1.03-1.09)`
  );

  /* ღერძი თანმიმდევრულად უნდა მუქდებოდეს. არეული საფეხური ნიშნავს, რომ
     წესი „ღია 50-400, მუქი 600-900" ამ ოჯახზე აღარ მუშაობს. */
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
  let monotonic = true;
  for (let i = 1; i < steps.length; i += 1) {
    const prev = luminance(color(`leaf-${steps[i - 1]}`));
    if (luminance(color(`leaf-${steps[i]}`)) >= prev) monotonic = false;
  }
  if (!monotonic) failed += 1;
  console.log(`${monotonic ? "OK  " : "FAIL"}  leaf თანმიმდევრულად მუქდება`);

  /* --- PWA-ს გაშვების ეკრანი ---
     `manifest.ts` ფერს ვერ იღებს `globals.css`-იდან, რადგან ის CSS არაა,
     ანუ მნიშვნელობა იქ ხელით წერია. სწორედ ასეთი ასლი შორდება ჩუმად
     ორიგინალს: ფონს შეცვლი და აპლიკაცია კიდევ ერთი წელი ძველი ფერით
     გაიხსნება, თანაც მხოლოდ გაშვების ერთ წამში, ანუ ვერავინ შეამჩნევს.
     აქ ეს ორი მნიშვნელობა ერთმანეთს ედრება. */
  const manifest = await readFile(MANIFEST, "utf8");
  const declared = manifest.match(/background_color:\s*"(#[0-9a-fA-F]{6})"/);
  const matches = declared !== null && declared[1].toLowerCase() === page.toLowerCase();
  if (!matches) failed += 1;
  console.log(
    `${matches ? "OK  " : "FAIL"}  manifest.ts-ის background_color უდრის --page-ს` +
      ` (${declared ? declared[1] : "ვერ მოიძებნა"} / ${page})`
  );

  if (failed > 0) {
    console.error(`\n${failed} შემოწმება ჩავარდა.`);
    process.exit(1);
  }
  console.log("\nყველა წყვილი AA-ს გადის.");
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
