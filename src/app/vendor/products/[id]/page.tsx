"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { getProduct, updateProduct, type ProductInput } from "@/services/products";
import { getVendorProfile } from "@/services/finance";
import ProductForm from "@/components/vendor/ProductForm";
import { PanelHeading } from "@/components/panel/PanelShell";
import { EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import type { Product } from "@/types";

export default function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { firebaseUser, loading } = useAuth();
  const [product, setProduct] = useState<Product | null>(null);
  const [vendorName, setVendorName] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (loading || !firebaseUser) return;
    const uid = firebaseUser.uid;

    getProduct(id).then((found) => {
      // მხოლოდ საკუთარი პროდუქტის რედაქტირება
      if (!found || found.vendorId !== uid) setMissing(true);
      else setProduct(found);
    });
    getVendorProfile(uid).then((vendor) => setVendorName(vendor?.businessName ?? ""));
  }, [id, firebaseUser, loading]);

  async function handleSubmit(input: ProductInput) {
    const result = await updateProduct(id, input);
    setProduct((previous) => previous ? {
      ...previous,
      ...input,
      stock: result.stock,
      status: result.backToModeration ? "pending" : previous.status,
    } : previous);
    if (result.stock === input.stock) router.push("/vendor/products");
    return result;
  }

  if (missing) {
    return (
      <EmptyState
        title="პროდუქტი ვერ მოიძებნა"
        description="შესაძლოა წაშლილია ან სხვა მაღაზიას ეკუთვნის."
      />
    );
  }

  if (!product || vendorName === null || !firebaseUser) {
    return <Skeleton className="h-72" />;
  }

  // ასაკი და სქესი მოგვიანებით დაემატა, ამიტომ ძველ პროდუქტებს არ აქვს
  const needsAttributes = !product.ageGroups?.length || !product.gender;

  return (
    <>
      {/* ვენდორმა შენახვამდე უნდა იცოდეს, რომ სახელის ან ფოტოს შეცვლა
          ნივთს დროებით საიტიდან მოხსნის. შემდეგ გაგება გვიანია: ის უკვე
          გაქრება კატალოგიდან და მიზეზი გაუგებარი იქნება. */}
      <PanelHeading
        title="პროდუქტის რედაქტირება"
        description={
          product.status === "approved"
            ? "ფასი და მარაგი მაშინვე აისახება საიტზე. სახელის, აღწერის, ფოტოს ან უსაფრთხოების გაფრთხილების შეცვლა ნივთს ხელახლა მოდერაციაზე გაუშვებს და დამტკიცებამდე კატალოგიდან მოხსნის."
            : product.status === "rejected" ? "გაასწორეთ ის, რის გამოც უარი ითქვა, და ხელახლა გაგზავნეთ. ადმინისტრაცია პროდუქტს თავიდან განიხილავს." : undefined
        }
      />

      {needsAttributes && (
        <div className="mb-5">
          <Notice tone="pending">
            ამ პროდუქტს ასაკი და სქესი ჯერ არ აქვს მითითებული. შეავსეთ, რომ
            ნივთი ასაკისა და სქესის ფილტრებში გამოჩნდეს.
          </Notice>
        </div>
      )}

      <ProductForm
        initial={{
          name: product.name,
          description: product.description,
          price: product.price,
          salePrice: product.salePrice,
          stock: product.stock,
          categoryId: product.categoryId,
          images: product.images,
          ageGroups: product.ageGroups ?? [],
          gender: product.gender,
          brand: product.brand,
          tags: product.tags,
          warrantyMonths: product.warrantyMonths,
          safetyWarning: product.safetyWarning,
        }}
        submitLabel={product.status === "rejected" ? "ხელახლა განხილვაზე გაგზავნა" : "ცვლილებების შენახვა"}
        vendorId={firebaseUser.uid}
        vendorName={vendorName}
        onSubmit={handleSubmit}
      />
    </>
  );
}
