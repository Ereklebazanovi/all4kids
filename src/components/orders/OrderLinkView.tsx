"use client";

import { useState } from "react";
import { Phone } from "lucide-react";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import RequestActionBox from "@/components/orders/RequestActionBox";
import OrderTotals, {
  RefundNote,
  ShopCancelNote,
  sumRefunds,
} from "@/components/orders/OrderTotals";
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
    /** მაღაზიამ თქვა, რომ ამ ნაწილს ვერ გამოგზავნის. მიზეზი აქ განზრახ არ შემოდის. */
    cancelRequestedByShop: boolean;
    returnRequested: boolean;
    /** რამდენი დაუბრუნდა ამ მაღაზიის ნაწილიდან. ნული, თუ არაფერი. */
    refundedAmount: number;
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
          : "დაბრუნების მოთხოვნა გაგზავნილია. დაგიკავშირდებით და შევთანხმდებით, როგორ დაბრუნდება ნივთი."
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

                {/* მდგომარეობა მყიდველის ენაზე. მაღაზიის გაუქმებას
                    მყიდველი ხედავს (ShopCancelNote), მაღაზიის მიზეზს კი არა:
                    ის ადმინისთვის იწერება. */}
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
                {part.refundedAmount > 0 && <RefundNote amount={part.refundedAmount} />}
                {part.cancelRequestedByShop && part.status !== "cancelled" && (
                  <ShopCancelNote />
                )}
                {part.cancelRequestedByBuyer && part.status !== "cancelled" && (
                  <p className="text-sm text-gray-500">
                    გაუქმების მოთხოვნა გაგზავნილია. დადასტურების შემდეგ თანხა იმ
                    ბარათზე დაგიბრუნდებათ, საიდანაც გადაიხადეთ.
                  </p>
                )}
                {part.returnRequested && part.status !== "cancelled" && (
                  <p className="text-sm text-gray-500">
                    დაბრუნების მოთხოვნა გაგზავნილია. დაგიკავშირდებით და
                    შევთანხმდებით, როგორ დაბრუნდება ნივთი.
                  </p>
                )}

                {/* მოქმედება ცალკე ზოლშია, ახსნით: მშობელმა ჯერ უნდა წაიკითხოს,
                    რა უფლება აქვს და რა მოხდება, და მხოლოდ მერე დააჭიროს.
                    ღილაკი outline-ია და არა წითელი: ეს მოთხოვნაა და არა
                    წაშლა, წითელი კი ზედმეტად გააშინებდა. ადრე აქ ghost
                    ღილაკი იდგა, და ის მიგდებულ ტექსტს ჰგავდა, არა ღილაკს. */}
                {(canCancel || canReturn) && (
                  <RequestActionBox
                    kind={canCancel ? "cancel" : "return"}
                    onClick={() => {
                      setError("");
                      setAction({ kind: canCancel ? "cancel" : "return", vendorId: part.vendorId });
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>

        <OrderTotals
          total={order.totalAmount}
          refunded={sumRefunds(order.parts.map((part) => part.refundedAmount))}
        />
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
            ? `მოთხოვნის შემდეგ დაგიკავშირდებით და შევთანხმდებით, როგორ დაბრუნდება ნივთი. თავად მისვლა არ დაგჭირდებათ. თანხა ბარათზე ნივთის მაღაზიაში დაბრუნების შემდეგ დაგიბრუნდებათ.${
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
            action?.kind === "return" ? "მაგალითად: ნივთი დაზიანებული მივიღე" : "მაგალითად: გადავიფიქრე",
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
