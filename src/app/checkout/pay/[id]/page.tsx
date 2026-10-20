"use client";

import { use, useState } from "react";
import { CreditCard, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { orderNumber } from "@/lib/format";
import { useCart } from "@/lib/cartStore";
import { Button } from "@/components/ui/Button";
import { Card, Container, Notice } from "@/components/ui/Surface";

/**
 * ბანკის გადახდის გვერდის იმიტაცია, მხოლოდ `PAYMENT_TEST_MODE=true`-ზე.
 *
 * ბანკის რეჟიმში checkout აქ საერთოდ არ მოდის: სერვერი საქართველოს ბანკის
 * გვერდის მისამართს აბრუნებს. გვერდი მაინც რჩება, რადგან e2e შემოწმებები
 * ნამდვილ შეკვეთებს ქმნიან და ბარათი არ აქვთ. მისი ჩაწერის მისამართი
 * (`payment-result`) ბანკის რეჟიმში 403-ს აბრუნებს, ანუ ცოცხალ საიტზე
 * ამ გვერდით შეკვეთის „გადახდა" შეუძლებელია.
 */
export default function MockPaymentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { firebaseUser } = useAuth();
  const clearCart = useCart((state) => state.clear);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submitResult(success: boolean) {
    if (!firebaseUser) return;
    setBusy(true);
    setError("");
    try {
      const token = await firebaseUser.getIdToken();
      const response = await fetch(`/api/orders/${id}/payment-result`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ success }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setError(data.error ?? "ოპერაცია ვერ შესრულდა");
        setBusy(false);
        return;
      }
      if (success) clearCart();
      router.push(`/checkout/success/${id}`);
    } catch {
      setError("ქსელის შეცდომა. სცადეთ ხელახლა.");
      setBusy(false);
    }
  }

  return (
    <Container size="form" className="py-16">
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-2.5 rounded-md border border-accent-200 bg-accent-50 p-3.5 text-sm text-accent-800">
          <TriangleAlert size={17} className="mt-0.5 shrink-0" />
          <p className="leading-relaxed">
            სატესტო გადახდის გვერდი. რეალური თანხა არ ჩამოიჭრება. ბანკის მერჩანტის
            აქტივაციის შემდეგ აქ ბანკის გვერდი იქნება.
          </p>
        </div>

        <Card className="flex flex-col items-center gap-2 p-10">
          <CreditCard size={36} className="text-secondary-500" />
          <p className="label-caps mt-2 text-gray-500">შეკვეთის ნომერი</p>
          <p className="font-mono text-sm text-gray-800">{orderNumber(id)}</p>
        </Card>

        {error && <Notice>{error}</Notice>}

        <div className="flex flex-col gap-2.5">
          <Button size="lg" full disabled={busy} onClick={() => submitResult(true)}>
            {busy ? "მუშავდება" : "წარმატებული გადახდის იმიტაცია"}
          </Button>
          <Button
            size="lg"
            full
            variant="outline"
            disabled={busy}
            onClick={() => submitResult(false)}
          >
            წარუმატებელი გადახდა
          </Button>
        </div>
      </div>
    </Container>
  );
}
