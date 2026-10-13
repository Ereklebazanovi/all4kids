"use client";

import { useEffect, useState } from "react";
import { Check, Mail, MapPin, Pause, Phone, RotateCcw, X } from "lucide-react";
import {
  approveVendor,
  getAllVendors,
  getVendorEmails,
  setVendorStatus,
  setVendorTerms,
} from "@/services/admin";
import { getSettings } from "@/services/settings";
import LoadError from "@/components/ui/LoadError";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Field";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { contactLinks } from "@/lib/contact-links";
import { gel, monthKey, previousMonthKey } from "@/lib/format";
import { listingSummary, listingTotal } from "@/lib/listing-count";
import { actionError, withTimeout } from "@/lib/action";
import type { PlatformSettings, Vendor, VendorStatus } from "@/types";

const statusMeta: Record<
  VendorStatus,
  { label: string; tone: "neutral" | "pending" | "success" | "danger" }
> = {
  pending: { label: "განსახილველი", tone: "pending" },
  approved: { label: "აქტიური", tone: "success" },
  rejected: { label: "უარყოფილი", tone: "danger" },
  suspended: { label: "შეჩერებული", tone: "neutral" },
};

export default function AdminVendorsPage() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  /* მფლობელის ელფოსტა `uid` → `email`. ცალკე და არა `Vendor`-ზე ველად:
     იხ. `getVendorEmails`-ის კომენტარი. */
  const [emails, setEmails] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  /* რომელი ვენდორი ელოდება მიზეზს: უარყოფა თუ შეჩერება */
  const [asking, setAsking] = useState<{ vendor: Vendor; action: "reject" | "suspend" } | null>(null);
  /* რომელ მაღაზიაზე ჩავარდა მოქმედება და რატომ. ბარათზე ჩანს, რადგან
     მიზეზის ფანჯარა დადასტურებისთანავე იხურება. */
  const [failed, setFailed] = useState<{ id: string; message: string } | null>(null);
  /* სია ვერ ჩაიტვირთა: „ვენდორები არ არის"-ად არ უნდა ჩაითვალოს */
  const [loadError, setLoadError] = useState("");
  /* ნაგულისხმევი პირობები საჭიროა, რომ ველებში მათი მნიშვნელობა ეწეროს
     და ადმინმა დაინახოს, რისგან გადაუხვია. */
  const [settings, setSettings] = useState<PlatformSettings | null>(null);

  useEffect(() => {
    getAllVendors()
      .then(async (list) => {
        setVendors(list);
        /* ელფოსტები სიის მიღების შემდეგ და ცალკე: მათი ჩავარდნა სიას არ
           უნდა შლიდეს, რადგან დანარჩენი ინფორმაცია მის გარეშეც სრულია. */
        setEmails(
          await getVendorEmails(list.map((v) => v.ownerUid || v.id)).catch(
            () => new Map<string, string>()
          )
        );
      })
      .catch((error) => setLoadError(actionError(error)))
      .finally(() => setLoading(false));
    getSettings().then(setSettings).catch(() => {});
  }, []);

  async function updateStatus(
    vendor: Vendor,
    action: "approve" | "reject" | "suspend",
    reason = ""
  ) {
    setBusyId(vendor.id);
    setNotice("");
    setFailed(null);
    try {
      let status: VendorStatus;
      if (action === "approve") {
        await withTimeout(approveVendor(vendor.id));
        status = "approved";
      } else {
        status = action === "reject" ? "rejected" : "suspended";

        /* შეჩერება პროდუქტებსაც და სერვისებსაც მალავს საიტიდან. ადმინმა უნდა
           დაინახოს, რა გაქრა: ეს არ არის მხოლოდ ერთი სტატუსის შეცვლა. */
        const hidden = await withTimeout(
          setVendorStatus(vendor.id, status, reason.trim() || undefined)
        );
        if (listingTotal(hidden) > 0) {
          setNotice(
            `„${vendor.businessName}" შეჩერდა. საიტიდან დაიმალა ${listingSummary(hidden)}. აღდგენისას დაბრუნდება.`
          );
        }
      }
      setVendors((previous) =>
        previous.map((item) =>
          item.id === vendor.id ? { ...item, status } : item
        )
      );
    } catch (error) {
      setFailed({ id: vendor.id, message: actionError(error) });
    } finally {
      setBusyId(null);
    }
  }

  const pendingCount = vendors.filter((item) => item.status === "pending").length;

  return (
    <>
      <PanelHeading
        title="ვენდორები"
        description={
          pendingCount > 0
            ? `${pendingCount} განაცხადი ელოდება განხილვას. დადასტურებისთანავე ვენდორს პანელი ავტომატურად გაეხსნება.`
            : "ყველა განაცხადი განხილულია."
        }
      />

      {notice && (
        <div className="mb-4">
          <Notice tone="info">{notice}</Notice>
        </div>
      )}

      {loading ? (
        <Skeleton className="h-48" />
      ) : loadError ? (
        <LoadError message={loadError} onRetry={() => window.location.reload()} />
      ) : vendors.length === 0 ? (
        <EmptyState
          title="განაცხადები ჯერ არ არის"
          description="როგორც კი ვინმე შეავსებს პარტნიორობის ფორმას, განაცხადი აქ გამოჩნდება."
        />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {vendors.map((vendor) => {
            const meta = statusMeta[vendor.status];
            const busy = busyId === vendor.id;

            return (
              <Card
                as="li"
                key={vendor.id}
                className="flex flex-col items-start gap-4 p-4 sm:flex-row sm:flex-wrap sm:items-center"
              >
                <div className="w-full min-w-0 break-words sm:w-auto sm:flex-1">
                  <p className="font-medium text-gray-900">{vendor.businessName}</p>
                  {/* ნომერი და ელფოსტა ერთ რიგში.

                      ელფოსტა აქ იმიტომ დგას, რომ დამტკიცების შეტყობინება
                      სწორედ მასზე მიდის: მის გარეშე ადმინი ვენდორს
                      ამტკიცებდა ისე, რომ ვერ ხედავდა, სად წავიდოდა
                      წერილი. ნომერი კი მაღაზიის საჯარო ნომერია და
                      პროდუქტის გვერდზე დგას დასარეკი ბმულით. */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
                    <span className="tnum flex items-center gap-1.5">
                      <Phone size={13} className="text-gray-400" />
                      {vendor.contacts.phone || "ნომერი არ არის"}
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Mail size={13} className="shrink-0 text-gray-400" />
                      <span className="truncate">
                        {emails.get(vendor.ownerUid || vendor.id) || "ელფოსტა არ არის"}
                      </span>
                    </span>
                  </div>

                  {/* განაცხადის განხილვისას ადმინს სწორედ ეს სჭირდება:
                      ვისთან აქვს საქმე და რა ნომრით. */}
                  <p className="tnum mt-1 text-sm text-gray-600">
                    {vendor.legalName ? (
                      <>
                        {vendor.legalType === "company"
                          ? "იურიდიული პირი"
                          : "ფიზიკური პირი"}
                        <span className="text-gray-400"> · </span>
                        {vendor.legalName}
                        <span className="text-gray-400"> · </span>
                        <span className="font-mono text-xs">{vendor.taxId}</span>
                      </>
                    ) : (
                      <span className="text-accent-700">
                        იურიდიული მონაცემები არ არის (ძველი განაცხადი)
                      </span>
                    )}
                  </p>

                  {/* განაცხადის დანარჩენი შიგთავსი. ადრე სიაში მხოლოდ
                      სახელი, ნომერი და იურიდიული მონაცემები ჩანდა, ანუ
                      სწორედ ის აკლდა, რითიც მიხვდები, ნამდვილი მაღაზიაა თუ
                      არა: მისამართი, ვებგვერდი და სოციალური გვერდები.
                      ბმულები დასაწკაპუნებელია, რადგან გადაწყვეტილება
                      სწორედ იქ იხარჯება. */}
                  <VendorLinks vendor={vendor} />

                  {vendor.status === "approved" && !vendor.payout?.iban && (
                    <p className="mt-1 text-xs font-medium text-sale-700">
                      საბანკო ანგარიში შევსებული არ აქვს
                    </p>
                  )}
                  {vendor.description && (
                    <p className="mt-1 line-clamp-2 max-w-xl text-sm text-gray-600">
                      {vendor.description}
                    </p>
                  )}
                  {/* შეჩერებულსაც: მას უკვე გადახდილი შეკვეთები აქვს და თანხა
                      ჩვეულებრივ ერიცხება, ანუ ადმინმა ბალანსი უნდა ხედავდეს. */}
                  {vendor.status === "suspended" && vendor.statusReason && (
                    <p className="mt-1 text-xs text-gray-600">
                      შეჩერების მიზეზი: {vendor.statusReason}
                    </p>
                  )}
                  {(vendor.status === "approved" || vendor.status === "suspended") &&
                    vendor.pendingBalance > 0 && (
                    <p className="tnum mt-1 text-xs text-mint-700">
                      დასარიცხი ბალანსი {gel(vendor.pendingBalance)}
                    </p>
                  )}
                  {/* ვალი ბალანსისგან ცალკე ჩანს: ბალანსი ამბობს, რამდენი
                      გვმართებს, ვალი კი იმას, რამდენი გვმართებს პირიქით.
                      მომდევნო გადარიცხვას ავტომატურად აკლდება. */}
                  {(vendor.payoutDebt ?? 0) > 0 && (
                    <p className="tnum mt-1 text-xs text-sale-700">
                      დავალიანება {gel(vendor.payoutDebt ?? 0)}, მომდევნო
                      გადარიცხვას გამოაკლდება
                    </p>
                  )}

                  {vendor.status === "approved" && (
                    <VendorBookings vendor={vendor} />
                  )}

                  {vendor.status === "approved" && (
                    <VendorTerms
                      vendor={vendor}
                      settings={settings}
                      onSaved={(patch) =>
                        setVendors((previous) =>
                          previous.map((item) =>
                            item.id === vendor.id ? { ...item, ...patch } : item
                          )
                        )
                      }
                    />
                  )}
                </div>

                <Badge tone={meta.tone}>{meta.label}</Badge>

                <div className="flex flex-wrap gap-2">
                  {vendor.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => updateStatus(vendor, "approve")}
                      >
                        <Check size={14} />
                        დამტკიცება
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => setAsking({ vendor, action: "reject" })}
                      >
                        <X size={14} />
                        უარყოფა
                      </Button>
                    </>
                  )}

                  {vendor.status === "approved" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setAsking({ vendor, action: "suspend" })}
                    >
                      <Pause size={14} />
                      შეჩერება
                    </Button>
                  )}

                  {(vendor.status === "rejected" ||
                    vendor.status === "suspended") && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => updateStatus(vendor, "approve")}
                    >
                      <RotateCcw size={14} />
                      აღდგენა
                    </Button>
                  )}
                </div>
                {failed?.id === vendor.id && <Notice>{failed.message}</Notice>}
              </Card>
            );
          })}
        </ul>
      )}

      {/* მიზეზი ორივე ნაბიჯზე იკითხება, მაგრამ სავალდებულო მხოლოდ
          უარყოფაზეა: მის გარეშე ვენდორი იმავე განაცხადს ხელახლა
          გამოგზავნის. შეჩერების მიზეზი ყოველთვის სათქმელი არ არის. */}
      <ConfirmDialog
        open={asking !== null}
        title={
          asking?.action === "reject"
            ? "განაცხადის უარყოფა"
            : "მაღაზიის შეჩერება"
        }
        description={
          asking
            ? asking.action === "reject"
              ? `„${asking.vendor.businessName}" პლატფორმაზე არ დაიშვება. მიზეზს ვენდორი შეტყობინებაში მიიღებს.`
              : `„${asking.vendor.businessName}" კატალოგიდან ქრება მისი პროდუქტებითა და სერვისებით. ეს შექცევადია: აღდგენისას ყველაფერი ისევ დაბრუნდება.`
            : undefined
        }
        prompt={{
          label: asking?.action === "reject" ? "უარის მიზეზი" : "შეჩერების მიზეზი",
          hint:
            asking?.action === "reject"
              ? "ამ ტექსტს ვენდორი დაინახავს"
              : "ამ ტექსტს ვენდორი დაინახავს. არჩევითია.",
          placeholder:
            asking?.action === "reject"
              ? "მაგალითად: საიდენტიფიკაციო კოდი არ დასტურდება"
              : "მაგალითად: შეკვეთებზე არ პასუხობს",
          required: asking?.action === "reject",
        }}
        confirmLabel={asking?.action === "reject" ? "უარყოფა" : "შეჩერება"}
        cancelLabel="დახურვა"
        tone="danger"
        busy={busyId === asking?.vendor.id}
        onConfirm={(reason) => {
          if (!asking) return;
          updateStatus(asking.vendor, asking.action, reason);
          setAsking(null);
        }}
        onCancel={() => setAsking(null)}
      />
    </>
  );
}

/**
 * ინდივიდუალური საკომისიო და მიტანის ტარიფი.
 *
 * ეს მექანიზმი მონაცემებში და სერვერზე დიდი ხანია არსებობდა: შეკვეთის
 * შექმნისას `vendor.commissionPercent ?? settings.defaultCommissionPercent`
 * უკვე იკითხებოდა. აკლდა მხოლოდ ჩამრთველი, ანუ ინდივიდუალურ პირობაზე
 * შეთანხმება მხოლოდ ბაზაში ხელით ჩაწერით შეიძლებოდა.
 *
 * ცარიელი ველი ნიშნავს „პლატფორმის ნაგულისხმევი" და არა ნულს. ეს
 * განსხვავება არსებითია: ნულოვანი საკომისიო რეალური შეთანხმებაა, ხოლო
 * ცარიელი ველი იმას ნიშნავს, რომ ვენდორი ზოგად პარამეტრს მიჰყვება.
 */
/**
 * განაცხადის შემოწმებადი ნაწილი: სად არის, სად ჩანს და ვინ არის ონლაინ.
 *
 * ცალკე კომპონენტია, რადგან სიის მწკრივი ისედაც გრძელია, და მხოლოდ
 * შევსებულ ველებს ხატავს: ცარიელი ბმულების რიგი მწკრივს ავსებდა და
 * არაფერს ამბობდა.
 */
function VendorLinks({ vendor }: { vendor: Vendor }) {
  /* ბმულების აგება `contact-links.ts`-შია და არა აქ: ზუსტად იგივე სია
     სერვისის საჯარო გვერდზე ღილაკებად იხატება, და ორი ნორმალიზაცია ერთსა
     და იმავე ველზე ერთ დღეს აუცილებლად დაშორდება. ზარის ნომერი აქ
     გამოტოვებულია: ის მწკრივის თავში ისედაც წერია. */
  const links = contactLinks(vendor.contacts).filter(
    (link) => link.channel !== "phone"
  );
  const website = vendor.website?.trim();
  if (website && !links.some((link) => link.channel === "website")) {
    links.push({
      channel: "website",
      label: "ვებგვერდი",
      href: website.startsWith("http") ? website : `https://${website}`,
      external: true,
    });
  }

  if (links.length === 0 && !vendor.address) return null;

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {vendor.address && (
        <span className="flex items-center gap-1.5 text-gray-600">
          <MapPin size={13} className="shrink-0 text-gray-400" />
          {vendor.address}
        </span>
      )}
      {links.map((link) => (
        <a
          key={link.channel}
          href={link.href}
          {...(link.external
            ? { target: "_blank", rel: "noopener noreferrer" }
            : {})}
          className="font-medium text-secondary-700 hover:underline"
        >
          {link.label}
        </a>
      ))}
    </div>
  );
}

/**
 * ჯავშნების სტატისტიკა (დანართი 2.4).
 *
 * სერვისზე თანხა ადგილზე იხდება, ანუ საკომისიო ვერ ითვლება და მონეტიზაცია
 * სააბონენტოა. ეს ციფრი სწორედ ის არგუმენტია, რომლითაც სააბონენტოს ფასი
 * ვენდორთან საუბარში დასაბუთდება: „ამ თვეში ამდენი მოთხოვნა მიიღეთ".
 *
 * ორი თვე და არა მხოლოდ მიმდინარე: თვის დასაწყისში მიმდინარე ციფრი
 * ყოველთვის პატარაა და მარტო ის მაჩვენებელი მატყუარაა.
 *
 * მრიცხველი ვენდორის დოკუმენტზეა (`bookingsByMonth`), ანუ ეს ბლოკი
 * არცერთ დამატებით წაკითხვას არ იხდის.
 */
function VendorBookings({ vendor }: { vendor: Vendor }) {
  const total = vendor.bookingsTotal ?? 0;
  if (total === 0) return null;

  const current = monthKey();
  const previous = previousMonthKey(current);
  const months = vendor.bookingsByMonth ?? {};

  return (
    <p className="tnum mt-1 text-xs text-gray-600">
      ჯავშნის მოთხოვნები: ამ თვეში {months[current] ?? 0}, წინა თვეში{" "}
      {months[previous] ?? 0}, სულ {total}
    </p>
  );
}

/** ვენდორის ახლანდელი ზონური ტარიფები, ძველი ერთზონიანი ველის ჩათვლით */
function zoneFees(vendor: Vendor): { tbilisi: number | null; regions: number | null } {
  if (vendor.delivery) {
    return { tbilisi: vendor.delivery.tbilisi ?? null, regions: vendor.delivery.regions ?? null };
  }
  return { tbilisi: vendor.deliveryFee ?? null, regions: vendor.deliveryFee ?? null };
}

const asField = (value: number | null) => (value === null ? "" : String(value));

/**
 * ინდივიდუალური პირობები.
 *
 * მიტანა ზონებად იწერება, რადგან checkout სწორედ ზონებს კითხულობს. ადრე
 * აქ ერთი ველი იყო, რომელიც ძველ `deliveryFee`-ს წერდა: ადმინი 6 ლარს
 * ინახავდა, მყიდველი კი ისევ 5-ს იხდიდა (j6-admin AD5). შენახვა სერვერზეა,
 * რომ ვენდორმა ცვლილება გაიგოს, ბარათი კი სერვერის პასუხს აჩვენებს.
 */
function VendorTerms({
  vendor,
  settings,
  onSaved,
}: {
  vendor: Vendor;
  settings: PlatformSettings | null;
  onSaved: (patch: Pick<Vendor, "commissionPercent" | "delivery" | "deliveryFee">) => void;
}) {
  const fees = zoneFees(vendor);
  const [open, setOpen] = useState(false);
  const [commission, setCommission] = useState(asField(vendor.commissionPercent));
  const [tbilisi, setTbilisi] = useState(asField(fees.tbilisi));
  const [regions, setRegions] = useState(asField(fees.regions));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const custom = vendor.commissionPercent !== null || Boolean(vendor.delivery) || vendor.deliveryFee !== null;
  const fallbackFee = settings?.defaultDeliveryFee ?? "?";

  function startEditing() {
    // ფორმა ყოველ გახსნაზე ბოლო შენახულიდან ივსება
    const latest = zoneFees(vendor);
    setCommission(asField(vendor.commissionPercent));
    setTbilisi(asField(latest.tbilisi));
    setRegions(asField(latest.regions));
    setError("");
    setOpen(true);
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      /* მიტანა მხოლოდ მაშინ იგზავნება, როცა შეიცვალა: შეუვსებელ ვენდორზე
         ცარიელი ჩაწერა თბილისში მიტანას ჩართავდა. */
      const deliveryChanged =
        tbilisi.trim() !== asField(fees.tbilisi) || regions.trim() !== asField(fees.regions);
      const saved = await withTimeout(
        setVendorTerms(vendor.id, {
          commissionPercent: commission.trim() === "" ? null : Number(commission),
          ...(deliveryChanged
            ? {
                delivery: {
                  tbilisi: tbilisi.trim() === "" ? null : Number(tbilisi),
                  regions: regions.trim() === "" ? null : Number(regions),
                },
              }
            : {}),
        })
      );
      onSaved(saved);
      setOpen(false);
    } catch (caught) {
      setError(actionError(caught));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={startEditing}
        className="tnum mt-1.5 text-xs text-secondary-700 hover:underline"
      >
        {custom
          ? `პირობები: საკომისიო ${
              vendor.commissionPercent ?? settings?.defaultCommissionPercent ?? "?"
            }%, მიტანა თბილისში ${fees.tbilisi ?? fallbackFee} ₾, რეგიონებში ${
              fees.regions === null ? "არ მიაქვს" : `${fees.regions} ₾`
            }`
          : "ინდივიდუალური პირობები"}
      </button>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap items-end gap-2 rounded-md border border-gray-200 bg-gray-50 p-3">
      <label className="flex flex-col gap-1">
        <span className="text-xs text-gray-600">საკომისიო, %</span>
        <Input
          type="number"
          min={0}
          max={100}
          step="0.1"
          className="w-24"
          placeholder={String(settings?.defaultCommissionPercent ?? "")}
          value={commission}
          onChange={(event) => setCommission(event.target.value)}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-gray-600">თბილისი, ₾</span>
        <Input
          type="number"
          min={0}
          step="0.5"
          className="w-24"
          placeholder={String(settings?.defaultDeliveryFee ?? "")}
          value={tbilisi}
          onChange={(event) => setTbilisi(event.target.value)}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-gray-600">რეგიონები, ₾</span>
        <Input
          type="number"
          min={0}
          step="0.5"
          className="w-24"
          placeholder="არ მიაქვს"
          value={regions}
          onChange={(event) => setRegions(event.target.value)}
        />
      </label>

      <Button size="sm" disabled={busy} onClick={save}>
        {busy ? "ინახება" : "შენახვა"}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
        გაუქმება
      </Button>

      {error && (
        <div className="w-full">
          <Notice>{error}</Notice>
        </div>
      )}

      {/* ციფრები და არა სიტყვა „ნაგულისხმევი": ადმინმა უნდა დაინახოს, რა
          მოხდება, თუ ველს ცარიელს დატოვებს. */}
      <p className="tnum w-full text-xs leading-relaxed text-gray-500">
        ცარიელი საკომისიო ნიშნავს პლატფორმის საერთო პირობას (
        {settings?.defaultCommissionPercent ?? "?"}%), ცარიელი თბილისი
        საერთო ტარიფს ({fallbackFee} ₾), ცარიელი რეგიონები კი იმას, რომ
        მაღაზიას რეგიონებში არ მიაქვს. უფასო მიტანის ზღვარს და ვადებს მაღაზია
        თავად მართავს. ვენდორს ცვლილება შეტყობინებით ეცნობება, უკვე
        გაფორმებულ შეკვეთებს კი არ ეხება.
      </p>
    </div>
  );
}
