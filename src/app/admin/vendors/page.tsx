"use client";

import { useEffect, useState } from "react";
import { Check, Pause, Phone, RotateCcw, X } from "lucide-react";
import { approveVendor, getAllVendors, setVendorStatus } from "@/services/admin";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { gel } from "@/lib/format";
import type { Vendor, VendorStatus } from "@/types";

const statusMeta: Record<
  VendorStatus,
  { label: string; tone: "neutral" | "pending" | "success" | "danger" }
> = {
  pending: { label: "განსახილველი", tone: "pending" },
  approved: { label: "აქტიური", tone: "success" },
  rejected: { label: "უარყოფილი", tone: "danger" },
  suspended: { label: "შეჩერებული", tone: "neutral" },
};

export default function AdminVendorsPage() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    getAllVendors()
      .then(setVendors)
      .finally(() => setLoading(false));
  }, []);

  async function updateStatus(
    vendor: Vendor,
    action: "approve" | "reject" | "suspend"
  ) {
    setBusyId(vendor.id);
    setNotice("");
    try {
      let status: VendorStatus;
      if (action === "approve") {
        await approveVendor(vendor.id, vendor.ownerUid);
        status = "approved";
      } else {
        status = action === "reject" ? "rejected" : "suspended";
        /* შეჩერება პროდუქტებსაც მალავს კატალოგიდან. ადმინმა უნდა დაინახოს,
           რამდენი ნივთი გაქრა: ეს არ არის მხოლოდ ერთი სტატუსის შეცვლა. */
        const hidden = await setVendorStatus(vendor.id, status);
        if (hidden > 0) {
          setNotice(
            `„${vendor.businessName}" შეჩერდა. კატალოგიდან დაიმალა ${hidden} პროდუქტი. აღდგენისას ისინი დაბრუნდება.`
          );
        }
      }
      setVendors((previous) =>
        previous.map((item) =>
          item.id === vendor.id ? { ...item, status } : item
        )
      );
    } finally {
      setBusyId(null);
    }
  }

  const pendingCount = vendors.filter((item) => item.status === "pending").length;

  return (
    <>
      <PanelHeading
        title="ვენდორები"
        description={
          pendingCount > 0
            ? `${pendingCount} განაცხადი ელოდება განხილვას. დადასტურებისთანავე ვენდორს პანელი ავტომატურად გაეხსნება.`
            : "ყველა განაცხადი განხილულია."
        }
      />

      {notice && (
        <div className="mb-4">
          <Notice tone="info">{notice}</Notice>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-48" />
      ) : vendors.length === 0 ? (
        <EmptyState
          title="განაცხადები ჯერ არ არის"
          description="როგორც კი ვინმე შეავსებს პარტნიორობის ფორმას, განაცხადი აქ გამოჩნდება."
        />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {vendors.map((vendor) => {
            const meta = statusMeta[vendor.status];
            const busy = busyId === vendor.id;

            return (
              <Card
                as="li"
                key={vendor.id}
                className="flex flex-wrap items-center gap-4 p-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-gray-900">{vendor.businessName}</p>
                  <p className="tnum flex items-center gap-1.5 text-sm text-gray-500">
                    <Phone size={13} className="text-gray-400" />
                    {vendor.contacts.phone || "ნომერი არ არის"}
                  </p>

                  {/* განაცხადის განხილვისას ადმინს სწორედ ეს სჭირდება:
                      ვისთან აქვს საქმე და რა ნომრით. */}
                  <p className="tnum mt-1 text-sm text-gray-600">
                    {vendor.legalName ? (
                      <>
                        {vendor.legalType === "company"
                          ? "იურიდიული პირი"
                          : "ფიზიკური პირი"}
                        <span className="text-gray-400"> · </span>
                        {vendor.legalName}
                        <span className="text-gray-400"> · </span>
                        <span className="font-mono text-xs">{vendor.taxId}</span>
                      </>
                    ) : (
                      <span className="text-accent-700">
                        იურიდიული მონაცემები არ არის (ძველი განაცხადი)
                      </span>
                    )}
                  </p>

                  {vendor.status === "approved" && !vendor.payout?.iban && (
                    <p className="mt-1 text-xs font-medium text-sale-700">
                      საბანკო ანგარიში შევსებული არ აქვს
                    </p>
                  )}
                  {vendor.description && (
                    <p className="mt-1 line-clamp-2 max-w-xl text-sm text-gray-600">
                      {vendor.description}
                    </p>
                  )}
                  {vendor.status === "approved" && vendor.pendingBalance > 0 && (
                    <p className="tnum mt-1 text-xs text-mint-700">
                      დასარიცხი ბალანსი {gel(vendor.pendingBalance)}
                    </p>
                  )}
                </div>

                <Badge tone={meta.tone}>{meta.label}</Badge>

                <div className="flex gap-2">
                  {vendor.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => updateStatus(vendor, "approve")}
                      >
                        <Check size={14} />
                        დამტკიცება
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => updateStatus(vendor, "reject")}
                      >
                        <X size={14} />
                        უარყოფა
                      </Button>
                    </>
                  )}

                  {vendor.status === "approved" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => updateStatus(vendor, "suspend")}
                    >
                      <Pause size={14} />
                      შეჩერება
                    </Button>
                  )}

                  {(vendor.status === "rejected" ||
                    vendor.status === "suspended") && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => updateStatus(vendor, "approve")}
                    >
                      <RotateCcw size={14} />
                      აღდგენა
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </ul>
      )}
    </>
  );
}
