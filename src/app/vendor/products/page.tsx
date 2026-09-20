"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CldImage } from "next-cloudinary";
import { Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { deleteProduct, getVendorProducts, setStock } from "@/services/products";
import { PanelHeading } from "@/components/panel/PanelShell";
import ReadinessGate from "@/components/vendor/ReadinessGate";
import { Button, ButtonLink } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { cn } from "@/lib/cn";
import { formatDate, gel } from "@/lib/format";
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

/** რამდენი დღის შემდეგ ითვლება მარაგი მიტოვებულად */
const STALE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

export default function VendorProductsPage() {
  const { firebaseUser } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  /* რომელი პროდუქტი ელოდება წაშლის დადასტურებას */
  const [deleting, setDeleting] = useState<Product | null>(null);
  /* დრო ერთხელ იზომება და მერე არ იცვლება: რენდერისას `Date.now()`-ის
     კითხვა ნიშნავს, რომ ერთი და იგივე მონაცემი ორ რენდერზე ორ სხვადასხვა
     პასუხს იძლევა. */
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!firebaseUser) return;
    getVendorProducts(firebaseUser.uid)
      .then((list) => {
        setProducts(list);
        setNow(Date.now());
      })
      .finally(() => setLoading(false));
  }, [firebaseUser]);

  async function handleDelete(product: Product) {
    setBusyId(product.id);
    try {
      await deleteProduct(product.id);
      setProducts((previous) =>
        previous.filter((item) => item.id !== product.id)
      );
      setDeleting(null);
    } finally {
      setBusyId(null);
    }
  }

  /* მარაგის შეცვლა ერთი დაჭერით, გვერდის გადატვირთვის გარეშე.
     ეკრანი მაშინვე ახლდება და ბაზას ფონურად ველოდებით: ვენდორი ზედიზედ
     რამდენჯერმე აჭერს და ყოველ ჯერზე ლოდინი მას შეაჩერებდა. */
  async function changeStock(product: Product, next: number) {
    const value = Math.max(0, next);
    if (value === product.stock) return;

    setBusyId(product.id);
    setProducts((previous) =>
      previous.map((item) =>
        item.id === product.id
          ? { ...item, stock: value, stockUpdatedAt: Date.now() }
          : item
      )
    );
    try {
      await setStock(product.id, value);
    } finally {
      setBusyId(null);
    }
  }

  const stale = products.filter(
    (product) =>
      product.status === "approved" &&
      now > 0 &&
      now - (product.stockUpdatedAt ?? product.createdAt) > STALE_DAYS * DAY_MS
  ).length;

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

      <ReadinessGate />

      {/* შეხსენება მხოლოდ მაშინ, როცა მართლა არის მიტოვებული მარაგი.
          მუდმივი გაფრთხილება მალე უხილავი ხდება. */}
      {stale > 0 && (
        <div className="mb-5">
          <Notice tone="pending">
            {stale} ნივთს მარაგი {STALE_DAYS} დღეზე მეტია არ შეხებიხართ.
            გადაამოწმეთ, თორემ მყიდველი შეიძლება იმას შეუკვეთოს, რაც აღარ
            გაქვთ.
          </Notice>
        </div>
      )}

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
            const touched = product.stockUpdatedAt ?? null;
            const isStale =
              now > 0 &&
              product.status === "approved" &&
              now - (touched ?? product.createdAt) > STALE_DAYS * DAY_MS;
            const busy = busyId === product.id;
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
                    {touched != null && (
                      <span
                        className={
                          isStale ? "text-accent-700" : "text-gray-400"
                        }
                      >
                        {" · "}
                        მარაგი განახლდა {formatDate(touched)}
                      </span>
                    )}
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

                {/* მარაგი ერთი დაჭერით.
                    ადრე სამი ცალის მოსაკლებად შვიდი ნაბიჯი იყო საჭირო:
                    პანელი, სია, პროდუქტის პოვნა, რედაქტირება, ფორმის
                    ჩატვირთვა, ველის შეცვლა, შენახვა. ცხადია, ვენდორი ამას
                    არ აკეთებდა, და სწორედ აქედან იწყებოდა მარაგის ცდომა. */}
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center rounded-md border border-gray-300">
                    <button
                      onClick={() => changeStock(product, product.stock - 1)}
                      disabled={busy || product.stock === 0}
                      className="p-2 text-gray-600 transition-colors hover:text-primary-600 disabled:text-gray-300"
                      aria-label={`${product.name}: მარაგის შემცირება`}
                    >
                      <Minus size={14} />
                    </button>
                    <span
                      className={cn(
                        "tnum w-10 text-center text-sm font-medium",
                        product.stock === 0 ? "text-gray-400" : "text-gray-900"
                      )}
                    >
                      {product.stock}
                    </span>
                    <button
                      onClick={() => changeStock(product, product.stock + 1)}
                      disabled={busy}
                      className="p-2 text-gray-600 transition-colors hover:text-primary-600 disabled:text-gray-300"
                      aria-label={`${product.name}: მარაგის გაზრდა`}
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  {/* ცალკე ღილაკი, რადგან ყველაზე ხშირი შემთხვევა სწორედ ეს
                      არის: ნივთი სხვაგან გაიყიდა და აქ ერთბაშად უნდა ჩაქრეს.
                      ოცჯერ მინუსზე დაჭერა იმავეს არ ნიშნავს. */}
                  {product.stock > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => changeStock(product, 0)}
                    >
                      ამოიწურა
                    </Button>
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
                    onClick={() => setDeleting(product)}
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

      {/* წაშლის დადასტურება.

          ტექსტი ორივე მხარეს ამბობს: რა იკარგება და რა არა. უკვე
          გაფორმებული შეკვეთები არ იშლება, რადგან `OrderItem` ნივთის
          სახელს, ფასსა და ფოტოს **საკუთარ ასლად** ინახავს. ეს
          ვენდორისთვის მთავარი შიშია და პასუხი მას ჯობია იქვე ჰქონდეს,
          თორემ ის ან საერთოდ ვერ შლის, ან შლის და ღელავს. */}
      <ConfirmDialog
        open={deleting !== null}
        title="პროდუქტის წაშლა"
        description={
          deleting
            ? `„${deleting.name}" კატალოგიდან სამუდამოდ ქრება და აღდგენა შეუძლებელია. უკვე გაფორმებულ შეკვეთებს ეს არ შეეხება: იქ ნივთის სახელი და ფასი ცალკე ინახება. თუ ნივთი დროებით აღარ გყიდიათ, მარაგის ნულზე დაყენება სჯობს.`
            : undefined
        }
        confirmLabel="წაშლა"
        cancelLabel="დახურვა"
        tone="danger"
        busy={busyId === deleting?.id}
        onConfirm={() => deleting && handleDelete(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
