"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { getService, updateService, type ServiceInput } from "@/services/services";
import { getVendorProfile } from "@/services/finance";
import ServiceForm from "@/components/vendor/ServiceForm";
import { PanelHeading } from "@/components/panel/PanelShell";
import { EmptyState, Skeleton } from "@/components/ui/Surface";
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

  useEffect(() => {
    if (loading || !firebaseUser) return;
    const uid = firebaseUser.uid;

    getService(id).then((found) => {
      // მხოლოდ საკუთარი სერვისის რედაქტირება
      if (!found || found.vendorId !== uid) setMissing(true);
      else setService(found);
    });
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

  if (!service || vendorName === null || !firebaseUser) {
    return <Skeleton className="h-72" />;
  }

  return (
    <>
      {/* ვენდორმა შენახვამდე უნდა იცოდეს, რომ სახელის ან ფოტოს შეცვლა
          სერვისს დროებით საიტიდან მოხსნის. */}
      <PanelHeading
        title="სერვისის რედაქტირება"
        description={
          service.status === "approved"
            ? "ფასი, ქალაქები და ასაკი მაშინვე აისახება საიტზე. სახელის, აღწერის ან ფოტოს შეცვლა კი სერვისს ხელახლა მოდერაციაზე გაუშვებს და დამტკიცებამდე სიიდან მოხსნის."
            : service.status === "rejected" ? "გაასწორეთ ის, რის გამოც უარი ითქვა, და ხელახლა გაგზავნეთ. ადმინისტრაცია სერვისს თავიდან განიხილავს." : undefined
        }
      />

      <ServiceForm
        initial={{
          name: service.name,
          description: service.description,
          priceInfo: service.priceInfo,
          categoryId: service.categoryId,
          images: service.images,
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
