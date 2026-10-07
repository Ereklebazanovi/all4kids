"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { getVendorProducts } from "@/services/products";
import { getVendorOrders } from "@/services/orders";
import { getVendorProfile } from "@/services/finance";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import ReadinessGate from "@/components/vendor/ReadinessGate";
import PushAsk from "@/components/pwa/PushAsk";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Surface";
import { gel } from "@/lib/format";

interface Stats {
  products: number;
  pendingProducts: number;
  orders: number;
  newOrders: number;
  balance: number;
}

export default function VendorHomePage() {
  const { firebaseUser, profile } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    Promise.all([
      getVendorProducts(uid),
      getVendorOrders(uid),
      getVendorProfile(uid),
    ]).then(([products, orders, vendor]) =>
      setStats({
        products: products.length,
        pendingProducts: products.filter((item) => item.status === "pending").length,
        // გაუქმებული შეკვეთა სიაში ჩანს, მაგრამ რიცხვში არ ითვლება
        orders: orders.filter((item) => item.status !== "cancelled").length,
        newOrders: orders.filter((item) => item.status === "new").length,
        balance: vendor?.pendingBalance ?? 0,
      })
    );
  }, [firebaseUser]);

  return (
    <>
      <PanelHeading
        title={`მოგესალმებით${profile?.displayName ? `, ${profile.displayName}` : ""}`}
        description="აქ ტვირთავთ პროდუქტებს, ამუშავებთ შეკვეთებს და თვალს ადევნებთ ფინანსებს."
      />

      <ReadinessGate />

      {/* ვენდორისთვის ეს ყველაზე ღირებული არხია: ახალი შეკვეთის ან
          ჯავშნის დაგვიანებით გაგება პირდაპირ დაკარგული გაყიდვაა. ფოსტა
          მიდის, მაგრამ ფოსტას დღეში ერთხელ თუ ხსნიან. */}
      <div className="mb-6">
        <PushAsk reason="ახალი შეკვეთა და ჯავშნის მოთხოვნა მაშინვე გაიგეთ, პანელის გახსნის გარეშე." />
      </div>

      {!stats ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              label="პროდუქტები"
              value={String(stats.products)}
              hint={
                stats.pendingProducts > 0
                  ? `${stats.pendingProducts} მოდერაციაზეა`
                  : undefined
              }
              href="/vendor/products"
            />
            <StatTile
              label="შეკვეთები"
              value={String(stats.orders)}
              tone={stats.newOrders > 0 ? "warning" : "neutral"}
              hint={
                stats.newOrders > 0
                  ? `${stats.newOrders} ახალი, საჭიროა დადასტურება`
                  : undefined
              }
              href="/vendor/orders"
            />
            <StatTile
              label="მისაღები თანხა"
              value={gel(stats.balance)}
              tone="success"
              hint="ჩაბარებიდან 14 დღეში"
              href="/vendor/finance"
            />
          </div>

          {stats.products === 0 && (
            <EmptyState
              title="ჯერ პროდუქტი არ გაქვთ"
              description="დაამატეთ პირველი პროდუქტი. გამოქვეყნებამდე ის მოდერაციას გაივლის."
              action={
                <ButtonLink href="/vendor/products/new">
                  პროდუქტის დამატება
                </ButtonLink>
              }
            />
          )}
        </div>
      )}
    </>
  );
}
