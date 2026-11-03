"use client";

import { Fragment, useEffect, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  collection,
  doc,
  getDocFromServer as getDoc,
  getDocsFromServer as getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
} from "firebase/firestore";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/context/AuthContext";
import { getOrderStats, type OrderStats } from "@/services/admin";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import LoadError from "@/components/ui/LoadError";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import RequestThread from "@/components/orders/RequestThread";
import { loadThread, sendThreadMessage } from "@/services/orders";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  SectionHeading,
  Skeleton,
} from "@/components/ui/Surface";
import { Checkbox, Input } from "@/components/ui/Field";
import { formatDate, formatDateTime, gel, orderNumber } from "@/lib/format";
import { partStatusMeta } from "@/lib/order-status";
import { useAdminOrderRequests } from "@/context/AdminOrderRequestsContext";
import { actionError, withTimeout } from "@/lib/action";
import { cn } from "@/lib/cn";
import type { CancellationRow } from "@/app/api/admin/orders/cancellations/route";
import type { FulfillmentStatus, Order, PaymentStatus, SubOrder, Vendor } from "@/types";

const fulfillmentTone: Record<
  FulfillmentStatus,
  "neutral" | "pending" | "success" | "info"
> = {
  new: "pending",
  confirmed: "info",
  shipped: "info",
  delivered: "success",
  cancelled: "neutral",
};

const paymentMeta: Record<
  PaymentStatus,
  { label: string; tone: "neutral" | "pending" | "success" | "danger" }
> = {
  pending: { label: "მოლოდინში", tone: "pending" },
  paid: { label: "გადახდილი", tone: "success" },
  failed: { label: "წარუმატებელი", tone: "danger" },
  // ბანკის უარი და მიტოვებული გადახდა ერთი და იგივე არაა
  expired: { label: "ვადაგასული", tone: "neutral" },
  refunded: { label: "დაბრუნებული", tone: "neutral" },
};

/** ერთ გვერდზე რამდენი შეკვეთა ჩამოდის */
const PAGE_SIZE = 50;

/** ერთი შეკვეთის შიგთავსი: ვისგან რა მოდის და რა სტადიაზეა */
interface OrderDetail {
  parts: { sub: SubOrder; vendorName: string }[];
}

/**
 * ერთი შეკვეთის ქვე-შეკვეთები, ვენდორების სახელებით.
 *
 * მხოლოდ გახსნისას იკითხება და არა სიასთან ერთად. სიაში ორმოცდაათი შეკვეთაა,
 * ანუ წინასწარ კითხვა ორმოცდაათჯერ მეტ წაკითხვას ნიშნავდა იმისთვის, რასაც
 * ადმინი დღეში ერთხელ თუ გახსნის.
 */
async function loadOrderDetail(orderId: string): Promise<OrderDetail> {
  const snap = await getDocs(
    collection(db, COLLECTIONS.orders, orderId, COLLECTIONS.subOrders)
  );
  const subs = snap.docs.map((d) => d.data() as SubOrder);

  const vendorNames = new Map<string, string>();
  await Promise.all(
    [...new Set(subs.map((sub) => sub.vendorId))].map(async (vendorId) => {
      const vendor = await getDoc(doc(db, COLLECTIONS.vendors, vendorId));
      if (vendor.exists()) {
        vendorNames.set(vendorId, (vendor.data() as Vendor).businessName);
      }
    })
  );

  return {
    parts: subs.map((sub) => ({
      sub,
      vendorName: vendorNames.get(sub.vendorId) ?? "წაშლილი ვენდორი",
    })),
  };
}

/**
 * ძებნა ტელეფონის ნომრით.
 *
 * ნომერი და არა შეკვეთის ნომერი, რადგან ეს ის შემთხვევაა, როცა მყიდველი
 * რეკავს: შეკვეთის ID მას ხელთ არ აქვს, ტელეფონი კი სწორედ ისაა, საიდანაც
 * გირეკავს. სიაში ID მაინც შემოკლებულია, ანუ მისი აკრეფა ვერც მოხერხდებოდა.
 */
async function searchByPhone(phone: string): Promise<Order[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.orders),
      where("customerPhone", "==", phone),
      orderBy("createdAt", "desc"),
      limit(20)
    )
  );
  return snap.docs.map((d) => ({ ...(d.data() as Order), id: d.id }));
}

/**
 * ჩავარდნილი და ვადაგასული შეკვეთები ნაგულისხმევად არ ჩანს.
 *
 * ისინი **არ იშლება.** დაშლილი ჩავარდნა ნიშნავს იმ ციფრის განადგურებას,
 * რომელიც ბანკის ინტეგრაციისას ყველაზე მეტად დაგვჭირდება: რამდენი გადახდა
 * ვერ შესრულდა. ამიტომ ეს ხედის ფილტრია და არა გასუფთავება: ჩანაწერი რჩება,
 * უბრალოდ ყოველდღიურ სიაში არ ერევა.
 *
 * ფილტრი ბაზის მხარესაა და არა კოდში, თორემ გვერდი ორმოცდაათს კითხულობდა
 * და ეკრანზე ხუთს აჩვენებდა.
 */
const LIVE_STATUSES: PaymentStatus[] = ["paid", "pending", "refunded"];

/** ბოლო შეკვეთები, კურსორით. `after`-ის გარეშე პირველი გვერდია. */
async function loadOrders(after?: QueryDocumentSnapshot, all = false) {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.orders),
      ...(all ? [] : [where("paymentStatus", "in", LIVE_STATUSES)]),
      orderBy("createdAt", "desc"),
      ...(after ? [startAfter(after)] : []),
      limit(PAGE_SIZE)
    )
  );
  return {
    orders: snap.docs.map((doc) => ({ ...(doc.data() as Order), id: doc.id })),
    cursor: snap.docs.at(-1),
    hasMore: snap.size === PAGE_SIZE,
  };
}

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<OrderStats | null>(null);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | undefined>();
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  /* „მეტის ჩვენების" შეცდომა, ღილაკის გვერდით */
  const [moreError, setMoreError] = useState("");

  /* გახსნილი შეკვეთა და უკვე წაკითხული შიგთავსი. ქეში იმისთვის, რომ
     დახურვა-გახსნა ყოველ ჯერზე ხელახლა არ იხდიდეს წაკითხვებს. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, OrderDetail>>({});
  const [detailBusy, setDetailBusy] = useState<string | null>(null);

  const [phone, setPhone] = useState("");
  const [found, setFound] = useState<Order[] | null>(null);
  const [searching, setSearching] = useState(false);

  const [showAll, setShowAll] = useState(false);

  /* ჩავარდნა ცალკე ინახება და ცარიელ მდგომარეობად აღარ ითარგმნება.
     ადრე აქ `.catch(() => {})` იდგა და შედეგი ის იყო, რომ სია ცარიელი
     რჩებოდა და ეკრანზე ეწერა „შეკვეთები ჯერ არ არის". ეს ტყუილია: შეკვეთა
     ბაზაში იყო, უბრალოდ აგრეგაციას ინდექსი აკლდა. ადმინი ხედავდა მშვიდ
     ეკრანს და არა პრობლემას, ანუ ხარვეზი თავად ინტერფეისს დაემალა. */
  const [loadFailed, setLoadFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [searchError, setSearchError] = useState("");
  const [detailError, setDetailError] = useState("");

  useEffect(() => {
    /* დროშა მხოლოდ პასუხის მოსვლისას იწერება და არა ეფექტის სხეულში:
       ეფექტში სინქრონული `setState` ლინტის წესს არღვევს. */
    Promise.all([loadOrders(undefined, showAll), getOrderStats()])
      .then(([page, counts]) => {
        setOrders(page.orders);
        setCursor(page.cursor);
        setHasMore(page.hasMore);
        setStats(counts);
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, [showAll, revision]);

  async function refresh() {
    setDetails({});
    setRevision((value) => value + 1);
    if (openId) {
      try {
        const detail = await loadOrderDetail(openId);
        setDetails((previous) => ({ ...previous, [openId]: detail }));
        setDetailError("");
      } catch { setDetailError("შეკვეთის დეტალები ვერ განახლდა. სცადეთ ხელახლა."); }
    }
    if (found !== null && phone.trim()) {
      try { setFound(await searchByPhone(phone.trim())); setSearchError(""); }
      catch { setSearchError("ძებნის შედეგი ვერ განახლდა. სცადეთ ძებნა ხელახლა."); }
    }
  }

  async function showMore() {
    if (!cursor) return;
    setLoadingMore(true);
    setMoreError("");
    try {
      const page = await withTimeout(loadOrders(cursor, showAll));
      setOrders((previous) => [...previous, ...page.orders]);
      setCursor(page.cursor);
      setHasMore(page.hasMore);
    } catch (error) {
      setMoreError(actionError(error));
    } finally {
      setLoadingMore(false);
    }
  }

  async function toggle(orderId: string) {
    if (openId === orderId) {
      setOpenId(null);
      return;
    }
    setOpenId(orderId);
    if (details[orderId]) return;
    await readDetail(orderId);
  }

  async function readDetail(orderId: string) {
    setDetailBusy(orderId);
    setDetailError("");
    try {
      const detail = await loadOrderDetail(orderId);
      setDetails((previous) => ({ ...previous, [orderId]: detail }));
    } catch {
      setDetailError("შეკვეთის დეტალები ვერ ჩაიტვირთა. სცადეთ ხელახლა.");
    } finally {
      setDetailBusy(null);
    }
  }

  async function runSearch() {
    const value = phone.trim();
    if (!value) {
      setFound(null);
      return;
    }
    setSearching(true);
    setSearchError("");
    try {
      setFound(await searchByPhone(value));
    } catch {
      setSearchError("ძებნა ვერ შესრულდა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.");
    } finally {
      setSearching(false);
    }
  }

  // ძებნის შედეგი სიას ცვლის და არა ემატება, თორემ ორი სია ერთმანეთში ირევა
  const visible = found ?? orders;

  return (
    <>
      <PanelHeading
        title="შეკვეთები"
        description="ყველა ტრანზაქცია პლატფორმაზე. თანხა თქვენს საბანკო ანგარიშზე შემოდის."
      />

      <CancellationQueue onChanged={refresh} />

      {loading ? (
        <Skeleton className="h-48" />
      ) : loadFailed ? (
        <LoadError onRetry={() => setRevision((value) => value + 1)} />
      ) : orders.length === 0 ? (
        <EmptyState title="შეკვეთები ჯერ არ არის" />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              label="ბრუნვა"
              value={gel(stats?.revenue ?? 0)}
              tone="success"
            />
            <StatTile
              label="გადახდილი"
              value={String(stats?.paid ?? 0)}
              tone="info"
            />
            <StatTile label="სულ შეკვეთა" value={String(stats?.total ?? 0)} />
          </div>

          {/* ძებნა ნომრით: მყიდველი რეკავს და შეკვეთის ID მას არ აქვს */}
          <form onSubmit={(event) => { event.preventDefault(); void runSearch(); }} className="flex flex-wrap items-end gap-2">
            <Input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="მყიდველის ნომერი, მაგალითად 555123456"
              className="max-w-xs"
              inputMode="tel"
            />
            <Button type="submit" variant="outline" size="sm" disabled={searching}>
              {searching ? "იძებნება" : "ძებნა"}
            </Button>
            {found !== null && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFound(null);
                  setPhone("");
                }}
              >
                სრული სია
              </Button>
            )}

            {/* ძებნისას ჩამრთველი აზრს კარგავს: ნომრით ნაპოვნი ყველა
                შეკვეთა ისედაც ჩანს, სტატუსის მიუხედავად. */}
            {found === null && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setLoading(true);
                  setOpenId(null);
                  setShowAll((previous) => !previous);
                }}
              >
                {showAll ? "ჩავარდნილების დამალვა" : "ჩავარდნილების ჩვენება"}
              </Button>
            )}
          </form>

          {found !== null && (
            <p className="tnum text-sm text-gray-600">
              ნაპოვნია {found.length} შეკვეთა ამ ნომერზე.
            </p>
          )}

          {searchError && <LoadError message={searchError} onRetry={runSearch} busy={searching} />}
          {detailError && <LoadError message={detailError} onRetry={() => { if (openId) void readDetail(openId); }} busy={detailBusy !== null} />}

          <Card className="overflow-x-auto">
            <table className="w-full min-w-2xl text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-left">
                <tr className="label-caps text-gray-500">
                  <th className="p-3 font-semibold">შეკვეთა</th>
                  <th className="p-3 font-semibold">მყიდველი</th>
                  <th className="p-3 text-center font-semibold">ვენდორი</th>
                  <th className="p-3 text-right font-semibold">თანხა</th>
                  <th className="p-3 font-semibold">გადახდა</th>
                </tr>
              </thead>
              <tbody className="tnum">
                {visible.map((order) => {
                  const meta = paymentMeta[order.paymentStatus];
                  const open = openId === order.id;
                  return (
                    <Fragment key={order.id}>
                      <tr
                        onClick={() => toggle(order.id)}
                        className="cursor-pointer border-b border-gray-100 last:border-0 hover:bg-gray-50"
                      >
                        <td className="p-3">
                          <p className="flex items-center gap-1 font-mono text-xs text-gray-500">
                            {open ? (
                              <ChevronDown size={14} />
                            ) : (
                              <ChevronRight size={14} />
                            )}
                            {orderNumber(order.id)}
                          </p>
                          <p className="text-xs text-gray-400">
                            {formatDate(order.createdAt)}
                          </p>
                        </td>
                        <td className="p-3">
                          <p className="text-gray-900">{order.customerName}</p>
                          <p className="text-xs text-gray-500">
                            {order.customerPhone}
                          </p>
                        </td>
                        <td className="p-3 text-center text-gray-600">
                          {order.vendorIds.length}
                        </td>
                        <td className="p-3 text-right font-semibold text-gray-900">
                          {gel(order.totalAmount)}
                        </td>
                        <td className="p-3">
                          <Badge tone={meta.tone}>{meta.label}</Badge>
                        </td>
                      </tr>
                      {open && (
                        <tr className="border-b border-gray-100 last:border-0">
                          <td colSpan={5} className="bg-gray-50 p-4">
                            <OrderDetailPanel
                              order={order}
                              detail={details[order.id]}
                              loading={detailBusy === order.id}
                              failed={!!detailError && openId === order.id}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </Card>

          {/* რიცხვი ტექსტში იმიტომ წერია, რომ ეკრანზე ნაჩვენები რაოდენობა
              ზედა ფილაში დაწერილ ჯამს არ ეწინააღმდეგებოდეს. */}
          {hasMore && (
            <div className="flex flex-col items-center gap-2">
              {/* ფილტრის დროს ჯამთან შედარება ცრუ სურათს ხატავს: ზედა ფილა
                  ყველა შეკვეთას ითვლის, სია კი მხოლოდ ცოცხალს აჩვენებს. */}
              <p className="tnum text-sm text-gray-500">
                {showAll
                  ? `ნაჩვენებია ${orders.length} შეკვეთა ${stats?.total ?? 0}-დან`
                  : `ნაჩვენებია ${orders.length} შეკვეთა, ჩავარდნილების გარეშე`}
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={loadingMore}
                onClick={showMore}
              >
                {loadingMore ? "იტვირთება" : "მეტის ჩვენება"}
              </Button>
              {moreError && <Notice>{moreError}</Notice>}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/**
 * გახსნილი შეკვეთის შიგთავსი.
 *
 * ეს ის ეკრანია, რომელიც სჭირდება მაშინ, როცა მყიდველი რეკავს და კითხულობს
 * „ჩემი შეკვეთა სად არის". ამიტომ აქ ერთად წერია ის, რაც სხვაგან სამ ადგილას
 * იყო მიმოფანტული: ვისგან რა მოდის, რომელი ნაწილი რა სტადიაზეა, სად უნდა
 * მივიდეს და აქვს თუ არა რომელიმეს გაუქმების ან დაბრუნების მოთხოვნა.
 */
function OrderDetailPanel({
  order,
  detail,
  loading,
  failed,
}: {
  order: Order;
  detail?: OrderDetail;
  loading: boolean;
  failed: boolean;
}) {
  if (failed && !detail) return <p className="text-sm text-gray-600">დეტალები ვერ ჩაიტვირთა. გამოიყენეთ „ხელახლა ცდა“.</p>;
  if (loading || !detail) return <Skeleton className="h-24" />;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="label-caps text-gray-500">მისამართი</p>
          <p className="text-sm text-gray-800">
            {order.city ? `${order.city}, ` : ""}
            {order.deliveryAddress}
          </p>
          {order.deliveryNote && (
            <p className="mt-1 text-sm text-gray-600">{order.deliveryNote}</p>
          )}
        </div>
        <div>
          <p className="label-caps text-gray-500">კონტაქტი</p>
          <p className="text-sm text-gray-800">{order.customerPhone}</p>
          <p className="text-sm text-gray-600">{order.customerEmail}</p>
        </div>
      </div>

      <ul className="panel-list">
        {detail.parts.map(({ sub, vendorName }) => (
          <Card as="li" key={sub.vendorId} className="flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-gray-900">{vendorName}</p>
              <div className="flex flex-wrap items-center gap-2">
                {sub.cancelRequested && (
                  <Badge tone="pending">გაუქმება მოითხოვა</Badge>
                )}
                {sub.returnRequested && (
                  <Badge tone="info">დაბრუნება მოითხოვა</Badge>
                )}
                <Badge tone={fulfillmentTone[sub.status]}>
                  {partStatusMeta(sub).label}
                </Badge>
              </div>
            </div>

            <ul className="flex flex-col gap-0.5">
              {sub.items.map((item) => (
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

            {/* ფულის სამი რიცხვი ერთად: რა გადაიხადა მყიდველმა, რამდენი
                აიღო პლატფორმამ და რამდენი რჩება ვენდორს. */}
            <dl className="tnum grid grid-cols-3 gap-2 border-t border-gray-100 pt-2 text-sm">
              <div>
                <dt className="text-xs text-gray-500">მიტანა</dt>
                <dd className="text-gray-800">{gel(sub.deliveryFee)}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">
                  საკომისიო {sub.commissionPercent}%
                </dt>
                <dd className="text-gray-800">{gel(sub.commissionAmount)}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-500">ვენდორს</dt>
                <dd className="font-semibold text-gray-900">
                  {gel(sub.vendorEarnings)}
                </dd>
              </div>
            </dl>

            <p className="text-xs text-gray-500">
              {sub.deliveredAt
                ? `ჩაბარდა ${formatDateTime(sub.deliveredAt)}. `
                : ""}
              {sub.paidOutAt
                ? `გადარიცხულია ${formatDate(sub.paidOutAt)}.`
                : sub.awaitingPayout
                  ? !sub.deliveredAt
                    ? "გადარიცხვა შესაძლებელი გახდება ჩაბარებიდან 14 დღის შემდეგ."
                    : sub.payoutEligibleAt
                      ? `გადარიცხვა შესაძლებელი გახდება ${formatDate(sub.payoutEligibleAt)}.`
                      : "გადარიცხვას ელოდება."
                  : "გადარიცხვას არ ელოდება."}
            </p>

            {(sub.cancelReason || sub.returnReason) && (
              <p className="rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-700">
                {sub.returnReason ?? sub.cancelReason}
              </p>
            )}

            {/* მიმოწერა ისტორიაშიც რჩება: დავა შეიძლება მოთხოვნის
                დახურვის შემდეგ დაიწყოს. */}
            {((sub.status !== "cancelled" && (sub.cancelRequested || sub.returnRequested)) ||
              (sub.messageCount ?? 0) > 0) && (
              <RequestThread
                viewer="admin"
                names={{ buyer: order.customerName || "მყიდველი", vendor: vendorName }}
                count={sub.messageCount ?? 0}
                load={() => loadThread("admin", sub.orderId, sub.vendorId)}
                send={(text, photos) => sendThreadMessage("admin", sub.orderId, sub.vendorId, text, photos)}
              />
            )}
          </Card>
        ))}
      </ul>
    </div>
  );
}

/**
 * რა ემართება ვენდორის წილს. უკვე გადარიცხულ წილს ბალანსი აღარ აკლდება,
 * ის ვალად იწერება (j6-admin AD13), და ადმინმა ეს დადასტურებამდე უნდა იცოდეს.
 */
function vendorShare(row: CancellationRow): string {
  return row.paidOut
    ? `ვენდორს ${gel(row.vendorEarnings)} უკვე გადაერიცხა, ამიტომ ეს თანხა ვალად ჩაიწერება და მომდევნო გადარიცხვას გამოაკლდება`
    : `ვენდორის ბალანსს დააკლდება ${gel(row.vendorEarnings)}`;
}

/**
 * გაუქმებისა და დაბრუნების რიგი.
 *
 * გაუქმებას მყიდველი ან ვენდორი ითხოვს, დაბრუნებას მყიდველი. გადახდილ
 * შეკვეთაზე ადმინის დადასტურება ჯერ ბანკში აბრუნებს თანხას და შემდეგ
 * ჩვენს ჩანაწერს ასწორებს. მენიუ და რიგი ერთ წაკითხვას იყენებს.
 *
 * განსხვავება ადმინის ნაბიჯშია და ეკრანზეც ასე წერია: გაუქმებაზე ნივთი ჯერ
 * არ წასულა, დაბრუნებაზე კი ის მყიდველთანაა და ჯერ უკან უნდა მოვიდეს.
 *
 * რიგი ცარიელი რომ იყოს, სექცია საერთოდ არ ჩანს: ცარიელი ბლოკი პანელის
 * თავში ყოველდღიურ ხედს ტვირთავს.
 */
function CancellationQueue({ onChanged }: { onChanged: () => void }) {
  const { firebaseUser } = useAuth();
  const { rows, loading: queueLoading, failed: queueFailed, refresh: refreshRequests } = useAdminOrderRequests();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  /* რომელი ჩანაწერი ელოდება დადასტურებას. ეს ნაბიჯი ფულს ამოძრავებს
     (მარაგი ბრუნდება, ბალანსი იკლებს, მყიდველს თანხა უბრუნდება), ანუ
     შემთხვევითი დაჭერა ძვირი ჯდება. */
  const [selected, setPending] = useState<CancellationRow | null>(null);
  const pending = selected ? rows.find((row) => row.orderId === selected.orderId && row.vendorId === selected.vendorId) ?? selected : null;
  /* ფანჯრის კითხვები. ყოველ გახსნაზე თავიდან იწყება: წინა ჩანაწერზე
     ჩაწერილი გამონაკლისი სხვა ჩანაწერზე ტყუილი იქნებოდა.

     დაბრუნებაზე თანხა მაღაზიის დასტურის შემდეგ ბრუნდება. თუ ის ჯერ არ არის,
     ადმინს შეუძლია მის გარეშე დააბრუნოს, მაგრამ მხოლოდ მიზეზით, რომელიც
     მისი სახელით ინახება (დამკვეთის შენიშვნა, 30.10.2026). */
  const [overrideOn, setOverrideOn] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [manualRefund, setManualRefund] = useState(false);
  /* რა მოხდა ბოლო გატარებაზე. რიგი ხშირად სწორედ ამ ჩანაწერით ცარიელდება
     და სექცია ქრება, ანუ დადასტურება სხვაგან ვერ გამოჩნდებოდა: ცოცხალ
     ტესტზე ფანჯარა დაიხურა, სექცია გაქრა, და ადმინმა ვერ გაიგო, დაბრუნდა
     თუ არა ფული. */
  const [done, setDone] = useState("");
  /* რომელ ჩანაწერზეა უარის ფანჯარა გახსნილი */
  const [rejecting, setRejecting] = useState<CancellationRow | null>(null);

  function open(row: CancellationRow) {
    setOverrideOn(false);
    setOverrideReason("");
    setManualRefund(false);
    setError("");
    setDone("");
    setPending(row);
  }

  async function confirm(row: CancellationRow) {
    if (!firebaseUser) return;
    const key = `${row.orderId}:${row.vendorId}`;
    setBusyKey(key);
    setError("");
    try {
      const token = await firebaseUser.getIdToken();
      const response = await withTimeout(
        fetch("/api/admin/orders/cancellations", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            orderId: row.orderId,
            vendorId: row.vendorId,
            reason: row.reason,
            manualRefund,
            ...(row.kind === "return" && row.returnConfirmation?.verdict !== "agree" && overrideOn
              ? { overrideReason: overrideReason.trim() }
              : {}),
          }),
        })
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "ოპერაცია ვერ შესრულდა");
        /* ბანკს დაბრუნება შეიძლება უკვე გაეგზავნა: ჩანაწერმა ეს უნდა
           იცოდეს, რომ ფანჯარამ „ხელით"-ის წინ გააფრთხილოს. */
        if (response.status === 502 && row.paymentStatus === "paid" && row.bankPaid && !manualRefund) {
          await refreshRequests();
        }
        return;
      }
      const refund = (data as { refund?: { method?: string } | null }).refund;
      const tag = `#${orderNumber(row.orderId)}, ${row.vendorName}`;
      const outcome = row.kind === "return" ? "დაბრუნება დადასტურდა" : "გაუქმდა";
      setDone(
        refund?.method === "bank"
          ? `${tag}: ${outcome}. ბანკმა მყიდველს ${gel(row.refundAmount)} დაუბრუნა. ბარათზე თანხა ბანკის მიხედვით რამდენიმე სამუშაო დღეში გამოჩნდება.`
          : refund?.method === "manual"
            ? `${tag}: ${outcome}. ჩაიწერა, რომ ${gel(row.refundAmount)} manager.bog.ge-ზე ხელით დააბრუნეთ.`
            : refund?.method === "test"
              ? `${tag}: ${outcome}. სატესტო გადახდა იყო, ბანკში ფული არ მოძრაობს.`
              : `${tag}: ${outcome}.`,
      );
      await refreshRequests();
      setPending(null);
      void onChanged();
    } catch (caught) {
      setError(actionError(caught));
    } finally {
      setBusyKey(null);
    }
  }

  /* უარი მოთხოვნაზე. ფული არ მოძრაობს: მოთხოვნა იხურება, მიზეზი კი
     მყიდველს და ვენდორს მიდის და შეკვეთის გვერდზეც ჩანს. */
  async function reject(row: CancellationRow, reason: string) {
    if (!firebaseUser) return;
    const key = `${row.orderId}:${row.vendorId}`;
    setBusyKey(key);
    setError("");
    try {
      const token = await firebaseUser.getIdToken();
      const response = await withTimeout(
        fetch("/api/admin/orders/cancellations", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: "reject",
            orderId: row.orderId,
            vendorId: row.vendorId,
            reason,
          }),
        })
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "ოპერაცია ვერ შესრულდა");
        return;
      }
      setDone(
        `#${orderNumber(row.orderId)}, ${row.vendorName}: მოთხოვნაზე უარი ითქვა, ფული არ მოძრაობს. ${
          row.kind === "return" || row.requestedBy === "buyer"
            ? "მყიდველს SMS-ით ეცნობა, მიზეზი შეკვეთის გვერდზე წერია."
            : "ვენდორს ეცნობა, რომ შეკვეთა უნდა შეასრულოს."
        }`
      );
      await refreshRequests();
      setRejecting(null);
      void onChanged();
    } catch (caught) {
      setError(actionError(caught));
    } finally {
      setBusyKey(null);
    }
  }

  if (rows.length === 0 && !done && !queueLoading && !queueFailed) return null;

  /* ფანჯრის ტექსტი იმაზეა დამოკიდებული, საიდან ბრუნდება ფული. ყოველი
     ვარიანტი ზუსტად ამბობს, რა მოხდება დაჭერისას, რადგან ბანკში დაწყებული
     დაბრუნება უკან აღარ ბრუნდება. */
  const pendingPaid = pending?.paymentStatus === "paid";
  const auto = pendingPaid && pending?.bankPaid && !manualRefund;
  const pendingBusy =
    pending !== null && busyKey === `${pending.orderId}:${pending.vendorId}`;
  /* „ხელით დავაბრუნე" მხოლოდ მაშინ, როცა ავტომატური გზა არ არსებობს ან
     ბანკმა უკვე უარი თქვა. ჩვეულებრივ შემთხვევაში ის მხოლოდ აბნევდა: ცოცხალ
     ტესტზე ადმინმა ვერ გაიგო, რომელს უნდა დაეჭირა. */
  const offerManual =
    pendingPaid && pending !== null && (!pending.bankPaid || pending.refundStarted || Boolean(error));
  /* დაბრუნებაზე მარაგი არ აღდგება: ნივთი მყიდველთან იყო და შეიძლება
     დაზიანებული დაბრუნდეს (cancelSubOrder). ვენდორი მას თავად ამატებს. */
  const stockLine =
    pending?.kind === "return"
      ? "მარაგი არ შეიცვლება: თუ ნივთი ისევ გასაყიდია, ვენდორი მას თავად დაამატებს."
      : "მარაგი დაბრუნდება.";
  const description = pending
    ? [
        `#${orderNumber(pending.orderId)}, ${pending.vendorName}.`,
        !pendingPaid
          ? `შეკვეთა გადახდილი არ არის, ანუ თანხა არსად მოძრაობს. ${stockLine}`
          : auto
            ? `მყიდველს ბანკიდან ავტომატურად დაუბრუნდება ${gel(pending.refundAmount)}, ${vendorShare(pending)}. ${stockLine}`
            : manualRefund
              ? `ბანკს არაფერი გაეგზავნება: ჩაიწერება, რომ ${gel(pending.refundAmount)} manager.bog.ge-ზე ხელით დააბრუნეთ. ${vendorShare(pending)}. ${stockLine}`
              : `ეს გადახდა ბანკთან კავშირის გარეშე მოხდა, ამიტომ ${gel(pending.refundAmount)} ავტომატურად ვერ დაბრუნდება. ნამდვილი გადახდა თუ იყო, დააბრუნეთ manager.bog.ge-ზე და მონიშნეთ ქვემოთ.`,
        "ეს ნაბიჯი უკან აღარ იხსნება.",
      ].join(" ")
    : undefined;

  return (
    <section id="requests" className="mb-8 flex scroll-mt-24 flex-col gap-4" aria-busy={queueLoading}>
      <SectionHeading title="გაუქმება და დაბრუნება" />

      {queueLoading && <p className="text-sm text-gray-600" role="status">მოთხოვნები იტვირთება</p>}
      {queueFailed && <LoadError message="მოთხოვნები სრულად ვერ ჩაიტვირთა. სცადეთ ხელახლა." onRetry={() => void refreshRequests()} />}

      {done && <Notice tone="success">{done}</Notice>}
      {error && !pending && !rejecting && <Notice>{error}</Notice>}

      <ul className="panel-list">
        {rows.map((row) => {
          const key = `${row.orderId}:${row.vendorId}`;
          const paid = row.paymentStatus === "paid";
          const isReturn = row.kind === "return";
          const daysSinceRequest = Math.max(0, Math.floor((now - row.createdAt) / 86_400_000));
          return (
            <Card as="li" key={key} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-gray-900">{row.vendorName}</p>
                  <p className="tnum text-sm text-gray-500">
                    <span className="font-mono text-xs">
                      {orderNumber(row.orderId)}
                    </span>
                    <span className="text-gray-400"> · </span>
                    {row.customerName}
                    <span className="text-gray-400"> · </span>
                    {formatDate(row.createdAt)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {/* ვინ ითხოვს, პირველ რიგში: ადმინის შემდეგი ნაბიჯი
                      სწორედ ამაზეა დამოკიდებული. */}
                  <Badge tone={isReturn ? "info" : "neutral"}>
                    {isReturn
                      ? "მყიდველის დაბრუნება"
                      : row.requestedBy === "buyer"
                        ? "მყიდველის გაუქმება"
                        : "ვენდორის გაუქმება"}
                  </Badge>
                  <Badge tone={paid ? "success" : "pending"}>
                    {paymentMeta[row.paymentStatus].label}
                  </Badge>
                  {row.refundStarted && (
                    <Badge tone="pending">ბანკს უკვე გაეგზავნა</Badge>
                  )}
                  {/* 15.1-ის საფუძველი: რამდენჯერ გააუქმა ამ მაღაზიამ აქამდე */}
                  {!isReturn && row.requestedBy === "vendor" && row.vendorCancelCount > 0 && (
                    <Badge tone={row.vendorCancelCount >= 3 ? "pending" : "neutral"}>
                      მაღაზიას აქამდე {row.vendorCancelCount} გაუქმება აქვს
                    </Badge>
                  )}
                </div>
              </div>

              {isReturn && (
                <p className={cn("tnum text-sm", daysSinceRequest >= 10 ? "text-accent-800" : "text-gray-600")}>
                  მოთხოვნიდან {daysSinceRequest} დღე
                  {daysSinceRequest >= 10 && ": თანხა მოთხოვნიდან 14 დღეში უნდა დაბრუნდეს"}
                </p>
              )}

              {/* მაღაზიის პასუხი: მწვანე მხოლოდ თანხმობაა. უთანხმოება და
                  პასუხის არქონა ყვითელია, რადგან ორივე ადმინის გადაწყვეტილებას
                  ელოდება (ცოცხალ ტესტზე „დაზიანებული" მწვანედ ჩანდა). */}
              {isReturn && (
                <p
                  className={cn(
                    "text-sm",
                    row.returnConfirmation?.verdict === "agree" ? "text-mint-800" : "text-accent-800"
                  )}
                >
                  {!row.returnConfirmation
                    ? "მაღაზიას ნივთის მიღება ჯერ არ დაუდასტურებია."
                    : row.returnConfirmation.verdict === "agree"
                      ? `მაღაზიამ ნივთი მიიღო ${formatDateTime(row.returnConfirmation.at)} და თანხის დაბრუნებას ეთანხმება${
                          row.returnConfirmation.note ? `. შენიშვნა: ${row.returnConfirmation.note}` : ""
                        }`
                      : `მაღაზიამ ნივთი მიიღო ${formatDateTime(row.returnConfirmation.at)}, მაგრამ დაბრუნებას არ ეთანხმება: ${row.returnConfirmation.note}`}
                </p>
              )}

              <ul className="flex flex-col gap-0.5">
                {row.items.map((item) => (
                  <li key={item.productId} className="tnum text-sm text-gray-700">
                    {item.name}
                    <span className="text-gray-400"> × {item.quantity}</span>
                  </li>
                ))}
              </ul>

              <p className="rounded-md bg-gray-50 px-3 py-2 text-sm leading-relaxed text-gray-700">
                {isReturn || row.requestedBy === "buyer" ? "მყიდველის მიზეზი: " : "მაღაზიის მიზეზი: "}
                {row.reason}
              </p>

              {/* დეტალები აქ თანხმდება და არა მხოლოდ ტელეფონით: ზარი
                  კვალს არ ტოვებს (დამკვეთის შენიშვნა, 30.10.2026). */}
              <RequestThread
                viewer="admin"
                names={{ buyer: row.customerName || "მყიდველი", vendor: row.vendorName }}
                count={row.messageCount}
                load={() => loadThread("admin", row.orderId, row.vendorId)}
                send={(text, photos) => sendThreadMessage("admin", row.orderId, row.vendorId, text, photos)}
              />

              {/* ადმინს წინასწარ უნდა ეწეროს, რა მოხდება დაჭერის შემდეგ,
                  და რა რჩება მას ხელით გასაკეთებელი. */}
              <p className="text-sm leading-relaxed text-gray-600">
                {paid ? (
                  <>
                    {row.bankPaid
                      ? "დადასტურებისას მყიდველს ბანკიდან ავტომატურად დაუბრუნდება"
                      : "მყიდველს უნდა დაუბრუნდეს"}
                    <span className="tnum font-semibold text-gray-900">
                      {" "}
                      {gel(row.refundAmount)}
                    </span>
                    , მიტანის ტარიფის ჩათვლით.{" "}
                    {isReturn
                      ? "მარაგი არ შეიცვლება: თუ ნივთი ისევ გასაყიდია, ვენდორი მას თავად დაამატებს."
                      : "მარაგი დაბრუნდება."}
                    {row.paidOut ? (
                      <>
                        {" "}ვენდორს ეს თანხა უკვე გადაერიცხა, ამიტომ
                        <span className="tnum font-semibold text-gray-900">
                          {" "}
                          {gel(row.vendorEarnings)}{" "}
                        </span>
                        ვალად ჩაიწერება და მომდევნო გადარიცხვას გამოაკლდება.
                      </>
                    ) : (
                      <>
                        {" "}ვენდორის ბალანსს
                        <span className="tnum font-semibold text-gray-900">
                          {" "}
                          {gel(row.vendorEarnings)}{" "}
                        </span>
                        დააკლდება.
                      </>
                    )}
                    {!row.bankPaid &&
                      " ეს გადახდა ბანკთან კავშირის გარეშე მოხდა, ამიტომ თანხა ავტომატურად ვერ დაბრუნდება."}
                    {isReturn &&
                      " თანხა ბრუნდება, როცა მაღაზია ნივთს მიიღებს და დაბრუნებას დაეთანხმება, ან თქვენი წერილობითი მიზეზით."}
                  </>
                ) : (
                  isReturn
                    ? "შეკვეთა გადახდილი არ არის, ამიტომ თანხა არ მოძრაობს. მარაგი არ შეიცვლება."
                    : "შეკვეთა გადახდილი არ არის, ამიტომ მხოლოდ მარაგი დაბრუნდება."
                )}
              </p>

              <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3">
                <Button
                  variant="danger"
                  size="sm"
                  disabled={busyKey === key}
                  onClick={() => open(row)}
                >
                  {busyKey === key
                    ? "მუშავდება"
                    : isReturn
                      ? "დაბრუნების დადასტურება"
                      : "გაუქმების დადასტურება"}
                </Button>
                {/* უარი ცალკე ღილაკია და არა ფანჯრის ვარიანტი: ორი
                    საპირისპირო გადაწყვეტილება ერთ ფანჯარაში ერთი
                    შემთხვევითი დაჭერით აირეოდა.

                    მაღაზიის გაუქმებაზე უარი არ არსებობს: ადმინი ვენდორს
                    გაგზავნას ვერ დააძალებს, და უარი მხოლოდ მყიდველის ფულს
                    დააყოვნებდა. სერვერიც ასევე ამბობს უარს. */}
                {(isReturn || row.requestedBy === "buyer") && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busyKey === key}
                    onClick={() => {
                      setError("");
                      setDone("");
                      setRejecting(row);
                    }}
                  >
                    უარი
                  </Button>
                )}
                <a
                  href={`tel:${row.customerPhone}`}
                  className="text-sm text-secondary-700 hover:underline"
                >
                  {row.customerPhone}
                </a>
              </div>
            </Card>
          );
        })}
      </ul>

      {/* დადასტურების ფანჯარა.

          აქამდე ღილაკი პირდაპირ ატარებდა: ერთი დაჭერა მარაგს აბრუნებდა,
          ვენდორის ბალანსს აკლებდა და მყიდველთან თანხის დაბრუნებას
          იწყებდა, ყოველგვარი კითხვის გარეშე. ამ პანელში ეს ერთადერთი
          ნაბიჯია, რომელიც უკან აღარ იხსნება, ანუ სწორედ მას სჭირდება
          შეჩერება ყველაზე მეტად.

          ორივე კითხვა სერვერზეც მოწმდება: დაბრუნება ნივთის დადასტურების
          გარეშე იქაც უარდება. ფანჯარა მხოლოდ იმისთვისაა, რომ ადმინმა
          უარამდე იცოდეს, რას ადასტურებს. */}
      <ConfirmDialog
        open={pending !== null}
        title={
          pending?.kind === "return"
            ? "დაბრუნების დადასტურება"
            : "გაუქმების დადასტურება"
        }
        description={description}
        confirmLabel={
          pending?.kind === "return"
            ? "თანხის დაბრუნება მყიდველისთვის"
            : auto
              ? "დადასტურება და თანხის დაბრუნება"
              : "დადასტურება"
        }
        cancelLabel="დახურვა"
        tone="danger"
        busy={pendingBusy}
        busyLabel={auto ? "ბანკს ვუგზავნით" : "ინახება"}
        confirmDisabled={
          pending?.kind === "return" &&
          pending.returnConfirmation?.verdict !== "agree" &&
          !(overrideOn && overrideReason.trim())
        }
        error={pending && error ? error : undefined}
        onConfirm={() => pending && confirm(pending)}
        onCancel={() => {
          setPending(null);
          setError("");
        }}
      >
        {pending && (
          <div className="flex flex-col gap-3">
            {pending.kind === "return" &&
              (pending.returnConfirmation?.verdict === "agree" ? (
                <Notice tone="success">
                  მაღაზიამ ნივთი მიიღო{" "}
                  {formatDateTime(pending.returnConfirmation.at)} და თანხის
                  დაბრუნებას ეთანხმება
                  {pending.returnConfirmation.note
                    ? `. შენიშვნა: ${pending.returnConfirmation.note}`
                    : ""}
                </Notice>
              ) : (
                <div className="flex flex-col gap-2">
                  {/* თანხმობის გარეშე თანხა მხოლოდ ადმინის წერილობითი
                      მიზეზით ბრუნდება: ორივე შემთხვევაში ეს მისი
                      გადაწყვეტილებაა და ჩანაწერზე მისი სახელით რჩება. */}
                  <Notice tone="pending">
                    {pending.returnConfirmation
                      ? `მაღაზიამ ნივთი მიიღო, მაგრამ დაბრუნებას არ ეთანხმება: ${pending.returnConfirmation.note}. მიმოწერაში მოისმინეთ მყიდველიც. თუ ნაკლი ნივთს თავიდანვე ჰქონდა ან გზაში დაზიანდა, თანხა ბრუნდება (წესები 10.9); თუ მყიდველთან დაზიანდა, თქვით უარი.`
                      : "მაღაზიას ჯერ არ დაუდასტურებია, რომ ნივთი მიიღო. ჩვეულებრივ თანხა მხოლოდ მისი დასტურის შემდეგ ბრუნდება."}
                  </Notice>
                  <Checkbox
                    checked={overrideOn}
                    onChange={(event) => setOverrideOn(event.target.checked)}
                  >
                    მაღაზიის თანხმობის გარეშე ვაბრუნებ
                  </Checkbox>
                  {overrideOn && (
                    <Input
                      aria-label="რატომ ბრუნდება თანხა მაღაზიის თანხმობის გარეშე"
                      value={overrideReason}
                      onChange={(event) => setOverrideReason(event.target.value)}
                      placeholder={
                        pending.returnConfirmation
                          ? "მიზეზი, მაგალითად: ფოტოზე ჩანს, რომ ნაკლი თავიდანვე ჰქონდა"
                          : "მიზეზი, მაგალითად: მყიდველს ფოსტის ქვითარი აქვს, მაღაზია არ პასუხობს"
                      }
                      maxLength={500}
                    />
                  )}
                </div>
              ))}

            {pendingBusy && auto && (
              <Notice tone="info">
                ბანკს ვუგზავნით დაბრუნებას. ეს რამდენიმე წამს გრძელდება,
                ფანჯარას ნუ დახურავთ.
              </Notice>
            )}

            {pendingPaid && pending.refundStarted && (
              <Notice tone="pending">
                ბანკს ეს დაბრუნება უკვე გაეგზავნა, ჩაწერა კი ვერ მოხერხდა.
                ხელახლა დადასტურება უსაფრთხოა: თანხა მეორედ არ დაბრუნდება.
                ხელით ნუ დააბრუნებთ, სანამ manager.bog.ge-ზე არ შეამოწმებთ.
              </Notice>
            )}

            {offerManual && (
              <Checkbox
                checked={manualRefund}
                onChange={(event) => setManualRefund(event.target.checked)}
              >
                თანხა უკვე დავაბრუნე ხელით manager.bog.ge-ზე.
                <span className="block text-gray-500">
                  {pending.bankPaid
                    ? "მონიშნეთ მხოლოდ მაშინ, თუ ავტომატური დაბრუნება ვერ მოხერხდა. მონიშვნისას ბანკს არაფერი გაეგზავნება."
                    : "ბანკი ამ გადახდას ვერ ხედავს, ამიტომ თანხა მხოლოდ იქ ბრუნდება."}
                </span>
              </Checkbox>
            )}
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={rejecting !== null}
        title={rejecting?.kind === "return" ? "დაბრუნებაზე უარი" : "გაუქმებაზე უარი"}
        description={
          rejecting
            ? [
                `#${orderNumber(rejecting.orderId)}, ${rejecting.vendorName}.`,
                rejecting.kind === "return" && rejecting.returnConfirmation
                  ? "ფული არ მოძრაობს. ნივთი უკვე მაღაზიაშია: უარამდე მიმოწერაში შეუთანხმდით, როგორ დაუბრუნდება მყიდველს, რადგან უარის შემდეგ მიმოწერა იკეტება."
                  : "ფული არ მოძრაობს და შეკვეთა ჩვეულებრივ გრძელდება.",
                rejecting.kind === "return" || rejecting.requestedBy === "buyer"
                  ? `მყიდველს SMS მიუვა შეკვეთის ბმულით, მიზეზს იქ ნახავს (ელფოსტა თუ მიუთითა, წერილითაც). საჭიროების შემთხვევაში დაურეკეთ: ${rejecting.customerPhone}.`
                  : "მიზეზს ვენდორი ნახავს, და შეკვეთა მან უნდა შეასრულოს.",
              ].join(" ")
            : undefined
        }
        prompt={{
          label: "უარის მიზეზი",
          hint: "ამ ტექსტს მოთხოვნის ავტორი წაიკითხავს",
          placeholder:
            rejecting?.kind === "return"
              ? "მაგალითად: გახსნილი ჰიგიენური ნივთი უმიზეზოდ არ ბრუნდება"
              : "მაგალითად: ამანათი უკვე კურიერს გადაეცა",
          required: true,
        }}
        confirmLabel="უარის გაგზავნა"
        cancelLabel="დახურვა"
        busy={
          rejecting !== null &&
          busyKey === `${rejecting.orderId}:${rejecting.vendorId}`
        }
        busyLabel="იგზავნება"
        error={rejecting && error ? error : undefined}
        onConfirm={(reason) => rejecting && reject(rejecting, reason)}
        onCancel={() => {
          setRejecting(null);
          setError("");
        }}
      />
    </section>
  );
}
