"use client";

import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { getAllVendors, getPendingProducts } from "@/services/admin";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import { Skeleton } from "@/components/ui/Surface";
import { gel } from "@/lib/format";
import type { Order } from "@/types";

interface Overview {
  pendingVendors: number;
  activeVendors: number;
  pendingProducts: number;
  paidRevenue: number;
  paidOrders: number;
}

export default function AdminHomePage() {
  const [overview, setOverview] = useState<Overview | null>(null);

  useEffect(() => {
    Promise.all([
      getAllVendors(),
      getPendingProducts(),
      getDocs(collection(db, COLLECTIONS.orders)),
    ]).then(([vendors, products, ordersSnap]) => {
      const paid = ordersSnap.docs
        .map((doc) => doc.data() as Order)
        .filter((order) => order.paymentStatus === "paid");

      setOverview({
        pendingVendors: vendors.filter((item) => item.status === "pending").length,
        activeVendors: vendors.filter((item) => item.status === "approved").length,
        pendingProducts: products.length,
        paidRevenue: paid.reduce((sum, order) => sum + order.totalAmount, 0),
        paidOrders: paid.length,
      });
    });
  }, []);

  return (
    <>
      <PanelHeading
        title="მიმოხილვა"
        description="პლატფორმის მიმდინარე მდგომარეობა ერთ ეკრანზე."
      />

      {!overview ? (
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
