"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { getVendorOrders, type VendorOrder } from "@/services/orders";
import {
  getVendorPayoutSummary,
  getVendorPayouts,
  type VendorPayoutSummary,
  type PayoutCursor,
} from "@/services/finance";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import LoadError from "@/components/ui/LoadError";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  SectionHeading,
  Skeleton,
} from "@/components/ui/Surface";
import { formatDate, gel } from "@/lib/format";
import type { PayoutRecord } from "@/types";

export default function VendorFinancePage() {
  const { firebaseUser } = useAuth();
  const [orders, setOrders] = useState<VendorOrder[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [money, setMoney] = useState<VendorPayoutSummary | null>(null);
  const [moneyError, setMoneyError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [cursor, setCursor] = useState<PayoutCursor>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");

  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    Promise.all([
      getVendorOrders(uid),
      getVendorPayouts(uid),
      getVendorPayoutSummary(firebaseUser),
    ])
      .then(([vendorOrders, vendorPayouts, summary]) => {
        setOrders(vendorOrders);
        setPayouts(vendorPayouts.payouts);
        setCursor(vendorPayouts.cursor);
        setMoney(summary);
        setMoneyError("");
      })
      .catch(() => setMoneyError("ფინანსები ვერ ჩაიტვირთა. შეამოწმეთ კავშირი და სცადეთ ხელახლა."))
      .finally(() => setLoading(false));
  }, [firebaseUser, attempt]);

  async function showMore() {
    if (!firebaseUser || !cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError("");
    try {
      const page = await getVendorPayouts(firebaseUser.uid, cursor);
      setPayouts((current) => [...current, ...page.payouts]);
      setCursor(page.cursor);
    } catch { setMoreError("ძველი გადარიცხვები ვერ ჩაიტვირთა. სცადეთ ხელახლა."); }
    finally { setLoadingMore(false); }
  }

  if (loading) {
    return (
      <>
        <PanelHeading title="ფინანსები" />
        <Skeleton className="h-64" />
      </>
    );
  }

  const active = orders.filter((order) => order.status !== "cancelled");
  if (!money) return <><PanelHeading title="ფინანსები" /><LoadError message={moneyError} onRetry={() => setAttempt((value) => value + 1)} /></>;
  const { totalSales, totalCommission, totalPaidOut } = money;

  return (
    <>
      <PanelHeading
        title="ფინანსები"
        description="ყოველი გაყიდვა, დაკავებული საკომისიო და გადარიცხვების სრული ისტორია."
      />

      <div className="flex flex-col gap-8">
        {moneyError && <LoadError message={moneyError} onRetry={() => setAttempt((value) => value + 1)} />}

        {/* ვალი ცალკე და სიტყვებით: ვენდორი ხედავს, რომ შემდეგი გადარიცხვა
            გაყიდვებზე ნაკლებია, და მიზეზი აქვე უნდა ეწეროს. ადრე ვალი
            ბაზაში იწერებოდა, მაგრამ არცერთ ეკრანზე არ ჩანდა. */}
        {money && money.debt > 0 && (
          <Notice tone="pending">
            დავალიანება: {gel(money.debt)}. ეს ის თანხაა, რომელიც უკვე
            გადარიცხულ შეკვეთაზე მყიდველს დავუბრუნეთ. ის თქვენს მომდევნო
            გადარიცხვებს გამოაკლდება
            {money.debtApplied > 0
              ? `: შემდეგს ${gel(money.debtApplied)}${
                  money.debtLeft > 0 ? `, დარჩება ${gel(money.debtLeft)}` : ""
                }.`
              : "."}
          </Notice>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* ვენდორის კითხვა „როდის და რამდენს მივიღებ" არის. ეს ციფრი
              სერვერზე იმავე ფუნქციით ითვლება, რითაც ადმინის გადარიცხვების
              სია, ანუ აქ ზუსტად ის წერია, რასაც ადმინი გადარიცხავს. ადრე აქ
              `pendingBalance` იყო: მოუმწიფებელი თანხით და ვალის გარეშე. */}
          <StatTile
            label="შემდეგი გადარიცხვა"
            value={money ? gel(money.nextPayout) : "..."}
            tone="success"
            hint={
              !money
                ? undefined
                : money.debtApplied > 0
                  ? `ვადადამდგარი ${gel(money.matured)}, დავალიანება −${gel(money.debtApplied)}`
                  : money.matured > 0
                    ? "ვადა დამდგარია, გადაირიცხება უახლოეს ანგარიშსწორებაზე"
                    : "გადასარიცხად მზა თანხა ჯერ არ არის"
            }
          />
          <StatTile
            label="მოლოდინში"
            value={money ? gel(money.maturing) : "..."}
            hint="გადაირიცხება ჩაბარებიდან 14 დღის შემდეგ"
          />
          <StatTile
            label="სულ გაყიდვები"
            value={gel(totalSales)}
            tone="info"
            hint={`დაკავებული საკომისიო ${gel(totalCommission)}`}
          />
          <StatTile
            label="უკვე გადარიცხულია"
            value={gel(totalPaidOut)}
            hint={`${money.payoutCount} გადარიცხვა`}
          />
        </div>

        <section className="flex flex-col gap-4">
          <SectionHeading title="გაყიდვების ჟურნალი" />
          {active.length === 0 ? (
            <EmptyState title="გაყიდვები ჯერ არ არის" />
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full min-w-2xl text-sm">
                <thead className="border-b border-gray-200 bg-gray-50 text-left">
                  <tr className="label-caps text-gray-500">
                    <th className="p-3 font-semibold">თარიღი</th>
                    <th className="p-3 font-semibold">შეკვეთა</th>
                    <th className="p-3 text-right font-semibold">გაყიდვა</th>
                    <th className="p-3 text-right font-semibold">მიტანა</th>
                    <th className="p-3 text-right font-semibold">საკომისიო</th>
                    <th className="p-3 text-right font-semibold">დაგრჩებათ</th>
                    <th className="p-3 font-semibold">სტატუსი</th>
                  </tr>
                </thead>
                <tbody className="tnum">
                  {active.map((order) => (
                    <tr
                      key={order.orderId}
                      className="border-b border-gray-100 last:border-0"
                    >
                      <td className="p-3 whitespace-nowrap text-gray-600">
                        {formatDate(order.createdAt)}
                      </td>
                      <td className="p-3 font-mono text-xs text-gray-400">
                        {order.orderId.slice(0, 8)}
                      </td>
                      <td className="p-3 text-right text-gray-800">
                        {gel(order.itemsTotal)}
                      </td>
                      <td className="p-3 text-right text-gray-800">
                        {gel(order.deliveryFee)}
                      </td>
                      <td className="p-3 text-right text-primary-600">
                        −{gel(order.commissionAmount)}
                      </td>
                      <td className="p-3 text-right font-semibold text-mint-700">
                        {gel(order.vendorEarnings)}
                      </td>
                      <td className="p-3">
                        <Badge tone={order.paidOutAt ? "success" : "pending"}>
                          {order.paidOutAt ? "გადარიცხულია" : "მოლოდინში"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </section>

        <section className="flex flex-col gap-4">
          <SectionHeading title="გადარიცხვების ისტორია" />
          {moreError && <LoadError message={moreError} onRetry={showMore} busy={loadingMore} />}
          {payouts.length === 0 ? (
            <EmptyState title="გადარიცხვები ჯერ არ არის" />
          ) : (
            <ul className="flex flex-col gap-2.5">
              {payouts.map((payout) => (
                <Card
                  as="li"
                  key={payout.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div>
                    <p className="tnum font-medium text-gray-900">
                      {formatDate(payout.createdAt)}
                    </p>
                    {/* იგივე ჩამონათვალი, რაც წერილში მიდის: ვენდორი ორივეს
                        ერთმანეთს ადარებს და განსხვავება კითხვას ბადებს. */}
                    <p className="tnum text-xs text-gray-500">
                      {payout.orderCount
                        ? `${payout.orderCount} შეკვეთა, `
                        : ""}
                      გაყიდვები {gel(payout.grossSales)}, საკომისიო{" "}
                      {gel(payout.commissionAmount)}
                      {payout.debtApplied
                        ? `, დავალიანება ${gel(payout.debtApplied)}`
                        : ""}
                      {payout.note ? `, ${payout.note}` : ""}
                    </p>
                  </div>
                  <p className="tnum text-lg font-bold text-mint-700">
                    +{gel(payout.amount)}
                  </p>
                </Card>
              ))}
            </ul>
          )}
          {cursor && <Button variant="outline" onClick={showMore} disabled={loadingMore}>{loadingMore ? "იტვირთება" : "ძველი გადარიცხვების ჩვენება"}</Button>}
        </section>
      </div>
    </>
  );
}
