/* ==========================================================================
   გაჭედილი შეკვეთების წესის შემოწმება, ბაზისა და სერვერის გარეშე.

   გაშვება: node nudge-check.mjs

   რეალურ `src/lib/order-nudges.mjs`-ს ამოწმებს: შაბათ-კვირა სამუშაო დღედ
   არ ითვლება, ყოველი ეტაპი თავის ზღვარზე ირთვება და არა ადრე, გაუქმების
   მოთხოვნა „გააგზავნეთ" შეხსენებას არ იწვევს, მაღაზიის პასუხის შემდეგ
   დაბრუნება მის ეტაპად აღარ ითვლება, და ერთი ეტაპი მაღაზიას ერთხელ ახსენდება.
   ========================================================================== */
import {
  businessDaysSince,
  calendarDaysSince,
  nudgeStage,
  vendorShouldBeNudged,
} from "./src/lib/order-nudges.mjs";

let passed = 0, failed = 0;
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? "✓" : "✗"} ${label}${ok ? "" : `\n    მოველოდი ${JSON.stringify(expected)}, მივიღე ${JSON.stringify(actual)}`}`);
  ok ? passed++ : failed++;
}

/** თბილისის დრო ზუსტ წამად: თვე 1-დან */
const tb = (y, m, d, h = 12) => Date.UTC(y, m - 1, d, h - 4);
const DAY = 24 * 60 * 60 * 1000;

// 30.10.2026 პარასკევია, 31 შაბათი, 1.11 კვირა, 2 ორშაბათი
console.log("--- სამუშაო დღეები ---");
const friday = tb(2026, 10, 30, 18);
check("პარასკევიდან კვირამდე: 0", businessDaysSince(friday, tb(2026, 11, 1, 19)), 0);
check("პარასკევიდან ორშაბათ საღამომდე: 1", businessDaysSince(friday, tb(2026, 11, 2, 19)), 1);
check("პარასკევიდან სამშაბათ საღამომდე: 2", businessDaysSince(friday, tb(2026, 11, 3, 19)), 2);
check("ორშაბათიდან ოთხშაბათამდე: 2", businessDaysSince(tb(2026, 11, 2, 9), tb(2026, 11, 4, 10)), 2);
check("23 საათი ჯერ დღე არ არის", businessDaysSince(tb(2026, 11, 2, 9), tb(2026, 11, 3, 8)), 0);
check("კალენდარული დღე შაბათ-კვირასაც ითვლის", calendarDaysSince(friday, tb(2026, 11, 2, 19)), 3);
/* სარტყელი: თბილისის ორშაბათი 01:00 UTC-ით ჯერ კიდევ კვირაა */
check("ორშაბათის დილა თბილისით სამუშაო დღეა", businessDaysSince(tb(2026, 11, 1, 1), tb(2026, 11, 2, 1)), 1);

console.log("\n--- ეტაპები ---");
const paid = { paymentStatus: "paid", createdAt: friday };
check("ახალი, 1 სამუშაო დღე: ჯერ არა", nudgeStage({ ...paid, status: "new" }, tb(2026, 11, 2, 19)), null);
check("ახალი, 2 სამუშაო დღე: კი", nudgeStage({ ...paid, status: "new" }, tb(2026, 11, 3, 19)), { stage: "new", days: 2 });
check("დადასტურებული, 2 დღე: ჯერ არა", nudgeStage({ ...paid, status: "confirmed" }, tb(2026, 11, 3, 19)), null);
check("დადასტურებული, 3 დღე: კი", nudgeStage({ ...paid, status: "confirmed" }, tb(2026, 11, 4, 19)), { stage: "confirmed", days: 3 });
const shippedAt = tb(2026, 11, 2, 10);
check("გაგზავნილი, 6 დღე: ჯერ არა", nudgeStage({ ...paid, status: "shipped", shippedAt }, shippedAt + 6 * DAY), null);
check("გაგზავნილი, 7 დღე: კი", nudgeStage({ ...paid, status: "shipped", shippedAt }, shippedAt + 7 * DAY), { stage: "shipped", days: 7 });
check("გაგზავნილი თარიღის გარეშე შექმნიდან ითვლის", nudgeStage({ ...paid, status: "shipped" }, friday + 8 * DAY), { stage: "shipped", days: 8 });
check("ჩაბარებული შეხსენებას არ იწვევს", nudgeStage({ ...paid, status: "delivered" }, friday + 30 * DAY), null);

const asked = tb(2026, 11, 3, 10);
const returning = { ...paid, status: "delivered", returnRequested: true, returnRequestedAt: asked };
check("დაბრუნება, 4 დღე: ჯერ არა", nudgeStage(returning, asked + 4 * DAY), null);
check("დაბრუნება, 5 დღე: კი", nudgeStage(returning, asked + 5 * DAY), { stage: "return", days: 5 });
check(
  "მაღაზიამ უპასუხა: დაბრუნება მის ეტაპად აღარ ითვლება",
  nudgeStage({ ...returning, returnConfirmation: { at: asked, verdict: "agree", note: "" } }, asked + 9 * DAY),
  null
);

const cancelling = { ...paid, status: "new", cancelRequested: true, cancelRequestedBy: "buyer", cancelRequestedAt: asked };
check("გაუქმების მოთხოვნა „ახლის“ ნაცვლად", nudgeStage(cancelling, asked + 3 * DAY), { stage: "cancel", days: 3 });
check("გაუქმების მოთხოვნა, 0 დღე: ჯერ არა", nudgeStage(cancelling, asked + 2 * 60 * 60 * 1000), null);

console.log("\n--- რა არ იწვევს შეხსენებას ---");
check("გაუქმებული", nudgeStage({ ...paid, status: "cancelled" }, friday + 30 * DAY), null);
check("დაბრუნებული თანხით", nudgeStage({ ...paid, status: "new", paymentStatus: "refunded" }, friday + 30 * DAY), null);
check("გადაუხდელი", nudgeStage({ status: "new", paymentStatus: "pending", createdAt: friday }, friday + 30 * DAY), null);
check("ცარიელი", nudgeStage(null, friday), null);

console.log("\n--- მაღაზიას ერთხელ თითო ეტაპზე ---");
const found = { stage: "new", days: 2 };
check("პირველად: კი", vendorShouldBeNudged({ ...paid, status: "new" }, found), true);
check("უკვე ეცნობა: არა", vendorShouldBeNudged({ ...paid, status: "new", nudgedAt: { new: friday } }, found), false);
check("სხვა ეტაპის შეხსენება ამას არ კეტავს", vendorShouldBeNudged({ ...paid, nudgedAt: { new: friday } }, { stage: "confirmed", days: 3 }), true);
check("გაუქმება მაღაზიის საქმე არ არის", vendorShouldBeNudged(cancelling, { stage: "cancel", days: 3 }), false);

console.log(`\nჯამი: ${passed} გავიდა, ${failed} ჩავარდა`);
process.exitCode = failed ? 1 : 0;
