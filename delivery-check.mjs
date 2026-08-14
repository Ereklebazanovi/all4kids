/**
 * მიტანის ფასის წესის შემოწმება.
 *
 *   node delivery-check.mjs
 *
 * ეს წესი ერთადერთია, რომელსაც კალათაც, checkout-იც და სერვერიც იზიარებენ
 * (`src/lib/delivery.ts`), ანუ მისი შეცდომა ერთდროულად ეკრანზეც ჩანს და
 * შეკვეთაშიც ჯდება. ერთხელ უკვე დაიმალა: უფასო მიტანის ზღვარი ზონის
 * შემოწმებაზე მაღლა იდგა და ვენდორი, რომელსაც რეგიონებში არ დაჰქონდა,
 * დიდ შეკვეთაზე „უფასო მიტანას" აბრუნებდა გორში. კალათა ჩუმად იყო,
 * შეკვეთა იქმნებოდა და ამანათი ვერსად მიდიოდა.
 *
 * ბაზას არ ეხება: წესი წმინდა ფუნქციაა და შემოწმებაც ასეთივეა. ციფრები
 * ცოცხალი ვენდორებიდანაა აღებული, რომ სცენარები ნამდვილი იყოს.
 *
 * TypeScript პირდაპირ იმიტომ იტვირთება, რომ წესი ერთ ფაილში უნდა იდგეს:
 * მისი ასლი `.mjs`-ში იმავე ჯიშის ორმაგი ჩაწერა იქნებოდა, რომელმაც ეს
 * ბაგი დაბადა. სჭირდება Node 22.6-ზე ახალი (ტიპების ჩამოშორება).
 */
import { vendorDeliveryFee } from "./src/lib/delivery.ts";

/** პლატფორმის ნაგულისხმევი ტარიფი, `settings/platform` */
const DEFAULT = 5;

let passed = 0;
let failed = 0;

function check(label, actual, expected) {
  const ok = actual === expected;
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${actual} (მოსალოდნელი ${expected})`);
}

/* ცოცხალი კატალოგის სამი მაღაზია, სამი განსხვავებული პირობით */
const chiachua = {
  delivery: { tbilisi: 5, regions: null, freeOver: 150 },
  deliveryFee: null,
};
const mzechabuki = {
  delivery: { tbilisi: 8, regions: null, freeOver: null },
  deliveryFee: null,
};
const nanuka = {
  delivery: { tbilisi: 5, regions: 12, freeOver: 100 },
  deliveryFee: null,
};
/** ძველი ჩანაწერი, სანამ ზონები დაემატებოდა */
const oldFlat = { delivery: undefined, deliveryFee: 7 };
/** თბილისზე `null` ნაგულისხმევს ნიშნავს და არა უარს */
const tbilisiDefault = {
  delivery: { tbilisi: null, regions: 10, freeOver: null },
  deliveryFee: null,
};
/** უფასო ზღვარი აქვს, რეგიონებში კი საერთოდ არ დადის */
const freeButNoRegions = {
  delivery: { tbilisi: null, regions: null, freeOver: 200 },
  deliveryFee: null,
};
/**
 * პირობები საერთოდ არ შეუვსია.
 *
 * აქამდე ასეთ მაღაზიას სისტემა პლატფორმის ნაგულისხმევ ტარიფს უწერდა
 * ორივე ზონაზე, ანუ მას ვინც მიტანაზე სიტყვაც არ თქვა, ავტომატურად
 * ჰპირდებოდა ზუგდიდში მიტანას. ახლა არსად ზიდავს, სანამ თავად არ იტყვის.
 */
const unfilled = { delivery: undefined, deliveryFee: null };

console.log("--- უარი ზონაზე ---");
check(
  "ჭიაჭუა, გორი, 310 ლარი (სწორედ ეს იყო ბაგი)",
  vendorDeliveryFee(chiachua, "regions", 310, DEFAULT),
  null
);
check(
  "უფასო ზღვარი რეგიონს ვერ ხსნის",
  vendorDeliveryFee(freeButNoRegions, "regions", 300, DEFAULT),
  null
);
check("მზეჭაბუკი, გორი", vendorDeliveryFee(mzechabuki, "regions", 120, DEFAULT), null);
check(
  "შეუვსებელი პირობები, თბილისი (ნაგულისხმევს აღარ ვიგონებთ)",
  vendorDeliveryFee(unfilled, "tbilisi", 100, DEFAULT),
  null
);
check(
  "შეუვსებელი პირობები, გორი",
  vendorDeliveryFee(unfilled, "regions", 100, DEFAULT),
  null
);

console.log("\n--- უფასო მიტანა იქ, სადაც ზიდავს ---");
check("ჭიაჭუა, თბილისი, 310 ლარი", vendorDeliveryFee(chiachua, "tbilisi", 310, DEFAULT), 0);
check("ნანუკა, გორი, 150 ლარი", vendorDeliveryFee(nanuka, "regions", 150, DEFAULT), 0);
check(
  "უფასო ზღვარი თბილისში, სადაც ტარიფი ნაგულისხმევია",
  vendorDeliveryFee(freeButNoRegions, "tbilisi", 300, DEFAULT),
  0
);

console.log("\n--- ჩვეულებრივი ტარიფი ---");
check("ჭიაჭუა, თბილისი, 100 ლარი", vendorDeliveryFee(chiachua, "tbilisi", 100, DEFAULT), 5);
check("მზეჭაბუკი, თბილისი", vendorDeliveryFee(mzechabuki, "tbilisi", 120, DEFAULT), 8);
check("ნანუკა, გორი, 55 ლარი", vendorDeliveryFee(nanuka, "regions", 55, DEFAULT), 12);
check("ძველი ერთზონიანი, გორი", vendorDeliveryFee(oldFlat, "regions", 0, DEFAULT), 7);
check("თბილისზე null, ნაგულისხმევი", vendorDeliveryFee(tbilisiDefault, "tbilisi", 20, DEFAULT), 5);

console.log(`\n${passed} გავიდა, ${failed} ჩავარდა`);
process.exit(failed > 0 ? 1 : 0);
