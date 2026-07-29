"use client";

import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import type { User as FirebaseUser } from "firebase/auth";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/context/AuthContext";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  SectionHeading,
  Skeleton,
} from "@/components/ui/Surface";
import { formatDate, gel } from "@/lib/format";
import type { CancellationRow } from "@/app/api/admin/orders/cancellations/route";
import type { Order, PaymentStatus } from "@/types";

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
        description="ყველა ტრანზაქცია პლატფორმაზე. თანხა თქვენს საბანკო ანგარიშზე შემოდის."
      />

      <CancellationQueue />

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

/** რიგის წამოღება. კომპონენტის გარეთ, რომ ეფექტში მხოლოდ ჯაჭვი დარჩეს. */
async function fetchCancellations(
  user: FirebaseUser
): Promise<CancellationRow[]> {
  const token = await user.getIdToken();
  const response = await fetch("/api/admin/orders/cancellations", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return [];
  const data = await response.json().catch(() => ({}));
  return data.rows ?? [];
}

/**
 * გაუქმების რიგი.
 *
 * ვენდორი გაუქმებას ითხოვს, ადმინი ატარებს. მიზეზი მექანიკური არაა:
 * გადახდილ შეკვეთაზე გაუქმება ნიშნავს, რომ მყიდველს ფული უნდა დაუბრუნდეს,
 * ეს კი ჯერ ხელით ხდება. ღილაკი მხოლოდ ბაზას ასწორებს (მარაგი უკან, ბალანსი
 * უკან, სტატუსი გაუქმებული), თანხის რეალურ დაბრუნებას კი ადამიანი აკეთებს,
 * და სწორედ ის ადამიანი უნდა აჭერდეს ღილაკს.
 *
 * რიგი ცარიელი რომ იყოს, სექცია საერთოდ არ ჩანს: ცარიელი ბლოკი პანელის
 * თავში ყოველდღიურ ხედს ტვირთავს.
 */
function CancellationQueue() {
  const { firebaseUser } = useAuth();
  const [rows, setRows] = useState<CancellationRow[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState("");

  /* ჩატვირთვის მდგომარეობა აქ განზრახ არ არის: ცარიელი რიგი ისედაც არაფერს
     ხატავს, ანუ სქელეტონს არაფრისგან უნდა დაეცვა თვალი. */
  useEffect(() => {
    if (!firebaseUser) return;
    // რიგი ვერ ჩაიტვირთა: სექცია არ ჩნდება, პანელი კი მუშაობს
    fetchCancellations(firebaseUser)
      .then(setRows)
      .catch(() => {});
  }, [firebaseUser]);

  async function confirm(row: CancellationRow) {
    if (!firebaseUser) return;
    const key = `${row.orderId}:${row.vendorId}`;
    setBusyKey(key);
    setError("");
    try {
      const token = await firebaseUser.getIdToken();
      const response = await fetch("/api/admin/orders/cancellations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderId: row.orderId,
          vendorId: row.vendorId,
          reason: row.reason,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "ოპერაცია ვერ შესრულდა");
        return;
      }
      setRows((previous) =>
        previous.filter(
          (item) =>
            item.orderId !== row.orderId || item.vendorId !== row.vendorId
        )
      );
    } finally {
      setBusyKey(null);
    }
  }

  if (rows.length === 0) return null;

  return (
    <section className="mb-8 flex flex-col gap-4">
      <SectionHeading title="გაუქმების მოთხოვნები" />

      {error && <Notice>{error}</Notice>}

      <ul className="flex flex-col gap-3">
        {rows.map((row) => {
          const key = `${row.orderId}:${row.vendorId}`;
          const paid = row.paymentStatus === "paid";
          return (
            <Card as="li" key={key} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-gray-900">{row.vendorName}</p>
                  <p className="tnum text-sm text-gray-500">
                    <span className="font-mono text-xs">
                      {row.orderId.slice(0, 8)}
                    </span>
                    <span className="text-gray-400"> · </span>
                    {row.customerName}
                    <span className="text-gray-400"> · </span>
                    {formatDate(row.createdAt)}
                  </p>
                </div>
                <Badge tone={paid ? "success" : "pending"}>
                  {paymentMeta[row.paymentStatus].label}
                </Badge>
              </div>

              <ul className="flex flex-col gap-0.5">
                {row.items.map((item) => (
                  <li key={item.productId} className="tnum text-sm text-gray-700">
                    {item.name}
                    <span className="text-gray-400"> × {item.quantity}</span>
                  </li>
                ))}
              </ul>

              <p className="rounded-md bg-gray-50 px-3 py-2 text-sm leading-relaxed text-gray-700">
                {row.reason}
              </p>

              {/* ადმინს წინასწარ უნდა ეწეროს, რა მოხდება დაჭერის შემდეგ,
                  და რა რჩება მას ხელით გასაკეთებელი. */}
              <p className="text-sm leading-relaxed text-gray-600">
                {paid ? (
                  <>
                    დადასტურებისას მარაგი დაბრუნდება და ვენდორის ბალანსს
                    <span className="tnum font-semibold text-gray-900">
                      {" "}
                      {gel(row.vendorEarnings)}{" "}
                    </span>
                    დააკლდება. თანხა მყიდველს ბანკიდან ხელით უნდა დაუბრუნდეს.
                  </>
                ) : (
                  "შეკვეთა გადახდილი არ არის, ამიტომ მხოლოდ მარაგი დაბრუნდება."
                )}
              </p>

              <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-3">
                <Button
                  variant="danger"
                  size="sm"
                  disabled={busyKey === key}
                  onClick={() => confirm(row)}
                >
                  {busyKey === key ? "მუშავდება" : "გაუქმების დადასტურება"}
                </Button>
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
    </section>
  );
}
