"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { getProduct, getProductChanges, updateProduct, type ProductInput } from "@/services/products";
import { getVendorProfile } from "@/services/finance";
import ProductForm from "@/components/vendor/ProductForm";
import { PanelHeading } from "@/components/panel/PanelShell";
import { EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import type { ListingContent } from "@/lib/listing-input";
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
  /* შემოწმების მომლოდინე ცვლილება: ფორმა ამით იხსნება, თორემ ფასის
     შესწორება მას ჩუმად წაშლიდა. `undefined` ჯერ იტვირთება. */
  const [changes, setChanges] = useState<ListingContent | null | undefined>(undefined);
  const [changesError, setChangesError] = useState("");

  useEffect(() => {
    if (loading || !firebaseUser) return;
    const uid = firebaseUser.uid;

    getProduct(id).then((found) => {
      // მხოლოდ საკუთარი პროდუქტის რედაქტირება
      if (!found || found.vendorId !== uid) setMissing(true);
      else setProduct(found);
    });
    getProductChanges(id).then(setChanges).catch((error: Error) => setChangesError(error.message));
    getVendorProfile(uid).then((vendor) => setVendorName(vendor?.businessName ?? ""));
  }, [id, firebaseUser, loading]);

  async function handleSubmit(input: ProductInput) {
    const result = await updateProduct(id, input);
    setChanges(result.changesPending ? { name: input.name, description: input.description, images: input.images, safetyWarning: input.safetyWarning } : null);
    setProduct((previous) => previous ? {
      ...previous,
      ...input,
      // შემოწმების მომლოდინე შიგთავსი საიტზე ჯერ ძველია
      ...(result.changesPending
        ? { name: previous.name, description: previous.description, images: previous.images, safetyWarning: previous.safetyWarning }
        : {}),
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

  if (changesError) {
    return <Notice>{changesError}</Notice>;
  }

  if (!product || vendorName === null || !firebaseUser || changes === undefined) {
    return <Skeleton className="h-72" />;
  }

  // ასაკი და სქესი მოგვიანებით დაემატა, ამიტომ ძველ პროდუქტებს არ აქვს
  const needsAttributes = !product.ageGroups?.length || !product.gender;

  return (
    <>
      {/* ვენდორმა შენახვამდე უნდა იცოდეს, რა აისახება მაშინვე და რა
          შემოწმების შემდეგ. ნივთი საიტიდან აღარ ქრება: ახალი შიგთავსი
          ელოდება, ძველი კი იყიდება. */}
      <PanelHeading
        title="პროდუქტის რედაქტირება"
        description={
          product.status === "approved"
            ? "ფასი, მარაგი და დანარჩენი ველები მაშინვე აისახება საიტზე. სახელის, აღწერის, ფოტოს ან უსაფრთხოების გაფრთხილების ცვლილება ადმინისტრაციის შემოწმების შემდეგ გამოჩნდება. მანამდე საიტზე წინა ვერსია ჩანს და ნივთი იყიდება."
            : product.status === "rejected" ? "გაასწორეთ ის, რის გამოც პროდუქტი უარყოფილია, და ხელახლა გაგზავნეთ. ადმინისტრაცია პროდუქტს თავიდან განიხილავს." : undefined
        }
      />

      {changes && (
        <div className="mb-5">
          <Notice tone="pending">
            თქვენი ცვლილება შემოწმებას ელოდება. საიტზე ჯერ წინა ვერსია ჩანს,
            ფორმაში კი თქვენი ახალი ვერსიაა. თუ ახლა კიდევ შეცვლით, შემოწმდება
            ბოლო ვერსია.
          </Notice>
        </div>
      )}
      {!changes && product.changesRejection && (
        <div className="mb-5">
          <Notice>
            ბოლო ცვლილება უარყოფილია და საიტზე წინა ვერსია დარჩა. გაასწორეთ
            და შეინახეთ ხელახლა. მიზეზი: {product.changesRejection.reason}
          </Notice>
        </div>
      )}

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
          name: changes?.name ?? product.name,
          description: changes?.description ?? product.description,
          price: product.price,
          salePrice: product.salePrice,
          stock: product.stock,
          categoryId: product.categoryId,
          images: changes?.images ?? product.images,
          ageGroups: product.ageGroups ?? [],
          gender: product.gender,
          brand: product.brand,
          tags: product.tags,
          warrantyMonths: product.warrantyMonths,
          safetyWarning: changes ? changes.safetyWarning : product.safetyWarning,
        }}
        submitLabel={product.status === "rejected" ? "ხელახლა განხილვაზე გაგზავნა" : "ცვლილებების შენახვა"}
        vendorId={firebaseUser.uid}
        vendorName={vendorName}
        onSubmit={handleSubmit}
      />
    </>
  );
}
