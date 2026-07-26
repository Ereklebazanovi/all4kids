"use client";

import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Surface";
import { formatDate, gel } from "@/lib/format";
import type { Order, PaymentStatus } from "@/types";

const paymentMeta: Record<
  PaymentStatus,
  { label: string; tone: "neutral" | "pending" | "success" | "danger" }
> = {
  pending: { label: "მოლოდინში", tone: "pending" },
  paid: { label: "გადახდილი", tone: "success" },
  failed: { label: "წარუმატებელი", tone: "danger" },
  refunded: { label: "დაბრუნებული", tone: "neutral" },
};

export default function AdminOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDocs(collection(db, COLLECTIONS.orders))
      .then((snap) =>
        setOrders(
          snap.docs
            .map((doc) => ({ ...(doc.data() as Order), id: doc.id }))
            .sort((a, b) => b.createdAt - a.createdAt)
        )
      )
      .finally(() => setLoading(false));
  }, []);

  const paid = orders.filter((order) => order.paymentStatus === "paid");
  const revenue = paid.reduce((sum, order) => sum + order.totalAmount, 0);

  return (
    <>
      <PanelHeading
        title="შეკვეთები"
        description="ყველა ტრანზაქცია პლატფორმაზე. თანხა თქვენს TBC ანგარიშზე შემოდის."
      />

      {loading ? (
        <Skeleton className="h-48" />
      ) : orders.length === 0 ? (
        <EmptyState title="შეკვეთები ჯერ არ არის" />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile label="ბრუნვა" value={gel(revenue)} tone="success" />
            <StatTile label="გადახდილი" value={String(paid.length)} tone="info" />
            <StatTile label="სულ შეკვეთა" value={String(orders.length)} />
          </div>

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
                {orders.map((order) => {
                  const meta = paymentMeta[order.paymentStatus];
                  return (
                    <tr
                      key={order.id}
                      className="border-b border-gray-100 last:border-0"
                    >
                      <td className="p-3">
                        <p className="font-mono text-xs text-gray-500">
                          {order.id.slice(0, 8)}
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
                  );
                })}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </>
  );
}
