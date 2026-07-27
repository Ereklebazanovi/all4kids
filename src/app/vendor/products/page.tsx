"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CldImage } from "next-cloudinary";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { deleteProduct, getVendorProducts } from "@/services/products";
import { PanelHeading } from "@/components/panel/PanelShell";
import { ButtonLink } from "@/components/ui/Button";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/Surface";
import { gel } from "@/lib/format";
import type { ModerationStatus, Product } from "@/types";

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

export default function VendorProductsPage() {
  const { firebaseUser } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!firebaseUser) return;
    getVendorProducts(firebaseUser.uid)
      .then(setProducts)
      .finally(() => setLoading(false));
  }, [firebaseUser]);

  async function handleDelete(product: Product) {
    if (!confirm(`წაიშალოს „${product.name}"?`)) return;
    await deleteProduct(product.id);
    setProducts((previous) => previous.filter((item) => item.id !== product.id));
  }

  return (
    <>
      <PanelHeading
        title="პროდუქტები"
        action={
          <ButtonLink href="/vendor/products/new">
            <Plus size={16} />
            დამატება
          </ButtonLink>
        }
      />

      {loading ? (
        <Skeleton className="h-48" />
      ) : products.length === 0 ? (
        <EmptyState
          title="პროდუქტები ჯერ არ გაქვთ"
          description="დაამატეთ პირველი პროდუქტი და გაუშვით მოდერაციაზე."
          action={
            <ButtonLink href="/vendor/products/new">პროდუქტის დამატება</ButtonLink>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {products.map((product) => {
            const badge = statusBadge[product.status];
            return (
              <Card
                as="li"
                key={product.id}
                className="flex flex-wrap items-center gap-4 p-3"
              >
                {product.images[0] ? (
                  <CldImage
                    src={product.images[0]}
                    width={120}
                    height={120}
                    crop="fill"
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-md object-cover"
                  />
                ) : (
                  <div className="h-14 w-14 shrink-0 rounded-md bg-gray-100" />
                )}

                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-gray-900">
                    {product.name}
                  </p>
                  <p className="tnum text-sm text-gray-500">
                    {product.salePrice != null ? (
                      <>
                        <span className="font-medium text-primary-600">
                          {gel(product.salePrice)}
                        </span>{" "}
                        <s>{gel(product.price)}</s>
                      </>
                    ) : (
                      gel(product.price)
                    )}
                    <span className="text-gray-400"> · მარაგი {product.stock}</span>
                  </p>
                  {product.status === "rejected" && product.rejectionReason && (
                    <p className="mt-0.5 text-xs text-primary-700">
                      მიზეზი: {product.rejectionReason}
                    </p>
                  )}
                  {/* ვენდორმა უნდა იცოდეს, რომ პროდუქტს არაფერი სჭირს:
                      მაღაზიაა შეჩერებული და აღდგენისთანავე დაბრუნდება. */}
                  {product.status === "suspended" && (
                    <p className="mt-0.5 text-xs text-gray-600">
                      მაღაზია შეჩერებულია, ამიტომ ნივთი კატალოგში არ ჩანს.
                      აღდგენისთანავე დაბრუნდება.
                    </p>
                  )}
                </div>

                <Badge tone={badge.tone}>{badge.label}</Badge>

                <div className="flex gap-1">
                  <Link
                    href={`/vendor/products/${product.id}`}
                    className="rounded-md p-2 text-gray-500 transition-colors hover:bg-secondary-50 hover:text-secondary-700"
                    aria-label={`${product.name} რედაქტირება`}
                  >
                    <Pencil size={16} />
                  </Link>
                  <button
                    onClick={() => handleDelete(product)}
                    className="rounded-md p-2 text-gray-500 transition-colors hover:bg-primary-50 hover:text-primary-600"
                    aria-label={`${product.name} წაშლა`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </Card>
            );
          })}
        </ul>
      )}
    </>
  );
}
