"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Phone, Star } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getCustomerOrders,
  reorderItems,
  requestBuyerCancel,
  requestReturn,
  type CustomerOrder,
  type CustomerOrderCursor,
} from "@/services/orders";
import { getMyReviewedIds } from "@/services/reviews";
import { getCustomerBookings } from "@/services/bookings";
import ReviewForm from "@/components/reviews/ReviewForm";
import { useCart } from "@/lib/cartStore";
import { Button, ButtonLink } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import LoadError from "@/components/ui/LoadError";
import RequestActionBox from "@/components/orders/RequestActionBox";
import OrderTotals, {
  RefundNote,
  ShopCancelNote,
  sumRefunds,
} from "@/components/orders/OrderTotals";
import {
  Badge,
  Card,
  Container,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { formatDate, formatDateTime, gel, orderNumber } from "@/lib/format";
import {
  partStatusMeta,
  BUYER_PAYMENT_META,
  canBuyerRequestCancel,
  isReturnWindowOpen,
} from "@/lib/order-status";
import type { BookingRequest, BookingStatus } from "@/types";

/** ერთი ნაწილის გასაღები: შეკვეთა და ვენდორი ერთად */
const partKey = (orderId: string, vendorId: string) => `${orderId}/${vendorId}`;

/* სტატუსები მყიდველის ენაზე და არა სისტემისაზე, იხ. `partStatusMeta`.
   შეკვეთის პირადი ბმულის გვერდიც იმავეს კითხულობს. */
const paymentMeta = BUYER_PAYMENT_META;

/* ჯავშნის სტატუსი მყიდველის ენაზე. ვენდორი ხედავს „დაკავშირებულს", რადგან
   ეს მისი მოქმედებაა, მყიდველისთვის კი იგივე „დაგიკავშირდნენ"-ია. */
const bookingMeta: Record<
  BookingStatus,
  { label: string; tone: "neutral" | "pending" | "success" | "danger" }
> = {
  new: { label: "გაგზავნილია", tone: "pending" },
  contacted: { label: "დაგიკავშირდნენ", tone: "neutral" },
  completed: { label: "შესრულებულია", tone: "success" },
  cancelled: { label: "გაუქმებულია", tone: "danger" },
};

export default function CustomerOrdersPage() {
  const { firebaseUser } = useAuth();
  return <CustomerOrders key={firebaseUser?.uid ?? ""} />;
}

function CustomerOrders() {
  const { firebaseUser, loading } = useAuth();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [cursor, setCursor] = useState<CustomerOrderCursor>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  /* დრო სიასთან ერთად ინახება. „გადახდის ვადა ჯერ არ გასულა" დროზეა
     დამოკიდებული, ხოლო რენდერისას დროის კითხვა ნიშნავს, რომ ერთი და იგივე
     მონაცემი ორ რენდერზე ორ სხვადასხვა პასუხს იძლევა. */
  const [data, setData] = useState<{
    orders: CustomerOrder[];
    at: number;
  } | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  /* რომელ ამანათზეა დაბრუნების ფანჯარა გახსნილი */
  const [returning, setReturning] = useState<{ orderId: string; vendorId: string } | null>(null);
  /* რომელ ნაწილზეა გაუქმების ფანჯარა გახსნილი */
  const [cancelling, setCancelling] = useState<{ orderId: string; vendorId: string } | null>(null);
  /* მოთხოვნის შეცდომა ფანჯრის შიგნით. ადრე ის გვერდის თავში იწერებოდა,
     ღია ფანჯრის უკან, და მყიდველი ვერ ხვდებოდა, გაიგზავნა თუ არა მოთხოვნა
     (J6, 1). გვერდის შეტყობინება კალათის ბმულით კალათისთვისაა. */
  const [requestError, setRequestError] = useState("");
  const addToCart = useCart((state) => state.add);
  const [notice, setNotice] = useState("");

  /* რომელ ნივთს აქვს უკვე შეფასება და რომელს წერს ახლა.
     ერთი მოთხოვნა მთელ გვერდზე და არა თითო ნივთზე თითო: ჩავარდნისას
     უბრალოდ ცარიელი სიმრავლე რჩება და ღილაკი ჩანს, რაც უსაფრთხოა.
     მეორედ დაწერას სერვერი ისედაც არ გაატარებს. */
  const [reviewed, setReviewed] = useState<Set<string>>(new Set());
  const [writing, setWriting] = useState<string | null>(null);

  /* ჯავშნები იმავე გვერდზეა და არა ცალკე: მყიდველისთვის „რა ვიყიდე"
     ერთი კითხვაა და არა ორი. თანაც სერვისის შეფასების ერთადერთი
     შესასვლელი სწორედ ესაა, რადგან „შესრულდა" ჯავშანზე წერია. */
  const [bookings, setBookings] = useState<BookingRequest[]>([]);

  useEffect(() => {
    if (loading || !firebaseUser) return;
    let alive = true;
    Promise.all([getCustomerOrders(firebaseUser.uid), getCustomerBookings(firebaseUser.uid)])
      .then(([page, found]) => {
        if (!alive) return;
        setData({ orders: page.orders, at: Date.now() });
        setCursor(page.cursor);
        setBookings(found);
        setError("");
      })
      .catch(() => { if (alive) setError("შეკვეთები ვერ ჩაიტვირთა. შეამოწმეთ კავშირი და სცადეთ ხელახლა."); });
    getMyReviewedIds(firebaseUser.uid)
      .then((found) => { if (alive) setReviewed(found); })
      .catch(() => {});
    return () => { alive = false; };
  }, [firebaseUser, loading, attempt]);

  async function showMore() {
    if (!firebaseUser || !cursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const page = await getCustomerOrders(firebaseUser.uid, cursor);
      setData((current) => current && ({ ...current, orders: [...current.orders, ...page.orders] }));
      setCursor(page.cursor);
    } catch {
      setError("ძველი შეკვეთები ვერ ჩაიტვირთა. სცადეთ ხელახლა.");
    } finally {
      setLoadingMore(false);
    }
  }

  /* ჯავშნები გვიან იტვირთება, ამიტომ ბმულის სამიზნეს მათი გამოჩენის შემდეგ ვეძებთ. */
  useEffect(() => {
    if (loading || !firebaseUser || data === null || bookings.length === 0) return;
    const scrollToBooking = () => {
      const hash = window.location.hash;
      if (!hash.startsWith("#booking-")) return;
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: "center" });
    };
    scrollToBooking();
    window.addEventListener("hashchange", scrollToBooking);
    return () => window.removeEventListener("hashchange", scrollToBooking);
  }, [bookings, data, firebaseUser, loading]);

  /**
   * გაუქმებული ნაწილის ხელახლა შეძენა.
   *
   * ფასი ბაზიდან იკითხება, ანუ ის, რაც კალათაში დაემატება, ნამდვილი
   * მიმდინარე ფასია. რაც ვეღარ დაემატა, ცალკე ითქმის: ჩუმად გამოტოვება
   * ნიშნავდა, რომ მყიდველი კალათაში ნაკლებს იპოვიდა და ვერ გაიგებდა, რატომ.
   */
  async function buyAgain(orderId: string, part: CustomerOrder["parts"][number]) {
    const key = partKey(orderId, part.sub.vendorId);
    setBusyKey(key);
    setNotice("");
    try {
      const result = await reorderItems(part.sub.items);
      for (const item of result.items) {
        addToCart(item, item.quantity);
      }

      const problems = [
        ...result.unavailable.map((name) => `„${name}" აღარ იყიდება`),
        ...result.outOfStock.map((name) => `„${name}" მარაგში აღარ არის`),
      ];

      if (result.items.length === 0) {
        setNotice(
          problems.join(". ") || "ამ შეკვეთის ნივთები ვეღარ მოიძებნა."
        );
      } else if (problems.length > 0) {
        setNotice(
          `${result.items.length} ნივთი კალათაშია. ${problems.join(". ")}.`
        );
      } else {
        setNotice(`${result.items.length} ნივთი კალათაში დაემატა.`);
      }
    } catch {
      setNotice("კალათაში დამატება ვერ მოხერხდა. სცადეთ ხელახლა.");
    } finally {
      setBusyKey(null);
    }
  }

  /* მიზეზი სავალდებულოა: ადმინი მას რიგში კითხულობს და ვენდორსაც ის
     გადაეცემა. მიზეზის გარეშე მოთხოვნა ტელეფონის ზარად იქცევა. */
  async function askReturn(orderId: string, vendorId: string, reason: string) {
    const key = partKey(orderId, vendorId);
    setBusyKey(key);
    setRequestError("");
    try {
      await requestReturn(orderId, vendorId, reason.trim());
      setData((previous) =>
        previous === null
          ? previous
          : {
              ...previous,
              orders: previous.orders.map((order) =>
                order.id !== orderId
                  ? order
                  : {
                      ...order,
                      parts: order.parts.map((part) =>
                        part.sub.vendorId !== vendorId
                          ? part
                          : {
                              ...part,
                              sub: { ...part.sub, returnRequested: true },
                            }
                      ),
                    }
              ),
            }
      );
      setReturning(null);
    } catch (error) {
      setRequestError(
        error instanceof Error ? error.message : "მოთხოვნა ვერ გაიგზავნა. სცადეთ ხელახლა ან დაგვირეკეთ."
      );
    } finally {
      setBusyKey(null);
    }
  }

  /* გაუქმების მოთხოვნა გაგზავნამდე (წესების 9.1). იგივე ფორმა, რაც
     დაბრუნებაზე: მიზეზი სავალდებულოა, ადმინი და მაღაზია მას კითხულობენ. */
  async function askCancel(orderId: string, vendorId: string, reason: string) {
    const key = partKey(orderId, vendorId);
    setBusyKey(key);
    setRequestError("");
    try {
      await requestBuyerCancel(orderId, vendorId, reason.trim());
      setData((previous) =>
        previous === null
          ? previous
          : {
              ...previous,
              orders: previous.orders.map((order) =>
                order.id !== orderId
                  ? order
                  : {
                      ...order,
                      parts: order.parts.map((part) =>
                        part.sub.vendorId !== vendorId
                          ? part
                          : {
                              ...part,
                              sub: {
                                ...part.sub,
                                cancelRequested: true,
                                cancelRequestedBy: "buyer" as const,
                              },
                            }
                      ),
                    }
              ),
            }
      );
      setCancelling(null);
    } catch (error) {
      setRequestError(
        error instanceof Error ? error.message : "მოთხოვნა ვერ გაიგზავნა. სცადეთ ხელახლა ან დაგვირეკეთ."
      );
    } finally {
      setBusyKey(null);
    }
  }

  if (loading) {
    return (
      <Container size="narrow" className="py-10">
        <Skeleton className="h-64" />
      </Container>
    );
  }

  if (!firebaseUser) {
    return (
      <Container size="narrow" className="py-16">
        <EmptyState
          title="შესვლა საჭიროა"
          description="შეკვეთების სანახავად გაიარეთ ავტორიზაცია იმ ანგარიშით, რომლითაც შეიძინეთ."
          action={<ButtonLink href="/login">შესვლა</ButtonLink>}
        />
      </Container>
    );
  }

  if (data === null) {
    return (
      <Container size="narrow" className="py-10">
        {error ? <LoadError message={error} onRetry={() => setAttempt((value) => value + 1)} /> : <Skeleton className="h-64" />}
      </Container>
    );
  }

  const { orders, at } = data;

  /* ცარიელი მდგომარეობა ორივეს ითვლის: ჯავშანი შეკვეთის გარეშეც შეიძლება
     არსებობდეს, ხოლო „შეკვეთები ჯერ არ არის" იმ მშობელს, ვისაც ჯავშანი
     დატოვებული აქვს, პირდაპირ ატყუებდა. */
  if (orders.length === 0 && bookings.length === 0) {
    return (
      <Container size="narrow" className="py-16">
        <EmptyState
          title="შეკვეთები ჯერ არ არის"
          description="როგორც კი პირველ შეკვეთას გააფორმებთ, ის აქ გამოჩნდება მიტანის სტატუსთან ერთად."
          action={<ButtonLink href="/products">პროდუქტების ნახვა</ButtonLink>}
        />
      </Container>
    );
  }

  return (
    <Container size="narrow" className="py-10">
      {error && <LoadError message={error} onRetry={cursor ? showMore : () => setAttempt((value) => value + 1)} busy={loadingMore} />}
      <h1 className="font-display text-3xl font-bold text-gray-900">
        ჩემი შეკვეთები
      </h1>
      {orders.length > 0 && (
        <p className="mt-2 leading-relaxed text-gray-600">
          თითოეული მაღაზია თავის ნაწილს ცალკე გზავნის, ამიტომ სტატუსიც
          ცალკეა. მიტანის დასაზუსტებლად პირდაპირ მაღაზიას დაუკავშირდით.
        </p>
      )}

      {/* შედეგი სიის თავში და არა მწკრივთან: მყიდველი ღილაკის დაჭერის
          შემდეგ კალათისკენ იყურება და არა უკან. */}
      {notice && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Notice tone="info">{notice}</Notice>
          <ButtonLink href="/cart" size="sm" variant="outline">
            კალათის ნახვა
          </ButtonLink>
        </div>
      )}

      <ul className="mt-8 flex flex-col gap-4">
        {orders.map((order) => {
          const payment = paymentMeta[order.paymentStatus];
          /* გადაუხდელი შეკვეთა, რომელსაც ვადა ჯერ არ გასვლია, ისევ
             გადასახდელია. ეს ის შემთხვევაა, როცა მყიდველმა ტაბი დახურა და
             მერე გადაიფიქრა: ხელახლა შეკვეთის აწყობა აღარ სჭირდება. */
          const canStillPay =
            order.paymentStatus === "pending" && (order.expiresAt ?? 0) > at;

          return (
            <Card as="li" key={order.id} className="flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-4">
                <div>
                  <p className="tnum text-sm font-medium text-gray-900">
                    {formatDateTime(order.createdAt)}
                  </p>
                  <p className="font-mono text-xs text-gray-400">
                    {orderNumber(order.id)}
                  </p>
                </div>
                <Badge tone={payment.tone}>{payment.label}</Badge>
              </div>

              <ul className="flex flex-col divide-y divide-gray-100">
                {order.parts.map((part) => {
                  const meta = partStatusMeta(part.sub, true);
                  return (
                    <li
                      key={part.sub.vendorId}
                      className="flex flex-col gap-2.5 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium text-gray-900">
                          {part.vendorName}
                        </p>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>

                      <ul className="flex flex-col gap-1">
                        {part.sub.items.map((item) => {
                          /* შეფასება მხოლოდ ჩაბარებულზე. ღილაკის დამალვა
                             სხვა სტატუსზე თავაზიანობაა: მშობელს ჯერ არ
                             უნახავს ის, რასაც შეაფასებდა. ნამდვილი ბარიერი
                             სერვერზეა და შეკვეთასაც და სტატუსსაც ამოწმებს. */
                          const canReview = part.sub.status === "delivered";
                          const key = `${order.id}/${item.productId}`;
                          const done = reviewed.has(item.productId);
                          return (
                            <li key={item.productId} className="flex flex-col gap-1.5">
                              <div className="tnum flex justify-between gap-3 text-sm text-gray-700">
                                <span className="truncate">
                                  {item.name}
                                  <span className="text-gray-400">
                                    {" "}
                                    × {item.quantity}
                                  </span>
                                </span>
                                <span className="shrink-0">
                                  {gel(item.price * item.quantity)}
                                </span>
                              </div>

                              {canReview &&
                                (done ? (
                                  <p className="flex items-center gap-1 text-xs text-gray-500">
                                    <Star size={12} className="fill-accent-400 text-accent-400" />
                                    შეფასებულია
                                  </p>
                                ) : writing === key ? (
                                  <ReviewForm
                                    targetType="product"
                                    targetId={item.productId}
                                    sourceId={order.id}
                                    targetName={item.name}
                                    onCancel={() => setWriting(null)}
                                    onDone={() => {
                                      setWriting(null);
                                      setReviewed((previous) =>
                                        new Set(previous).add(item.productId)
                                      );
                                    }}
                                  />
                                ) : (
                                  <button
                                    onClick={() => setWriting(key)}
                                    className="flex w-fit items-center gap-1 text-xs text-secondary-700 transition-colors hover:text-secondary-800"
                                  >
                                    <Star size={12} />
                                    შეფასების დატოვება
                                  </button>
                                ))}
                            </li>
                          );
                        })}
                      </ul>

                      {/* ნომერი მხოლოდ მაშინ, როცა შეკვეთა ცოცხალია.
                          გაუქმებულზე დარეკვის შეთავაზება დაცინვაა. */}
                      {part.vendorPhone && part.sub.status !== "cancelled" && (
                        <a
                          href={`tel:${part.vendorPhone}`}
                          className="tnum flex w-fit items-center gap-1.5 text-sm text-secondary-700 hover:underline"
                        >
                          <Phone size={14} />
                          {part.vendorPhone}
                        </a>
                      )}

                      {/* გაუქმებულზე მყიდველს გამოსავალი უნდა ჰქონდეს:
                          თუ ნივთი ისევ იყიდება, კალათაში ერთი დაჭერით
                          ბრუნდება, მიმდინარე ფასით. */}
                      {part.sub.status === "cancelled" && part.sub.refund && (
                        <RefundNote amount={part.sub.refund.amount} />
                      )}
                      {part.sub.status === "cancelled" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-fit"
                          disabled={busyKey === partKey(order.id, part.sub.vendorId)}
                          onClick={() => buyAgain(order.id, part)}
                        >
                          {busyKey === partKey(order.id, part.sub.vendorId)
                            ? "მოწმდება"
                            : "ისევ შეძენა"}
                        </Button>
                      )}

                      {/* დაბრუნება მხოლოდ ჩაბარებულზე და მხოლოდ ვადაში.
                          ღილაკის დამალვა თავაზიანობაა, ვადას სერვერი
                          ამოწმებს. */}
                      {/* ადმინის უარი, მიზეზით. ვენდორის საკუთარ მოთხოვნაზე
                          თქმული უარი მყიდველს არ ეხება. */}
                      {part.sub.rejectedRequest?.by === "buyer" &&
                        part.sub.status !== "cancelled" &&
                        !part.sub.cancelRequested &&
                        !part.sub.returnRequested && (
                          <Notice tone="pending">
                            {part.sub.rejectedRequest.kind === "return"
                              ? "დაბრუნების მოთხოვნა არ დაკმაყოფილდა."
                              : "გაუქმების მოთხოვნა არ დაკმაყოფილდა."}{" "}
                            მიზეზი: {part.sub.rejectedRequest.reason}
                          </Notice>
                        )}

                      {/* გაუქმება გაგზავნამდე, დაბრუნება ჩაბარების შემდეგ:
                          ერთ ნაწილზე ორივე ერთად არასდროს ჩანს. მაღაზიის
                          გაუქმებას მყიდველი ხედავს (ShopCancelNote), მის
                          მიზეზს კი არა: ის ადმინისთვის იწერება. */}
                      {part.sub.cancelRequested ? (
                        part.sub.cancelRequestedBy === "buyer" ? (
                          <p className="text-sm text-gray-500">
                            გაუქმების მოთხოვნა გაგზავნილია. დადასტურების შემდეგ
                            თანხა იმ ბარათზე დაგიბრუნდებათ, საიდანაც გადაიხადეთ.
                          </p>
                        ) : (
                          part.sub.status !== "cancelled" && <ShopCancelNote />
                        )
                      ) : order.paymentStatus === "paid" &&
                        canBuyerRequestCancel(part.sub.status) ? (
                        <RequestActionBox
                          kind="cancel"
                          busy={busyKey === partKey(order.id, part.sub.vendorId)}
                          onClick={() => {
                            setRequestError("");
                            setCancelling({ orderId: order.id, vendorId: part.sub.vendorId });
                          }}
                        />
                      ) : part.sub.returnRequested && part.sub.status !== "cancelled" ? (
                        <p className="text-sm text-gray-500">
                          დაბრუნების მოთხოვნა გაგზავნილია. ნივთის მაღაზიაში
                          დაბრუნების შემდეგ თანხა ბარათზე დაგიბრუნდებათ.
                          {/* მიმოწერა შეკვეთის პირად გვერდზეა: ის აქედანაც
                              უნდა იპოვებოდეს და არა მხოლოდ SMS-დან */}
                          {order.linkCode && (
                            <>
                              {" "}
                              <Link
                                href={`/o/${order.linkCode}`}
                                className="text-secondary-700 hover:underline"
                              >
                                მიმოწერა შეკვეთის გვერდზე
                              </Link>
                            </>
                          )}
                        </p>
                      ) : (
                        /* დაბრუნება მხოლოდ გადახდილ, ჩაბარებულ და ვადაში მყოფ
                           ნაწილზე. ადრე პირობა მხოლოდ ვადას ამოწმებდა, ანუ უკვე
                           დაბრუნებულ და ანაზღაურებულ შეკვეთაზეც ჩანდა, და
                           სერვერი უარს ამბობდა (J6, 2). წესი იგივეა, რაც
                           შეკვეთის პირად გვერდზე. */
                        order.paymentStatus === "paid" &&
                        part.sub.status === "delivered" &&
                        isReturnWindowOpen(part.sub.deliveredAt, at) && (
                          <RequestActionBox
                            kind="return"
                            busy={busyKey === partKey(order.id, part.sub.vendorId)}
                            onClick={() => {
                              setRequestError("");
                              setReturning({ orderId: order.id, vendorId: part.sub.vendorId });
                            }}
                          />
                        )
                      )}
                    </li>
                  );
                })}
              </ul>

              <OrderTotals
                total={order.totalAmount}
                refunded={sumRefunds(
                  order.parts.map((part) =>
                    part.sub.status === "cancelled" ? part.sub.refund?.amount : 0
                  )
                )}
              />

              {canStillPay && (
                <div className="border-t border-gray-200 p-4">
                  <ButtonLink href={`/checkout/pay/${order.id}`} size="sm">
                    გადახდის დასრულება
                  </ButtonLink>
                </div>
              )}
            </Card>
          );
        })}
      </ul>

      {bookings.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold text-gray-900">
            ჩემი ჯავშნები
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">
            სერვისზე გადახდა საიტზე არ ხდება. შემსრულებელი დაგიკავშირდებათ და
            თანხას ადგილზე გადაიხდით.
          </p>

          <ul className="mt-5 flex flex-col gap-3">
            {bookings.map((booking) => {
              const meta = bookingMeta[booking.status];
              const done = reviewed.has(booking.serviceId);
              const key = `booking/${booking.id}`;
              return (
                <Card id={`booking-${booking.id}`} key={booking.id} as="li" className="flex scroll-mt-24 flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-gray-900">
                      {booking.serviceName}
                    </p>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </div>
                  <p className="tnum text-sm text-gray-500">
                    {formatDate(booking.createdAt)}
                  </p>
                  {booking.note && (
                    <p className="text-sm leading-relaxed text-gray-700">
                      {booking.note}
                    </p>
                  )}

                  {/* შეფასება მხოლოდ შესრულებულზე, იგივე წესით, რაც
                      ჩაბარებულ ნივთზე. */}
                  {booking.status === "completed" &&
                    (done ? (
                      <p className="flex items-center gap-1 text-xs text-gray-500">
                        <Star size={12} className="fill-accent-400 text-accent-400" />
                        შეფასებულია
                      </p>
                    ) : writing === key ? (
                      <ReviewForm
                        targetType="service"
                        targetId={booking.serviceId}
                        sourceId={booking.id}
                        targetName={booking.serviceName}
                        onCancel={() => setWriting(null)}
                        onDone={() => {
                          setWriting(null);
                          setReviewed((previous) =>
                            new Set(previous).add(booking.serviceId)
                          );
                        }}
                      />
                    ) : (
                      <button
                        onClick={() => setWriting(key)}
                        className="flex w-fit items-center gap-1 text-xs text-secondary-700 transition-colors hover:text-secondary-800"
                      >
                        <Star size={12} />
                        შეფასების დატოვება
                      </button>
                    ))}
                </Card>
              );
            })}
          </ul>
        </section>
      )}

      <p className="mt-8 text-sm text-gray-500">
        {orders.length > 0 && `ბოლო ${orders.length} შეკვეთა. `}
        <Link href="/products" className="text-secondary-700 hover:underline">
          ყიდვის გაგრძელება
        </Link>
      </p>

      {cursor && <Button variant="outline" onClick={showMore} disabled={loadingMore} className="mt-6">{loadingMore ? "იტვირთება" : "ძველი შეკვეთების ჩვენება"}</Button>}

      <ConfirmDialog
        open={returning !== null}
        title="ნივთის დაბრუნება"
        description="დეტალებს შეკვეთის გვერდზე, მიმოწერაში შევთანხმდებით. უმიზეზო დაბრუნებისას ნივთს მაღაზიას თავად უგზავნით, მაგალითად ფოსტით ან კურიერით, და ხარჯსაც თქვენ ფარავთ. თუ ნივთს ნაკლი აქვს ან აღწერას არ შეესაბამება, უკან წაღებას და ხარჯს მაღაზია უზრუნველყოფს. უმიზეზოდ არ ბრუნდება კანონით დადგენილი გამონაკლისები (მაგალითად, გახსნილი ჰიგიენური ნივთი). ნაკლიანი ან დაზიანებული ნივთი კი ბრუნდება ყოველთვის: მიზეზში აღწერეთ, რა სჭირს."
        prompt={{
          label: "დაბრუნების მიზეზი",
          hint: "ამ ტექსტს ჩვენ და მაღაზია წავიკითხავთ",
          placeholder: "მაგალითად: ზომა არ მოერგო",
          required: true,
        }}
        confirmLabel="მოთხოვნის გაგზავნა"
        cancelLabel="დახურვა"
        busy={
          returning !== null &&
          busyKey === partKey(returning.orderId, returning.vendorId)
        }
        error={returning && requestError ? requestError : undefined}
        onConfirm={(reason) =>
          returning && askReturn(returning.orderId, returning.vendorId, reason)
        }
        onCancel={() => {
          setReturning(null);
          setRequestError("");
        }}
      />

      <ConfirmDialog
        open={cancelling !== null}
        title="შეკვეთის გაუქმება"
        description="მოთხოვნას მაღაზიაც და ჩვენც მაშინვე მივიღებთ. მაღაზია ამანათს აღარ გააგზავნის, დადასტურების შემდეგ კი თანხა იმ ბარათზე დაგიბრუნდებათ, საიდანაც გადაიხადეთ."
        prompt={{
          label: "გაუქმების მიზეზი",
          hint: "ამ ტექსტს ჩვენ და მაღაზია წავიკითხავთ",
          placeholder: "მაგალითად: გადავიფიქრე",
          required: true,
        }}
        confirmLabel="მოთხოვნის გაგზავნა"
        cancelLabel="დახურვა"
        busy={
          cancelling !== null &&
          busyKey === partKey(cancelling.orderId, cancelling.vendorId)
        }
        error={cancelling && requestError ? requestError : undefined}
        onConfirm={(reason) =>
          cancelling && askCancel(cancelling.orderId, cancelling.vendorId, reason)
        }
        onCancel={() => {
          setCancelling(null);
          setRequestError("");
        }}
      />
    </Container>
  );
}
