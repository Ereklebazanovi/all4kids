"use client";

import { useState } from "react";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Badge, Card, Container, Notice } from "@/components/ui/Surface";
import { COMPANY } from "@/content/legal/company";
import { formatDateTime, gel } from "@/lib/format";
import {
  BUYER_PART_META,
  BUYER_PAYMENT_META,
  canBuyerRequestCancel,
} from "@/lib/order-status";
import { hasUnconditionalReturn, RETURN_MIN_PRICE } from "@/lib/returns";
import { actionError, withTimeout } from "@/lib/action";
import type { FulfillmentStatus, PaymentStatus } from "@/types";

/**
 * შეკვეთა ისე, როგორც მას პირადი ბმულის გვერდი ხედავს.
 *
 * მხოლოდ ის ველები, რაც მყიდველს სჭირდება: მისამართი, ტელეფონი და ფოსტა
 * აქ განზრახ არ შემოდის, იხ. `app/o/[code]/page.tsx`.
 */
export interface LinkedOrder {
  tag: string;
  createdAt: number;
  paymentStatus: PaymentStatus;
  totalAmount: number;
  parts: {
    vendorId: string;
    vendorName: string;
    vendorPhone: string | null;
    status: FulfillmentStatus;
    items: { productId: string; name: string; quantity: number; price: number }[];
    deliveryFee: number;
    /** ჩაბარებიდან 14 დღე ჯერ არ გასულა. სერვერზე ითვლება. */
    returnWindowOpen: boolean;
    cancelRequested: boolean;
    cancelRequestedByBuyer: boolean;
    returnRequested: boolean;
    refunded: boolean;
    /** მყიდველის ბოლო მოთხოვნა, რომელზეც უარი ითქვა, მიზეზით */
    rejected: { kind: "cancel" | "return"; reason: string } | null;
  }[];
}

type Action = { kind: "cancel" | "return"; vendorId: string };

export default function OrderLinkView({
  code,
  order: initial,
}: {
  code: string;
  order: LinkedOrder;
}) {
  const [order, setOrder] = useState(initial);
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const payment = BUYER_PAYMENT_META[order.paymentStatus];
  const paid = order.paymentStatus === "paid";

  async function send(next: Action, reason: string) {
    setBusy(true);
    setError("");
    try {
      const response = await withTimeout(
        fetch(`/api/o/${code}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: next.kind, vendorId: next.vendorId, reason }),
        })
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "მოთხოვნა ვერ გაიგზავნა. სცადეთ ხელახლა ან დაგვირეკეთ.");
        return;
      }
      setOrder((previous) => ({
        ...previous,
        parts: previous.parts.map((part) =>
          part.vendorId !== next.vendorId
            ? part
            : next.kind === "cancel"
              ? { ...part, cancelRequested: true, cancelRequestedByBuyer: true, rejected: null }
              : { ...part, returnRequested: true, rejected: null }
        ),
      }));
      setDone(
        next.kind === "cancel"
          ? "გაუქმების მოთხოვნა გაგზავნილია. მაღაზია ამანათს აღარ გააგზავნის."
          : "დაბრუნების მოთხოვნა გაგზავნილია. დაგიკავშირდებით და გეტყვით, სად დააბრუნოთ ნივთი."
      );
      setAction(null);
    } catch (caught) {
      setError(actionError(caught));
    } finally {
      setBusy(false);
    }
  }

  const pendingPart = action
    ? order.parts.find((part) => part.vendorId === action.vendorId)
    : undefined;
  /* 10.8: 30 ლარამდე ნივთზე უმიზეზო დაბრუნება არ მოქმედებს, ნაკლიანზე კი
     ყოველთვის მოქმედებს. ღილაკი ორივე შემთხვევაში ჩანს, ფანჯარა კი ამას
     წინასწარ ამბობს, რომ მოთხოვნა იმედგაცრუებით არ დასრულდეს. */
  const cheapReturn =
    action?.kind === "return" &&
    pendingPart !== undefined &&
    pendingPart.items.every((item) => !hasUnconditionalReturn(item.price));

  return (
    <Container size="narrow" className="py-10">
      <h1 className="font-display text-3xl font-bold text-gray-900">
        შეკვეთა #{order.tag}
      </h1>
      <p className="mt-2 leading-relaxed text-gray-600">
        ეს გვერდი მხოლოდ თქვენთვისაა: ბმული SMS-ში და წერილში მოგივიდათ. მისით
        შეკვეთას ნებისმიერი ტელეფონიდან ნახავთ, შესვლის გარეშე.
      </p>

      {done && (
        <div className="mt-6">
          <Notice tone="success">{done}</Notice>
        </div>
      )}

      <Card className="mt-8 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-4">
          <p className="tnum text-sm font-medium text-gray-900">
            {formatDateTime(order.createdAt)}
          </p>
          <Badge tone={payment.tone}>{payment.label}</Badge>
        </div>

        <ul className="flex flex-col divide-y divide-gray-100">
          {order.parts.map((part) => {
            const meta = BUYER_PART_META[part.status];
            const canCancel =
              paid &&
              !part.cancelRequested &&
              !part.returnRequested &&
              canBuyerRequestCancel(part.status);
            const canReturn =
              paid &&
              !part.cancelRequested &&
              !part.returnRequested &&
              part.status === "delivered" &&
              part.returnWindowOpen;

            return (
              <li key={part.vendorId} className="flex flex-col gap-2.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-gray-900">{part.vendorName}</p>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </div>

                <ul className="flex flex-col gap-1">
                  {part.items.map((item) => (
                    <li
                      key={item.productId}
                      className="tnum flex justify-between gap-3 text-sm text-gray-700"
                    >
                      <span className="truncate">
                        {item.name}
                        <span className="text-gray-400"> × {item.quantity}</span>
                      </span>
                      <span className="shrink-0">{gel(item.price * item.quantity)}</span>
                    </li>
                  ))}
                  {part.deliveryFee > 0 && (
                    <li className="tnum flex justify-between gap-3 text-sm text-gray-500">
                      <span>მიტანა</span>
                      <span className="shrink-0">{gel(part.deliveryFee)}</span>
                    </li>
                  )}
                </ul>

                {part.vendorPhone && part.status !== "cancelled" && (
                  <a
                    href={`tel:${part.vendorPhone}`}
                    className="tnum flex w-fit items-center gap-1.5 text-sm text-secondary-700 hover:underline"
                  >
                    <Phone size={14} />
                    {part.vendorPhone}
                  </a>
                )}

                {/* მდგომარეობა მყიდველის ენაზე. ვენდორის საკუთარ
                    მოთხოვნას მყიდველი აქ არ ხედავს: ის მისი საქმე არ არის,
                    შედეგს კი ადმინის გადაწყვეტილება შეატყობინებს. */}
                {/* უარი გვერდზეც ჩანს და არა მხოლოდ წერილში: მეილის გარეშე
                    მყიდველი პასუხს მხოლოდ აქ ნახავს. ახალი მოთხოვნის
                    გაგზავნისას ის ქრება. */}
                {part.rejected && !part.cancelRequested && !part.returnRequested && (
                  <Notice tone="pending">
                    {part.rejected.kind === "return"
                      ? "დაბრუნების მოთხოვნა არ დაკმაყოფილდა."
                      : "გაუქმების მოთხოვნა არ დაკმაყოფილდა."}{" "}
                    მიზეზი: {part.rejected.reason}
                  </Notice>
                )}
                {part.refunded && (
                  <p className="text-sm text-gray-500">
                    თანხა დაბრუნდა იმ ბარათზე, საიდანაც გადაიხადეთ. ბარათზე ის
                    ბანკის მიხედვით რამდენიმე სამუშაო დღეში ჩანს.
                  </p>
                )}
                {part.cancelRequestedByBuyer && part.status !== "cancelled" && (
                  <p className="text-sm text-gray-500">
                    გაუქმების მოთხოვნა გაგზავნილია. დადასტურების შემდეგ თანხა იმ
                    ბარათზე დაგიბრუნდებათ, საიდანაც გადაიხადეთ.
                  </p>
                )}
                {part.returnRequested && part.status !== "cancelled" && (
                  <p className="text-sm text-gray-500">
                    დაბრუნების მოთხოვნა გაგზავნილია. ნივთის მაღაზიაში დაბრუნების
                    შემდეგ თანხა ბარათზე დაგიბრუნდებათ.
                  </p>
                )}

                {/* მოქმედება ცალკე ზოლშია, ახსნით: მშობელმა ჯერ უნდა წაიკითხოს,
                    რა უფლება აქვს და რა მოხდება, და მხოლოდ მერე დააჭიროს.
                    ღილაკი outline-ია და არა წითელი: ეს მოთხოვნაა და არა
                    წაშლა, წითელი კი ზედმეტად გააშინებდა. ადრე აქ ghost
                    ღილაკი იდგა, და ის მიგდებულ ტექსტს ჰგავდა, არა ღილაკს. */}
                {(canCancel || canReturn) && (
                  <div className="mt-1 flex flex-col gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm leading-relaxed text-gray-600">
                      {canCancel
                        ? "გადაიფიქრეთ? სანამ მაღაზია ამანათს გააგზავნის, შეკვეთის გაუქმება შეგიძლიათ. თანხა იმ ბარათზე დაგიბრუნდებათ, საიდანაც გადაიხადეთ."
                        : "რამე არ მოგერგოთ? ჩაბარებიდან 14 დღის განმავლობაში ნივთის დაბრუნება შეგიძლიათ."}
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="shrink-0 self-start sm:self-auto"
                      onClick={() => {
                        setError("");
                        setAction({ kind: canCancel ? "cancel" : "return", vendorId: part.vendorId });
                      }}
                    >
                      {canCancel ? "შეკვეთის გაუქმება" : "ნივთის დაბრუნება"}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-gray-50 p-4">
          <span className="text-sm text-gray-600">სულ, მიტანის ჩათვლით</span>
          <span className="tnum text-lg font-bold text-gray-900">
            {gel(order.totalAmount)}
          </span>
        </div>
      </Card>

      {/* ზარი ყოველთვის ჩანს: ზოგს ღილაკს ზარი ურჩევნია, და ის, ვისაც
          ბმული არ ეხსნება, აქამდე ისედაც ვერ მოვიდოდა. */}
      <p className="mt-6 text-sm leading-relaxed text-gray-600">
        კითხვა გაქვთ? დაგვირეკეთ:{" "}
        <a
          href={`tel:${COMPANY.phone.replace(/\s+/g, "")}`}
          className="tnum text-secondary-700 hover:underline"
        >
          {COMPANY.phone}
        </a>
        <span className="text-gray-400"> · </span>
        {COMPANY.workingHours}
      </p>

      <ConfirmDialog
        open={action !== null}
        title={action?.kind === "return" ? "ნივთის დაბრუნება" : "შეკვეთის გაუქმება"}
        description={
          action?.kind === "return"
            ? `ნივთი უნდა დაბრუნდეს სრული კომპლექტით, ეტიკეტით და შეფუთვით. დაგიკავშირდებით და გეტყვით, სად გამოგზავნოთ. თანხა ბარათზე ნივთის მაღაზიაში მისვლის შემდეგ დაბრუნდება.${
                cheapReturn
                  ? ` ${RETURN_MIN_PRICE} ლარამდე ნივთზე უმიზეზო დაბრუნება არ მოქმედებს, ნაკლიანი ან დაზიანებული კი ყოველთვის ბრუნდება: მიზეზში აღწერეთ, რა სჭირს.`
                  : ""
              }`
            : "მოთხოვნას მაღაზიაც და ჩვენც მაშინვე მივიღებთ. მაღაზია ამანათს აღარ გააგზავნის, დადასტურების შემდეგ კი თანხა იმ ბარათზე დაგიბრუნდებათ, საიდანაც გადაიხადეთ."
        }
        prompt={{
          label: action?.kind === "return" ? "დაბრუნების მიზეზი" : "გაუქმების მიზეზი",
          hint: "ამ ტექსტს ჩვენ და მაღაზია წავიკითხავთ",
          placeholder:
            action?.kind === "return" ? "მაგალითად: ზომა არ მოერგო" : "მაგალითად: გადავიფიქრე",
          required: true,
        }}
        confirmLabel="მოთხოვნის გაგზავნა"
        cancelLabel="დახურვა"
        busy={busy}
        error={error || undefined}
        onConfirm={(reason) => action && send(action, reason)}
        onCancel={() => {
          setAction(null);
          setError("");
        }}
      />
    </Container>
  );
}
