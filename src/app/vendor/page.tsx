"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useVendor } from "@/app/vendor/layout";
import { getVendorProducts } from "@/services/products";
import { getVendorOrders } from "@/services/orders";
import { getVendorPayoutSummary, type VendorPayoutSummary } from "@/services/finance";
import LoadError from "@/components/ui/LoadError";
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
  /** null: ფინანსები ვერ ჩაიტვირთა. დანარჩენი ფილები მაინც ჩანს. */
  money: VendorPayoutSummary | null;
}

/** ფილის ქვეწარწერა: ჯერ ვალი, რადგან ის ციფრს ამცირებს და ახსნა სჭირდება */
function nextPayoutHint(money: VendorPayoutSummary | null): string {
  if (!money) return "ფინანსები ვერ ჩაიტვირთა, ნახეთ ფინანსების გვერდი";
  if (money.debt > 0) return `დავალიანება ${gel(money.debt)} იქვითება`;
  if (money.matured > 0) return "ვადა დამდგარია, გადაირიცხება უახლოეს ანგარიშსწორებაზე";
  if (money.maturing > 0) return `მოლოდინში კიდევ ${gel(money.maturing)}`;
  return "გადასარიცხად მზა თანხა ჯერ არ არის";
}

export default function VendorHomePage() {
  const { firebaseUser, profile } = useAuth();
  /* შეჩერებულს გამოქვეყნების მოწოდება არ ეკუთვნის: ის ამას ვერ შეძლებს,
     და ღილაკი, რომელიც შეცდომით მთავრდება, ზოლის ახსნას ეწინააღმდეგება. */
  const suspended = useVendor().status === "suspended";
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    Promise.all([
      getVendorProducts(uid),
      getVendorOrders(uid),
      getVendorPayoutSummary(firebaseUser),
    ]).then(([products, orders, money]) =>
      setStats({
        products: products.length,
        pendingProducts: products.filter((item) => item.status === "pending").length,
        // გაუქმებული შეკვეთა სიაში ჩანს, მაგრამ რიცხვში არ ითვლება
        orders: orders.filter((item) => item.status !== "cancelled").length,
        newOrders: orders.filter((item) => item.status === "new" && !item.cancelRequested && !item.returnRequested).length,
        money,
      })
    ).catch(() => setFailed(true));
  }, [firebaseUser]);

  return (
    <>
      <PanelHeading
        title={`მოგესალმებით${profile?.displayName ? `, ${profile.displayName}` : ""}`}
        description="აქ ტვირთავთ პროდუქტებს, ამუშავებთ შეკვეთებს და თვალს ადევნებთ ფინანსებს."
      />

      {!suspended && <ReadinessGate />}

      {/* ვენდორისთვის ეს ყველაზე ღირებული არხია: ახალი შეკვეთის ან
          ჯავშნის დაგვიანებით გაგება პირდაპირ დაკარგული გაყიდვაა. ფოსტა
          მიდის, მაგრამ ფოსტას დღეში ერთხელ თუ ხსნიან. */}
      <div className="mb-6">
        <PushAsk reason="ახალი შეკვეთა და ჯავშნის მოთხოვნა მაშინვე გაიგეთ, პანელის გახსნის გარეშე." />
      </div>

      {failed && <LoadError onRetry={() => window.location.reload()} />}
      {!stats && failed ? null : !stats ? (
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
            {/* იგივე ციფრი, რასაც ადმინი გადარიცხვისას ხედავს. ადრე აქ
                `pendingBalance` ეწერა: მასში მოუმწიფებელი თანხაც ზის და ვალი
                არ აკლდება, ანუ ვენდორი 180-ს ელოდა, 90 კი მოდიოდა. */}
            <StatTile
              label="შემდეგი გადარიცხვა"
              value={stats.money ? gel(stats.money.nextPayout) : "..."}
              tone={stats.money && stats.money.debt > 0 ? "warning" : "success"}
              hint={nextPayoutHint(stats.money)}
              href="/vendor/finance"
            />
          </div>

          {stats.products === 0 && !suspended && (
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
