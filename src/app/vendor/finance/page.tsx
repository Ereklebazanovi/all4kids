"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { getVendorOrders, type VendorOrder } from "@/services/orders";
import { getVendorPayouts, getVendorProfile } from "@/services/finance";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import {
  Badge,
  Card,
  EmptyState,
  SectionHeading,
  Skeleton,
} from "@/components/ui/Surface";
import { formatDate, gel } from "@/lib/format";
import type { PayoutRecord } from "@/types";

export default function VendorFinancePage() {
  const { firebaseUser } = useAuth();
  const [orders, setOrders] = useState<VendorOrder[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    Promise.all([
      getVendorOrders(uid),
      getVendorPayouts(uid),
      getVendorProfile(uid),
    ])
      .then(([vendorOrders, vendorPayouts, vendor]) => {
        setOrders(vendorOrders);
        setPayouts(vendorPayouts);
        setBalance(vendor?.pendingBalance ?? 0);
      })
      .finally(() => setLoading(false));
  }, [firebaseUser]);

  if (loading) {
    return (
      <>
        <PanelHeading title="ფინანსები" />
        <Skeleton className="h-64" />
      </>
    );
  }

  const active = orders.filter((order) => order.status !== "cancelled");
  const totalSales = active.reduce((sum, order) => sum + order.itemsTotal, 0);
  const totalCommission = active.reduce(
    (sum, order) => sum + order.commissionAmount,
    0
  );
  const totalPaidOut = payouts.reduce((sum, payout) => sum + payout.amount, 0);

  return (
    <>
      <PanelHeading
        title="ფინანსები"
        description="ყოველი გაყიდვა, დაკავებული საკომისიო და გადარიცხვების სრული ისტორია."
      />

      <div className="flex flex-col gap-8">
        <div className="grid gap-4 sm:grid-cols-3">
          {/* ვენდორის კითხვა „როდის მივიღებ" არის და არა „როგორ ჰქვია ამ
              ბალანსს". „მომდევნო ანგარიშსწორებისას" თარიღს არ ასახელებდა და
              არც წესს ხსნიდა. ვადა `PAYOUT_HOLD_MS`-ია: ჩაბარებიდან 14 დღე. */}
          <StatTile
            label="მისაღები თანხა"
            value={gel(balance ?? 0)}
            tone="success"
            hint="ჩაბარებიდან 14 დღეში გადაირიცხება"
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
            hint={`${payouts.length} გადარიცხვა`}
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
        </section>
      </div>
    </>
  );
}
