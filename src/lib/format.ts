/** ფასი ერთიანი ფორმატით მთელ საიტზე */
export function gel(amount: number): string {
  return `${amount.toFixed(2)} ₾`;
}

/** შეკვეთის საჩვენებელი ნომერი ყველა ეკრანზე ერთნაირია. */
export function orderNumber(id: string): string {
  return id.slice(0, 8);
}

const MONTHS_ON = ["იანვარს", "თებერვალს", "მარტს", "აპრილს", "მაისს", "ივნისს", "ივლისს", "აგვისტოს", "სექტემბერს", "ოქტომბერს", "ნოემბერს", "დეკემბერს"];

export function formatDateOn(ms: number): string {
  const { day, month } = shownParts(ms);
  return `${Number(day)} ${MONTHS_ON[Number(month) - 1]}`;
}

/* ==========================================================================
   თარიღი და დრო ეკრანზე: „08.10.2026" და „08.10.2026, 18:28".

   ორი შეცდომა იყო ერთად, და ორივე J6-ის აუდიტმა იპოვა (8 ოქტომბერი).

   **დროის სარტყელი არ იყო მითითებული.** Vercel-ის სერვერი UTC-ზე დგას,
   ანუ სერვერზე დახატული დრო თბილისისაზე 4 საათით ადრე იყო, ხოლო
   ბრაუზერი, რომელიც გვერდს ხელახლა ხატავს, თავის დროს წერდა. ერთი და
   იგივე შეკვეთა ორ სხვადასხვა დროს აჩვენებდა, და React ამას #418
   შეცდომით ამჩნევდა.

   **ფორმატი ბრაუზერზე იყო დამოკიდებული.** `ka-GE` ყველა ბრაუზერს არ
   აქვს: აუდიტის Chrome-ში ის არ იყო და „08.10.2026" იქცა „10/08/2026,
   06:28 PM"-ად. 8 ოქტომბერი მშობელს 10 აგვისტოდ ეკითხებოდა, და
   დაბრუნების 14 დღის ვადისთვის ეს ზუსტად ის თარიღია, რომელიც უნდა ესმოდეს.

   ამიტომ ტექსტს ჩვენ ვაწყობთ ნაწილებიდან, და ნაწილებს ვიღებთ `en-GB`-ით,
   რომელიც ყველგან არის, თბილისის სარტყელზე. ერთი და იგივე მილიწამი
   სერვერზეც და ყველა ბრაუზერშიც ერთსა და იმავე ტექსტად იქცევა.
   ========================================================================== */
const SHOWN = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tbilisi",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  // „h23" და არა `hour12: false`: ზოგი ძრავი შუაღამეს „24:00"-ად წერს
  hourCycle: "h23",
});

function shownParts(ms: number): Record<string, string> {
  const parts: Record<string, string> = {};
  for (const part of SHOWN.formatToParts(new Date(ms))) {
    parts[part.type] = part.value;
  }
  return parts;
}

export function formatDate(ms: number): string {
  const { day, month, year } = shownParts(ms);
  return `${day}.${month}.${year}`;
}

/* ==========================================================================
   თვის გასაღები: „2026-08".

   ჯავშნების სტატისტიკა ვენდორის დოკუმენტზე თვეების რუკად იწერება
   (დანართი 2.4: სააბონენტოს დასაბუთება). სერვერი წერს, ადმინის პანელი
   კითხულობს, ანუ წესი ერთი უნდა იყოს და ორივე მხარეს ხელმისაწვდომი.

   თბილისის სარტყელი განზრახ არის მითითებული: სერვერი UTC-ზე დგას, ანუ
   1 რიცხვის შუაღამისას გაგზავნილი მოთხოვნა წინა თვეში ჩაჯდებოდა. თვის
   ბოლოს სწორედ ეს ციფრი ხდება საუბრის საგანი ვენდორთან.
   ========================================================================== */
const MONTH_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tbilisi",
  year: "numeric",
  month: "2-digit",
});

/* დღის ფორმატიორი ცალკეა, რადგან `MONTH_KEY`-ს რიცხვი საერთოდ არ აქვს
   მითითებული: მისი `format()` „2026-08"-ს აბრუნებს და არა სრულ თარიღს. */
const DAY_KEY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tbilisi",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function monthKey(ms: number = Date.now()): string {
  // en-CA აბრუნებს „2026-08-15", თვე პირველი ორი სეგმენტია
  return MONTH_KEY.format(new Date(ms)).slice(0, 7);
}

/**
 * დღის გასაღები: „2026-08-20".
 *
 * იმავე ფორმატიორს იყენებს, რასაც თვე, და იმავე მიზეზით არის თბილისის
 * სარტყელზე: სერვერი UTC-ზე დგას, ანუ ქართული შუაღამის შემდეგ გაგზავნილი
 * მოთხოვნა წინა დღეში ჩაჯდებოდა. დღიური ლიმიტი ამას პირდაპირ გრძნობს:
 * მშობელი, რომელიც ღამის ერთზე დაფას ათვალიერებს, გუშინდელ ლიმიტს
 * ჭამდა და ვერ მიხვდებოდა რატომ.
 */
export function dayKey(ms: number = Date.now()): string {
  return DAY_KEY.format(new Date(ms));
}

/** წინა თვის გასაღები. სტრიქონული არითმეტიკა, რომ სარტყელს არ შეეხოს */
export function previousMonthKey(key: string): string {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month) return key;
  return month === 1
    ? `${year - 1}-12`
    : `${year}-${String(month - 1).padStart(2, "0")}`;
}

/** თარიღი და დრო, იხ. `formatDate`-ის თავზე, რატომ აწყობილია ხელით */
export function formatDateTime(ms: number): string {
  const { day, month, year, hour, minute } = shownParts(ms);
  return `${day}.${month}.${year}, ${hour}:${minute}`;
}
