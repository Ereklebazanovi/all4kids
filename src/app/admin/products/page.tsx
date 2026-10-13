"use client";

import { useEffect, useState } from "react";
import { CldImage } from "next-cloudinary";
import { Check, X } from "lucide-react";
import {
  approveProduct,
  getPendingProducts,
  getVendor,
  rejectProduct,
} from "@/services/admin";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import ListingInspection from "@/components/admin/ListingInspection";
import LoadError from "@/components/ui/LoadError";
import { getAllCategories } from "@/services/categories";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Card, EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import { actionError, withTimeout } from "@/lib/action";
import { gel } from "@/lib/format";
import type { Product } from "@/types";

interface Row extends Product {
  vendorName: string;
}

export default function AdminModerationPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  /* რომელი ჩანაწერი ელოდება უარყოფის მიზეზს */
  const [rejecting, setRejecting] = useState<{ id: string; name: string } | null>(null);
  /* რომელ ჩანაწერზე ჩავარდა მოქმედება და რატომ */
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
  /* სია ვერ ჩაიტვირთა. ცალკე მდგომარეობაა, რომ ცარიელ რიგად არ ჩაითვალოს:
     „მოდერაციაზე არაფერია" და „ვერ წავიკითხეთ" სხვადასხვა ამბავია. */
  const [loadError, setLoadError] = useState("");
  const [categories, setCategories] = useState<Map<string, string>>(new Map());
  /* დადასტურდა, მაგრამ მაღაზია შეჩერებულია: რიგიდან ქრება, საიტზე კი არ
     ჩანს, და ადმინმა უნდა იცოდეს რატომ (j6-admin AD2) */
  const [held, setHeld] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [products, allCategories] = await Promise.all([getPendingProducts(), getAllCategories()]);
        setCategories(new Map(allCategories.map((category) => [category.id, category.name])));
        // ვენდორის სახელს თითო ვენდორზე ერთხელ ვკითხულობთ
        const vendorIds = [...new Set(products.map((item) => item.vendorId))];
        const vendors = await Promise.all(vendorIds.map(getVendor));
        const nameById = new Map(
          vendors
            .filter((vendor) => vendor !== null)
            .map((vendor) => [vendor.id, vendor.businessName])
        );
        setRows(
          products.map((product) => ({
            ...product,
            vendorName: nameById.get(product.vendorId) ?? "უცნობი",
          }))
        );
      } catch (error) {
        setLoadError(actionError(error));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleApprove(product: Row) {
    setBusyId(product.id);
    setFailed(null);
    setHeld("");
    try {
      const suspended = await withTimeout(approveProduct(product));
      setRows((previous) => previous.filter((row) => row.id !== product.id));
      if (suspended) {
        setHeld(
          `„${product.name}" დადასტურდა, მაგრამ მაღაზია „${product.vendorName}" შეჩერებულია. საიტზე მაღაზიის აღდგენის შემდეგ გამოჩნდება.`
        );
      }
    } catch (error) {
      setFailed({ id: product.id, message: actionError(error) });
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(id: string, reason: string) {
    setBusyId(id);
    setFailed(null);
    try {
      await withTimeout(rejectProduct(id, reason));
      setRows((previous) => previous.filter((row) => row.id !== id));
      setRejecting(null);
    } catch (error) {
      setFailed({ id, message: actionError(error) });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PanelHeading
        title="პროდუქტების მოდერაცია"
        description="გამოქვეყნებამდე შეამოწმეთ ფოტოს ხარისხი, აღწერა და ფასი."
      />

      {held && (
        <div className="mb-4">
          <Notice tone="pending">{held}</Notice>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-48" />
      ) : loadError ? (
        <LoadError message={loadError} onRetry={() => window.location.reload()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="მოდერაციის რიგი ცარიელია"
          description="ახალი პროდუქტები ავტომატურად მოხვდება ამ სიაში."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((product) => {
            const busy = busyId === product.id;
            return (
              <Card as="li" key={product.id} className="flex flex-col gap-4 p-4">
                <div className="flex flex-wrap items-start gap-4">
                  <div className="flex flex-wrap gap-2">
                    {product.images.slice(0, 3).map((image) => (
                      <CldImage
                        key={image}
                        src={image}
                        width={160}
                        height={160}
                        crop="fill"
                        alt=""
                        className="h-20 w-20 rounded-md border border-gray-200 object-cover"
                      />
                    ))}
                  </div>

                  <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                    <p className="font-medium text-gray-900">{product.name}</p>
                    <p className="tnum text-sm text-gray-500">
                      {product.vendorName}
                      <span className="text-gray-400"> · </span>
                      {product.salePrice != null
                        ? `${gel(product.salePrice)} (ფასდაკლებით)`
                        : gel(product.price)}
                      <span className="text-gray-400">
                        {" "}
                        · მარაგი {product.stock}
                      </span>
                    </p>
                    <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-gray-600">
                      {product.description}
                    </p>
                  </div>
                </div>

                <ListingInspection listing={product} categoryName={categories.get(product.categoryId) ?? "კატეგორია აღარ არსებობს"} />

                <div className="flex gap-2 border-t border-gray-200 pt-3">
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => handleApprove(product)}
                  >
                    <Check size={14} />
                    გამოქვეყნება
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() =>
                      setRejecting({ id: product.id, name: product.name })
                    }
                  >
                    <X size={14} />
                    უარყოფა
                  </Button>
                </div>
                {failed?.id === product.id && !rejecting && (
                  <Notice>{failed.message}</Notice>
                )}
              </Card>
            );
          })}
        </ul>
      )}

      {/* მიზეზი სავალდებულოა: ის პირდაპირ ვენდორთან მიდის შეტყობინებაში
          და მის გარეშე ვენდორი იმავე პროდუქტს ხელახლა გამოგზავნის. */}
      <ConfirmDialog
        open={rejecting !== null}
        title="პროდუქტის უარყოფა"
        description={
          rejecting
            ? `„${rejecting.name}" კატალოგში არ გამოქვეყნდება. მიზეზს ვენდორი შეტყობინებაში მიიღებს და შესწორების შემდეგ ხელახლა გამოგზავნის.`
            : undefined
        }
        prompt={{
          label: "უარყოფის მიზეზი",
          hint: "ამ ტექსტს ვენდორი დაინახავს",
          placeholder: "მაგალითად: ფოტო ბუნდოვანია, ნივთი კარგად არ ჩანს",
          required: true,
        }}
        confirmLabel="უარყოფა"
        cancelLabel="დახურვა"
        tone="danger"
        busy={busyId === rejecting?.id}
        error={rejecting && failed?.id === rejecting.id ? failed.message : undefined}
        onConfirm={(reason) => rejecting && handleReject(rejecting.id, reason)}
        onCancel={() => {
          setRejecting(null);
          setFailed(null);
        }}
      />
    </>
  );
}
