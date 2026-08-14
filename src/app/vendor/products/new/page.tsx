"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { createProduct, type ProductInput } from "@/services/products";
import { useVendor } from "@/app/vendor/layout";
import { isReadyToSell } from "@/lib/vendor-readiness";
import ProductForm from "@/components/vendor/ProductForm";
import ReadinessGate from "@/components/vendor/ReadinessGate";
import { PanelHeading } from "@/components/panel/PanelShell";

export default function NewProductPage() {
  const router = useRouter();
  const { firebaseUser } = useAuth();
  /* მაღაზია პანელის ჩარჩოდან მოდის და ცალკე აღარ იკითხება: ადრე ეს გვერდი
     იმავე დოკუმენტს მეორედ ითხოვდა მხოლოდ სახელისთვის. */
  const vendor = useVendor();
  const ready = isReadyToSell(vendor);

  async function handleSubmit(input: ProductInput) {
    if (!firebaseUser) return;
    // მაღაზიას სერვერი ტოკენიდან იგებს, ამიტომ uid აღარ მიდის სხეულში
    await createProduct(input);
    router.push("/vendor/products");
  }

  return (
    <>
      <PanelHeading
        title="ახალი პროდუქტი"
        description="შენახვის შემდეგ პროდუქტი მოდერაციაზე გადავა და გამოქვეყნდება ადმინისტრატორის დადასტურებისთანავე."
      />

      <ReadinessGate blocking />

      {/* ფორმა საერთოდ არ იხატება, სანამ პროფილი არ შეივსება. გამორთული
          ღილაკი აქ არ გამოდგებოდა: ვენდორი ჯერ მთელ ფორმას შეავსებდა და
          მხოლოდ ბოლოს გაიგებდა, რომ გამოქვეყნება არ შეუძლია. */}
      {ready && (
        <ProductForm
          submitLabel="შენახვა და მოდერაციაზე გაგზავნა"
          vendorId={vendor.id}
          vendorName={vendor.businessName}
          onSubmit={handleSubmit}
        />
      )}
    </>
  );
}
