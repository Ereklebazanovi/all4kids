"use client";

import { useEffect, useState } from "react";
import { ChevronRight, MapPin, Phone } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getVendorOrders,
  requestCancel,
  setSubOrderStatus,
  type VendorOrder,
} from "@/services/orders";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { formatDateTime, gel } from "@/lib/format";
import { cn } from "@/lib/cn";
import {
  FULFILLMENT_LABEL,
  FULFILLMENT_ORDER,
  nextFulfillmentStatus,
  type ProgressStatus,
} from "@/lib/order-status";
import type { FulfillmentStatus } from "@/types";

const statusTone: Record<
  FulfillmentStatus,
  "neutral" | "pending" | "success" | "info"
> = {
  new: "pending",
  confirmed: "info",
  shipped: "info",
  delivered: "success",
  cancelled: "neutral",
};

/* ღილაკის წარწერა სტატუსის სახელს არ იმეორებს: სტატუსი მდგომარეობაა
   („გზაშია"), ღილაკი კი მოქმედება („გაგზავნილად მონიშვნა"). */
const stepLabel: Record<ProgressStatus, string> = {
  new: "ახლიდან დაბრუნება",
  confirmed: "შეკვეთის დადასტურება",
  shipped: "გაგზავნილად მონიშვნა",
  delivered: "მიწოდებულად მონიშვნა",
};

export default function VendorOrdersPage() {
  const { firebaseUser } = useAuth();
  const [orders, setOrders] = useState<VendorOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    getVendorOrders(firebaseUser.uid)
      .then(setOrders)
      .finally(() => setLoading(false));
  }, [firebaseUser]);

  async function advance(
    order: VendorOrder,
    status: Exclude<FulfillmentStatus, "cancelled">
  ) {
    setBusyId(order.orderId);
    try {
      await setSubOrderStatus(order.orderId, order.vendorId, status);
      setOrders((previous) =>
        previous.map((item) =>
          item.orderId === order.orderId ? { ...item, status } : item
        )
      );
    } finally {
      setBusyId(null);
    }
  }

  /* გაუქმებას ვენდორი ითხოვს, ატარებს კი ადმინი: შეკვეთა უკვე გადახდილია
     და თანხის დაბრუნება ხელით ხდება. */
  async function askCancel(order: VendorOrder) {
    const reason = prompt(
      "რატომ უნდა გაუქმდეს ეს შეკვეთა? ადმინისტრატორი ამ ტექსტს დაინახავს:"
    );
    if (reason === null) return;
    setBusyId(order.orderId);
    try {
      await requestCancel(
        order.orderId,
        order.vendorId,
        reason.trim() || "მიზეზი მითითებული არ არის"
      );
      setOrders((previous) =>
        previous.map((item) =>
          item.orderId === order.orderId
            ? { ...item, cancelRequested: true }
            : item
        )
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PanelHeading
        title="შეკვეთები"
        description="აქ მხოლოდ თქვენი პროდუქტების შეკვეთები ჩანს. მყიდველს თავად დაუკავშირდით მიტანის დასაზუსტებლად."
      />

      {loading ? (
        <Skeleton className="h-48" />
      ) : orders.length === 0 ? (
        <EmptyState
          title="შეკვეთები ჯერ არ არის"
          description="როგორც კი ვინმე შეიძენს თქვენს პროდუქტს, შეკვეთა აქ გამოჩნდება."
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {orders.map((order) => {
            const step = nextFulfillmentStatus(order.status);
            const busy = busyId === order.orderId;

            return (
              <Card as="li" key={order.orderId} className="flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-4">
                  <div>
                    <p className="font-mono text-xs text-gray-400">
                      {order.orderId.slice(0, 8)}
                    </p>
                    <p className="tnum text-sm text-gray-600">
                      {formatDateTime(order.createdAt)}
                    </p>
                  </div>
                  <Badge tone={statusTone[order.status]}>
                    {FULFILLMENT_LABEL[order.status]}
                  </Badge>
                </div>

                <div className="grid gap-4 p-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <p className="label-caps text-gray-500">მიმღები</p>
                    <p className="font-medium text-gray-900">
                      {order.customerName}
                    </p>
                    <a
                      href={`tel:${order.customerPhone}`}
                      className="tnum flex w-fit items-center gap-1.5 text-sm text-secondary-700 hover:underline"
                    >
                      <Phone size={14} />
                      {order.customerPhone}
                    </a>
                    {/* ქალაქი მისამართთან ერთად. ადრე მხოლოდ მისამართი ჩანდა,
                        ანუ „ვაჟა-ფშაველას 12, ბინა 4" და ვენდორი ვერ ხვდებოდა,
                        თბილისშია თუ ბათუმში. ქალაქი ისედაც განსაზღვრავს მიტანის
                        ტარიფს, ანუ სისტემამ იცოდა და უბრალოდ არ ეუბნებოდა. */}
                    <p className="flex items-start gap-1.5 text-sm leading-relaxed text-gray-600">
                      <MapPin size={14} className="mt-0.5 shrink-0 text-gray-400" />
                      <span>
                        {order.city ? `${order.city}, ` : ""}
                        {order.deliveryAddress}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <p className="label-caps text-gray-500">შეკვეთილი</p>
                    <ul className="flex flex-col gap-1">
                      {order.items.map((item) => (
                        <li
                          key={item.productId}
                          className="tnum flex justify-between gap-3 text-sm text-gray-700"
                        >
                          <span className="truncate">
                            {item.name}
                            <span className="text-gray-400"> × {item.quantity}</span>
                          </span>
                          <span className="shrink-0">
                            {gel(item.price * item.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="tnum flex flex-col gap-1 border-t border-gray-200 bg-gray-50 p-4 text-sm">
                  <div className="flex justify-between text-gray-600">
                    <span>პროდუქტები</span>
                    <span>{gel(order.itemsTotal)}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>მიტანა</span>
                    <span>{gel(order.deliveryFee)}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>პლატფორმის საკომისიო ({order.commissionPercent}%)</span>
                    <span className="text-primary-600">
                      −{gel(order.commissionAmount)}
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between border-t border-gray-200 pt-2 font-semibold text-mint-700">
                    {/* იგივე სიტყვა, რაც ფინანსების ცხრილში: ერთი და იმავე
                        რიცხვს ორ ეკრანზე ორი სახელი არ უნდა ჰქონდეს. */}
                    <span>დაგრჩებათ</span>
                    <span>{gel(order.vendorEarnings)}</span>
                  </div>
                </div>

                {/* გაუქმების მოთხოვნა ცალკე რიგშია და არა მთავარ ღილაკთან
                    გვერდიგვერდ: ერთი მოქმედება წინ მიდის, მეორე უკან, და
                    შემთხვევითი დაჭერა ძვირი ჯდება. */}
                {/* დაბრუნება პირველ ადგილას: ის უკვე ჩაბარებულ ნივთს ეხება,
                    ანუ ვენდორმა ნივთის მიღებას უნდა დაელოდოს, და ბალანსიც
                    ამის შემდეგ შემცირდება. ახსნის გარეშე ჩამოჭრილი თანხა
                    ვენდორისთვის უბრალოდ დაკარგული ფულია. */}
                {order.returnRequested ? (
                  <div className="flex flex-col gap-2 border-t border-gray-200 p-4">
                    <Notice tone="info">
                      მყიდველმა დაბრუნება მოითხოვა 14 დღიანი ვადის ფარგლებში.
                      დაელოდეთ ნივთის დაბრუნებას. ადმინი გაატარებს და თანხა
                      თქვენს ბალანსს დააკლდება.
                    </Notice>
                    {order.returnReason && (
                      <p className="rounded-md bg-gray-50 px-3 py-2 text-sm leading-relaxed text-gray-700">
                        მიზეზი: {order.returnReason}
                      </p>
                    )}
                  </div>
                ) : order.cancelRequested ? (
                  <div className="border-t border-gray-200 p-4">
                    <Notice tone="pending">
                      გაუქმების მოთხოვნა გაგზავნილია. ადმინი შეამოწმებს და
                      მყიდველს თანხას დაუბრუნებს.
                    </Notice>
                  </div>
                ) : (
                  (step || order.status !== "cancelled") && (
                    <div className="flex flex-col gap-3 border-t border-gray-200 p-4">
                      {/* ეტაპების ზოლი ღილაკის თავზე.

                          ადრე აქ მხოლოდ ერთი ცვალებადი ღილაკი იდგა და ის
                          მხოლოდ შემდეგ ნაბიჯს ამბობდა. ვენდორი ვერ ხედავდა
                          სად დგას და რამდენი დარჩა: სამი დაჭერა სამივეჯერ
                          ახალ უსახელო ღილაკს ხსნიდა.

                          dropdown განზრახ არ არის: სტატუსი უკან არ იხსნება,
                          dropdown კი პირიქით გპირდება, თანაც შემთხვევით
                          არჩევა SMS-ს გააგზავნინებდა. */}
                      {order.status !== "cancelled" && (
                        <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          {FULFILLMENT_ORDER.map((stage, stageIndex) => {
                            const currentIndex = FULFILLMENT_ORDER.indexOf(
                              order.status as ProgressStatus
                            );
                            const done = stageIndex <= currentIndex;
                            const isCurrent = stageIndex === currentIndex;
                            return (
                              <li
                                key={stage}
                                className="flex items-center gap-1.5"
                              >
                                <span
                                  className={cn(
                                    "rounded-full px-2 py-0.5 text-xs font-medium",
                                    isCurrent
                                      ? "bg-secondary-600 text-white"
                                      : done
                                        ? "bg-mint-100 text-mint-800"
                                        : "bg-gray-100 text-gray-400"
                                  )}
                                >
                                  {stageIndex + 1}. {FULFILLMENT_LABEL[stage]}
                                </span>
                                {stageIndex < FULFILLMENT_ORDER.length - 1 && (
                                  <ChevronRight
                                    size={12}
                                    className="text-gray-300"
                                  />
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                      {step && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => advance(order, step)}
                        >
                          {busy ? "მუშავდება" : stepLabel[step]}
                        </Button>
                      )}
                      {order.status !== "cancelled" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => askCancel(order)}
                        >
                          გაუქმების მოთხოვნა
                        </Button>
                      )}
                      </div>
                    </div>
                  )
                )}
              </Card>
            );
          })}
        </ul>
      )}
    </>
  );
}
