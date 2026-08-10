"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Phone } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getCustomerOrders,
  reorderItems,
  requestReturn,
  type CustomerOrder,
} from "@/services/orders";
import { useCart } from "@/lib/cartStore";
import { Button, ButtonLink } from "@/components/ui/Button";
import {
  Badge,
  Card,
  Container,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { formatDateTime, gel } from "@/lib/format";
import { isReturnWindowOpen } from "@/lib/order-status";
import type { FulfillmentStatus, PaymentStatus } from "@/types";

/** ერთი ნაწილის გასაღები: შეკვეთა და ვენდორი ერთად */
const partKey = (orderId: string, vendorId: string) => `${orderId}/${vendorId}`;

/* სტატუსები მყიდველის ენაზე და არა სისტემისაზე.
   ვენდორი ხედავს „ახალს", რადგან მისთვის ეს სამუშაოა. მყიდველისთვის იგივე
   მდგომარეობა „მიღებულია", რადგან მისთვის ეს დადასტურებაა. */
const partMeta: Record<
  FulfillmentStatus,
  { label: string; tone: "neutral" | "pending" | "success" | "info" }
> = {
  new: { label: "მიღებულია", tone: "info" },
  confirmed: { label: "დადასტურებული", tone: "info" },
  shipped: { label: "გზაშია", tone: "pending" },
  delivered: { label: "მიწოდებული", tone: "success" },
  cancelled: { label: "გაუქმებული", tone: "neutral" },
};

const paymentMeta: Record<
  PaymentStatus,
  { label: string; tone: "neutral" | "pending" | "success" | "danger" }
> = {
  pending: { label: "გადახდის მოლოდინში", tone: "pending" },
  paid: { label: "გადახდილი", tone: "success" },
  failed: { label: "გადახდა ვერ შესრულდა", tone: "danger" },
  expired: { label: "ვადა ამოიწურა", tone: "neutral" },
  refunded: { label: "თანხა დაბრუნებულია", tone: "neutral" },
};

export default function CustomerOrdersPage() {
  const { firebaseUser, loading } = useAuth();
  /* დრო სიასთან ერთად ინახება. „გადახდის ვადა ჯერ არ გასულა" დროზეა
     დამოკიდებული, ხოლო რენდერისას დროის კითხვა ნიშნავს, რომ ერთი და იგივე
     მონაცემი ორ რენდერზე ორ სხვადასხვა პასუხს იძლევა. */
  const [data, setData] = useState<{
    orders: CustomerOrder[];
    at: number;
  } | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const addToCart = useCart((state) => state.add);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (loading || !firebaseUser) return;
    getCustomerOrders(firebaseUser.uid)
      .then((orders) => setData({ orders, at: Date.now() }))
      .catch(() => setData({ orders: [], at: Date.now() }));
  }, [firebaseUser, loading]);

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
  async function askReturn(orderId: string, vendorId: string) {
    const reason = prompt(
      "რატომ აბრუნებთ? დაწერეთ მოკლედ, ეს ტექსტი ჩვენთან მოვა:"
    );
    if (reason === null) return;
    if (!reason.trim()) {
      alert("მიზეზის გარეშე მოთხოვნა ვერ გაიგზავნება.");
      return;
    }

    const key = partKey(orderId, vendorId);
    setBusyKey(key);
    setNotice("");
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
    } catch (error) {
      alert(error instanceof Error ? error.message : "მოთხოვნა ვერ გაიგზავნა");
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
        <Skeleton className="h-64" />
      </Container>
    );
  }

  const { orders, at } = data;

  if (orders.length === 0) {
    return (
      <Container size="narrow" className="py-16">
        <EmptyState
          title="შეკვეთები ჯერ არ არის"
          description="როგორც კი პირველ შეკვეთას გააფორმებთ, ის აქ გამოჩნდება მიწოდების სტატუსთან ერთად."
          action={<ButtonLink href="/products">პროდუქტების ნახვა</ButtonLink>}
        />
      </Container>
    );
  }

  return (
    <Container size="narrow" className="py-10">
      <h1 className="font-display text-3xl font-bold text-gray-900">
        ჩემი შეკვეთები
      </h1>
      <p className="mt-2 leading-relaxed text-gray-600">
        თითოეული გამყიდველი თავის ნაწილს ცალკე გზავნის, ამიტომ სტატუსიც
        ცალკეა. მიწოდების დასაზუსტებლად პირდაპირ მას დაუკავშირდით.
      </p>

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
                    {order.id.slice(0, 12)}
                  </p>
                </div>
                <Badge tone={payment.tone}>{payment.label}</Badge>
              </div>

              <ul className="flex flex-col divide-y divide-gray-100">
                {order.parts.map((part) => {
                  const meta = partMeta[part.sub.status];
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
                        {part.sub.items.map((item) => (
                          <li
                            key={item.productId}
                            className="tnum flex justify-between gap-3 text-sm text-gray-700"
                          >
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
                          </li>
                        ))}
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
                      {part.sub.status === "cancelled" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-fit"
                          disabled={busyKey === partKey(order.id, part.sub.vendorId)}
                          onClick={() => buyAgain(order.id, part)}
                        >
                          {busyKey === partKey(order.id, part.sub.vendorId)
                            ? "ვამოწმებ"
                            : "ისევ შეძენა"}
                        </Button>
                      )}

                      {/* დაბრუნება მხოლოდ ჩაბარებულზე და მხოლოდ ვადაში.
                          ღილაკის დამალვა თავაზიანობაა, ვადას სერვერი
                          ამოწმებს. */}
                      {part.sub.returnRequested ? (
                        <p className="text-sm text-gray-500">
                          დაბრუნების მოთხოვნა გაგზავნილია, დაგიკავშირდებით.
                        </p>
                      ) : (
                        isReturnWindowOpen(part.sub.deliveredAt, at) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="w-fit"
                            disabled={busyKey === partKey(order.id, part.sub.vendorId)}
                            onClick={() => askReturn(order.id, part.sub.vendorId)}
                          >
                            {busyKey === partKey(order.id, part.sub.vendorId)
                              ? "იგზავნება"
                              : "დაბრუნების მოთხოვნა"}
                          </Button>
                        )
                      )}
                    </li>
                  );
                })}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-gray-50 p-4">
                <span className="text-sm text-gray-600">
                  სულ, მიტანის ჩათვლით
                </span>
                <span className="tnum text-lg font-bold text-gray-900">
                  {gel(order.totalAmount)}
                </span>
              </div>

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

      <p className="mt-8 text-sm text-gray-500">
        ბოლო {orders.length} შეკვეთა.{" "}
        <Link href="/products" className="text-secondary-700 hover:underline">
          შოპინგის გაგრძელება
        </Link>
      </p>
    </Container>
  );
}
