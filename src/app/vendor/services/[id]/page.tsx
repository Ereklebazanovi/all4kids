"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { getService, getServiceChanges, updateService, type ServiceInput } from "@/services/services";
import { getVendorProfile } from "@/services/finance";
import ServiceForm from "@/components/vendor/ServiceForm";
import { PanelHeading } from "@/components/panel/PanelShell";
import { EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import type { ListingContent } from "@/lib/listing-input";
import type { Service } from "@/types";

export default function EditServicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { firebaseUser, loading } = useAuth();
  const [service, setService] = useState<Service | null>(null);
  const [vendorName, setVendorName] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  // შემოწმების მომლოდინე ცვლილება, იხ. პროდუქტის რედაქტირება
  const [changes, setChanges] = useState<ListingContent | null | undefined>(undefined);
  const [changesError, setChangesError] = useState("");

  useEffect(() => {
    if (loading || !firebaseUser) return;
    const uid = firebaseUser.uid;

    getService(id).then((found) => {
      // მხოლოდ საკუთარი სერვისის რედაქტირება
      if (!found || found.vendorId !== uid) setMissing(true);
      else setService(found);
    });
    getServiceChanges(id).then(setChanges).catch((error: Error) => setChangesError(error.message));
    getVendorProfile(uid).then((vendor) => setVendorName(vendor?.businessName ?? ""));
  }, [id, firebaseUser, loading]);

  async function handleSubmit(input: ServiceInput) {
    await updateService(id, input);
    router.push("/vendor/services");
  }

  if (missing) {
    return (
      <EmptyState
        title="სერვისი ვერ მოიძებნა"
        description="შესაძლოა წაშლილია ან სხვა მაღაზიას ეკუთვნის."
      />
    );
  }

  if (changesError) {
    return <Notice>{changesError}</Notice>;
  }

  if (!service || vendorName === null || !firebaseUser || changes === undefined) {
    return <Skeleton className="h-72" />;
  }

  return (
    <>
      {/* ვენდორმა შენახვამდე უნდა იცოდეს, რა აისახება მაშინვე და რა
          შემოწმების შემდეგ. სერვისი საიტიდან აღარ ქრება. */}
      <PanelHeading
        title="სერვისის რედაქტირება"
        description={
          service.status === "approved"
            ? "ფასი, ქალაქები და ასაკი მაშინვე აისახება საიტზე. სახელის, აღწერის ან ფოტოს ცვლილება ადმინისტრაციის შემოწმების შემდეგ გამოჩნდება. მანამდე საიტზე წინა ვერსია ჩანს და სერვისი ჯავშნებს იღებს."
            : service.status === "rejected" ? "გაასწორეთ ის, რის გამოც სერვისი უარყოფილია, და ხელახლა გაგზავნეთ. ადმინისტრაცია სერვისს თავიდან განიხილავს." : undefined
        }
      />

      {changes && (
        <div className="mb-5">
          <Notice tone="pending">
            თქვენი ცვლილება შემოწმებას ელოდება. საიტზე ჯერ წინა ვერსია ჩანს,
            ფორმაში კი თქვენი ახალი ვერსიაა.
          </Notice>
        </div>
      )}
      {!changes && service.changesRejection && (
        <div className="mb-5">
          <Notice>
            ბოლო ცვლილება უარყოფილია და საიტზე წინა ვერსია დარჩა. გაასწორეთ
            და შეინახეთ ხელახლა. მიზეზი: {service.changesRejection.reason}
          </Notice>
        </div>
      )}

      <ServiceForm
        initial={{
          name: changes?.name ?? service.name,
          description: changes?.description ?? service.description,
          priceInfo: service.priceInfo,
          categoryId: service.categoryId,
          images: changes?.images ?? service.images,
          cities: service.cities,
          ageGroups: service.ageGroups,
          tags: service.tags,
        }}
        submitLabel={service.status === "rejected" ? "ხელახლა განხილვაზე გაგზავნა" : "ცვლილებების შენახვა"}
        vendorId={firebaseUser.uid}
        vendorName={vendorName}
        onSubmit={handleSubmit}
      />
    </>
  );
}
