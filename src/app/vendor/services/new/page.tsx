"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { createService, type ServiceInput } from "@/services/services";
import { getVendorProfile } from "@/services/finance";
import ServiceForm from "@/components/vendor/ServiceForm";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Skeleton } from "@/components/ui/Surface";

export default function NewServicePage() {
  const router = useRouter();
  const { firebaseUser } = useAuth();
  const [vendorName, setVendorName] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    getVendorProfile(firebaseUser.uid).then((vendor) =>
      setVendorName(vendor?.businessName ?? "")
    );
  }, [firebaseUser]);

  async function handleSubmit(input: ServiceInput) {
    if (!firebaseUser) return;
    await createService(firebaseUser.uid, input);
    router.push("/vendor/services");
  }

  return (
    <>
      <PanelHeading
        title="ახალი სერვისი"
        description="შენახვის შემდეგ სერვისი მოდერაციაზე გადავა და გამოქვეყნდება ადმინისტრატორის დადასტურებისთანავე."
      />
      {!firebaseUser || vendorName === null ? (
        <Skeleton className="h-72" />
      ) : (
        <ServiceForm
          submitLabel="შენახვა და მოდერაციაზე გაგზავნა"
          vendorId={firebaseUser.uid}
          vendorName={vendorName}
          onSubmit={handleSubmit}
        />
      )}
    </>
  );
}
