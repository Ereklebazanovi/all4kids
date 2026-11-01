"use client";

import { useCallback, useEffect, useState } from "react";
import { Banknote, RefreshCw } from "lucide-react";
import type { User as FirebaseUser } from "firebase/auth";
import { useAuth } from "@/context/AuthContext";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import LoadError from "@/components/ui/LoadError";
import { Card, EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import { formatIban } from "@/lib/identifiers";
import { formatDate, gel } from "@/lib/format";

/* რამდენ ხანს აფრთხილებს გვერდი შეცვლილ ანგარიშზე: გადარიცხვის ორი
   ციკლი მაინც, რომ ერთი გამოტოვებული ზარი ფულის დაკარგვად არ იქცეს */
const RECENT_CHANGE_MS = 30 * 24 * 60 * 60 * 1000;

interface PayoutPreview {
  vendorId: string;
  businessName: string;
  /** მომწიფებული თანხა დავალიანების გამოკლებამდე */
  amount: number;
  /** ძველი დაბრუნებიდან დარჩენილი ვალი */
  debt: number;
  /** რეალურად გასაგზავნი */
  payable: number;
  grossSales: number;
  commissionAmount: number;
  orderCount: number;
  iban: string;
  accountHolder: string;
  /** როდის შეიცვალა ანგარიშის ნომერი, თუ შეიცვალა */
  payoutChangedAt: number | null;
}

/** სიის პასუხი: ან მონაცემი, ან ეკრანზე დასაწერი მიზეზი. */
type PayoutsResult =
  | { ok: true; previews: PayoutPreview[]; truncated: boolean }
  | { ok: false; error: string };

/**
 * სიის წამოღება, მდგომარეობის შეხების გარეშე.
 *
 * კომპონენტს გარეთ დგას და `setState`-ს არ იძახის, რადგან ორი გამომძახებელი
 * აქვს და ორივეს სხვა საწყისი მდგომარეობა სჭირდება: პირველი ჩატვირთვისას
 * `loading` ისედაც `true`-ია, ხელით განახლებისას კი ის თავიდან უნდა აინთოს.
 * ადრე ორივე ერთ ფუნქციაში იყო და ეფექტიდან გამოძახებული `setLoading(true)`
 * პირველსავე რენდერზე ზედმეტ ციკლს იწვევდა.
 */
async function fetchPayouts(user: FirebaseUser): Promise<PayoutsResult> {
  try {
    const token = await user.getIdToken();
    const response = await fetch("/api/admin/payouts", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await response.json();
    if (!response.ok) {
      return { ok: false, error: data.error ?? "სია ვერ ჩაიტვირთა" };
    }
    return {
      ok: true,
      previews: data.previews,
      truncated: Boolean(data.truncated),
    };
  } catch {
    return { ok: false, error: "ქსელის შეცდომა. სცადეთ ხელახლა." };
  }
}

export default function AdminPayoutsPage() {
  const { firebaseUser } = useAuth();
  const [previews, setPreviews] = useState<PayoutPreview[]>([]);
  /** სია ჭერს მიაღწია: ნაჩვენებზე მეტი გადასარიცხია */
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  /* რომელი გადარიცხვა ელოდება დადასტურებას */
  const [paying, setPaying] = useState<PayoutPreview | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  /** პასუხის ჩაწერა. ორივე გზა (პირველი ჩატვირთვა და განახლება) ერთსა და იმავეს აკეთებს. */
  const apply = useCallback((result: PayoutsResult) => {
    if (result.ok) {
      setPreviews(result.previews);
      setTruncated(result.truncated);
    } else {
      setError(result.error);
    }
    setLoading(false);
  }, []);

  /* პირველი ჩატვირთვა. `loading` საწყისადვე `true`-ია, ანუ ეფექტს რენდერის
     წინ არაფრის ჩაწერა არ სჭირდება და პასუხი მხოლოდ callback-ში იწერება. */
  useEffect(() => {
    if (!firebaseUser) return;
    let alive = true;
    fetchPayouts(firebaseUser).then((result) => {
      if (alive) apply(result);
    });
    return () => {
      alive = false;
    };
  }, [firebaseUser, apply]);

  /** ხელით განახლება. აქ, ეფექტისგან განსხვავებით, ლოდინი თავიდან ინთება. */
  const refresh = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setError("");
    apply(await fetchPayouts(firebaseUser));
  }, [firebaseUser, apply]);

  /* ორი ბრაუზერის ფანჯრის ნაცვლად ერთი ჩვენი.

     ადრე ზედიზედ იხსნებოდა `confirm()` და შემდეგ `prompt()`, ანუ ადმინი
     ორჯერ ეხებოდა ბრაუზერის ყუთს იმისთვის, რაც ერთი ნაბიჯია: ფულის
     გადარიცხვის დაფიქსირება. ახლა დადასტურებაც და კომენტარიც ერთ
     ფანჯარაშია, სადაც თანხა და მაღაზიაც წერია. */
  async function handlePayout(preview: PayoutPreview, note: string) {
    if (!firebaseUser) return;

    setBusyId(preview.vendorId);
    setError("");
    setMessage("");
    try {
      const token = await firebaseUser.getIdToken();
      const response = await fetch("/api/admin/payouts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ vendorId: preview.vendorId, note }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "ოპერაცია ვერ შესრულდა");
        return;
      }
      /* თანხა სერვერის პასუხიდან და არა სიიდან. სიის `amount` ვალის
         გამოკლებამდე თანხაა: ადრე აქ ეწერა „180 გადარიცხული", ჩაიწერა კი 90,
         და ადმინს შეეძლო ბანკიდან ორმაგი გადაერიცხა. */
      const recorded = data.payout as { amount: number; debtApplied?: number };
      setMessage(
        `„${preview.businessName}" დაფიქსირდა: ${gel(recorded.amount)} გადარიცხული.${
          recorded.debtApplied
            ? ` კიდევ ${gel(recorded.debtApplied)} დავალიანების დასაფარად ჩაითვალა.`
            : ""
        }`
      );
      setPreviews((previous) =>
        previous.filter((item) => item.vendorId !== preview.vendorId)
      );
      setPaying(null);
    } catch {
      setError("ქსელის შეცდომა. სცადეთ ხელახლა.");
    } finally {
      setBusyId(null);
    }
  }

  // ჯამი გასაგზავნზე ითვლება და არა მომწიფებულზე: ადმინი სწორედ ამდენს გზავნის
  const total = previews.reduce((sum, preview) => sum + preview.payable, 0);

  return (
    <>
      <PanelHeading
        title="ანგარიშსწორება"
        description="სია ავტომატურად ითვლის, თითოეულ ვენდორს რა თანხა ეკუთვნის საკომისიოს გამოკლებით. გადარიცხეთ ბანკიდან და შემდეგ დააფიქსირეთ აქ."
        action={
          <Button variant="outline" size="sm" disabled={loading} onClick={refresh}>
            <RefreshCw size={14} />
            განახლება
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        {error && !paying && <LoadError message={error} onRetry={refresh} busy={loading} reconnect={false} />}
        {message && <Notice tone="success">{message}</Notice>}

        {/* შეკვეცილი სია ღიად უნდა ითქვას: ადმინი ჯამს ენდობა და თუ ის
            რეალურზე ნაკლებია, ვენდორს ნაკლებს გადაურიცხავს. */}
        {truncated && (
          <Notice>
            სია არასრულია: გადასარიცხი ჩანაწერები ნაჩვენებზე მეტია. გაატარეთ
            ეს გადარიცხვები და შემდეგ განაახლეთ გვერდი, დანარჩენი გამოჩნდება.
          </Notice>
        )}

        {loading ? (
          <Skeleton className="h-48" />
        ) : error && previews.length === 0 ? null : previews.length === 0 ? (
          /* ადრე ეწერა „ყველა ვენდორთან ანგარიშსწორება დასრულებულია".
             ეს ცარიელი სიის ერთ მიზეზს ასახელებდა, სინამდვილეში კი ორია და
             უფრო ხშირი მეორეა: თანხა ჯერ არ მომწიფებულა. ვენდორს ბალანსზე
             ფული ედო, ადმინი კი კითხულობდა, რომ ყველაფერი გადარიცხულია. */
          <EmptyState
            title="გადასარიცხი თანხები არ არის"
            description="ან ყველაფერი უკვე გადარიცხულია, ან გადარიცხვის ვადა ჯერ არ დამდგარა: გადარიცხვა ჩაბარებიდან 14 დღის შემდეგ ხდება."
          />
        ) : (
          <>
            <StatTile
              label="სულ გადასარიცხი"
              value={gel(total)}
              tone="warning"
              hint={`${previews.length} ვენდორი`}
            />

            <ul className="panel-list">
              {previews.map((preview) => (
                <Card
                  as="li"
                  key={preview.vendorId}
                  className="flex flex-wrap items-center gap-4 p-4"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-gray-900">
                      {preview.businessName}
                    </p>
                    <p className="tnum text-xs text-gray-500">
                      {preview.orderCount} შეკვეთა, გაყიდვები{" "}
                      {gel(preview.grossSales)}, საკომისიო{" "}
                      {gel(preview.commissionAmount)}
                    </p>

                    {/* რეკვიზიტები აქვე უნდა ეწეროს: ადმინი მათ ბანკის
                        ფორმაში ხელით გადააქვს და გვერდის დატოვება
                        ზედმეტი შეცდომის საშუალებაა. */}
                    {preview.iban ? (
                      <>
                        <p className="tnum mt-1 font-mono text-xs text-gray-700">
                          {formatIban(preview.iban)}
                          <span className="font-sans text-gray-500">
                            {" · "}
                            {preview.accountHolder}
                          </span>
                        </p>
                        {/* ახლახან შეცვლილი ანგარიში: მოპარული მაღაზიის
                            ანგარიშიდან ფული სწორედ ასე გადის. ზარი ცნობილ
                            ნომერზე და არა იმაზე, რაც ახლა წერია. */}
                        {preview.payoutChangedAt &&
                          Date.now() - preview.payoutChangedAt < RECENT_CHANGE_MS && (
                            <p className="mt-1 text-xs font-medium text-accent-800">
                              ანგარიში შეიცვალა {formatDate(preview.payoutChangedAt)}.
                              გადარიცხვამდე დაურეკეთ მაღაზიას ნაცნობ ნომერზე და
                              გადაამოწმეთ, რომ ეს მათი ცვლილებაა.
                            </p>
                          )}
                      </>
                    ) : (
                      <p className="mt-1 text-xs font-medium text-sale-700">
                        საბანკო ანგარიში შევსებული არ არის
                      </p>
                    )}
                  </div>

                  {/* დავალიანების დროს ორივე რიცხვი ჩანს: რა მომწიფდა და რა
                      გაიგზავნება. მხოლოდ ერთის ჩვენება ადმინს ბანკის ფორმაში
                      არასწორ თანხას ჩააწერინებდა. */}
                  <div className="text-right">
                    <p className="tnum text-lg font-bold text-mint-700">
                      {gel(preview.payable)}
                    </p>
                    {preview.debt > 0 && (
                      <p className="tnum text-xs text-sale-700">
                        {gel(preview.amount)} მინუს დავალიანება{" "}
                        {gel(preview.debt)}
                      </p>
                    )}
                  </div>

                  <Button
                    size="sm"
                    disabled={busyId === preview.vendorId || !preview.iban}
                    onClick={() => { setError(""); setPaying(preview); }}
                  >
                    <Banknote size={14} />
                    {busyId === preview.vendorId
                      ? "მუშავდება"
                      : "გადარიცხვის დაფიქსირება"}
                  </Button>
                </Card>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* ფანჯარა ამბობს, რომ ეს ჩანაწერია და არა გადარიცხვა.

          ღილაკი ფულს არსად არ გზავნის: ადმინი ბანკში ხელით გზავნის და
          აქ მხოლოდ აფიქსირებს. ამ განსხვავების დაკარგვა ნიშნავს, რომ
          ვენდორის ბალანსი ნულდება, ფული კი არსად წასულა. */}
      <ConfirmDialog
        open={paying !== null}
        title="გადარიცხვის დაფიქსირება"
        description={
          paying
            ? `„${paying.businessName}", ${gel(paying.payable)}. დაადასტურეთ მხოლოდ მაშინ, თუ თანხა ბანკიდან უკვე გაგზავნეთ: ეს ღილაკი ფულს არ გზავნის, ის ბალანსს ანულებს და ჟურნალში ჩანაწერს ქმნის.${paying.payoutChangedAt && Date.now() - paying.payoutChangedAt < RECENT_CHANGE_MS ? ` ანგარიში ${formatDate(paying.payoutChangedAt)} შეიცვალა: დარწმუნდით, რომ მაღაზიას ნაცნობ ნომერზე დაურეკეთ.` : ""}`
            : undefined
        }
        prompt={{
          label: "კომენტარი",
          hint: "ამ ტექსტს ვენდორი დაინახავს. არჩევითია.",
          placeholder: "მაგალითად: გადარიცხულია BOG-იდან",
        }}
        confirmLabel="დაფიქსირება"
        cancelLabel="დახურვა"
        busy={busyId === paying?.vendorId}
        error={paying ? error : undefined}
        onConfirm={(note) => paying && handlePayout(paying, note)}
        onCancel={() => setPaying(null)}
      />
    </>
  );
}
