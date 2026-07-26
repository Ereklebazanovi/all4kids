"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { createProduct, type ProductInput } from "@/services/products";
import { getVendorProfile } from "@/services/finance";
import ProductForm from "@/components/vendor/ProductForm";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Skeleton } from "@/components/ui/Surface";

export default function NewProductPage() {
  const router = useRouter();
  const { firebaseUser } = useAuth();
  const [vendorName, setVendorName] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseUser) return;
    getVendorProfile(firebaseUser.uid).then((vendor) =>
      setVendorName(vendor?.businessName ?? "")
    );
  }, [firebaseUser]);

  async function handleSubmit(input: ProductInput) {
    if (!firebaseUser) return;
    await createProduct(firebaseUser.uid, input);
    router.push("/vendor/products");
  }

  return (
    <>
      <PanelHeading
        title="ახალი პროდუქტი"
        description="შენახვის შემდეგ პროდუქტი მოდერაციაზე გადავა და გამოქვეყნდება ადმინისტრატორის დადასტურებისთანავე."
      />
      {!firebaseUser || vendorName === null ? (
        <Skeleton className="h-72" />
      ) : (
        <ProductForm
          submitLabel="შენახვა და მოდერაციაზე გაგზავნა"
          vendorId={firebaseUser.uid}
          vendorName={vendorName}
          onSubmit={handleSubmit}
        />
      )}
    </>
  );
}
