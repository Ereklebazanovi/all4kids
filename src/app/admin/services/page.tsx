"use client";

import { useEffect, useState } from "react";
import { CldImage } from "next-cloudinary";
import { Check, MapPin, X } from "lucide-react";
import {
  approveService,
  getPendingServices,
  getVendor,
  rejectService,
} from "@/services/admin";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import ListingInspection from "@/components/admin/ListingInspection";
import LoadError from "@/components/ui/LoadError";
import { getAllCategories } from "@/services/categories";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Card, EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import { actionError, withTimeout } from "@/lib/action";
import { ageRangeLabel } from "@/lib/taxonomy";
import type { Service } from "@/types";

interface Row extends Service {
  vendorName: string;
}

export default function AdminServiceModerationPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  /* რომელი ჩანაწერი ელოდება უარყოფის მიზეზს */
  const [rejecting, setRejecting] = useState<{ id: string; name: string } | null>(null);
  /* რომელ ჩანაწერზე ჩავარდა მოქმედება და რატომ */
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
  /* სია ვერ ჩაიტვირთა: ცარიელ რიგად არ უნდა ჩაითვალოს */
  const [loadError, setLoadError] = useState("");
  const [categories, setCategories] = useState<Map<string, string>>(new Map());
  /* დადასტურდა, მაგრამ მაღაზია შეჩერებულია: რიგიდან ქრება, საიტზე კი არ
     ჩანს, და ადმინმა უნდა იცოდეს რატომ (j6-admin AD2) */
  const [held, setHeld] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [services, allCategories] = await Promise.all([getPendingServices(), getAllCategories()]);
        setCategories(new Map(allCategories.map((category) => [category.id, category.name])));
        // ვენდორის სახელს თითო ვენდორზე ერთხელ ვკითხულობთ
        const vendorIds = [...new Set(services.map((item) => item.vendorId))];
        const vendors = await Promise.all(vendorIds.map(getVendor));
        const nameById = new Map(
          vendors
            .filter((vendor) => vendor !== null)
            .map((vendor) => [vendor.id, vendor.businessName])
        );
        setRows(
          services.map((service) => ({
            ...service,
            vendorName: nameById.get(service.vendorId) ?? "უცნობი",
          }))
        );
      } catch (error) {
        setLoadError(actionError(error));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleApprove(id: string) {
    setBusyId(id);
    setFailed(null);
    setHeld("");
    try {
      const suspended = await withTimeout(approveService(id));
      const row = rows.find((item) => item.id === id);
      setRows((previous) => previous.filter((item) => item.id !== id));
      if (suspended) {
        setHeld(
          `„${row?.name ?? "სერვისი"}" დადასტურდა, მაგრამ მაღაზია „${row?.vendorName ?? ""}" შეჩერებულია. საიტზე მაღაზიის აღდგენის შემდეგ გამოჩნდება.`
        );
      }
    } catch (error) {
      setFailed({ id, message: actionError(error) });
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(id: string, reason: string) {
    setBusyId(id);
    setFailed(null);
    try {
      await withTimeout(rejectService(id, reason));
      setRows((previous) => previous.filter((row) => row.id !== id));
      setRejecting(null);
    } catch (error) {
      setFailed({ id, message: actionError(error) });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PanelHeading
        title="სერვისების მოდერაცია"
        description="შეამოწმეთ აღწერა, ფოტოს ხარისხი და ის, რომ ფასი გასაგებად წერია. სერვისზე გადახდა საიტზე არ ხდება."
      />

      {held && (
        <div className="mb-4">
          <Notice tone="pending">{held}</Notice>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-48" />
      ) : loadError ? (
        <LoadError message={loadError} onRetry={() => window.location.reload()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="მოდერაციის რიგი ცარიელია"
          description="ახალი სერვისები ავტომატურად მოხვდება ამ სიაში."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((service) => {
            const busy = busyId === service.id;
            const ages = ageRangeLabel(service.ageGroups);
            return (
              <Card as="li" key={service.id} className="flex flex-col gap-4 p-4">
                <div className="flex flex-wrap items-start gap-4">
                  <div className="flex flex-wrap gap-2">
                    {service.images.slice(0, 3).map((image) => (
                      <CldImage
                        key={image}
                        src={image}
                        width={160}
                        height={160}
                        crop="fill"
                        alt=""
                        className="h-20 w-20 rounded-md border border-gray-200 object-cover"
                      />
                    ))}
                  </div>

                  <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                    <p className="font-medium text-gray-900">{service.name}</p>
                    <p className="text-sm text-gray-500">
                      {service.vendorName}
                      <span className="text-gray-400"> · </span>
                      <span className="tnum">{service.priceInfo}</span>
                      {ages && (
                        <span className="text-gray-400"> · {ages}</span>
                      )}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">
                      <MapPin size={12} className="shrink-0" />
                      {service.cities.join(", ")}
                    </p>
                    <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-gray-600">
                      {service.description}
                    </p>
                  </div>
                </div>

                <ListingInspection listing={service} categoryName={categories.get(service.categoryId) ?? "კატეგორია აღარ არსებობს"} />

                <div className="flex gap-2 border-t border-gray-200 pt-3">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => handleApprove(service.id)}
                  >
                    <Check size={14} />
                    გამოქვეყნება
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() =>
                      setRejecting({ id: service.id, name: service.name })
                    }
                  >
                    <X size={14} />
                    უარყოფა
                  </Button>
                </div>
                {failed?.id === service.id && !rejecting && (
                  <Notice>{failed.message}</Notice>
                )}
              </Card>
            );
          })}
        </ul>
      )}

      {/* მიზეზი სავალდებულოა: ის პირდაპირ ვენდორთან მიდის შეტყობინებაში
          და მის გარეშე ვენდორი იმავე სერვისს ხელახლა გამოგზავნის. */}
      <ConfirmDialog
        open={rejecting !== null}
        title="სერვისის უარყოფა"
        description={
          rejecting
            ? `„${rejecting.name}" კატალოგში არ გამოქვეყნდება. მიზეზს ვენდორი შეტყობინებაში მიიღებს და შესწორების შემდეგ ხელახლა გამოგზავნის.`
            : undefined
        }
        prompt={{
          label: "უარყოფის მიზეზი",
          hint: "ამ ტექსტს ვენდორი დაინახავს",
          placeholder: "მაგალითად: აღწერიდან გაუგებარია, რას მოიცავს სერვისი",
          required: true,
        }}
        confirmLabel="უარყოფა"
        cancelLabel="დახურვა"
        tone="danger"
        busy={busyId === rejecting?.id}
        error={rejecting && failed?.id === rejecting.id ? failed.message : undefined}
        onConfirm={(reason) => rejecting && handleReject(rejecting.id, reason)}
        onCancel={() => {
          setRejecting(null);
          setFailed(null);
        }}
      />
    </>
  );
}
