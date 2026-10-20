/**
 * დროებითი შემმოწმებელი: SMS არხი, smsoffice.ge v2.
 *
 * ოთხი ნაწილი და პირველი სამი ქსელის, ბაზისა და ბილდის გარეშე მუშაობს.
 *
 * 1. ნომრის ნორმალიზატორი: ხუთივე ფორმა ერთ ფორმაზე დაიყვანება თუ არა და,
 *    რაც უფრო მნიშვნელოვანია, ქალაქის ნომერი უარყოფილია თუ არა. ეს შეცდომა
 *    ჩუმია: პროვაიდერი 200-ს აბრუნებს, ჩვენ ვთვლით, რომ გაიგზავნა, SMS კი
 *    არსად მიდის.
 *
 * 2. სამივე შაბლონის სიგრძე UTF-16 ერთეულებით. ერთი ზედმეტი სიტყვა ორმაგი
 *    ფასია და ამას ვერც ბილდი ხედავს და ვერც თვალი.
 *
 * 3. გადაწყვეტილება: რეჟიმები, სატესტო სია, გასაღები, სათაური. აქ ყველაზე
 *    საშიში შეცდომა ისაა, რომელიც არაფერს ამტვრევს: ერთი ბეჭდვითი შეცდომა
 *    `SMS_MODE`-ში და რეპეტიცია ჩუმად ნამდვილ გაგზავნად იქცევა.
 *
 * 4. სურვილისამებრ, ერთი ნამდვილი SMS ერთ კონკრეტულ ნომერზე. ის თავისით
 *    არასდროს ეშვება: საჭიროა `live` არგუმენტი, ნომერი და ნამდვილი გასაღები.
 *
 *   node sms-check.mjs                                          # ლოგიკა
 *   node --env-file=.env.local sms-check.mjs live 555123456     # ნამდვილი SMS
 *
 * ბოლო ფორმა ნამდვილ ფულს ხარჯავს და ნამდვილ ტელეფონზე მიდის.
 */

import {
  DEFAULT_DAILY_CAP,
  explainCode,
  plan,
  readConfig,
  senderProblem,
  SMS_LIMIT,
  smsUnits,
  textProblem,
  toWire,
} from "./src/lib/sms/wire.mjs";
import { readFileSync } from "node:fs";
import {
  LINK_CODE_LENGTH,
  orderTag,
  SERVICE_LIMIT,
  SHOP_LIMIT,
  shortName,
  SMS_EVENTS,
  smsText,
} from "./src/lib/sms/events.mjs";

let passed = 0;
let failed = 0;

function check(label, condition) {
  if (condition) {
    passed += 1;
  } else {
    failed += 1;
    console.error(`  ჩავარდა: ${label}`);
  }
}

/** ნორმალიზატორის პასუხი ერთ შესადარებელ სტრიქონად */
function wire(value) {
  const result = toWire(value);
  return "phone" in result ? result.phone : result.code;
}

/* ==========================================================================
   1. ნომერი
   ========================================================================== */

console.log("--- ნომრის ფორმა ---");

const NUMBERS = [
  // [რა შემოვიდა, რა უნდა გამოვიდეს]
  ["555123456", "995555123456"],
  ["555 12 34 56", "995555123456"],
  ["+995 555 12 34 56", "995555123456"],
  ["995555123456", "995555123456"],
  ["00995555123456", "995555123456"],
  ["(+995) 555-12-34-56", "995555123456"],
  /* ქალაქის ნომერი სამივე ფორმით. ეს ის შემთხვევაა, რომლისთვისაც პრეფიქსის
     შემოწმება არსებობს: სიგრძით ის მობილურისგან არ განსხვავდება. */
  ["322123456", "not-mobile"],
  ["0322 12 34 56", "not-mobile"],
  ["995322123456", "not-mobile"],
  ["+995 32 2 12 34 56", "not-mobile"],
  // ბათუმის კოდი 422, ქუთაისის 431: არც ერთი არ იწყება 5-ით
  ["995422123456", "not-mobile"],
  ["995431123456", "not-mobile"],
  // ცხადად არასწორი
  ["", "empty"],
  ["abc", "empty"],
  ["55512345", "format"],
  ["5551234567", "format"],
  // ქვეყანა დასახელებულია, ანუ ეს ჩვენი შეცდომა არ არის
  ["+1 202 555 0147", "foreign"],
  ["00380501234567", "foreign"],
  // ქვეყანა დაუსახელებელია, ანუ ცდომილი ქართული ნომერია და არა უცხო
  ["380501234567", "format"],
];

for (const [input, expected] of NUMBERS) {
  const actual = wire(input);
  check(
    `„${input}" → ${expected}${actual === expected ? "" : `, მოვიდა ${actual}`}`,
    actual === expected
  );
}

/* ცხრაციფრიანი ველის ფორმა და მავთულის ფორმა ერთსა და იმავე ნომერს უნდა
   ნიშნავდეს: ბაზაში ციფრები ინახება (`phoneDigits`), SMS კი მავთულის ფორმას
   ითხოვს, ანუ სწორედ ეს გადასვლა ხდება ყოველ შეკვეთაზე. */
check(
  "ბაზაში შენახული ცხრა ციფრი მავთულის ფორმად გადადის",
  wire("555000000") === "995555000000"
);

/* ==========================================================================
   2. შაბლონები
   ========================================================================== */

console.log("--- შაბლონების სიგრძე ---");

/* შეკვეთის ნომერი Firestore-ის ავტომატური id-ის პირველი რვა სიმბოლოა, ანუ
   სიგრძე ფიქსირებულია. ზომა მაინც ყველაზე „განიერ" ასოებზე მოწმდება, რომ
   ჭერთან მანძილი ნამდვილი იყოს და არა იღბლიანი. */
const WIDEST_ID = "WWWWWWWWmmmmmmmmmmmm";

/* ყველაზე ცუდი შემთხვევა მაღაზიის სახელზე: ჭერის ზუსტად ტოლი და მთლიანად
   „განიერი" ასოებით. სიტყვის ნაპრალი განზრახ არ არის, რომ ჭრამ ვერსად
   შეამოკლოს და სიგრძე მაქსიმალური დარჩეს. */
const WIDEST_SHOP = "მ".repeat(SHOP_LIMIT);

/* ყველაზე გრძელი ქართული მობილური მავთულის ფორმაში ცხრაციფრიანია, ველში
   კი ის ასე ინახება. ტექსტში სწორედ ეს ფორმა დგას. */
const WIDEST_PHONE = "599887766";

for (const event of SMS_EVENTS) {
  const text = smsText({
    event,
    orderId: WIDEST_ID,
    shop: WIDEST_SHOP,
    contact: WIDEST_PHONE,
    service: WIDEST_SHOP,
  });
  const units = smsUnits(text);

  check(`„${event}" ტექსტს აბრუნებს`, typeof text === "string" && text.length > 0);
  check(
    `„${event}" ${units} სიმბოლოა, ჭერი ${SMS_LIMIT} (${SMS_LIMIT - units} მარაგი)`,
    units <= SMS_LIMIT
  );
  check(`„${event}" ტექსტი ვარგისია`, textProblem(text) === null);
  /* ჯავშანს შეკვეთა არ აქვს: მისი საიდენტიფიკაციო ნიშანი მშობლის ნომერია.
     სწორედ ეს არის მიზეზი, რის გამოც ეს ცალკე შემოწმებაა და არა საერთო. */
  check(
    `„${event}" მიმღებს ამოსაცნობს აძლევს`,
    event === "booking_created"
      ? text.includes(WIDEST_PHONE)
      : text.includes(orderTag(WIDEST_ID))
  );
  /* გრძელი ტირე პროექტის წესით აკრძალულია, SMS-ში კი ორმაგადაც: ის ყველა
     ტელეფონზე ერთნაირად არ იხატება. თავად სიმბოლო აქ კოდით წერია, რომ ეს
     ფაილიც იმავე წესს დაემორჩილოს, რომელსაც ამოწმებს. */
  check(`„${event}" გრძელ ტირეს არ შეიცავს`, !text.includes("\u2014"));
  /* ბმულს არაფერი უნდა ეწებებოდეს. ტელეფონი ტირესა და ბრუნვის დაბოლოებას
     ბმულის ნაწილად თვლის: „all4kids.ge-ზე" ცოცხალ ტესტზე „all4kids.ge-"-ად
     გაიხსნა და ვენდორი არარსებულ საიტზე მოხვდა. ამიტომ ყოველი ბმული ან
     ტექსტის ბოლოა, ან მას ჰარი მოსდევს, და გზაში მხოლოდ ლათინური ასო,
     ციფრი და დახრილი ხაზი დგას. */
  const urls = text.match(/all4kids\.ge\S*/g) ?? [];
  check(
    `„${event}" ბმული სუფთაა (${urls.join(", ") || "ბმული არ არის"})`,
    urls.length > 0 && urls.every((url) => /^all4kids\.ge(\/[A-Za-z0-9/]+)?$/.test(url))
  );
  console.log(`  ${String(units).padStart(2)} სიმბოლო: ${text}`);
}

/* დანარჩენ ყველა მოვლენაზე SMS არ იგზავნება და ეს ნაგულისხმევია. ტიპების
   სია იზრდება, ყოველი ახალი მათგანი კი ფასიან არხს არ უნდა ხსნიდეს. */
console.log("--- დანარჩენზე SMS არ იგზავნება ---");

const SILENT = [
  undefined,
  null,
  {},
  { event: "order.paid", orderId: "abcdefgh" },
  { event: "review.received", orderId: "abcdefgh" },
  { event: "community.posted", orderId: "abcdefgh" },
  // ნომრის გარეშე ტექსტი აზრს კარგავს
  { event: "order_created", orderId: "" },
  { event: "order_created" },
];

for (const sms of SILENT) {
  check(`${JSON.stringify(sms) ?? "undefined"} → null`, smsText(sms) === null);
}

/* ==========================================================================
   2a. შეკვეთის პირადი ბმული

   ბმული იმ SMS-ში ჯდება, რომელიც ისედაც მიდის, ანუ ის ფასს არ უნდა
   ცვლიდეს. ზომა ყველაზე ცუდ შემთხვევაზე: ჭერის ზომის მაღაზიის სახელი და
   ყველაზე განიერი ასოები.
   ========================================================================== */

console.log("--- შეკვეთის ბმული ---");
{
  /* სიგრძე ორ ფაილშია და ერთი უნდა იყოს. `order-link.ts` TypeScript-ია,
     ამიტომ რიცხვი მისი ტექსტიდან იკითხება, იმავე ხერხით, რითაც
     `bog-check.mjs` კითხულობს `ORDER_TTL_MS`-ს. */
  const source = readFileSync(new URL("./src/lib/order-link.ts", import.meta.url), "utf8");
  const match = source.match(/export const ORDER_LINK_LENGTH\s*=\s*(\d+);/);
  check(
    `კოდის სიგრძე ორივე ფაილში ერთია (${match?.[1] ?? "ვერ მოიძებნა"} და ${LINK_CODE_LENGTH})`,
    Number(match?.[1]) === LINK_CODE_LENGTH
  );

  const CODE = "W".repeat(LINK_CODE_LENGTH);
  const cases = [
    smsText({ event: "order_created", orderId: WIDEST_ID, link: CODE }),
    smsText({ event: "order_shipped", orderId: WIDEST_ID, shop: WIDEST_SHOP, link: CODE }),
    smsText({ event: "order_shipped", orderId: WIDEST_ID, link: CODE }),
    /* უარს ბმული აუცილებლად სჭირდება: მიზეზი მხოლოდ შეკვეთის გვერდზე
       ეტევა, და ფოსტის გარეშე მყიდველი მას სხვაგან ვერ ნახავს. */
    smsText({ event: "request_rejected", orderId: WIDEST_ID, shop: WIDEST_SHOP, link: CODE }),
    smsText({ event: "request_rejected", orderId: WIDEST_ID, link: CODE }),
  ];
  for (const text of cases) {
    const units = smsUnits(text);
    check(`ბმულით ${units} სიმბოლოა, ჭერი ${SMS_LIMIT} (${SMS_LIMIT - units} მარაგი)`, units <= SMS_LIMIT);
    check("ბმული ტექსტშია", text.includes(`all4kids.ge/o/${CODE}`));
    check("შეკვეთის ნომერიც რჩება", text.includes(orderTag(WIDEST_ID)));
    check("ტექსტი ვარგისია", textProblem(text) === null);
    console.log(`  ${String(units).padStart(2)} სიმბოლო: ${text}`);
  }

  /* უცნაური კოდი ბმულად არ იქცევა: გრძელი ტექსტს ორ SMS-ად გაყოფდა,
     ცარიელი კი გატეხილ ბმულს მისცემდა. ძველი ფორმა რჩება. */
  for (const bad of [undefined, null, "", "short", "W".repeat(LINK_CODE_LENGTH + 4), "abc/../x"]) {
    const text = smsText({ event: "order_created", orderId: "abcdefgh", link: bad });
    check(
      `${JSON.stringify(bad) ?? "undefined"} კოდზე ბმული არ ჩნდება`,
      typeof text === "string" && !text.includes("/o/") && text.includes("all4kids.ge")
    );
  }
  check(
    "გაუქმების SMS ბმულს არ იღებს",
    !smsText({ event: "order_cancelled", orderId: "abcdefgh", shop: "Baby Shop", link: CODE }).includes("/o/")
  );
}

/* ==========================================================================
   2b. მაღაზიის სახელი გაგზავნის ტექსტში

   ერთი შეკვეთა რამდენიმე მაღაზიაზე იყოფა და თითოეული ამანათი ცალკე
   იგზავნება. სახელის გარეშე მყიდველი სამ სიტყვასიტყვით ერთნაირ SMS-ს
   იღებდა ერთი და იმავე ნომრით: სამმაგი ფასი და გატეხილი სისტემის
   შთაბეჭდილება.
   ========================================================================== */

console.log("--- მაღაზიის სახელი ---");

const SHOPS = [
  // [სრული სახელი, რა უნდა დარჩეს]
  ["Baby Shop", "Baby Shop"],
  ["პატარა სამყარო", "პატარა სამყარო"],
  // ჭრა სიტყვის ნაპრალზე და არა შუაგულში
  ["ნანუკას სათამაშოები", "ნანუკას"],
  ["ბავშვთა სამოსი და აქსესუარები", "ბავშვთა სამოსი"],
  // ერთსიტყვიანი გრძელი სახელი ნაპრალს ვერ პოულობს, მაშინ უბრალოდ ჭრა
  ["სუპერსათამაშოებისსამყარო", "სუპერსათამაშოები"],
  // ჰარები ნორმალიზდება, თორემ ჭრა ცარიელ სიტყვაზე მოხვდებოდა
  ["  ორი   ჰარა  ", "ორი ჰარა"],
  ["", ""],
];

for (const [full, expected] of SHOPS) {
  const actual = shortName(full, SHOP_LIMIT);
  check(
    `„${full}" → „${expected}"${actual === expected ? "" : `, მოვიდა „${actual}"`}`,
    actual === expected
  );
  check(`„${expected}" ჭერში ჯდება`, actual.length <= SHOP_LIMIT);
}

/* ორი მაღაზია, ერთი შეკვეთა: ტექსტები არ უნდა ემთხვეოდეს, თორემ მთელ ამ
   ცვლილებას აზრი არ ჰქონდა. */
const shipA = smsText({ event: "order_shipped", orderId: "rQ6O7Crp", shop: "Baby Shop" });
const shipB = smsText({ event: "order_shipped", orderId: "rQ6O7Crp", shop: "პატარა სამყარო" });
check(`ორი მაღაზია ორ სხვადასხვა ტექსტს იძლევა`, shipA !== shipB);
check(`ორივე შეკვეთის ნომერს ინარჩუნებს`, shipA.includes("rQ6O7Crp") && shipB.includes("rQ6O7Crp"));
console.log(`  ${String(shipA.length).padStart(2)} სიმბოლო: ${shipA}`);
console.log(`  ${String(shipB.length).padStart(2)} სიმბოლო: ${shipB}`);

/* სახელის გარეშე ძველი ფორმა რჩება: წაშლილი ვენდორის დოკუმენტი
   შეტყობინებას არ უნდა კარგავდეს. */
for (const missing of [undefined, "", "   "]) {
  const text = smsText({ event: "order_shipped", orderId: "rQ6O7Crp", shop: missing });
  check(
    `სახელის გარეშე ძველ ფორმაზე ბრუნდება (${JSON.stringify(missing)})`,
    text === "შეკვეთა #rQ6O7Crp გამოგზავნილია და გზაშია. all4kids.ge"
  );
}

/* ბრუნვის დაბოლოება განზრახ არ არის: „-მა" ხმოვანზე დაბოლოებულ ქართულ
   სახელს ამტვრევს და ლათინურზე საერთოდ უცხოა. */
check(`ბრუნვის დაბოლოებას არ იყენებს`, !shipB.includes("-მა "));

/* იგივე წესი გაუქმებაზე და იქ უფრო ხშირიც: მთელი შეკვეთის გაუქმებისას
   ადმინი თითოეულ მაღაზიას ცალ-ცალკე ხურავს. */
const cancelA = smsText({ event: "order_cancelled", orderId: "rQ6O7Crp", shop: "Baby Shop" });
const cancelB = smsText({ event: "order_cancelled", orderId: "rQ6O7Crp", shop: "პატარა სამყარო" });
check(`გაუქმებაზეც ორი მაღაზია ორ ტექსტს იძლევა`, cancelA !== cancelB);
check(
  `გაუქმება გაგზავნას არ ჰგავს`,
  cancelA !== smsText({ event: "order_shipped", orderId: "rQ6O7Crp", shop: "Baby Shop" })
);
for (const missing of [undefined, ""]) {
  const text = smsText({ event: "order_cancelled", orderId: "rQ6O7Crp", shop: missing });
  check(
    `გაუქმება სახელის გარეშე სრულ ფორმას ინარჩუნებს (${JSON.stringify(missing)})`,
    text === "შეკვეთა #rQ6O7Crp გაუქმდა, თანხა ბრუნდება. all4kids.ge"
  );
}
/* ციფრი ტექსტში განზრახ არ არის: იგივე წესი, რაც `vendor_new_order`-ზე,
   სადაც ვენდორის წილიც მხოლოდ უფასო არხებშია. */
check(`გაუქმებაში თანხის ციფრი არ წერია`, !/\d+ ლარ/.test(cancelA));

/* დაბრუნება ტექნიკურად გაუქმებით იხურება, მყიდველს კი „გაუქმდა" არ უნდა
   ეწეროს: ცოცხალ ტესტზე (20.10.2026) ნივთი დააბრუნა და SMS-ში „გაუქმდა"
   წაიკითხა. */
const returned = smsText({ event: "return_refunded", orderId: "rQ6O7Crp", shop: "Baby Shop" });
check(`დაბრუნების SMS „გაუქმდა"-ს არ წერს`, !returned.includes("გაუქმდა"));
check(`დაბრუნების SMS ამბობს, რომ ნივთი დაბრუნდა`, returned.includes("დაბრუნდა"));
check(`დაბრუნებაში თანხის ციფრი არ წერია`, !/\d+ ლარ/.test(returned));
const rejected = smsText({ event: "request_rejected", orderId: "rQ6O7Crp", shop: "Baby Shop", link: "AbCd1234" });
check(`უარის SMS ბმულს ატარებს`, rejected.endsWith("all4kids.ge/o/AbCd1234"));
check(`უარის SMS თანხის დაბრუნებას არ ჰპირდება`, !rejected.includes("თანხა"));

/* ==========================================================================
   2c. ჯავშანი

   ერთადერთი SMS, რომელსაც გადახდა წინ არ უძღვის, ანუ ერთადერთი, რომლის
   გამოძახებაც უფასოა. ჭერი `bookings.ts`-შია და აქედან არ ჩანს, ტექსტი კი
   აქ იზომება.
   ========================================================================== */

console.log("--- ჯავშანი ---");

const booking = (extra) =>
  smsText({ event: "booking_created", contact: "555123456", ...extra });

const withService = booking({ service: "საბავშვო ფოტოსესია" });
const noService = booking({});

/* მშობლის ნომერი ტექსტში დგას და არა ჯავშნის კოდი: შემსრულებლის შემდეგი
   ქმედება დარეკვაა და ის პირდაპირ SMS-იდან უნდა შეეძლოს. */
check(`ნომერი ტექსტშია`, withService.includes("555123456"));
check(`სერვისის სახელი ტექსტშია`, withService.includes("საბავშვო"));
check(`სერვისის გარეშეც მუშაობს`, noService.includes("555123456"));
check(`ორივე ფორმა ჭერშია`, smsUnits(withService) <= SMS_LIMIT && smsUnits(noService) <= SMS_LIMIT);
console.log(`  ${String(withService.length).padStart(2)} სიმბოლო: ${withService}`);
console.log(`  ${String(noService.length).padStart(2)} სიმბოლო: ${noService}`);

/* გრძელი სერვისის სახელი იჭრება ისევე, როგორც მაღაზიისა */
const longService = booking({ service: "დაბადების დღის სრული ორგანიზება ბავშვებისთვის" });
check(`გრძელი სერვისის სახელი ჭერშია (${smsUnits(longService)})`, smsUnits(longService) <= SMS_LIMIT);
check(
  `სერვისი ${SERVICE_LIMIT} სიმბოლოზე იჭრება`,
  shortName("დაბადების დღის სრული ორგანიზება", SERVICE_LIMIT).length <= SERVICE_LIMIT
);

/* ნომრის გარეშე ტექსტი აზრს კარგავს: შემსრულებელს დასარეკი აღარაფერი
   რჩება, ანუ ფასიანი შეტყობინება არაფერს ეუბნება. */
for (const missing of [undefined, "", "   "]) {
  check(
    `ნომრის გარეშე null (${JSON.stringify(missing)})`,
    booking({ contact: missing }) === null
  );
}

/* ჯავშანს შეკვეთის ნომერი არ სჭირდება და მისი არქონა მას არ უნდა ხშობდეს:
   სწორედ ეს იყო ის ხაფანგი, რომლის გამოც `orderTag`-ის შემოწმება ამ
   მოვლენის შემდეგ გადავიდა. */
check(`შეკვეთის ნომრის გარეშეც გადის`, booking({ orderId: undefined }) !== null);

/* ==========================================================================
   3. გადაწყვეტილება
   ========================================================================== */

console.log("--- რეჟიმები ---");

const TEXT = smsText({ event: "order_created", orderId: "abcdefgh" });
const MINE = "555123456";
const OTHER = "599987654";

/** მოკლედ: რა გადაწყვეტილება მიიღება ამ გარემოთი */
function action(env, to = MINE) {
  return plan(readConfig(env), { to, text: TEXT }).action;
}

const KEY = { SMS_OFFICE_API_KEY: "test-key" };

// არყოფნა დახურულია: ეს ამ არხის მთავარი ნაგულისხმევია
check("ცარიელი გარემო → off", action({}) === "off");
check("SMS_MODE=off → off", action({ ...KEY, SMS_MODE: "off" }) === "off");
check("უცნობი რეჟიმი → off", action({ ...KEY, SMS_MODE: "true" }) === "off");
check("ბეჭდვითი შეცდომა → off", action({ ...KEY, SMS_MODE: "liv" }) === "off");
check("ცარიელი სტრიქონი → off", action({ ...KEY, SMS_MODE: "" }) === "off");
/* დიდი ასოები კი გადის: „LIVE" აშკარა განზრახვაა და არა გაუგებრობა */
check("SMS_MODE=LIVE → send", action({ ...KEY, SMS_MODE: "LIVE" }) === "send");
check("SMS_MODE=live → send", action({ ...KEY, SMS_MODE: "live" }) === "send");

// dry: კოდი ბოლომდე მიდის, ქსელში არაფერი გადის
check("SMS_MODE=dry → dry", action({ SMS_MODE: "dry" }) === "dry");
check(
  "dry გასაღების გარეშეც მუშაობს",
  action({ SMS_MODE: "dry", SMS_SENDER: "test" }) === "dry"
);
check(
  "dry სატესტო სიას მაინც ემორჩილება",
  action({ SMS_MODE: "dry", SMS_ALLOWLIST: MINE }, OTHER) === "rehearsed"
);

// live გასაღების გარეშე არაფერს აგზავნის
check(
  "live გასაღების გარეშე → blocked",
  action({ SMS_MODE: "live" }) === "blocked"
);
check(
  "მოკლე სახელიც მუშაობს (SMS_API_KEY)",
  action({ SMS_MODE: "live", SMS_API_KEY: "test-key" }) === "send"
);

console.log("--- სატესტო სია ---");

const LIVE_LIST = { ...KEY, SMS_MODE: "live", SMS_ALLOWLIST: `${MINE}, 599111222` };

check("სიაში მყოფი ნომერი → send", action(LIVE_LIST, MINE) === "send");
check("სიაში მეორე ნომერიც → send", action(LIVE_LIST, "599111222") === "send");
/* ეს ერთი შემოწმება იცავს ნამდვილ მყიდველს სატესტო პერიოდში. `rehearsed`
   და არა `blocked`: სიის გარეთ დარჩენა ჩავარდნა არ არის. */
check("სიის გარეთ → rehearsed", action(LIVE_LIST, OTHER) === "rehearsed");
check(
  "სია სხვა ფორმითაც ემთხვევა",
  action({ ...KEY, SMS_MODE: "live", SMS_ALLOWLIST: "+995 555 12 34 56" }, MINE) ===
    "send"
);
check(
  "ცარიელი სია ყველას უშვებს",
  action({ ...KEY, SMS_MODE: "live", SMS_ALLOWLIST: "" }, OTHER) === "send"
);
check(
  "სიაში არასწორი ჩანაწერი ჩივილს იწვევს და არა სიჩუმეს",
  readConfig({ SMS_ALLOWLIST: "322123456" }).warnings.length === 1
);

console.log("--- სათაური და ტექსტი ---");

check("all4kids ვარგისია", senderProblem("all4kids") === null);
check("test ვარგისია", senderProblem("test") === null);
check("ჭერი 11 სიმბოლოა", senderProblem("all4kids.ge") === null);
check("12 სიმბოლო უარყოფილია", senderProblem("all4kids.geo") !== null);
check("ქართული სახელი უარყოფილია", senderProblem("ოლფორქიდს") !== null);
check("ცარიელი სახელი უარყოფილია", senderProblem("") !== null);
check(
  "არასწორი სათაური გაგზავნას აჩერებს",
  action({ ...KEY, SMS_MODE: "live", SMS_SENDER: "სახელი" }) === "blocked"
);

check("ემოჯი უარყოფილია", textProblem("შეკვეთა მიღებულია 👍") !== null);
check(
  "71 სიმბოლო უარყოფილია",
  textProblem("ა".repeat(SMS_LIMIT + 1)) !== null
);
check("70 სიმბოლო გადის", textProblem("ა".repeat(SMS_LIMIT)) === null);
check("ცარიელი ტექსტი უარყოფილია", textProblem("   ") !== null);
check(
  "ქალაქის ნომერი გაგზავნას აჩერებს",
  action({ ...KEY, SMS_MODE: "live" }, "322123456") === "blocked"
);

console.log("--- დღიური ჭერი ---");

check(
  `ნაგულისხმევი ჭერი ${DEFAULT_DAILY_CAP}`,
  readConfig({}).cap === DEFAULT_DAILY_CAP
);
check("SMS_DAILY_CAP=100 იკითხება", readConfig({ SMS_DAILY_CAP: "100" }).cap === 100);
check(
  "არაციფრი ნაგულისხმევზე ბრუნდება",
  readConfig({ SMS_DAILY_CAP: "ბევრი" }).cap === DEFAULT_DAILY_CAP
);
check(
  "უარყოფითი ნაგულისხმევზე ბრუნდება",
  readConfig({ SMS_DAILY_CAP: "-5" }).cap === DEFAULT_DAILY_CAP
);
// ნული სრულ დახურვას ნიშნავს და ნაგულისხმევზე არ ბრუნდება
check("SMS_DAILY_CAP=0 ნულია", readConfig({ SMS_DAILY_CAP: "0" }).cap === 0);

console.log("--- შეცდომების კოდები ---");

for (const code of [0, 20, 40, 75, 76, 77, 80, 110, 150, -100]) {
  const text = explainCode(code);
  check(`კოდი ${code} ახსნილია: ${text}`, !text.startsWith("უცნობი"));
}
check("უცნობი კოდიც ჩანს", explainCode(999).startsWith("უცნობი"));
check("კოდის არარსებობაც ჩანს", explainCode(undefined).startsWith("უცნობი"));

/* ==========================================================================
   4. ნამდვილი გაგზავნა. მხოლოდ ხელით.
   ========================================================================== */

if (process.argv[2] === "live") {
  const to = process.argv[3];
  console.log("--- ნამდვილი გაგზავნა ---");

  const cfg = readConfig(process.env);

  if (!to) {
    console.error("  ნომერი მიუთითეთ: node --env-file=.env.local sms-check.mjs live 555123456");
    failed += 1;
  } else if (!cfg.key) {
    console.error("  SMS_OFFICE_API_KEY არ არის .env.local-ში, გაგზავნა გამოტოვდა");
    failed += 1;
  } else {
    const text = smsText({ event: "order_created", orderId: "TEST1234" });
    const decision = plan({ ...cfg, mode: "live", allowlist: [] }, { to, text });

    if (decision.action !== "send") {
      console.error(`  გაგზავნა შეჩერდა: ${decision.reason}`);
      failed += 1;
    } else {
      console.log(`  იგზავნება „${cfg.sender}"-იდან ${decision.phone}-ზე: ${text}`);

      const response = await fetch("https://smsoffice.ge/api/v2/send/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          key: cfg.key,
          destination: decision.phone,
          sender: cfg.sender,
          content: text,
          urgent: "true",
        }),
      });

      const raw = await response.text();
      console.log(`  HTTP ${response.status}, პასუხი: ${raw.slice(0, 300)}`);

      let reply = {};
      try {
        reply = JSON.parse(raw);
      } catch {
        check("პასუხი JSON-ია", false);
      }

      /* სწორედ ეს ორი პირობა და არა `response.ok`: smsoffice.ge დაბლოკილ
         ანგარიშსაც 200-ით პასუხობს. */
      check(
        `Success და ErrorCode=0 (${explainCode(reply.ErrorCode)})`,
        reply.Success === true && reply.ErrorCode === 0
      );
    }
  }
} else {
  console.log(
    `\nნამდვილი გაგზავნა გამოტოვდა (საჭიროა არგუმენტი „live" და ნომერი)`
  );
}

console.log(`\nჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);

/* `process.exitCode` და არა `process.exit()`, და ეს პირველივე ცოცხალმა
   გაშვებამ გვასწავლა. Windows-ზე `fetch`-ის შემდეგ იძულებითი გასვლა libuv-ს
   ჩაშლის (`Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)`) და
   პროცესი 127-ით ბრუნდება მაშინაც, როცა 91 შემოწმებიდან ერთიც არ ჩავარდა.
   ანუ სკრიპტს არ შეეძლო „საქმე ჩავარდა"-სა და „ჩემი ხელსაწყო ჩავარდა"-ს
   გარჩევა, რაც ამ პროექტში ცალკე დაწერილი გაკვეთილია. ასე Node თავად
   ხურავს სოკეტს და კოდიც მართალია. */
process.exitCode = failed === 0 ? 0 : 1;
