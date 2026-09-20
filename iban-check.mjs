/* ქართული IBAN-ის შემოწმების შემოწმება.

   არსებობს იმიტომ, რომ ეს ველი ერთადერთია პროექტში, რომელიც **ფულის
   მიმართულებას** განსაზღვრავს: ერთი შეცვლილი ციფრი ნიშნავს, რომ
   გადარიცხვა სხვის ანგარიშზე მიდის და უკან არ ბრუნდება. ამიტომ კითხვა
   „ხომ არ ვაბრუნებთ უარს სწორ ანგარიშზე" პასუხგაცემული უნდა იყოს
   გაზომვით და არა ვარაუდით.

   ნომრები ყველა ხელოვნურია: სხეული აკრეფილია, საკონტროლო ციფრები კი
   თვითონ ალგორითმით გამოთვლილი, ანუ არცერთი არავის ეკუთვნის.

   გაშვება: node iban-check.mjs */
import { checkIban, formatIban } from "./src/lib/identifiers.ts";

let passed = 0;
let failed = 0;

function check(label, ok, detail = "") {
  if (ok) {
    console.log(`  ok   ${label}`);
    passed += 1;
  } else {
    console.log(`  FAIL ${label}`);
    if (detail) console.log(`       ${detail}`);
    failed += 1;
  }
}

/** სწორი საკონტროლო ციფრები მოცემული სხეულისთვის (ISO 13616) */
function withChecksum(body) {
  const mod97 = (value) => {
    const rearranged = value.slice(4) + value.slice(0, 4);
    let remainder = 0;
    for (const character of rearranged) {
      const code = character.charCodeAt(0);
      const part = code >= 65 && code <= 90 ? String(code - 55) : character;
      for (const digit of part) remainder = (remainder * 10 + Number(digit)) % 97;
    }
    return remainder;
  };
  for (let candidate = 2; candidate <= 98; candidate += 1) {
    const iban = `GE${String(candidate).padStart(2, "0")}${body}`;
    if (mod97(iban) === 1) return iban;
  }
  throw new Error(`საკონტროლო ციფრი ვერ მოიძებნა: ${body}`);
}

/* ქართული ბანკების კოდები. სიის აზრი **არ** არის მათი დაშვება: კოდი
   არსად არ არის ჩაწერილი და ნებისმიერი ორი ასო გადის. სია იმას ამოწმებს,
   რომ ცოცხალი ბანკებიდან არცერთი შემთხვევით არ ჩავარდეს. ხვალ ახალი
   ბანკი რომ გაიხსნას, კოდის შეცვლა არ დაგვჭირდება. */
const BANK_CODES = [
  "BG", // საქართველოს ბანკი
  "TB", // თიბისი
  "LB", // ლიბერთი
  "CD", // კრედო
  "PC", // პროკრედიტი
  "BS", // ბაზისბანკი
  "CB", // ქართუ
  "TR", // ტერა
  "HB", // ჰალიკი
  "IS", // ისბანკი
  "ZR", // ზირაათი
  "NB", // ეროვნული ბანკი
  "XX", // გამოგონილი: ახალი ბანკიც უნდა გავიდეს
];

console.log("--- ყველა ბანკის კოდი გადის ---");
for (const code of BANK_CODES) {
  const iban = withChecksum(`${code}0000000773413562`);
  const result = checkIban(iban);
  check(`${code}: ${iban}`, "value" in result, "error" in result ? result.error : "");
}

console.log("\n--- ჩაწერის ფორმები, რომლითაც ადამიანი აკოპირებს ---");
const valid = withChecksum("BG0000000773413562");
const spaced = formatIban(valid);
for (const [label, input] of [
  ["ჰარებით (ამონაწერიდან)", spaced],
  ["პატარა ასოებით", valid.toLowerCase()],
  ["წინ და უკან ჰარა", `  ${valid}  `],
  ["გაუწყვეტელი ჰარა (PDF-იდან)", valid.slice(0, 4) + " " + valid.slice(4)],
  ["ტაბულაცია შუაში", valid.slice(0, 8) + "\t" + valid.slice(8)],
]) {
  const result = checkIban(input);
  check(label, "value" in result && result.value === valid, "error" in result ? result.error : "");
}

console.log("\n--- რაც უნდა უარვყოთ ---");
const body = "BG0000000773413562";
const wrongChecksum = `GE62${body}`;
for (const [label, input, expect] of [
  ["ცარიელი", "", "შეიყვანეთ"],
  ["სხვა ქვეყანა", "DE89370400440532013000", "GE-ით"],
  ["მოკლე", valid.slice(0, 20), "22 სიმბოლო"],
  ["გრძელი", valid + "77", "22 სიმბოლო"],
  ["ბანკის კოდის ნაცვლად ციფრი", `GE4500${body.slice(2)}`, "ფორმატი"],
  ["არასწორი საკონტროლო ციფრები", wrongChecksum, "შეცდომაა"],
]) {
  const result = checkIban(input);
  check(`${label}: ${input.slice(0, 26) || "(ცარიელი)"}`, "error" in result && result.error.includes(expect),
    "value" in result ? "გაატარა!" : result.error);
}

console.log("\n--- ერთი ციფრის შეცდომა და ადგილგადანაცვლება ---");
/* სწორედ ეს ორი შეცდომაა ყველაზე ხშირი ხელით აკრეფისას და სწორედ მათ
   იჭერს mod-97. სიგრძის შემოწმება მათზე ბრმაა. */
let caughtDigit = 0;
for (let index = 6; index < 22; index += 1) {
  const digit = Number(valid[index]);
  const changed = valid.slice(0, index) + ((digit + 1) % 10) + valid.slice(index + 1);
  if ("error" in checkIban(changed)) caughtDigit += 1;
}
check(`ერთი შეცვლილი ციფრი: ${caughtDigit}/16 დაიჭირა`, caughtDigit === 16);

let caughtSwap = 0;
let swaps = 0;
for (let index = 6; index < 21; index += 1) {
  if (valid[index] === valid[index + 1]) continue;
  swaps += 1;
  const swapped =
    valid.slice(0, index) + valid[index + 1] + valid[index] + valid.slice(index + 2);
  if ("error" in checkIban(swapped)) caughtSwap += 1;
}
check(`ორი ადგილგადანაცვლებული ციფრი: ${caughtSwap}/${swaps} დაიჭირა`, caughtSwap === swaps);

console.log(`\nჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);
process.exitCode = failed > 0 ? 1 : 0;
