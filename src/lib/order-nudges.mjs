/* ==========================================================================
   გაჭედილი შეკვეთები: რომელი სჭირდება შეხსენებას და ვის.

   მარკეტპლეისზე ყველაზე ხშირი პრეტენზია „გადავიხადე და არაფერი ხდება"
   ბაგი კი არ არის, უმოქმედობაა: მაღაზიას ერთხელ მისდის SMS და შეტყობინება,
   და თუ მას არ დაინახავს, აღარავინ არაფერს ეუბნება. ადმინი ამას მხოლოდ
   მაშინ შეამჩნევს, როცა სიას თავად გადახედავს (ჩაბარებისწინა მიმოხილვა,
   01.11.2026).

   ეს ფაილი მხოლოდ წყვეტს და არაფერს წერს: ბაზა, შეტყობინება და დედლაინები
   `server/order-nudges.ts`-შია. სუფთა `.mjs`-ია იმავე მიზეზით, რაც SMS-ისა
   და ბანკის წესები: `nudge-check.mjs` მას ბაზისა და სერვერის გარეშე
   ამოწმებს, შაბათ-კვირით და ყოველი ეტაპით.
   ========================================================================== */

const DAY_MS = 24 * 60 * 60 * 1000;
/* საქართველო ერთ სარტყელშია და ზაფხულის დრო არ აქვს */
const TBILISI_OFFSET_MS = 4 * 60 * 60 * 1000;

/**
 * ზღვრები. სამუშაო დღე იქ, სადაც მაღაზიის ვალდებულება სამუშაო დღეებშია
 * (გამყიდველის წესები 9.3: გაუქმება 2 სამუშაო დღეში), კალენდარული კი იქ,
 * სადაც მყიდველი ელოდება ნივთს ან ფულს.
 */
export const NUDGE_AFTER = {
  /** გადახდილია, მაღაზიას არ დაუდასტურებია */
  new: { days: 2, business: true },
  /** დაადასტურა, მაგრამ არ გაუგზავნია */
  confirmed: { days: 3, business: true },
  /** გაგზავნილია, ჩაბარებულად არ მონიშნულა */
  shipped: { days: 7, business: false },
  /** მყიდველი აბრუნებს, მაღაზიას ნივთის მიღებაზე არ უპასუხია */
  return: { days: 5, business: false },
  /** გაუქმების მოთხოვნა ადმინის გადაწყვეტილებას ელოდება */
  cancel: { days: 1, business: false },
};

/** რომელ ეტაპზე იღებს შეხსენებას მაღაზია. გაუქმება ადმინის საქმეა. */
export const VENDOR_STAGES = ["new", "confirmed", "shipped", "return"];

/** თბილისის თარიღის კვირის დღე: 0 კვირა, 6 შაბათი */
function tbilisiWeekday(ms) {
  return new Date(ms + TBILISI_OFFSET_MS).getUTCDay();
}

/**
 * რამდენი სამუშაო დღე გავიდა: ყოველი სრული 24 საათი ითვლება, თუ ის
 * სამუშაო დღეზე მთავრდება. პარასკევს საღამოს გადახდილი შეკვეთა ორშაბათ
 * საღამოს ერთ დღეს ითვლის, და არა სამს. დღესასწაულები არ ითვლება:
 * ზედმეტი შეხსენება იშვიათია და იაფი, გამოტოვებული კი ძვირი.
 */
export function businessDaysSince(from, now) {
  let days = 0;
  for (let at = from + DAY_MS; at <= now; at += DAY_MS) {
    const weekday = tbilisiWeekday(at);
    if (weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}

export function calendarDaysSince(from, now) {
  return Math.floor((now - from) / DAY_MS);
}

/**
 * რა ეტაპზე გაიჭედა ქვე-შეკვეთა, ან `null`.
 *
 * გაუქმების მოთხოვნა წინ დგას: სანამ ის ღიაა, მაღაზიამ არ უნდა გააგზავნოს,
 * ანუ „გააგზავნეთ" შეხსენება საპირისპიროს ეტყოდა. დაბრუნებაზე მაღაზიის
 * პასუხის შემდეგ (`returnConfirmation`) საქმე ადმინზე გადადის და მის
 * რიგში ისედაც ჩანს.
 *
 * @returns {{ stage: keyof typeof NUDGE_AFTER, days: number } | null}
 */
export function nudgeStage(sub, now) {
  if (!sub || sub.status === "cancelled" || sub.paymentStatus === "refunded") return null;
  if (sub.paymentStatus && sub.paymentStatus !== "paid") return null;

  const pick = (stage, from) => {
    if (typeof from !== "number") return null;
    const rule = NUDGE_AFTER[stage];
    const days = rule.business ? businessDaysSince(from, now) : calendarDaysSince(from, now);
    return days >= rule.days ? { stage, days } : null;
  };

  if (sub.cancelRequested) return pick("cancel", sub.cancelRequestedAt ?? sub.createdAt);
  if (sub.returnRequested) {
    return sub.returnConfirmation ? null : pick("return", sub.returnRequestedAt ?? sub.createdAt);
  }
  if (sub.status === "new") return pick("new", sub.createdAt);
  if (sub.status === "confirmed") return pick("confirmed", sub.createdAt);
  if (sub.status === "shipped") return pick("shipped", sub.shippedAt ?? sub.createdAt);
  return null;
}

/** მიდის თუ არა შეხსენება მაღაზიას: მხოლოდ ერთხელ თითო ეტაპზე */
export function vendorShouldBeNudged(sub, found) {
  return Boolean(
    found && VENDOR_STAGES.includes(found.stage) && !sub?.nudgedAt?.[found.stage]
  );
}
