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
import { smsText, SMS_EVENTS, orderTag } from "./src/lib/sms/events.mjs";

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

for (const event of SMS_EVENTS) {
  const text = smsText({ event, orderId: WIDEST_ID });
  const units = smsUnits(text);

  check(`„${event}" ტექსტს აბრუნებს`, typeof text === "string" && text.length > 0);
  check(
    `„${event}" ${units} სიმბოლოა, ჭერი ${SMS_LIMIT} (${SMS_LIMIT - units} მარაგი)`,
    units <= SMS_LIMIT
  );
  check(`„${event}" ტექსტი ვარგისია`, textProblem(text) === null);
  check(`„${event}" შეკვეთის ნომერს შეიცავს`, text.includes(orderTag(WIDEST_ID)));
  /* გრძელი ტირე პროექტის წესით აკრძალულია, SMS-ში კი ორმაგადაც: ის ყველა
     ტელეფონზე ერთნაირად არ იხატება. თავად სიმბოლო აქ კოდით წერია, რომ ეს
     ფაილიც იმავე წესს დაემორჩილოს, რომელსაც ამოწმებს. */
  check(`„${event}" გრძელ ტირეს არ შეიცავს`, !text.includes("\u2014"));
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
process.exit(failed === 0 ? 0 : 1);
