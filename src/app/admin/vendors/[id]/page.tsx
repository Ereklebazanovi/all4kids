"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Mail, Pause, Phone } from "lucide-react";
import { getVendorOverview } from "@/services/admin";
import { getSettings } from "@/services/settings";
import { StatTile } from "@/components/panel/PanelShell";
import LoadError from "@/components/ui/LoadError";
import { Badge, Card, Notice, SectionHeading, Skeleton } from "@/components/ui/Surface";
import {
  VENDOR_STATUS_META,
  VendorBookings,
  VendorLinks,
  VendorStatusActions,
  VendorTerms,
} from "@/components/admin/VendorParts";
import { formatDate, gel } from "@/lib/format";
import { FULFILLMENT_LABEL } from "@/lib/order-status";
import { actionError } from "@/lib/action";
import { cn } from "@/lib/cn";
import type { ListingCountsByStatus, VendorOverview } from "@/lib/server/vendor-overview";
import type { PlatformSettings, Vendor } from "@/types";

/**
 * ერთი მაღაზიის გვერდი ადმინისთვის.
 *
 * სიაში ყველაფრისთვის ადგილი არ იყო, და ის, რაც მაღაზიასთან მუშაობისას
 * ყველაზე ხშირად სჭირდება, საერთოდ არსად ჩანდა: ბოლო შეკვეთები, რამდენი
 * გააუქმა, რა ნივთი აქვს მოდერაციაზე, რა გადაერიცხა. აქ ბლოკებადაა, იმ
 * რიგით, რა რიგითაც ადმინი კითხულობს: ვინ არის და რა სტატუსშია, ფული,
 * ნივთები, შეკვეთები.
 */
export default function AdminVendorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [overview, setOverview] = useState<VendorOverview | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      setOverview(await getVendorOverview(id));
      setLoadError("");
    } catch (error) {
      setLoadError(actionError(error));
    }
  }, [id]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
    getSettings().then(setSettings).catch(() => {});
  }, [load]);

  if (loadError && !overview) {
    return (
      <>
        <BackLink />
        <LoadError message={loadError} onRetry={() => void load()} />
      </>
    );
  }
  if (!overview) {
    return (
      <>
        <BackLink />
        <Skeleton className="h-64" />
      </>
    );
  }

  const { vendor, email, money, listings, recentOrders, recentPayouts } = overview;
  const meta = VENDOR_STATUS_META[vendor.status];
  const suspended = vendor.status === "suspended";
  const live = vendor.status === "approved" || suspended;

  /* სტატუსის ან პირობების შეცვლის შემდეგ ყველაფერი ხელახლა იკითხება:
     აღდგენა ნივთებს აბრუნებს, შეჩერება მალავს, და ბლოკები ერთმანეთს უნდა
     ემთხვეოდეს. */
  function patchVendor(patch: Partial<Vendor>) {
    setOverview((current) =>
      current ? { ...current, vendor: { ...current.vendor, ...patch } } : current
    );
  }

  return (
    <>
      <BackLink />

      {/* ვინ არის, რა სტატუსშია და რა შეიძლება მასზე გაკეთდეს */}
      <Card
        className={cn(
          "mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between",
          suspended && "border-gray-300 bg-gray-100"
        )}
      >
        <div className="min-w-0 wrap-break-word">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">{vendor.businessName}</h1>
            <Badge tone={meta.tone}>
              {suspended && <Pause size={11} />}
              {meta.label}
            </Badge>
          </div>
          {(suspended || vendor.status === "rejected") && vendor.statusReason && (
            <p className="mt-1 text-sm text-sale-800">
              {suspended ? "შეჩერების" : "უარის"} მიზეზი: {vendor.statusReason}
            </p>
          )}
          <p className="tnum mt-1 text-sm text-gray-500">
            განაცხადი {formatDate(vendor.createdAt)}
            {vendor.slug && vendor.status === "approved" && (
              <>
                {" · "}
                <Link
                  href={`/shops/${vendor.slug}`}
                  target="_blank"
                  className="inline-flex items-center gap-1 font-medium text-secondary-700 hover:underline"
                >
                  მაღაზიის საჯარო გვერდი
                  <ExternalLink size={12} />
                </Link>
              </>
            )}
          </p>
        </div>
        <VendorStatusActions
          vendor={vendor}
          onNotice={setNotice}
          onChanged={(status) => {
            patchVendor({ status });
            void load();
          }}
        />
      </Card>

      {notice && (
        <div className="mb-4">
          <Notice tone="info">{notice}</Notice>
        </div>
      )}
      {loadError && (
        <div className="mb-4">
          <Notice>{loadError}</Notice>
        </div>
      )}

      <section className="mb-8">
        <SectionHeading title="კონტაქტი და განაცხადი" />
        <Card className="flex flex-col gap-2 p-5 text-sm text-gray-700">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="tnum flex items-center gap-1.5">
              <Phone size={14} className="text-gray-400" />
              {vendor.contacts.phone || "ნომერი არ არის"}
            </span>
            <span className="flex min-w-0 max-w-full items-center gap-1.5">
              <Mail size={14} className="shrink-0 text-gray-400" />
              <span className="truncate">{email || "ელფოსტა არ არის"}</span>
            </span>
          </div>
          <VendorLinks vendor={vendor} />
          <p className="tnum">
            {vendor.legalName ? (
              <>
                {vendor.legalType === "company" ? "იურიდიული პირი" : "ფიზიკური პირი"}
                <span className="text-gray-400"> · </span>
                {vendor.legalName}
                <span className="text-gray-400"> · </span>
                <span className="font-mono text-xs">{vendor.taxId}</span>
              </>
            ) : (
              <span className="text-accent-800">იურიდიული მონაცემები არ არის (ძველი განაცხადი)</span>
            )}
          </p>
          {vendor.description && (
            <p className="max-w-2xl whitespace-pre-line text-gray-600">{vendor.description}</p>
          )}
        </Card>
      </section>

      {live && (
        <section className="mb-8">
          <SectionHeading
            title="ფული"
            action={
              <Link href="/admin/payouts" className="text-sm font-medium text-secondary-700 hover:underline">
                გადარიცხვები
              </Link>
            }
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <StatTile
              label="შემდეგი გადარიცხვა"
              value={gel(money.nextPayout)}
              tone={money.nextPayout > 0 ? "success" : "neutral"}
              hint={money.debtApplied > 0 ? `${gel(money.debtApplied)} დავალიანებას დაფარავს` : undefined}
            />
            {/* იგივე სიტყვა, რაც ვენდორის ფინანსებში: ერთ თანხას ორ ეკრანზე
                ერთი სახელი უნდა ჰქონდეს, თორემ ზარისას ადმინი და მაღაზია
                სხვადასხვა რამეზე ლაპარაკობენ. */}
            <StatTile
              label="მოლოდინში"
              value={gel(money.maturing)}
              hint="გადაირიცხება ჩაბარებიდან 14 დღის შემდეგ"
            />
            <StatTile
              label="დავალიანება"
              value={gel(money.debtLeft)}
              tone={money.debtLeft > 0 ? "warning" : "neutral"}
            />
            <StatTile label="გაყიდვები სულ" value={gel(money.totalSales)} />
            <StatTile label="საკომისიო სულ" value={gel(money.totalCommission)} />
            <StatTile
              label="გადარიცხული სულ"
              value={gel(money.totalPaidOut)}
              hint={`${money.payoutCount} გადარიცხვა`}
            />
          </div>
          <Card className="mt-3 flex flex-col gap-2 p-5 text-sm">
            <p className="text-gray-700">
              საბანკო ანგარიში:{" "}
              {vendor.payout?.iban ? (
                <span className="font-mono text-xs text-gray-900">
                  {vendor.payout.iban}, {vendor.payout.accountHolder}
                </span>
              ) : (
                <span className="font-medium text-sale-700">შევსებული არ არის, გადარიცხვა ვერ მოხდება</span>
              )}
            </p>
            {recentPayouts.length > 0 && (
              <ul className="tnum flex flex-col gap-1 text-gray-600">
                {recentPayouts.map((payout) => (
                  <li key={payout.id}>
                    {formatDate(payout.createdAt)}: {gel(payout.amount)}
                    {payout.orderCount ? `, ${payout.orderCount} შეკვეთა` : ""}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      )}

      {live && (
        <section className="mb-8">
          <SectionHeading title="პირობები" />
          <Card className="p-5">
            <VendorTerms vendor={vendor} settings={settings} onSaved={(patch) => patchVendor(patch)} />
          </Card>
        </section>
      )}

      <section className="mb-8">
        <SectionHeading title="ნივთები" />
        <div className="grid gap-3 sm:grid-cols-2">
          <ListingBlock title="პროდუქტები" counts={listings.products} queue="/admin/products" />
          <ListingBlock title="სერვისები" counts={listings.services} queue="/admin/services" />
        </div>
      </section>

      <section className="mb-8">
        <SectionHeading title="ბოლო შეკვეთები" />
        <Card className="p-5">
          {(vendor.cancelCount ?? 0) > 0 && (
            <p className="tnum mb-3 text-sm text-sale-800">
              მაღაზიის ინიციატივით გაუქმდა {vendor.cancelCount} შეკვეთა
            </p>
          )}
          {recentOrders.length === 0 ? (
            <p className="text-sm text-gray-500">გადახდილი შეკვეთა ჯერ არ ჰქონია.</p>
          ) : (
            <ul className="tnum divide-y divide-gray-100 text-sm">
              {recentOrders.map((order) => (
                <li
                  key={order.orderId}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5"
                >
                  <span className="min-w-0 text-gray-700">
                    <span className="font-mono text-xs text-gray-500">#{order.orderId.slice(0, 8)}</span>{" "}
                    {formatDate(order.createdAt)}
                    {order.customerName && `, ${order.customerName}`}
                    {order.city && `, ${order.city}`}
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-gray-900">
                      {gel(order.itemsTotal + order.deliveryFee)}
                    </span>
                    {order.cancelRequested && <Badge tone="pending">გაუქმების მოთხოვნა</Badge>}
                    {order.returnRequested && <Badge tone="pending">დაბრუნების მოთხოვნა</Badge>}
                    <Badge
                      tone={
                        order.status === "cancelled"
                          ? "danger"
                          : order.status === "delivered"
                            ? "success"
                            : "info"
                      }
                    >
                      {FULFILLMENT_LABEL[order.status]}
                    </Badge>
                    {order.paidOut && <Badge tone="neutral">გადარიცხულია</Badge>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {(vendor.bookingsTotal ?? 0) > 0 && (
        <section className="mb-8">
          <SectionHeading title="ჯავშნები" />
          <Card className="p-5">
            <VendorBookings vendor={vendor} />
          </Card>
        </section>
      )}
    </>
  );
}

function BackLink() {
  return (
    <Link
      href="/admin/vendors"
      className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-secondary-700 hover:underline"
    >
      <ArrowLeft size={14} />
      ყველა ვენდორი
    </Link>
  );
}

/**
 * ნივთები სტატუსებით. „დამალულია" შეჩერების შედეგია: აღდგენისას სწორედ
 * ეს რიცხვი ბრუნდება საიტზე. მოდერაციაზე მდგარი რიგისკენ მიდის, რადგან
 * ის ერთადერთია, რაც ადმინისგან მოქმედებას ელოდება.
 */
function ListingBlock({
  title,
  counts,
  queue,
}: {
  title: string;
  counts: ListingCountsByStatus;
  queue: string;
}) {
  const rows: { label: string; value: number; tone?: string }[] = [
    { label: "საიტზეა", value: counts.approved, tone: "text-mint-700" },
    { label: "მოდერაციაზე", value: counts.pending, tone: counts.pending ? "text-accent-800" : undefined },
    { label: "დამალულია შეჩერების გამო", value: counts.suspended },
    { label: "უარყოფილი", value: counts.rejected },
  ];
  return (
    <Card className="p-5">
      <p className="label-caps text-gray-500">{title}</p>
      <ul className="tnum mt-2 flex flex-col gap-1 text-sm">
        {rows.map((row) => (
          <li key={row.label} className="flex justify-between gap-4">
            <span className="text-gray-600">{row.label}</span>
            <span className={cn("font-medium text-gray-900", row.tone)}>{row.value}</span>
          </li>
        ))}
      </ul>
      {counts.pending > 0 && (
        <Link href={queue} className="mt-3 inline-block text-sm font-medium text-secondary-700 hover:underline">
          მოდერაციის რიგი
        </Link>
      )}
    </Card>
  );
}
