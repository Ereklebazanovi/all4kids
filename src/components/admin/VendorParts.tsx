"use client";

import { useState } from "react";
import { Check, MapPin, Pause, RotateCcw, X } from "lucide-react";
import { approveVendor, setVendorStatus, setVendorTerms } from "@/services/admin";
import ContactLinkAnchor from "@/components/ContactLinkAnchor";
import { Button } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Surface";
import { contactLinks } from "@/lib/contact-links";
import { monthKey, previousMonthKey } from "@/lib/format";
import { listingSummary, listingTotal } from "@/lib/listing-count";
import { actionError, withTimeout } from "@/lib/action";
import type { PlatformSettings, Vendor, VendorStatus } from "@/types";

/* ==========================================================================
   მაღაზიის ნაწილები ადმინისთვის: სიაც და მაღაზიის გვერდიც ამათ ხატავს.

   ერთ ფაილშია და არა გვერდში, რადგან ორივე ადგილას ზუსტად ერთნაირად
   უნდა იქცეოდნენ: ორი ასლი სტატუსის ღილაკებისა პირველივე ცვლილებაზე
   დაშორდებოდა, და ზუსტად ის ფანჯარა დაიკარგებოდა, რომელიც შეუქცევად
   ნაბიჯს იცავს.
   ========================================================================== */

/**
 * სტატუსის ფერი სამ ჯგუფადაა: მწვანე საიტზეა, ყვითელი გადაწყვეტილებას
 * ელოდება, წითელი საიტზე არ არის. შეჩერებული ადრე ნაცრისფერი იყო და
 * აქტიურისგან თითქმის არ განსხვავდებოდა: ადმინმა ცოცხალ ტესტზე ვერ გაარჩია,
 * რომელი მაღაზია მუშაობს.
 */
export const VENDOR_STATUS_META: Record<
  VendorStatus,
  { label: string; tone: "pending" | "success" | "danger" }
> = {
  pending: { label: "განსახილველი", tone: "pending" },
  approved: { label: "აქტიური", tone: "success" },
  rejected: { label: "უარყოფილი", tone: "danger" },
  suspended: { label: "შეჩერებული", tone: "danger" },
};

type StatusAction = "approve" | "restore" | "reject" | "suspend";

/**
 * სტატუსის ღილაკები, ყოველი დადასტურების ფანჯრით.
 *
 * ადრე „დამტკიცება" და „აღდგენა" ერთი დაჭერით გადიოდა, თუმცა ორივე
 * მაღაზიას და მის ყველა ნივთს მაშინვე საიტზე აბრუნებს და მფლობელს
 * შეტყობინებას უგზავნის. უარყოფა და შეჩერება მიზეზს ითხოვს: მას ვენდორი
 * შეტყობინებაში კითხულობს.
 *
 * ფანჯარა ღიაა ოპერაციის დასრულებამდე, ხოლო შეცდომა ფანჯარაშივე ჩანს:
 * დახურული ფანჯრის უკან დამალული შეცდომა იგივე ჩუმი ჩავარდნაა.
 */
export function VendorStatusActions({
  vendor,
  onChanged,
  onNotice,
}: {
  vendor: Vendor;
  onChanged: (status: VendorStatus) => void;
  onNotice?: (text: string) => void;
}) {
  const [asking, setAsking] = useState<StatusAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = vendor.businessName;

  function ask(action: StatusAction) {
    setError("");
    setAsking(action);
  }

  async function run(action: StatusAction, reason: string) {
    setBusy(true);
    setError("");
    try {
      if (action === "approve" || action === "restore") {
        await withTimeout(approveVendor(vendor.id));
        onChanged("approved");
      } else {
        const status = action === "reject" ? "rejected" : "suspended";
        /* შეჩერება პროდუქტებსაც და სერვისებსაც მალავს საიტიდან. ადმინმა
           უნდა დაინახოს, რა გაქრა: ეს მხოლოდ ერთი სტატუსის შეცვლა არ არის. */
        const hidden = await withTimeout(
          setVendorStatus(vendor.id, status, reason.trim() || undefined)
        );
        if (listingTotal(hidden) > 0) {
          onNotice?.(
            `„${name}" შეჩერდა. საიტიდან დაიმალა ${listingSummary(hidden)}. აღდგენისას დაბრუნდება.`
          );
        }
        onChanged(status);
      }
      setAsking(null);
    } catch (caught) {
      setError(actionError(caught));
    } finally {
      setBusy(false);
    }
  }

  const copy: Record<StatusAction, { title: string; description: string; confirm: string }> = {
    approve: {
      title: "მაღაზიის დამტკიცება",
      description: `„${name}" დამტკიცდება: მფლობელს პანელი გაეხსნება და შეტყობინება მიუვა. მის ნივთებს მოდერაცია მაინც დასჭირდება.`,
      confirm: "დამტკიცება",
    },
    restore: {
      title: "მაღაზიის აღდგენა",
      description:
        vendor.status === "rejected"
          ? `„${name}"-ის უარყოფილი განაცხადი დამტკიცდება: მფლობელს პანელი გაეხსნება და შეტყობინება მიუვა.`
          : `„${name}" ისევ აქტიური გახდება: შეჩერებამდე გამოქვეყნებული პროდუქტები და სერვისები საიტზე მაშინვე დაბრუნდება, მფლობელს შეტყობინება მიუვა.`,
      confirm: "აღდგენა",
    },
    reject: {
      title: "განაცხადის უარყოფა",
      description: `„${name}" პლატფორმაზე არ დაიშვება. მიზეზს ვენდორი შეტყობინებაში მიიღებს.`,
      confirm: "უარყოფა",
    },
    suspend: {
      title: "მაღაზიის შეჩერება",
      description: `„${name}" კატალოგიდან ქრება მისი პროდუქტებითა და სერვისებით. გადახდილ შეკვეთებს ჩვეულებრივ ასრულებს და თანხაც ერიცხება. აღდგენისას ყველაფერი ისევ დაბრუნდება.`,
      confirm: "შეჩერება",
    },
  };
  const current = asking ? copy[asking] : null;
  const needsReason = asking === "reject" || asking === "suspend";

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {vendor.status === "pending" && (
          <>
            <Button size="sm" disabled={busy} onClick={() => ask("approve")}>
              <Check size={14} />
              დამტკიცება
            </Button>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => ask("reject")}>
              <X size={14} />
              უარყოფა
            </Button>
          </>
        )}
        {vendor.status === "approved" && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => ask("suspend")}>
            <Pause size={14} />
            შეჩერება
          </Button>
        )}
        {(vendor.status === "rejected" || vendor.status === "suspended") && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => ask("restore")}>
            <RotateCcw size={14} />
            აღდგენა
          </Button>
        )}
      </div>

      {/* მიზეზი ორივე ნაბიჯზე იკითხება, მაგრამ სავალდებულო მხოლოდ
          უარყოფაზეა: მის გარეშე ვენდორი იმავე განაცხადს ხელახლა
          გამოგზავნის. შეჩერების მიზეზი ყოველთვის სათქმელი არ არის. */}
      <ConfirmDialog
        open={asking !== null}
        title={current?.title ?? ""}
        description={current?.description}
        {...(needsReason
          ? {
              prompt: {
                label: asking === "reject" ? "უარის მიზეზი" : "შეჩერების მიზეზი",
                hint:
                  asking === "reject"
                    ? "ამ ტექსტს ვენდორი დაინახავს"
                    : "ამ ტექსტს ვენდორი დაინახავს. არჩევითია.",
                placeholder:
                  asking === "reject"
                    ? "მაგალითად: საიდენტიფიკაციო კოდი არ დასტურდება"
                    : "მაგალითად: შეკვეთებზე არ პასუხობს",
                required: asking === "reject",
              },
            }
          : {})}
        confirmLabel={current?.confirm ?? ""}
        cancelLabel="დახურვა"
        tone={needsReason ? "danger" : "primary"}
        busy={busy}
        error={error}
        onConfirm={(reason) => {
          if (asking) void run(asking, reason);
        }}
        onCancel={() => {
          if (!busy) setAsking(null);
        }}
      />
    </>
  );
}

/**
 * განაცხადის შემოწმებადი ნაწილი: სად არის, სად ჩანს და ვინ არის ონლაინ.
 *
 * ცალკე კომპონენტია, რადგან სიის მწკრივი ისედაც გრძელია, და მხოლოდ
 * შევსებულ ველებს ხატავს: ცარიელი ბმულების რიგი მწკრივს ავსებდა და
 * არაფერს ამბობდა.
 */
export function VendorLinks({ vendor }: { vendor: Vendor }) {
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
        <ContactLinkAnchor
          key={link.channel}
          link={link}
          className="font-medium text-secondary-700 hover:underline"
        >
          {link.label}
        </ContactLinkAnchor>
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
export function VendorBookings({ vendor }: { vendor: Vendor }) {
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
export function VendorTerms({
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
