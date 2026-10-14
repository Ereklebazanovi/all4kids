"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Mail, Pause, Phone } from "lucide-react";
import { getAllVendors, getVendorEmails } from "@/services/admin";
import LoadError from "@/components/ui/LoadError";
import { PanelHeading } from "@/components/panel/PanelShell";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Surface";
import { VENDOR_STATUS_META } from "@/components/admin/VendorParts";
import { gel } from "@/lib/format";
import { actionError } from "@/lib/action";
import { cn } from "@/lib/cn";
import type { Vendor, VendorStatus } from "@/types";

type Filter = "all" | VendorStatus;

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "ყველა" },
  { value: "pending", label: "განსახილველი" },
  { value: "approved", label: "აქტიური" },
  { value: "suspended", label: "შეჩერებული" },
  { value: "rejected", label: "უარყოფილი" },
];

/**
 * ვენდორების სია.
 *
 * ადრე აქ ერთ ბარათზე ყველაფერი იყო: კონტაქტები, იურიდიული მონაცემები,
 * ბმულები, ბალანსი, ვალი, პირობები, ჯავშნები და ღილაკები. ოც მაღაზიაზე
 * სია ერთ გრძელ ფურცლად იქცეოდა, შეჩერებული კი აქტიურისგან თითქმის არ
 * განსხვავდებოდა. ახლა სია მხოლოდ იმას აჩვენებს, რითიც სწორ მაღაზიას
 * იპოვი და მიხვდები, სჭირდება თუ არა ყურადღება; ყველაფერი დანარჩენი და
 * ყველა მოქმედება მაღაზიის გვერდზეა (`/admin/vendors/{id}`).
 */
export default function AdminVendorsPage() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  /* მფლობელის ელფოსტა `uid` → `email`. ცალკე და არა `Vendor`-ზე ველად:
     იხ. `getVendorEmails`-ის კომენტარი. */
  const [emails, setEmails] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  /* სია ვერ ჩაიტვირთა: „ვენდორები არ არის"-ად არ უნდა ჩაითვალოს */
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    getAllVendors()
      .then(async (list) => {
        setVendors(list);
        /* ელფოსტები სიის მიღების შემდეგ და ცალკე: მათი ჩავარდნა სიას არ
           უნდა შლიდეს, რადგან დანარჩენი ინფორმაცია მის გარეშეც სრულია. */
        setEmails(
          await getVendorEmails(list.map((v) => v.ownerUid || v.id)).catch(
            () => new Map<string, string>()
          )
        );
      })
      .catch((error) => setLoadError(actionError(error)))
      .finally(() => setLoading(false));
  }, []);

  const counts = vendors.reduce<Record<Filter, number>>(
    (sum, vendor) => ({ ...sum, [vendor.status]: sum[vendor.status] + 1 }),
    { all: vendors.length, pending: 0, approved: 0, suspended: 0, rejected: 0 }
  );
  const shown = filter === "all" ? vendors : vendors.filter((v) => v.status === filter);

  return (
    <>
      <PanelHeading
        title="ვენდორები"
        description={
          counts.pending > 0
            ? `${counts.pending} განაცხადი ელოდება განხილვას. გახსენით მაღაზია, რომ დაამტკიცოთ ან უარყოთ.`
            : "ყველა განაცხადი განხილულია."
        }
      />

      {loading ? (
        <Skeleton className="h-48" />
      ) : loadError ? (
        <LoadError message={loadError} onRetry={() => window.location.reload()} />
      ) : vendors.length === 0 ? (
        <EmptyState
          title="განაცხადები ჯერ არ არის"
          description="როგორც კი ვინმე შეავსებს პარტნიორობის ფორმას, განაცხადი აქ გამოჩნდება."
        />
      ) : (
        <>
          {/* ფილტრი რაოდენობებით: ერთი შეხედვით ჩანს, რამდენი მაღაზია
              მუშაობს, რამდენი ელოდება და რამდენია გაჩერებული. */}
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="სტატუსის ფილტრი">
            {FILTERS.filter((item) => item.value === "all" || counts[item.value] > 0).map(
              (item) => {
                const active = filter === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(item.value)}
                    className={cn(
                      "tnum rounded-full border px-3 py-1.5 text-sm transition-colors",
                      active
                        ? "border-secondary-600 bg-secondary-600 font-medium text-white"
                        : "border-gray-300 bg-white text-gray-700 hover:border-gray-500"
                    )}
                  >
                    {item.label} {counts[item.value]}
                  </button>
                );
              }
            )}
          </div>

          <ul className="flex flex-col gap-2.5">
            {shown.map((vendor) => (
              <VendorRow
                key={vendor.id}
                vendor={vendor}
                email={emails.get(vendor.ownerUid || vendor.id) ?? ""}
              />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/**
 * ერთი მწკრივი: ვინ არის, რა სტატუსშია და რა სჭირდება.
 *
 * შეჩერებული ჩამქრალ ფონზეა და მიზეზი თავშივე წერია, რომ აქტიურში არ
 * აირიოს. ნიშნები მხოლოდ მაშინ ჩანს, როცა რამე მოსაგვარებელია.
 */
function VendorRow({ vendor, email }: { vendor: Vendor; email: string }) {
  const meta = VENDOR_STATUS_META[vendor.status];
  const suspended = vendor.status === "suspended";
  const live = vendor.status === "approved" || suspended;

  return (
    <Card
      as="li"
      className={cn(
        "flex flex-col items-start gap-3 p-4 sm:flex-row sm:items-center",
        suspended && "border-gray-300 bg-gray-100"
      )}
    >
      <div className="w-full min-w-0 wrap-break-word sm:flex-1">
        <Link
          href={`/admin/vendors/${vendor.id}`}
          className="flex items-center gap-1.5 font-medium text-gray-900 hover:text-secondary-700 hover:underline"
        >
          {suspended && <Pause size={14} className="shrink-0 text-sale-700" />}
          {vendor.businessName}
        </Link>
        {suspended && (
          <p className="mt-0.5 text-sm text-sale-800">
            შეჩერებულია{vendor.statusReason ? `: ${vendor.statusReason}` : ""}
          </p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
          <span className="tnum flex items-center gap-1.5">
            <Phone size={13} className="text-gray-400" />
            {vendor.contacts.phone || "ნომერი არ არის"}
          </span>
          <span className="flex min-w-0 max-w-full items-center gap-1.5">
            <Mail size={13} className="shrink-0 text-gray-400" />
            <span className="truncate">{email || "ელფოსტა არ არის"}</span>
          </span>
        </div>

        {vendor.status === "pending" && (
          <p className="mt-1 text-sm text-gray-600">
            {vendor.legalName
              ? `${vendor.legalType === "company" ? "იურიდიული პირი" : "ფიზიკური პირი"}, ${vendor.legalName}`
              : "იურიდიული მონაცემები არ არის (ძველი განაცხადი)"}
          </p>
        )}

        {live && (
          <div className="tnum mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {vendor.status === "approved" && !vendor.payout?.iban && (
              <span className="font-medium text-sale-700">საბანკო ანგარიში არ აქვს</span>
            )}
            {vendor.pendingBalance > 0 && (
              <span className="text-mint-700">დასარიცხი {gel(vendor.pendingBalance)}</span>
            )}
            {(vendor.payoutDebt ?? 0) > 0 && (
              <span className="text-sale-700">დავალიანება {gel(vendor.payoutDebt ?? 0)}</span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Badge tone={meta.tone}>
          {suspended && <Pause size={11} />}
          {meta.label}
        </Badge>
        <ButtonLink
          href={`/admin/vendors/${vendor.id}`}
          size="sm"
          variant={vendor.status === "pending" ? "primary" : "outline"}
        >
          {vendor.status === "pending" ? "განხილვა" : "გახსნა"}
          <ChevronRight size={14} />
        </ButtonLink>
      </div>
    </Card>
  );
}
