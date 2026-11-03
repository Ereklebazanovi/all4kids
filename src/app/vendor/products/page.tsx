"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CldImage } from "next-cloudinary";
import { Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { deleteProduct, getVendorProducts, setStock } from "@/services/products";
import LoadError from "@/components/ui/LoadError";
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
import { actionError, withTimeout } from "@/lib/action";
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
  /* სია ვერ ჩაიტვირთა. ცალკე მდგომარეობაა, რომ ჩავარდნა ცარიელ სიად
     არ ჩაითვალოს: „შეკვეთები არ არის" ვენდორს მშვიდად ტოვებს მაშინ, როცა
     შეკვეთა შეიძლება ელოდებოდეს. */
  const [loadError, setLoadError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  /* რომელი პროდუქტი ელოდება წაშლის დადასტურებას */
  const [deleting, setDeleting] = useState<Product | null>(null);
  /* რომელ პროდუქტზე ჩავარდა მოქმედება და რატომ: შეცდომა იმავე მწკრივში
     ჩანს, სადაც ღილაკს დააჭირეს. */
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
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
      .catch((error) => setLoadError(actionError(error)))
      .finally(() => setLoading(false));
  }, [firebaseUser]);

  async function handleDelete(product: Product) {
    setBusyId(product.id);
    setFailed(null);
    try {
      await withTimeout(deleteProduct(product.id));
      setProducts((previous) =>
        previous.filter((item) => item.id !== product.id)
      );
      setDeleting(null);
    } catch (error) {
      setFailed({ id: product.id, message: actionError(error) });
    } finally {
      setBusyId(null);
    }
  }

  /* მარაგის შეცვლა ერთი დაჭერით, გვერდის გადატვირთვის გარეშე.
     ეკრანი მაშინვე ახლდება და ბაზას ფონურად ველოდებით: ვენდორი ზედიზედ
     რამდენჯერმე აჭერს და ყოველ ჯერზე ლოდინი მას შეაჩერებდა.

     სერვერს ცვლილება მიდის და არა ეკრანის რიცხვი, პასუხად კი ბაზის
     ნამდვილი მარაგი მოდის: თუ ამასობაში რამე გაიყიდა, ეკრანი სწორედ ამას
     აჩვენებს (j6-vendor V3). */
  async function changeStock(product: Product, change: { delta: number } | { set: 0 }) {
    const value = "set" in change ? 0 : Math.max(0, product.stock + change.delta);
    if (value === product.stock) return;

    setBusyId(product.id);
    setFailed(null);
    setProducts((previous) =>
      previous.map((item) =>
        item.id === product.id
          ? { ...item, stock: value, stockUpdatedAt: Date.now() }
          : item
      )
    );
    try {
      const stored = await withTimeout(setStock(product.id, change));
      setProducts((previous) =>
        previous.map((item) => (item.id === product.id ? { ...item, stock: stored } : item))
      );
    } catch (error) {
      /* ეკრანი ბაზაზე წინ წავიდა და ის უკან უნდა დაბრუნდეს: თორემ ვენდორი
         ხედავს მარაგს, რომელიც არსად წერია, მყიდველი კი ძველს ყიდულობს. */
      setProducts((previous) =>
        previous.map((item) =>
          item.id === product.id
            ? { ...item, stock: product.stock, stockUpdatedAt: product.stockUpdatedAt }
            : item
        )
      );
      setFailed({ id: product.id, message: actionError(error) });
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
            {stale} ნივთის მარაგი {STALE_DAYS} დღეზე მეტია არ განახლებულა.
            შეამოწმეთ, ისევ გაქვთ თუ არა: თუ გაქვთ, გახსენით ნივთი და
            შეინახეთ; თუ გათავდა, მარაგი ნულზე დააყენეთ, რომ მყიდველმა ის
            ვეღარ შეუკვეთოს.
          </Notice>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-48" />
      ) : loadError ? (
        <LoadError message={loadError} onRetry={() => window.location.reload()} />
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

                {/* მინიმალური სიგანე: მის გარეშე ტელეფონზე ტექსტი ღილაკებს ქვეშ
                    იჭყლიტებოდა, ახლა ღილაკები შემდეგ ხაზზე გადადის */}
                <div className="min-w-0 flex-1 basis-48">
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
                    {/* ზემოთა შეხსენება ამბობს „N ნივთის"; ეს ხაზი
                        აჩვენებს, რომელი. თარიღის გარეშე ძველ ნივთზეც. */}
                    {touched != null ? (
                      <span
                        className={
                          isStale ? "text-accent-700" : "text-gray-400"
                        }
                      >
                        {" · "}
                        მარაგი განახლდა {formatDate(touched)}
                      </span>
                    ) : (
                      isStale && (
                        <span className="text-accent-700">
                          {" · "}
                          მარაგი დამატების შემდეგ არ განახლებულა
                        </span>
                      )
                    )}
                  </p>
                  {/* ნივთი საიტზეა და იყიდება, ელოდება მხოლოდ ახალი შიგთავსი */}
                  {product.changesPendingAt ? (
                    <p className="mt-0.5 text-xs text-accent-700">
                      ცვლილება შემოწმებას ელოდება. საიტზე წინა ვერსია ჩანს.
                    </p>
                  ) : product.changesRejection ? (
                    <p className="mt-0.5 text-xs text-primary-700">
                      ცვლილებაზე უარი ეთქვა, საიტზე წინა ვერსიაა. მიზეზი: {product.changesRejection.reason}
                    </p>
                  ) : null}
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
                      onClick={() => changeStock(product, { delta: -1 })}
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
                      onClick={() => changeStock(product, { delta: 1 })}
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
                      onClick={() => changeStock(product, { set: 0 })}
                    >
                      ამოიწურა
                    </Button>
                  )}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                  {product.changesPendingAt ? <Badge tone="pending">ცვლილება შემოწმებაზე</Badge> : null}
                </div>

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
                {failed?.id === product.id && !deleting && (
                  <div className="w-full">
                    <Notice>{failed.message}</Notice>
                  </div>
                )}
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
            ? `„${deleting.name}" კატალოგიდან სამუდამოდ ქრება და აღდგენა შეუძლებელია. უკვე გაფორმებულ შეკვეთებს ეს არ შეეხება: იქ ნივთის სახელი და ფასი ცალკე ინახება. თუ ნივთს დროებით აღარ ყიდით, მარაგის ნულზე დაყენება სჯობს.`
            : undefined
        }
        confirmLabel="წაშლა"
        cancelLabel="დახურვა"
        tone="danger"
        busy={busyId === deleting?.id}
        error={deleting && failed?.id === deleting.id ? failed.message : undefined}
        onConfirm={() => deleting && handleDelete(deleting)}
        onCancel={() => {
          setDeleting(null);
          setFailed(null);
        }}
      />
    </>
  );
}
