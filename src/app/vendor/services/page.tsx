"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CldImage } from "next-cloudinary";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { deleteService, getVendorServices } from "@/services/services";
import LoadError from "@/components/ui/LoadError";
import { PanelHeading } from "@/components/panel/PanelShell";
import ReadinessGate from "@/components/vendor/ReadinessGate";
import { ButtonLink } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Surface";
import { ageRangeLabel } from "@/lib/taxonomy";
import { actionError, withTimeout } from "@/lib/action";
import type { ModerationStatus, Service } from "@/types";

const statusBadge: Record<
  ModerationStatus,
  { label: string; tone: "neutral" | "pending" | "success" | "danger" }
> = {
  draft: { label: "მონახაზი", tone: "neutral" },
  pending: { label: "მოდერაციაზეა", tone: "pending" },
  approved: { label: "გამოქვეყნებულია", tone: "success" },
  rejected: { label: "უარყოფილია", tone: "danger" },
  suspended: { label: "დამალულია", tone: "neutral" },
};

/** რამდენ ქალაქს ვწერთ სრულად, სანამ „და კიდევ N"-ზე გადავალთ */
const CITIES_SHOWN = 3;

export default function VendorServicesPage() {
  const { firebaseUser } = useAuth();
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  /* სია ვერ ჩაიტვირთა. ცალკე მდგომარეობაა, რომ ჩავარდნა ცარიელ სიად
     არ ჩაითვალოს: „შეკვეთები არ არის" ვენდორს მშვიდად ტოვებს მაშინ, როცა
     შეკვეთა შეიძლება ელოდებოდეს. */
  const [loadError, setLoadError] = useState("");
  /* რომელი სერვისი ელოდება წაშლის დადასტურებას */
  const [deleting, setDeleting] = useState<Service | null>(null);
  const [busy, setBusy] = useState(false);
  /* წაშლის შეცდომა. ჩანს ფანჯარაში, რადგან წაშლა მხოლოდ იქიდან ხდება */
  const [error, setError] = useState("");

  useEffect(() => {
    if (!firebaseUser) return;
    getVendorServices(firebaseUser.uid)
      .then(setServices)
      .catch((error) => setLoadError(actionError(error)))
      .finally(() => setLoading(false));
  }, [firebaseUser]);

  async function handleDelete(service: Service) {
    setBusy(true);
    setError("");
    try {
      await withTimeout(deleteService(service.id));
      setServices((previous) =>
        previous.filter((item) => item.id !== service.id)
      );
      setDeleting(null);
    } catch (caught) {
      setError(actionError(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PanelHeading
        title="სერვისები"
        description="სერვისზე გადახდა საიტზე არ ხდება. მომხმარებელი ჯავშნის მოთხოვნას ტოვებს, თქვენ უკავშირდებით და თანხას ადგილზე იღებთ."
        action={
          <ButtonLink href="/vendor/services/new">
            <Plus size={16} />
            დამატება
          </ButtonLink>
        }
      />

      <ReadinessGate purpose="service" />

      {loading ? (
        <Skeleton className="h-48" />
      ) : loadError ? (
        <LoadError message={loadError} onRetry={() => window.location.reload()} />
      ) : services.length === 0 ? (
        <EmptyState
          title="სერვისები ჯერ არ გაქვთ"
          description="დაამატეთ პირველი სერვისი და გაუშვით მოდერაციაზე."
          action={
            <ButtonLink href="/vendor/services/new">სერვისის დამატება</ButtonLink>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {services.map((service) => {
            const badge = statusBadge[service.status];
            const shown = service.cities.slice(0, CITIES_SHOWN);
            const rest = service.cities.length - shown.length;
            const ages = ageRangeLabel(service.ageGroups);
            return (
              <Card
                as="li"
                key={service.id}
                className="flex flex-wrap items-center gap-4 p-3"
              >
                {service.images[0] ? (
                  <CldImage
                    src={service.images[0]}
                    width={120}
                    height={120}
                    crop="fill"
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-md object-cover"
                  />
                ) : (
                  <div className="h-14 w-14 shrink-0 rounded-md bg-gray-100" />
                )}

                {/* მინიმალური სიგანე: მის გარეშე ტელეფონზე ტექსტი ღილაკებს ქვეშ
                    იჭყლიტებოდა, ახლა ღილაკები შემდეგ ხაზზე გადადის */}
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate font-medium text-gray-900">
                    {service.name}
                  </p>
                  <p className="text-sm text-gray-500">
                    <span className="tnum font-medium text-primary-600">
                      {service.priceInfo}
                    </span>
                    {ages && <span className="text-gray-400"> · {ages}</span>}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">
                    <MapPin size={12} className="shrink-0" />
                    <span className="truncate">
                      {shown.join(", ")}
                      {rest > 0 && ` და კიდევ ${rest}`}
                    </span>
                  </p>
                  {/* ნივთი საიტზეა და იყიდება, ელოდება მხოლოდ ახალი შიგთავსი */}
                  {service.changesPendingAt ? (
                    <p className="mt-0.5 text-xs text-accent-700">
                      ცვლილება შემოწმებას ელოდება. საიტზე წინა ვერსია ჩანს.
                    </p>
                  ) : service.changesRejection ? (
                    <p className="mt-0.5 text-xs text-primary-700">
                      ცვლილებაზე უარი ეთქვა, საიტზე წინა ვერსიაა. მიზეზი: {service.changesRejection.reason}
                    </p>
                  ) : null}
                  {service.status === "rejected" && service.rejectionReason && (
                    <p className="mt-0.5 text-xs text-primary-700">
                      მიზეზი: {service.rejectionReason}
                    </p>
                  )}
                  {service.status === "suspended" && (
                    <p className="mt-0.5 text-xs text-gray-600">
                      მაღაზია შეჩერებულია, ამიტომ სერვისი საიტზე არ ჩანს.
                      აღდგენისთანავე დაბრუნდება.
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                  {service.changesPendingAt ? <Badge tone="pending">ცვლილება შემოწმებაზე</Badge> : null}
                </div>

                <div className="flex gap-1">
                  <Link
                    href={`/vendor/services/${service.id}`}
                    className="rounded-md p-2 text-gray-500 transition-colors hover:bg-secondary-50 hover:text-secondary-700"
                    aria-label={`${service.name} რედაქტირება`}
                  >
                    <Pencil size={16} />
                  </Link>
                  <button
                    onClick={() => setDeleting(service)}
                    className="rounded-md p-2 text-gray-500 transition-colors hover:bg-primary-50 hover:text-primary-600"
                    aria-label={`${service.name} წაშლა`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </Card>
            );
          })}
        </ul>
      )}

      {/* სერვისზე გადახდა საიტზე არ ხდება, ანუ შეკვეთის ისტორია მასზე
          არ ეკიდება. სამაგიეროდ ჯავშნები ეკიდება: მათში სერვისის
          სახელი ცალკე ინახება, ანუ წაშლის შემდეგაც იკითხება. */}
      <ConfirmDialog
        open={deleting !== null}
        title="სერვისის წაშლა"
        description={
          deleting
            ? `„${deleting.name}" კატალოგიდან სამუდამოდ ქრება და აღდგენა შეუძლებელია. უკვე მიღებულ ჯავშნებს ეს არ შეეხება.`
            : undefined
        }
        confirmLabel="წაშლა"
        cancelLabel="დახურვა"
        tone="danger"
        busy={busy}
        error={error || undefined}
        onConfirm={() => deleting && handleDelete(deleting)}
        onCancel={() => {
          setDeleting(null);
          setError("");
        }}
      />
    </>
  );
}
