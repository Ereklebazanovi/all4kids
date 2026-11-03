"use client";

import { useEffect, useState } from "react";
import { ChevronRight, MapPin, Phone } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  confirmReturnReceived,
  getVendorOrders,
  loadThread,
  sendThreadMessage,
  requestCancel,
  withdrawCancel,
  setSubOrderStatus,
  type VendorOrder,
} from "@/services/orders";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import RequestThread from "@/components/orders/RequestThread";
import { Checkbox, Field, Textarea } from "@/components/ui/Field";
import LoadError from "@/components/ui/LoadError";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { formatDateTime, formatDateOn, gel, orderNumber } from "@/lib/format";
import { actionError, withTimeout } from "@/lib/action";
import { cn } from "@/lib/cn";
import {
  FULFILLMENT_LABEL,
  partStatusMeta,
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
  new: "ახალ სტატუსზე დაბრუნება",
  confirmed: "შეკვეთის დადასტურება",
  shipped: "გაგზავნილად მონიშვნა",
  delivered: "მიწოდებულად მონიშვნა",
};

/* „შემდეგი ნაბიჯი": ერთი წინადადება ბარათში, მიმდინარე სტატუსის მიხედვით.

   ღილაკი მხოლოდ მოქმედებას ასახელებს და არა იმას, როდის უნდა დააჭიროს.
   ვენდორს კი ზუსტად ეს სჭირდება: „გაგზავნილად მონიშვნა" ფიზიკურ ამბავს
   აღნიშნავს და არა პანელის რიგით შემდეგ ნაბიჯს, ხოლო ნაადრევი დაჭერა
   მყიდველს ამანათის ცრუ მოლოდინში ტოვებს. */
const nextStepHint: Record<ProgressStatus, string> = {
  new: "შემდეგი ნაბიჯი: დაადასტურეთ შეკვეთა, თუ ნივთი გაქვთ და მის გაგზავნას შეძლებთ. მყიდველი ამას ელოდება.",
  confirmed: "შემდეგი ნაბიჯი: როცა ამანათს კურიერს გადასცემთ, მონიშნეთ გაგზავნილად. მყიდველი მაშინვე მიიღებს SMS-ს.",
  shipped: "შემდეგი ნაბიჯი: როცა მყიდველი ამანათს მიიღებს, მონიშნეთ მიწოდებულად. აქედან იწყება 14-დღიანი დაბრუნების ვადა.",
  delivered: "შეკვეთა დასრულებულია. თანხა ჩაბარებიდან 14 დღის შემდეგ გახდება გადარიცხვისთვის ხელმისაწვდომი, თუ მყიდველი ნივთს არ დააბრუნებს.",
};

/* დამადასტურებელი ფანჯარა ყოველ ნაბიჯზე.

   ეს ფორმალობა არ არის: სამივე ნაბიჯი რაღაცას ამოძრავებს, რაც უკან აღარ
   ბრუნდება. დადასტურება მყიდველს შეტყობინებას უგზავნის, „გაგზავნილი"
   მას ფასიან SMS-ს უგზავნის, „მიწოდებული" კი 14-დღიან ვადას იწყებს, ანუ
   დაბრუნების უფლებასაც და ვენდორის თანხის მომწიფებასაც. ვენდორს
   ერთნაბიჯიანი წესი უკან დაბრუნების საშუალებას არ აძლევს (მხოლოდ ადმინს),
   ამიტომ ფანჯარა ამბობს, რა უნდა მოხდეს ფიზიკურად დაჭერამდე, ვინ რას
   მიიღებს, და რომ ეს საბოლოოა. ღილაკზე „OK" კი არა, პასუხი წერია
   („დიახ, გაგზავნილია"), რომ ადამიანმა კითხვას უპასუხოს და არა ფანჯარას. */
function stepConfirm(
  status: ProgressStatus,
  order: VendorOrder
): { title: string; description: string; confirmLabel: string } {
  switch (status) {
    case "confirmed":
      return {
        title: "შეკვეთის დადასტურება",
        description:
          "დაადასტურეთ მხოლოდ მაშინ, თუ ნივთი ნამდვილად გაქვთ და მის გაგზავნას შეძლებთ. მყიდველი მიიღებს შეტყობინებას და მეილს „მაღაზიამ შეკვეთა დაადასტურა\". ამ ნაბიჯს თქვენ უკან ვერ დააბრუნებთ. თუ ნივთი არ გაქვთ, დახურეთ ფანჯარა და აირჩიეთ „გაუქმების მოთხოვნა\".",
        confirmLabel: "დიახ, ვადასტურებ",
      };
    case "shipped":
      return {
        title: "ამანათი გაგზავნილია?",
        description:
          "მონიშნეთ მხოლოდ მაშინ, როცა ამანათი უკვე კურიერს გადაეცა. მყიდველი მაშინვე მიიღებს SMS-ს და მეილს „შეკვეთა გზაშია\" და ამანათის მოლოდინს დაიწყებს. გაგზავნილ SMS-ს უკან ვერ დავაბრუნებთ, და ამ ნაბიჯს თქვენ ვერ გააუქმებთ." +
          /* ვადა შეკვეთაზე იყინება ყიდვის მომენტში (`SubOrder.deliveryDays`),
             ამიტომ ის პროფილის ახლანდელ ველს შეიძლება არ ემთხვეოდეს. ტექსტი
             ამას ცხადად ამბობს: ვენდორმა პროფილი შეცვალა, ფანჯარაში ძველი
             რიცხვი დაინახა და ხარვეზი ეგონა. */
          (order.deliveryDays
            ? ` ამ შეკვეთის გაფორმებისას მყიდველისთვის მიწოდების სავარაუდო ვადად განისაზღვრა ${order.deliveryDays} სამუშაო დღე. პროფილში შეცვლილი ვადა გავრცელდება მხოლოდ ახალ შეკვეთებზე.`
            : ""),
        confirmLabel: "დიახ, გაგზავნილია",
      };
    case "delivered":
      return {
        title: "ამანათი ჩაბარდა?",
        description:
          "მონიშნეთ მხოლოდ მაშინ, როცა მყიდველმა ამანათი ხელში მიიღო. ამ მომენტიდან იწყება 14 დღე: მყიდველს შეუძლია ნივთის დაბრუნება, ხოლო თქვენი თანხა ამ ვადის გასვლის შემდეგ გახდება გადარიცხვისთვის ხელმისაწვდომი. ამ ნაბიჯს თქვენ ვერ გააუქმებთ.",
        confirmLabel: "დიახ, ჩაბარდა",
      };
    default:
      return {
        title: stepLabel[status],
        description: "ამ ნაბიჯს თქვენ უკან ვერ დააბრუნებთ.",
        confirmLabel: "დადასტურება",
      };
  }
}

/**
 * ფილტრები სტატუსის და არა მდგომარეობის მიხედვით.
 *
 * სტატუსი ხუთია, ჩანართი ოთხი, და ეს განზრახ არ ემთხვევა. ვენდორი
 * პანელში კითხვით შემოდის „რა მაქვს გასაკეთებელი" და არა „რომელ
 * მდგომარეობაშია ეს ჩანაწერი": `new` და `confirmed` მისთვის ერთი და
 * იგივე საქმეა, ორივე მის ნაბიჯს ელოდება. `delivered` და `cancelled`
 * პირიქით, ორივე დამთავრებულია, ერთი კარგად და მეორე ცუდად, მაგრამ
 * არცერთი აღარ ითხოვს მოქმედებას. სხვაობა ბარათზე ბეჯად ისედაც წერია.
 *
 * ხუთი ცალკე ჩანართი ტელეფონზე ორ რიგად ჩამოჯდებოდა და ვენდორს
 * ყოველ ჯერზე აარჩევინებდა იქ, სადაც არჩევანი არ სჭირდება.
 */
type TabId = "todo" | "shipped" | "done" | "all";

/* `match: null` ნიშნავს „ყველა" და არა „არცერთი". ცხადი ტიპი აქ
   აუცილებელია: `as const`-ით თითოეული სია საკუთარ ლიტერალურ ტიპად
   იქცევა და მათი გაერთიანება `includes`-ს `never`-ად ავიწროებს. */
const TABS: { id: TabId; label: string; match: FulfillmentStatus[] | null }[] = [
  { id: "todo", label: "გასაკეთებელი", match: ["new", "confirmed"] },
  { id: "shipped", label: "გზაშია", match: ["shipped"] },
  { id: "done", label: "დასრულებული", match: ["delivered", "cancelled"] },
  { id: "all", label: "ყველა", match: null },
];

export default function VendorOrdersPage() {
  const [loadedAt, setLoadedAt] = useState(Date.now);
  const { firebaseUser } = useAuth();
  const [orders, setOrders] = useState<VendorOrder[]>([]);
  const [loading, setLoading] = useState(true);
  /* სია ვერ ჩაიტვირთა. ცალკე მდგომარეობაა, რომ ჩავარდნა ცარიელ სიად
     არ ჩაითვალოს: „შეკვეთები არ არის" ვენდორს მშვიდად ტოვებს მაშინ, როცა
     შეკვეთა შეიძლება ელოდებოდეს. */
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  /* `null` ნიშნავს „ჯერ არ აურჩევია" და არა „ყველა".

     განსხვავება არსებითია: სანამ ვენდორს ხელი არ უხლია, ჩანართი
     გასაკეთებელზე იხსნება, თუ იქ რამე დგას. სწორედ ამისთვის მოდის ის
     პანელში. მაგრამ ამის ეფექტში დაყენება ორ რამეს გააფუჭებდა: ერთი
     ზედმეტი გადახატვა და, რაც უფრო ცუდია, არჩეული ჩანართი შეკვეთების
     ჩატვირთვისას უკან გადაბრუნდებოდა. ამიტომ პირველი არჩევანი აქ გამოითვლება.
     წარმატებული მოქმედების შემდეგ ჩანართი ფიქსირდება, რომ ბოლო
     გასაკეთებლის გაგზავნამ ეკრანი სხვაგან არ გადაიყვანოს. */
  const [tab, setTab] = useState<TabId | null>(null);
  /* შეცვლილი ბარათი რჩება თავის ადგილზე ჩანართის შეცვლამდე. */
  const [retained, setRetained] = useState<Set<string>>(new Set());
  /* რომელ შეკვეთაზეა გაუქმების ფანჯარა გახსნილი. `null` ნიშნავს დახურულს. */
  const [cancelling, setCancelling] = useState<VendorOrder | null>(null);
  /* რომელ შეკვეთაზე ჩავარდა მოქმედება და რატომ. შეკვეთასთან ერთად
     ინახება, რომ შეცდომა იმავე ბარათში გამოჩნდეს, სადაც ღილაკს დააჭირეს,
     და არა გვერდის თავში, სადაც გრძელ სიაში ის ვერავინ დაინახავდა. */
  const [failed, setFailed] = useState<{ orderId: string; message: string } | null>(null);
  /* რომელ დაბრუნებას ადასტურებს მაღაზია ახლა და რას ამბობს: ეთანხმება თუ
     არა თანხის დაბრუნებას. არჩევანი ცარიელი იწყება: წინასწარ მონიშნული
     „ვეთანხმები" ერთი დაჭერით დავასაც თანხმობად ჩაწერდა. */
  const [receiving, setReceiving] = useState<VendorOrder | null>(null);
  const [verdict, setVerdict] = useState<"agree" | "dispute" | null>(null);
  const [verdictNote, setVerdictNote] = useState("");
  /* რომელ ნაბიჯს ადასტურებს ვენდორი ახლა. `null` ნიშნავს დახურულ ფანჯარას. */
  const [stepping, setStepping] = useState<{
    order: VendorOrder;
    status: Exclude<FulfillmentStatus, "cancelled">;
  } | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    getVendorOrders(firebaseUser.uid)
      .then((found) => { setOrders(found); setLoadedAt(Date.now()); setLoadError(""); })
      .catch((error) => setLoadError(actionError(error)))
      .finally(() => setLoading(false));
  }, [firebaseUser, attempt]);

  async function advance(
    order: VendorOrder,
    status: Exclude<FulfillmentStatus, "cancelled">
  ) {
    setBusyId(order.orderId);
    setFailed(null);
    try {
      const written = await withTimeout(
        setSubOrderStatus(order.orderId, order.vendorId, status)
      );
      setTab(activeTab);
      setRetained((previous) => new Set(previous).add(order.orderId));
      setOrders((previous) =>
        previous.map((item) =>
          item.orderId === order.orderId
            ? {
                ...item,
                status,
                deliveredAt: written.deliveredAt ?? undefined,
                payoutEligibleAt: written.payoutEligibleAt,
              }
            : item
        )
      );
      setStepping(null);
    } catch (error) {
      setFailed({ orderId: order.orderId, message: actionError(error) });
    } finally {
      setBusyId(null);
    }
  }

  /* გაუქმებას ვენდორი ითხოვს, ატარებს კი ადმინი: შეკვეთა უკვე გადახდილია,
     და ადმინის ერთი დაჭერა მყიდველს თანხას ბანკიდან აბრუნებს. */
  async function askCancel(order: VendorOrder, reason: string) {
    setBusyId(order.orderId);
    setFailed(null);
    try {
      await withTimeout(requestCancel(order.orderId, order.vendorId, reason));
      setOrders((previous) =>
        previous.map((item) =>
          item.orderId === order.orderId
            ? { ...item, cancelRequested: true, cancelRequestedBy: "vendor" as const }
            : item
        )
      );
      setCancelling(null);
    } catch (error) {
      setFailed({ orderId: order.orderId, message: actionError(error) });
    } finally {
      setBusyId(null);
    }
  }

  /* გადაფიქრება ვენდორის ხელშია: ადმინი მაღაზიის მოთხოვნაზე უარს ვეღარ
     ამბობს, რადგან ნივთის გაგზავნას ვერ დააძალებს. */
  async function takeBack(order: VendorOrder) {
    setBusyId(order.orderId);
    setFailed(null);
    try {
      await withTimeout(withdrawCancel(order.orderId, order.vendorId));
      setOrders((previous) =>
        previous.map((item) =>
          item.orderId === order.orderId
            ? { ...item, cancelRequested: false, cancelRequestedBy: undefined }
            : item
        )
      );
    } catch (error) {
      setFailed({ orderId: order.orderId, message: actionError(error) });
    } finally {
      setBusyId(null);
    }
  }

  /* მაღაზია ადასტურებს, რომ დაბრუნებული ნივთი მიიღო. თანხას ადმინი
     მხოლოდ ამის შემდეგ აბრუნებს (დამკვეთის შენიშვნა, 30.10.2026): ადრე ამას
     ადმინი ტელეფონით არკვევდა და სისტემაში კვალი არ რჩებოდა. */
  async function confirmReceived(order: VendorOrder, answer: "agree" | "dispute", note: string) {
    setBusyId(order.orderId);
    setFailed(null);
    try {
      await withTimeout(confirmReturnReceived(order.orderId, order.vendorId, answer, note));
      setRetained((previous) => new Set(previous).add(order.orderId));
      setOrders((previous) =>
        previous.map((item) =>
          item.orderId === order.orderId
            ? { ...item, returnConfirmation: { at: Date.now(), verdict: answer, note } }
            : item
        )
      );
      setReceiving(null);
    } catch (error) {
      setFailed({ orderId: order.orderId, message: actionError(error) });
    } finally {
      setBusyId(null);
    }
  }

  const countFor = (match: FulfillmentStatus[] | null) =>
    match === null
      ? orders.length
      : orders.filter((item) => match.includes(item.status)).length;

  /* ნაგულისხმევი ჩანართი: გასაკეთებელი, თუ იქ რამე დგას. თუ არა, ყველა,
     რადგან ცარიელი ეკრანი პასუხად არ ვარგა. */
  const activeTab: TabId = tab ?? (countFor(TABS[0].match) > 0 ? "todo" : "all");
  const activeMatch = TABS.find((item) => item.id === activeTab)?.match ?? null;
  const visible =
    activeMatch === null
      ? orders
      : orders.filter((item) => activeMatch.includes(item.status) || retained.has(item.orderId));

  function changeTab(next: TabId) {
    setRetained(new Set());
    setTab(next);
  }

  return (
    <>
      <PanelHeading
        title="შეკვეთები"
        description="აქ მხოლოდ თქვენი პროდუქტების შეკვეთები ჩანს. მყიდველს თავად დაუკავშირდით მიტანის დასაზუსტებლად."
      />

      {/* ჩანართები მხოლოდ მაშინ, როცა შეკვეთა არსებობს: ცარიელ პანელში
          ოთხი ნული ვენდორს არაფერს ეუბნება. */}
      {!loading && orders.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-1.5">
          {TABS.map((item) => {
            const count = countFor(item.match);
            const current = item.id === activeTab;
            return (
              <button
                key={item.id}
                onClick={() => changeTab(item.id)}
                aria-pressed={current}
                className={cn(
                  "tnum rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                  current
                    ? "bg-secondary-600 text-white"
                    : "bg-white text-gray-600 hover:bg-gray-100"
                )}
              >
                {item.label}
                <span className={cn("ml-1.5", current ? "text-white/70" : "text-gray-400")}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <Skeleton className="h-48" />
      ) : loadError ? (
        <LoadError message={loadError} onRetry={() => setAttempt((value) => value + 1)} />
      ) : orders.length === 0 ? (
        <EmptyState
          title="შეკვეთები ჯერ არ არის"
          description="როგორც კი ვინმე შეიძენს თქვენს პროდუქტს, შეკვეთა აქ გამოჩნდება."
        />
      ) : visible.length === 0 ? (
        /* ცარიელი ჩანართი ცარიელ პანელს არ უდრის: აქ შეკვეთები გაქვს,
           უბრალოდ ამ მდგომარეობაში არცერთი არ არის. */
        <EmptyState
          title="ამ ჩანართში შეკვეთა არ არის"
          description={`შეკვეთა შეიძლება სხვა ჩანართში იყოს. ჩანართში „ყველა" ყველა შეკვეთა ჩანს.`}
        />
      ) : (
        <ul className="panel-list">
          {visible.map((order) => {
            const step = nextFulfillmentStatus(order.status);
            const busy = busyId === order.orderId;

            const cancelled = order.status === "cancelled";
            const destination = activeMatch !== null && !activeMatch.includes(order.status)
              ? TABS.find((item) => item.match?.includes(order.status))
              : undefined;

            return (
              /* გაუქმებული ბარათი ჩამქრალია და არა წითელი.

                 ის ვენდორს აღარაფერს სთხოვს, ანუ ყურადღების მიპყრობა
                 ზიანია და არა სარგებელი: სიაში ცოცხალ შეკვეთებს შორის
                 წითელი ბლოკი ყოველ ჯერზე თვალს იტაცებდა იმაზე, რაც უკვე
                 დამთავრებულია. ბეჯი სათაურში კი აგრძელებს თქმას, რომ ეს
                 გაუქმებულია. */
              <Card
                as="li"
                key={order.orderId}
                className={cn(
                  "flex flex-col",
                  cancelled && "bg-gray-50/60"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-4">
                  <div>
                    <p className="font-mono text-xs text-gray-400">
                      {orderNumber(order.orderId)}
                    </p>
                    <p className="tnum text-sm text-gray-600">
                      {formatDateTime(order.createdAt)}
                    </p>
                  </div>
                  <Badge tone={statusTone[order.status]}>
                    {partStatusMeta(order).label}
                  </Badge>
                </div>

                {destination && (
                  <div className="border-b border-gray-200 p-4" role="status">
                    <p className="text-sm text-secondary-800">
                      გადავიდა ჩანართში{" "}
                      <button type="button" className="font-semibold underline underline-offset-4" onClick={() => changeTab(destination.id)}>
                        „{destination.label}“
                      </button>
                      . ბარათი აქ ჩანართის შეცვლამდე დარჩება.
                    </p>
                  </div>
                )}

                <div className="grid min-w-0 gap-4 p-4 sm:grid-cols-2">
                  <div className="flex min-w-0 flex-col gap-1.5">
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

                  <div className="flex min-w-0 flex-col gap-1.5">
                    <p className="label-caps text-gray-500">შეკვეთილი</p>
                    <ul className="flex flex-col gap-1">
                      {order.items.map((item) => (
                        <li
                          key={item.productId}
                          className="tnum flex min-w-0 flex-wrap justify-between gap-3 text-sm text-gray-700"
                        >
                          <span className="min-w-0 flex-1 break-words">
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

                {/* ნიშნები ციფრების წინ.

                    ციფრები ადრეც სწორი იყო, ეკრანი კი ტყუოდა: „მიტანა
                    10.00" საკომისიოს გვერდით იდგა, საკომისიოს მინუსი
                    ეწერა, მიტანას არაფერი, და ვენდორი ბუნებრივად
                    კითხულობდა მასაც ხარჯად. ეს ცოცხალ ტესტზე გამოჩნდა:
                    ფაუნდერმა იკითხა, 35 ლარიან ნივთზე მიტანა რატომ
                    აკლდება.

                    სინამდვილეში მიტანას მყიდველი იხდის და ის ვენდორს
                    **ემატება**, რადგან კურიერსაც ვენდორი უხდის. საკომისიო
                    კი მხოლოდ ნივთს ეხება და არა მიტანას. ორივე ახლა
                    ცხადად წერია, სიტყვითაც და ნიშნითაც. */}
                <div className="tnum flex flex-col gap-1 border-t border-gray-200 bg-gray-50 p-4 text-sm">
                  <div className="flex justify-between text-gray-600">
                    <span>პროდუქტის გაყიდვა</span>
                    <span>{gel(order.itemsTotal)}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>საკომისიო ({order.commissionPercent}%)</span>
                    <span className="text-primary-600">
                      −{gel(order.commissionAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>
                      მიტანა
                      <span className="text-gray-400"> · კურიერისთვის</span>
                    </span>
                    <span className="text-mint-700">
                      +{gel(order.deliveryFee)}
                    </span>
                  </div>
                  {/* გაუქმებულზე ჯამი გადახაზულია და ნულს ამბობს.

                      აქამდე ის ისევ „დაგრჩებათ 41.50"-ს წერდა, რაც
                      გაუქმების შემდეგ უბრალოდ ტყუილია: ბალანსიდან ეს
                      თანხა უკვე ჩამოიჭრა (გაზომილია, `pendingBalance`
                      ნულზე ჩამოვიდა). ფულის ეკრანი ვერაფერს დაპირდება
                      ისეთს, რაც აღარ მოვა. */}
                  <div className="mt-1 flex justify-between border-t border-gray-200 pt-2 font-semibold">
                    {/* იგივე სიტყვა, რაც ფინანსების ცხრილში: ერთი და იმავე
                        რიცხვს ორ ეკრანზე ორი სახელი არ უნდა ჰქონდეს. */}
                    <span className={cancelled ? "text-gray-500" : "text-mint-700"}>
                      {cancelled ? order.returnReceivedAt ? "დაბრუნდა, თანხა არ ირიცხება" : "გაუქმდა, თანხა არ ირიცხება" : "დაგრჩებათ"}
                    </span>
                    <span className={cancelled ? "text-gray-400 line-through" : "text-mint-700"}>
                      {gel(order.vendorEarnings)}
                    </span>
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
                    {/* შედეგს არ ჰპირდება: ადმინს მყიდველის მოთხოვნაზე
                        უარის თქმაც შეუძლია (j6-flows F9). */}
                    {/* პასუხის მიხედვით: თანხმობაზე შედეგი ცნობილია, დავაზე
                        კი გადაწყვეტილება ადმინისაა და ტექსტი მას არ ჰპირდება. */}
                    {order.returnConfirmation?.verdict === "agree" ? (
                      <Notice tone="success">
                        ნივთის მიღება დაადასტურეთ{" "}
                        {formatDateTime(order.returnConfirmation.at)} და
                        დაბრუნებას დაეთანხმეთ. ადმინისტრატორი მყიდველს თანხას
                        დაუბრუნებს და ბალანსს {gel(order.vendorEarnings)}{" "}
                        დააკლდება.
                      </Notice>
                    ) : order.returnConfirmation ? (
                      <Notice tone="pending">
                        ნივთის მიღება დაადასტურეთ{" "}
                        {formatDateTime(order.returnConfirmation.at)} და დაწერეთ,
                        რომ თანხის დაბრუნებას არ ეთანხმებით. ადმინისტრაცია
                        მიმოწერაში ორივე მხარეს მოისმენს და გადაწყვეტს. თუ
                        თანხა მაინც დაბრუნდება, ბალანსს{" "}
                        {gel(order.vendorEarnings)} დააკლდება.
                      </Notice>
                    ) : (
                      <Notice tone="pending">
                        მყიდველმა ნივთის დაბრუნება მოითხოვა. დეტალები
                        ქვემოთ, მიმოწერაში შეთანხმდება. როცა ნივთი მოგივათ,
                        დააჭირეთ „ნივთი დამიბრუნდა": თანხა მყიდველს ამის
                        შემდეგ დაუბრუნდება, ბალანსიც მხოლოდ მაშინ შემცირდება.
                      </Notice>
                    )}
                    {/* ვისი სიტყვაა, ეწერება: ცოცხალ ტესტზე „მიზეზი:"
                        მაღაზიის ჩანაწერად წაიკითხეს, ის კი მყიდველისა იყო. */}
                    {order.returnReason && (
                      <p className="rounded-md bg-gray-50 px-3 py-2 text-sm leading-relaxed text-gray-700">
                        მყიდველის მიზეზი: {order.returnReason}
                      </p>
                    )}
                    {order.returnConfirmation?.note && (
                      <p className="rounded-md bg-gray-50 px-3 py-2 text-sm leading-relaxed text-gray-700">
                        თქვენი პასუხი: {order.returnConfirmation.note}
                      </p>
                    )}
                    {!order.returnConfirmation && order.status !== "cancelled" && (
                      <Button
                        size="sm"
                        className="w-fit"
                        disabled={busyId === order.orderId}
                        onClick={() => {
                          setVerdict(null);
                          setVerdictNote("");
                          setFailed(null);
                          setReceiving(order);
                        }}
                      >
                        ნივთი დამიბრუნდა
                      </Button>
                    )}
                  </div>
                ) : order.cancelRequested ? (
                  /* მყიდველის მოთხოვნაზე ვენდორს ერთი რამ უნდა ეწეროს: ნუ
                     გააგზავნის. სერვერი გაგზავნას ისედაც აღარ გაატარებს. */
                  <div className="flex flex-col gap-2 border-t border-gray-200 p-4">
                    {/* მყიდველის მოთხოვნაზე შედეგს არ ვჰპირდებით: ადმინს უარის
                        თქმაც შეუძლია (j6-flows F9). საკუთარ მოთხოვნაზე კი
                        შედეგი ცნობილია: ადმინი მაღაზიის გაუქმებაზე უარს არ
                        ამბობს, ანუ ტექსტი ზუსტად ასახელებს, რა მოხდება, და
                        გადაფიქრების გზასაც აჩვენებს. */}
                    <Notice tone="pending">
                      {order.cancelRequestedBy === "buyer"
                        ? "მყიდველმა გაუქმება მოითხოვა. სანამ ადმინისტრატორი მოთხოვნას განიხილავს, ნუ გააგზავნით. თუ ის მოთხოვნას უარყოფს, გაგზავნა ისევ გაიხსნება; შედეგს შეტყობინებით გაიგებთ."
                        : `გაუქმების მოთხოვნა გაგზავნილია. მყიდველს ეცნობა, რომ ამ ნაწილს ვერ მიიღებს. ადმინისტრატორი მას თანხას დაუბრუნებს, მარაგი დაგიბრუნდებათ და ბალანსს ${gel(order.vendorEarnings)} დააკლდება.`}
                    </Notice>
                    {order.cancelRequestedBy !== "buyer" && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-fit"
                        disabled={busyId === order.orderId}
                        onClick={() => takeBack(order)}
                      >
                        {busyId === order.orderId
                          ? "მუშავდება"
                          : "მოთხოვნის მოხსნა, შეკვეთას გავაგზავნი"}
                      </Button>
                    )}
                    {order.cancelRequestedBy === "buyer" && order.cancelReason && (
                      <p className="rounded-md bg-gray-50 px-3 py-2 text-sm leading-relaxed text-gray-700">
                        მყიდველის მიზეზი: {order.cancelReason}
                      </p>
                    )}
                  </div>
                ) : (
                  (step || order.status !== "cancelled") && (
                    <div className="flex flex-col gap-3 border-t border-gray-200 p-4">
                      {/* ადმინის უარი მოთხოვნაზე: ვენდორმა უნდა იცოდეს,
                          რატომ გაიხსნა გაგზავნა ისევ და რომ შეკვეთა მან
                          უნდა შეასრულოს. */}
                      {order.rejectedRequest && order.status !== "cancelled" && (
                        <Notice tone="pending">
                          {order.rejectedRequest.by === "vendor"
                            ? "გაუქმების მოთხოვნა არ დაკმაყოფილდა, შეკვეთა უნდა შესრულდეს."
                            : order.rejectedRequest.kind === "return"
                              ? "მყიდველის დაბრუნების მოთხოვნა არ დაკმაყოფილდა, ნივთი მასთან რჩება."
                              : "მყიდველის გაუქმების მოთხოვნა არ დაკმაყოფილდა, შეკვეთა ჩვეულებრივ გააგრძელეთ."}{" "}
                          მიზეზი: {order.rejectedRequest.reason}
                        </Notice>
                      )}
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

                      {order.status !== "cancelled" && (
                        <p className="text-sm leading-relaxed text-gray-600">
                          {order.status === "delivered"
                            ? order.paidOutAt
                              ? "თანხა გადარიცხულია."
                              : order.payoutEligibleAt && order.payoutEligibleAt <= loadedAt
                                ? "ვადა დამდგარია, გადაირიცხება უახლოეს ანგარიშსწორებაზე."
                                : order.payoutEligibleAt
                                  ? `გადარიცხვისთვის ხელმისაწვდომი გახდება ${formatDateOn(order.payoutEligibleAt)}, თუ მყიდველი ნივთს არ დააბრუნებს.`
                                  : nextStepHint.delivered
                            : nextStepHint[order.status as ProgressStatus]}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                      {step && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            setFailed(null);
                            setStepping({ order, status: step });
                          }}
                        >
                          {busy ? "მუშავდება" : stepLabel[step]}
                        </Button>
                      )}
                      {/* ჩაბარებულზე გაუქმება ღილაკად აღარ დგას.

                          ის არ იკრძალება: ნივთი შეიძლება ჩაბარების შემდეგ
                          დაბრუნდეს და მაშინ თანხაც უკან მიდის. მაგრამ
                          დასრულებულ შეკვეთაზე ეს იშვიათი გამონაკლისია და
                          არა ჩვეულებრივი ნაბიჯი, ანუ სხვა ღილაკების
                          გვერდით დგომა მას იმაზე ახლოს აყენებდა, ვიდრე
                          იმსახურებს. ტექსტურ ბმულად ის იპოვება მაშინ,
                          როცა მართლა სჭირდება. */}
                      {order.status === "delivered" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setCancelling(order)}
                          className="text-xs text-gray-500 underline-offset-2 hover:text-sale-700 hover:underline disabled:opacity-55"
                        >
                          გაუქმების მოთხოვნა
                        </button>
                      ) : (
                        order.status !== "cancelled" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => setCancelling(order)}
                          >
                            გაუქმების მოთხოვნა
                          </Button>
                        )
                      )}
                      </div>
                      {failed?.orderId === order.orderId && !cancelling && !stepping && (
                        <Notice>{failed.message}</Notice>
                      )}
                    </div>
                  )
                )}

                {/* მიმოწერა მოთხოვნაზე. ღია მოთხოვნაზე ყოველთვის ჩანს,
                    დახურულზე მხოლოდ მაშინ, თუ წერილი დარჩა. გახსნისას
                    იკითხება, რომ სია ყოველ ბარათზე წინასწარ არ წაიკითხოს. */}
                {((order.status !== "cancelled" && (order.returnRequested || order.cancelRequested)) ||
                  (order.messageCount ?? 0) > 0) && (
                  <div className="border-t border-gray-200 p-4">
                    <RequestThread
                      viewer="vendor"
                      names={{ buyer: order.customerName || "მყიდველი", vendor: "მაღაზია" }}
                      count={order.messageCount ?? 0}
                      load={() => loadThread("vendor", order.orderId, order.vendorId)}
                      send={(text, photos) => sendThreadMessage("vendor", order.orderId, order.vendorId, text, photos)}
                    />
                  </div>
                )}
              </Card>
            );
          })}
        </ul>
      )}

      {/* ერთი ფანჯარა მთელ სიაზე და არა თითო ბარათზე: ღია ერთდროულად
          მხოლოდ ერთი შეიძლება იყოს, ასლები კი ოცდაორ შეკვეთაზე ოცდაორ
          გამოუყენებელ `<dialog>`-ს ნიშნავდა. */}
      <ConfirmDialog
        open={cancelling !== null}
        title="შეკვეთის გაუქმების მოთხოვნა"
        description={
          cancelling
            ? `#${orderNumber(cancelling.orderId)}. მყიდველს მაშინვე ეცნობება, რომ ამ ნაწილს ვერ მიიღებს, და ადმინისტრატორი მას თანხას დაუბრუნებს. მარაგი დაგიბრუნდებათ, ბალანსს ${gel(cancelling.vendorEarnings)} დააკლდება. ხშირი გაუქმება მაღაზიის შეჩერების საფუძველია (წესები, 15.1).`
            : undefined
        }
        prompt={{
          label: "გაუქმების მიზეზი",
          hint: "ამ ტექსტს ადმინისტრატორი დაინახავს",
          placeholder: "მაგალითად: ნივთი საწყობში აღარ არის",
          required: true,
        }}
        confirmLabel="მოთხოვნის გაგზავნა"
        cancelLabel="დახურვა"
        tone="danger"
        busy={busyId === cancelling?.orderId}
        error={
          cancelling && failed?.orderId === cancelling.orderId
            ? failed.message
            : undefined
        }
        onConfirm={(reason) => cancelling && askCancel(cancelling, reason)}
        onCancel={() => {
          setCancelling(null);
          setFailed(null);
        }}
      />

      {/* დაბრუნებული ნივთის მიღება. მაღაზია ორიდან ერთს ირჩევს და
          უთანხმოებაზე წერს, რატომ: ეს მისი წერილობითი პასუხია (გამყიდველის
          წესები 11.2), რომლითაც ადმინი დავას წყვეტს. */}
      <ConfirmDialog
        open={receiving !== null}
        title="ნივთი დამიბრუნდა"
        description={
          receiving
            ? `#${orderNumber(receiving.orderId)}. დაადასტურეთ მხოლოდ მაშინ, როცა ნივთი ხელში გაქვთ. თუ ნაკლი, რაზეც მყიდველი წერს, ნივთს მართლა აქვს, თანხა მას კანონით ბრუნდება. მარაგს ნივთი თავისით არ დაემატება: თუ ის ისევ გასაყიდია, მარაგი თავად შეცვალეთ.`
            : undefined
        }
        confirmLabel="დადასტურება"
        cancelLabel="ჯერ არა"
        busy={busyId === receiving?.orderId}
        error={
          receiving && failed?.orderId === receiving.orderId
            ? failed.message
            : undefined
        }
        confirmDisabled={
          verdict === null || (verdict === "dispute" && !verdictNote.trim())
        }
        onConfirm={() =>
          receiving && verdict && confirmReceived(receiving, verdict, verdictNote.trim())
        }
        onCancel={() => {
          setReceiving(null);
          setFailed(null);
        }}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-gray-800">
            ეთანხმებით თანხის დაბრუნებას?
          </legend>
          <Checkbox
            type="radio"
            name="return-verdict"
            checked={verdict === "agree"}
            onChange={() => setVerdict("agree")}
          >
            ვეთანხმები: ნივთი წესრიგშია, ან ნაკლი, რაზეც მყიდველი წერს, მართლა აქვს
          </Checkbox>
          <Checkbox
            type="radio"
            name="return-verdict"
            checked={verdict === "dispute"}
            onChange={() => setVerdict("dispute")}
          >
            არ ვეთანხმები: ნივთი მყიდველთან დაზიანდა ან რამე აკლია
          </Checkbox>
        </fieldset>
        <Field
          label={verdict === "dispute" ? "რატომ არ ეთანხმებით" : "შენიშვნა"}
          hint={
            verdict === "dispute"
              ? "აღწერეთ, რა დაზიანდა ან რა აკლია. ეს თქვენი წერილობითი პასუხია: ადმინისტრაცია მას მყიდველის მიზეზთან ერთად განიხილავს. ფოტო მიმოწერაში დაურთეთ: დავისას ის მთავარი მტკიცებულებაა."
              : "არჩევითია. ამას ადმინისტრატორი დაინახავს."
          }
          required={verdict === "dispute"}
        >
          <Textarea
            rows={3}
            maxLength={500}
            value={verdictNote}
            onChange={(event) => setVerdictNote(event.target.value)}
            placeholder={
              verdict === "dispute"
                ? "მაგალითად: ეკრანი გატეხილია, გაგზავნისას მთელი იყო"
                : "მაგალითად: ყუთი გახსნილია, ნივთი ხელუხლებელია"
            }
          />
        </Field>
      </ConfirmDialog>

      {/* ნაბიჯის დადასტურება. იგივე ერთი ფანჯარა მთელ სიაზე, იმავე
          მიზეზით, რაც გაუქმების ფანჯარას აქვს ზემოთ. */}
      {(() => {
        const copy = stepping ? stepConfirm(stepping.status, stepping.order) : null;
        return (
          <ConfirmDialog
            open={stepping !== null}
            title={copy?.title ?? ""}
            description={copy?.description}
            confirmLabel={copy?.confirmLabel ?? "დადასტურება"}
            cancelLabel="ჯერ არა"
            busy={busyId === stepping?.order.orderId}
            error={
              stepping && failed?.orderId === stepping.order.orderId
                ? failed.message
                : undefined
            }
            onConfirm={() => stepping && advance(stepping.order, stepping.status)}
            onCancel={() => {
              setStepping(null);
              setFailed(null);
            }}
          />
        );
      })()}
    </>
  );
}
