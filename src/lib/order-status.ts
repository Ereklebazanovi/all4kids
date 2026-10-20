import type { FulfillmentStatus, PaymentStatus } from "@/types";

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

/**
 * შეუძლია თუ არა მყიდველს გაუქმების მოთხოვნა (წესების 9.1).
 *
 * მხოლოდ გაგზავნამდე: გზაში მყოფ ამანათს გაუქმება აღარ აჩერებს, იქ
 * მყიდველს ჩაბარების შემდეგ დაბრუნება აქვს. სერვერი იმავე წესს ამოწმებს
 * (`requestCancelByBuyer`), ეს ღილაკის საჩვენებლადაა.
 */
export function canBuyerRequestCancel(status: FulfillmentStatus): boolean {
  return status === "new" || status === "confirmed";
}

type Tone = "neutral" | "pending" | "success" | "info" | "danger";

/**
 * ნაწილის სტატუსი მყიდველის ენაზე.
 *
 * ვენდორის იარლიყისგან (`FULFILLMENT_LABEL`) განსხვავდება: ვენდორი „ახალს"
 * ხედავს, რადგან ეს მისი რიგია, მყიდველისთვის კი იგივე „მიღებულია".
 * ორ გვერდს სჭირდება (`/orders` და შეკვეთის პირადი ბმული), ამიტომ აქაა.
 */
export const BUYER_PART_META: Record<FulfillmentStatus, { label: string; tone: Tone }> = {
  new: { label: "მიღებულია", tone: "info" },
  confirmed: { label: "დადასტურებული", tone: "info" },
  shipped: { label: "გზაშია", tone: "pending" },
  delivered: { label: "მიწოდებული", tone: "success" },
  cancelled: { label: "გაუქმებული", tone: "neutral" },
};

/** დაბრუნება ტექნიკურად `cancelled` რჩება, ეკრანზე კი თავის სახელი აქვს. */
export function partStatusMeta(part: { status: FulfillmentStatus; returnReceivedAt?: number | null }, buyer = false): { label: string; tone: Tone } {
  if (part.status === "cancelled" && part.returnReceivedAt) {
    return { label: "დაბრუნებული", tone: "neutral" };
  }
  const meta = BUYER_PART_META[part.status];
  return buyer ? meta : { ...meta, label: FULFILLMENT_LABEL[part.status] };
}

/** გადახდის სტატუსი მყიდველის ენაზე, იგივე ორი გვერდისთვის */
export const BUYER_PAYMENT_META: Record<PaymentStatus, { label: string; tone: Tone }> = {
  pending: { label: "გადახდის მოლოდინში", tone: "pending" },
  paid: { label: "გადახდილი", tone: "success" },
  failed: { label: "გადახდა ვერ შესრულდა", tone: "danger" },
  expired: { label: "ვადა ამოიწურა", tone: "neutral" },
  refunded: { label: "თანხა დაბრუნებულია", tone: "neutral" },
};
