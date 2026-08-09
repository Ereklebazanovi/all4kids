import type { FulfillmentStatus } from "@/types";

/** სტატუსი, რომელზეც ვენდორი მუშაობს. `cancelled` ადმინის ხელშია. */
export type ProgressStatus = Exclude<FulfillmentStatus, "cancelled">;

/**
 * შესრულების ეტაპების რიგი. ვენდორი ერთდროულად მხოლოდ ერთ ნაბიჯს დგამს წინ.
 *
 * რიგი აქ წერია და არა ინტერფეისში, რადგან მას ორი მხარე იყენებს: პანელი
 * აჩენს შემდეგ ღილაკს, სერვერი კი ამოწმებს, რომ ნამდვილად შემდეგი ნაბიჯია.
 * ორ ადგილას დაწერილი რიგი ერთ დღეს დაშორდებოდა ერთმანეთს.
 */
export const FULFILLMENT_ORDER: ProgressStatus[] = [
  "new",
  "confirmed",
  "shipped",
  "delivered",
];

export const FULFILLMENT_LABEL: Record<FulfillmentStatus, string> = {
  new: "ახალი",
  confirmed: "დადასტურებული",
  shipped: "გზაშია",
  delivered: "მიწოდებული",
  cancelled: "გაუქმებული",
};

/** რომელი ეტაპი მოდის ამის შემდეგ, ან `null` თუ ეს უკანასკნელია */
export function nextFulfillmentStatus(
  current: FulfillmentStatus
): ProgressStatus | null {
  const index = FULFILLMENT_ORDER.indexOf(current as ProgressStatus);
  if (index < 0) return null;
  return FULFILLMENT_ORDER[index + 1] ?? null;
}

/** ნებადართულია მხოლოდ ზუსტად ერთი ნაბიჯი წინ */
export function isAllowedTransition(
  from: FulfillmentStatus,
  to: FulfillmentStatus
): boolean {
  return nextFulfillmentStatus(from) === to;
}

/**
 * მყიდველის უპირობო დაბრუნების ვადა, მომსახურების პირობების 10.1.
 *
 * იგივე 14 დღეა, რაც `PAYOUT_HOLD_MS`, და ეს დამთხვევა შემთხვევითი არ არის:
 * ვენდორს თანხა სწორედ მაშინ ერიცხება, როცა მყიდველის ვადა იწურება (10.10).
 * ორი მუდმივია და არა ერთი, რადგან ისინი ორ სხვადასხვა დაპირებას აღწერს და
 * ერთის შეცვლა მეორეს არ უნდა შეეხოს.
 */
export const RETURN_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * ღიაა თუ არა დაბრუნების ვადა.
 *
 * ჩაუბარებელ ნივთზე ვადა ჯერ არ დაწყებულა, ანუ დაბრუნება ჯერ არ ეხება:
 * იქ მყიდველს გაუქმება სჭირდება და არა დაბრუნება.
 */
export function isReturnWindowOpen(
  deliveredAt: number | null | undefined,
  now: number = Date.now()
): boolean {
  if (!deliveredAt) return false;
  return now <= deliveredAt + RETURN_WINDOW_MS;
}
