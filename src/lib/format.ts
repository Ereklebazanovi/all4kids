/** ფასი ერთიანი ფორმატით მთელ საიტზე */
export function gel(amount: number): string {
  return `${amount.toFixed(2)} ₾`;
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString("ka-GE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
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

export function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString("ka-GE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
