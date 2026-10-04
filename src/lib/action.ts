/* ==========================================================================
   პანელის ღილაკის მოქმედება: ვადა და გასაგები შეცდომა.

   აქამდე 15 ღილაკი ადმინისა და ვენდორის პანელში ერთნაირად იყო
   აწყობილი: `try { ... } finally { busy = false }`, `catch`-ის გარეშე.
   ორი რამ გამოდიოდა. ჩავარდნილი მოქმედება ჩუმად ქრებოდა: ღილაკი უბრალოდ
   ჩვეულ მდგომარეობას უბრუნდებოდა და ადამიანი ფიქრობდა, რომ ყველაფერი
   შესრულდა, თუმცა სერვისს შეცდომის ქართული ტექსტი უკვე ჰქონდა. და
   ვადა არ არსებობდა: როცა ბაზამ დღიური ლიმიტი ამოწურა (4 ოქტომბერი),
   სერვერი ცდას იმეორებდა და ვენდორის „დადასტურება" წუთობით იდგა
   „მუშავდება"-ზე.

   ორივე აქ წყდება და ერთ ადგილას, რომ 15 გვერდზე 15 სხვადასხვა ტექსტი
   არ გაჩნდეს.
   ========================================================================== */

/** რამდენს ველოდებით, სანამ ადამიანს ვეტყვით, რომ სერვერი არ პასუხობს */
export const ACTION_TIMEOUT_MS = 20_000;

const FALLBACK = "მოქმედება ვერ შესრულდა. სცადეთ ხელახლა.";

class ActionTimeout extends Error {}

/**
 * მოქმედება ვადით.
 *
 * ვადა მოთხოვნას არ წყვეტს, მხოლოდ ლოდინს: ბრაუზერიდან პირდაპირ
 * Firestore-ში ჩაწერა (მარაგი, წაშლა) შეწყვეტას საერთოდ არ იცნობს.
 * ამიტომ ტექსტი არ ამბობს „ვერ შესრულდა": მოქმედება შეიძლება მოგვიანებით
 * მაინც გავიდეს, და ადამიანს ეუბნება, რომ შეამოწმოს.
 */
export function withTimeout<T>(work: Promise<T>, ms = ACTION_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ActionTimeout()), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * შეცდომა ადამიანის ენაზე.
 *
 * ჩვენი სერვისები შეცდომას უკვე ქართულად აგდებენ (`data.error` სერვერიდან),
 * და ის უცვლელად გადის. Firebase-ის შეცდომა კი ინგლისურია და ტექნიკური
 * („Missing or insufficient permissions"), ამიტომ ის კოდით ითარგმნება და
 * ეკრანზე არასდროს ჩნდება ნედლად.
 */
export function actionError(error: unknown): string {
  // ხარვეზის მოსაძებნად ორიგინალი კონსოლში რჩება
  console.error(error);

  if (error instanceof ActionTimeout) {
    return "სერვერი დროულად არ პასუხობს. განაახლეთ გვერდი და შეამოწმეთ, შესრულდა თუ არა მოქმედება.";
  }
  // `fetch` ქსელის ჩავარდნაზე სწორედ `TypeError`-ს აგდებს
  if (error instanceof TypeError) {
    return "ქსელის შეცდომა. შეამოწმეთ ინტერნეტი და სცადეთ ხელახლა.";
  }
  if (error && typeof error === "object" && (error as { name?: string }).name === "FirebaseError") {
    const code = String((error as { code?: string }).code ?? "");
    if (code.includes("permission-denied")) {
      return "ამ მოქმედების უფლება არ გაქვთ. გადით, შედით თავიდან და სცადეთ ხელახლა.";
    }
    if (code.includes("resource-exhausted")) {
      return "სერვისი დროებით გადატვირთულია. სცადეთ რამდენიმე წუთში.";
    }
    if (code.includes("unavailable") || code.includes("deadline-exceeded")) {
      return "ქსელის შეცდომა. შეამოწმეთ ინტერნეტი და სცადეთ ხელახლა.";
    }
    return FALLBACK;
  }
  if (error instanceof Error && error.message.trim()) return error.message;
  return FALLBACK;
}
