"use client";

import { useEffect, useState } from "react";
import { getAllVendors, getOrderStats, getPendingProducts } from "@/services/admin";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import LoadError from "@/components/ui/LoadError";
import { Skeleton } from "@/components/ui/Surface";
import { gel } from "@/lib/format";

interface Overview {
  pendingVendors: number;
  activeVendors: number;
  pendingProducts: number;
  paidRevenue: number;
  paidOrders: number;
}

export default function AdminHomePage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    Promise.all([
      getAllVendors(),
      getPendingProducts(),
      /* ადრე აქ მთელი `orders` კოლექცია იკითხებოდა ყოველ გახსნაზე, და
         ბრუნვაში ნაწილობრივ დაბრუნებული შეკვეთა სრული თანხით ითვლებოდა.
         ახლა იგივე აგრეგაციაა, რაც შეკვეთების გვერდზე. */
      getOrderStats(),
    ]).then(([vendors, products, orders]) => {
      setOverview({
        pendingVendors: vendors.filter((item) => item.status === "pending").length,
        activeVendors: vendors.filter((item) => item.status === "approved").length,
        pendingProducts: products.length,
        paidRevenue: orders.revenue,
        paidOrders: orders.paid,
      });
      setFailed(false);
    }).catch(() => setFailed(true));
  }, [attempt]);

  return (
    <>
      <PanelHeading
        title="მიმოხილვა"
        description="პლატფორმის მიმდინარე მდგომარეობა ერთ ეკრანზე."
      />

      {failed && <LoadError onRetry={() => setAttempt((value) => value + 1)} />}
      {!overview && failed ? null : !overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label="განაცხადები"
            value={String(overview.pendingVendors)}
            tone={overview.pendingVendors > 0 ? "warning" : "neutral"}
            hint={
              overview.pendingVendors > 0 ? "საჭიროებს განხილვას" : "ყველა განხილულია"
            }
            href="/admin/vendors"
          />
          <StatTile
            label="მოდერაციაზე"
            value={String(overview.pendingProducts)}
            tone={overview.pendingProducts > 0 ? "warning" : "neutral"}
            hint={
              overview.pendingProducts > 0 ? "პროდუქტი ელოდება" : "რიგი ცარიელია"
            }
            href="/admin/products"
          />
          <StatTile
            label="აქტიური ვენდორები"
            value={String(overview.activeVendors)}
            tone="info"
            href="/admin/vendors"
          />
          <StatTile
            label="ბრუნვა"
            value={gel(overview.paidRevenue)}
            tone="success"
            hint={`${overview.paidOrders} გადახდილი შეკვეთა`}
            href="/admin/orders"
          />
        </div>
      )}
    </>
  );
}
