"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { createService, type ServiceInput } from "@/services/services";
import { useVendor } from "@/app/vendor/layout";
import { isReadyToSell } from "@/lib/vendor-readiness";
import ServiceForm from "@/components/vendor/ServiceForm";
import ReadinessGate from "@/components/vendor/ReadinessGate";
import { PanelHeading } from "@/components/panel/PanelShell";

export default function NewServicePage() {
  const router = useRouter();
  const { firebaseUser } = useAuth();
  const vendor = useVendor();
  /* სერვისზე მიტანა და საბანკო ანგარიში არ მოწმდება: თანხა ადგილზე იხდება,
     საკომისიო არ იჭრება და არაფერი იგზავნება. რჩება ერთი პირობა, ნომერი,
     რომელზეც მშობელს დაუკავშირდებიან. */
  const ready = isReadyToSell(vendor, "service");

  async function handleSubmit(input: ServiceInput) {
    if (!firebaseUser) return;
    // მაღაზიას სერვერი ტოკენიდან იგებს, ამიტომ uid აღარ მიდის სხეულში
    await createService(input);
    router.push("/vendor/services");
  }

  return (
    <>
      <PanelHeading
        title="ახალი სერვისი"
        description="შენახვის შემდეგ სერვისი მოდერაციაზე გადავა და გამოქვეყნდება ადმინისტრატორის დადასტურებისთანავე."
      />

      <ReadinessGate blocking purpose="service" />

      {ready && (
        <ServiceForm
          submitLabel="შენახვა და მოდერაციაზე გაგზავნა"
          vendorId={vendor.id}
          vendorName={vendor.businessName}
          onSubmit={handleSubmit}
        />
      )}
    </>
  );
}
