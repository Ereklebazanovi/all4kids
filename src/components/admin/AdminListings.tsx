"use client";

import { useEffect, useState } from "react";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import Link from "next/link";
import { CldImage } from "next-cloudinary";
import { Check, MapPin, X } from "lucide-react";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Field";
import { Badge, Card, EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import LoadError from "@/components/ui/LoadError";
import ListingInspection from "@/components/admin/ListingInspection";
import { approveProduct, approveService, rejectProduct, rejectService } from "@/services/admin";
import {
  getAdminListingCounts, getAdminListingPage, getAdminShopOptions, LISTING_STATUSES,
  type ListingCounts, type ListingKind, type ListingRow, type ListingStatus,
} from "@/services/admin-listings";
import { actionError, withTimeout } from "@/lib/action";
import { formatDate, gel } from "@/lib/format";
import { ageRangeLabel } from "@/lib/taxonomy";
import { cn } from "@/lib/cn";
import type { Product } from "@/types";

const labels: Record<ListingStatus, string> = {
  pending: "მოდერაციაზე", approved: "საიტზეა", rejected: "უარყოფილი", suspended: "დამალულია",
};
const tones = { pending: "pending", approved: "success", rejected: "danger", suspended: "neutral" } as const;

export default function AdminListings({ kind }: { kind: ListingKind }) {
  const [vendorId, setVendorId] = useState("");
  const [shops, setShops] = useState<{ id: string; name: string }[]>([]);
  const [shopCursor, setShopCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [moreShops, setMoreShops] = useState(false);
  const [shopBusy, setShopBusy] = useState(true);
  const [shopError, setShopError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getAdminShopOptions().then(page => {
      if (cancelled) return;
      setShops(page.rows); setShopCursor(page.cursor); setMoreShops(page.hasMore);
    }).catch(error => { if (!cancelled) setShopError(actionError(error)); })
      .finally(() => { if (!cancelled) setShopBusy(false); });
    return () => { cancelled = true; };
  }, []);

  async function loadShops() {
    setShopBusy(true); setShopError("");
    try {
      const page = await getAdminShopOptions(shopCursor);
      setShops(previous => [...previous, ...page.rows]); setShopCursor(page.cursor); setMoreShops(page.hasMore);
    } catch (error) { setShopError(actionError(error)); }
    finally { setShopBusy(false); }
  }

  return <>
    <PanelHeading title={kind === "products" ? "პროდუქტები" : "სერვისები"}
      description={kind === "products"
        ? "ნახეთ ყველა პროდუქტი და შეამოწმეთ გამოქვეყნების მომლოდინე ნივთები."
        : "ნახეთ ყველა სერვისი და შეამოწმეთ გამოქვეყნების მომლოდინე ჩანაწერები. სერვისზე გადახდა საიტზე არ ხდება."} />
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <div className="w-full max-w-sm">
        <Field label="მაღაზია"><Select value={vendorId} disabled={shopBusy && shops.length === 0}
          onChange={event => setVendorId(event.target.value)}>
          <option value="">ყველა მაღაზია</option>
          {shops.map(shop => <option key={shop.id} value={shop.id}>{shop.name}</option>)}
        </Select></Field>
      </div>
      {moreShops && <Button variant="outline" size="sm" disabled={shopBusy} onClick={loadShops}>
        {shopBusy ? "იტვირთება" : "მეტი მაღაზიის ჩვენება"}
      </Button>}
    </div>
    {shopError && <div className="mb-4"><LoadError message={shopError} onRetry={loadShops} /></div>}
    <ListingBrowser key={`${kind}:${vendorId}`} kind={kind} vendorId={vendorId} />
  </>;
}

function ListingBrowser({ kind, vendorId }: {
  kind: ListingKind; vendorId: string;
}) {
  const [counts, setCounts] = useState<ListingCounts | null>(null);
  const [status, setStatus] = useState<ListingStatus | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    getAdminListingCounts(kind, vendorId).then(found => {
      if (cancelled) return;
      setCounts(found); setStatus(found.pending > 0 ? "pending" : "approved");
    }).catch(error => { if (!cancelled) setError(actionError(error)); });
    return () => { cancelled = true; };
  }, [kind, vendorId]);

  function moderated(next: ListingStatus) {
    setCounts(previous => previous && ({ ...previous, pending: Math.max(0, previous.pending - 1), [next]: previous[next] + 1 }));
  }

  if (error) return <LoadError message={error} onRetry={() => window.location.reload()} />;
  if (!counts || !status) return <Skeleton className="h-48" />;
  return <>
    <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="სტატუსის ფილტრი">
      {LISTING_STATUSES.map(item => <button key={item} type="button" aria-pressed={status === item}
        onClick={() => setStatus(item)} className={cn("tnum rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
          status === item ? "bg-secondary-600 text-white" : "bg-white text-gray-600 hover:bg-gray-100")}>
        {labels[item]} <span>{counts[item]}</span>
      </button>)}
    </div>
    <ListingResults key={status} kind={kind} status={status} vendorId={vendorId} onModerated={moderated} />
  </>;
}

function ListingResults({ kind, status, vendorId, onModerated }: {
  kind: ListingKind; status: ListingStatus; vendorId: string;
  onModerated: (next: ListingStatus) => void;
}) {
  const [rows, setRows] = useState<ListingRow[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ListingRow | null>(null);
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
  const [held, setHeld] = useState("");

  useEffect(() => {
    let cancelled = false;
    getAdminListingPage(kind, status, vendorId).then(page => {
      if (cancelled) return;
      setRows(page.rows); setCursor(page.cursor); setHasMore(page.hasMore);
    }).catch(error => { if (!cancelled) setLoadError(actionError(error)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [kind, status, vendorId]);

  async function loadMore() {
    setLoading(true); setLoadError("");
    try {
      const page = await getAdminListingPage(kind, status, vendorId, cursor);
      setRows(previous => [...previous, ...page.rows.filter(row => !previous.some(item => item.id === row.id))]);
      setCursor(page.cursor); setHasMore(page.hasMore);
    } catch (error) { setLoadError(actionError(error)); }
    finally { setLoading(false); }
  }

  async function moderate(row: ListingRow, reason?: string) {
    setBusyId(row.id); setFailed(null); setHeld("");
    try {
      let suspended = false;
      if (reason !== undefined) {
        await withTimeout(kind === "products" ? rejectProduct(row.id, reason) : rejectService(row.id, reason));
      } else {
        suspended = await withTimeout(kind === "products" ? approveProduct(row as Product) : approveService(row.id));
      }
      setRows(previous => previous.filter(item => item.id !== row.id)); setRejecting(null);
      onModerated(reason !== undefined ? "rejected" : suspended ? "suspended" : "approved");
      if (suspended) setHeld(`„${row.name}" დადასტურდა, მაგრამ მაღაზია „${row.vendorName}" შეჩერებულია. საიტზე მაღაზიის აღდგენის შემდეგ გამოჩნდება.`);
    } catch (error) { setFailed({ id: row.id, message: actionError(error) }); }
    finally { setBusyId(null); }
  }

  return <>
    {held && <div className="mb-4"><Notice tone="pending">{held}</Notice></div>}
    {loading && rows.length === 0 ? <Skeleton className="h-48" /> : rows.length > 0 ? (
      <ul className="panel-list">
        {rows.map(row => <Card as="li" key={row.id} className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-start gap-4">
            <div className="flex flex-wrap gap-2">
              {row.images.slice(0, status === "pending" ? 3 : 1).map((image, index) =>
                <CldImage key={`${image}:${index}`} src={image} width={160} height={160} crop="fill" alt=""
                  className="h-20 w-20 rounded-md border border-gray-200 object-cover" />)}
            </div>
            <div className="w-full min-w-0 sm:w-auto sm:flex-1">
              <p className="break-words font-medium text-gray-900">{row.name}</p>
              <Link href={`/admin/vendors/${row.vendorId}`} prefetch={false} className="text-sm text-secondary-700 hover:underline">{row.vendorName}</Link>
              <p className="tnum text-sm text-gray-600">
                {"stock" in row ? <>{gel(row.salePrice ?? row.price)}{row.salePrice != null && " (ფასდაკლებით)"} · მარაგი {row.stock}</>
                  : <>{row.priceInfo}{ageRangeLabel(row.ageGroups) && ` · ${ageRangeLabel(row.ageGroups)}`}</>}
              </p>
              {"cities" in row && <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500"><MapPin size={12} className="shrink-0" />{row.cities.join(", ")}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge tone={tones[status]}>{labels[status]}</Badge>
                <time dateTime={new Date(row.createdAt).toISOString()} className="tnum text-xs text-gray-500">{formatDate(row.createdAt)}</time>
              </div>
              {status === "pending" && <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-gray-600">{row.description}</p>}
            </div>
          </div>
          {status === "pending" ? <>
            <ListingInspection listing={row} categoryName={row.categoryName} />
            <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-3">
              <Button size="sm" disabled={busyId !== null} onClick={() => moderate(row)}><Check size={14} />გამოქვეყნება</Button>
              <Button size="sm" variant="danger" disabled={busyId !== null} onClick={() => { setFailed(null); setRejecting(row); }}><X size={14} />უარყოფა</Button>
            </div>
          </> : <Link href={`/${kind}/${row.slug}`} prefetch={false} className="w-fit text-sm text-secondary-700 hover:underline">საჯარო გვერდის ნახვა</Link>}
          {failed?.id === row.id && !rejecting && <Notice>{failed.message}</Notice>}
        </Card>)}
      </ul>
    ) : !loadError && <EmptyState title={status === "pending" ? "მოდერაციის რიგი ცარიელია" : "ამ ფილტრით ჩანაწერი არ არის"}
      description="ჩანაწერების სანახავად შეცვალეთ სტატუსი ან მაღაზია." />}
    {loadError && <div className="mt-4"><LoadError message={loadError} onRetry={loadMore} /></div>}
    {hasMore && !loadError && <Button variant="outline" className="mt-4" disabled={loading} onClick={loadMore}>
      {loading ? "იტვირთება" : "მეტი ჩანაწერის ჩვენება"}
    </Button>}
    <ConfirmDialog open={rejecting !== null} title={kind === "products" ? "პროდუქტის უარყოფა" : "სერვისის უარყოფა"}
      description={rejecting ? `„${rejecting.name}" კატალოგში არ გამოქვეყნდება. მიზეზს ვენდორი შეტყობინებაში მიიღებს და შესწორების შემდეგ ხელახლა გამოგზავნის.` : undefined}
      prompt={{ label: "უარყოფის მიზეზი", hint: "ამ ტექსტს ვენდორი დაინახავს", placeholder: "მაგალითად: ფოტო ბუნდოვანია, ნივთი კარგად არ ჩანს", required: true }}
      confirmLabel="უარყოფა" cancelLabel="დახურვა" tone="danger" busy={busyId === rejecting?.id}
      error={rejecting && failed?.id === rejecting.id ? failed.message : undefined}
      onConfirm={reason => rejecting && moderate(rejecting, reason)} onCancel={() => { setRejecting(null); setFailed(null); }} />
  </>;
}
