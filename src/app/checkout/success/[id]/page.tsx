"use client";

import { use, useEffect, useState, type FormEvent } from "react";
import { doc, getDoc } from "firebase/firestore";
import { CircleX } from "lucide-react";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/context/AuthContext";
import { authErrorMessage, saveGuestAccount } from "@/services/auth";
import KidArt from "@/components/KidArt";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Card, Container, Notice, Skeleton } from "@/components/ui/Surface";
import { gel } from "@/lib/format";
import type { Order } from "@/types";

export default function OrderResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { firebaseUser, loading, isGuest } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    if (loading || !firebaseUser) return;
    getDoc(doc(db, COLLECTIONS.orders, id))
      .then((snap) => {
        if (snap.exists()) setOrder({ ...(snap.data() as Order), id: snap.id });
      })
      .finally(() => setChecking(false));
  }, [id, firebaseUser, loading]);

  if (loading || checking) {
    return (
      <Container size="form" className="py-20">
        <Skeleton className="h-48" />
      </Container>
    );
  }

  const paid = order?.paymentStatus === "paid";

  return (
    <Container size="form" className="py-20">
      <div className="flex flex-col items-center gap-4 text-center">
        {/* ილუსტრაცია მხოლოდ სიხარულის მომენტში. ჩავარდნილ გადახდაზე
            მოხტუნავე ბავშვი მომხმარებელს დასცინიდა. */}
        {paid ? (
          <KidArt kid={7} className="max-w-40 sm:max-w-48" />
        ) : (
          <CircleX size={52} className="text-primary-500" strokeWidth={1.5} />
        )}

        <h1 className="font-display text-2xl font-bold text-gray-900">
          {paid ? "შეკვეთა მიღებულია" : "გადახდა ვერ შესრულდა"}
        </h1>

        <p className="max-w-sm leading-relaxed text-gray-600">
          {paid
            ? "გმადლობთ! გამყიდველები შეტყობინებას მიიღებენ და დაგიკავშირდებიან მიტანის დასაზუსტებლად."
            : "თანხა არ ჩამოჭრილა და პროდუქტები მარაგში დაბრუნდა. შეგიძლიათ ხელახლა სცადოთ."}
        </p>

        {/* ანგარიშის შეთავაზება სწორედ აქ დგას და არა ყიდვამდე: ეს ის წამია,
            როცა ადამიანი კმაყოფილია და მოტივაცია მაქსიმალურია. ყიდვამდე
            იგივე თხოვნა მას უბრალოდ აბრკოლებდა. */}
        {paid && isGuest && order && (
          <SaveAccountCard email={order.customerEmail} name={order.customerName} />
        )}

        {order && (
          <Card className="w-full p-4 text-left">
            <div className="flex justify-between text-sm text-gray-600">
              <span>შეკვეთის ნომერი</span>
              <span className="font-mono text-xs">{order.id.slice(0, 12)}</span>
            </div>
            <div className="tnum mt-2 flex justify-between border-t border-gray-200 pt-2 font-semibold text-gray-900">
              <span>თანხა</span>
              <span>{gel(order.totalAmount)}</span>
            </div>
          </Card>
        )}

        <div className="mt-2 flex flex-wrap justify-center gap-2.5">
          <ButtonLink href="/orders" size="lg" variant="outline">
            ჩემი შეკვეთები
          </ButtonLink>
          <ButtonLink href="/products" size="lg">
            შოპინგის გაგრძელება
          </ButtonLink>
        </div>
      </div>
    </Container>
  );
}

/**
 * სტუმრის ანგარიშის შენახვა.
 *
 * ანონიმური სესია ბრაუზერშია: თუ მომხმარებელი მონაცემებს გაასუფთავებს,
 * შეკვეთების ისტორიას კარგავს. `linkWithCredential` uid-ს არ ცვლის, ანუ
 * პაროლის დაყენება ისტორიას ინახავს და არაფერი გადმოსატანი არ არის.
 *
 * ელფოსტა და სახელი შეკვეთიდან მოდის, ანუ ერთი ველი რჩება შესავსები.
 */
function SaveAccountCard({ email, name }: { email: string; name: string }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await saveGuestAccount(name, email, password);
      setDone(true);
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="w-full">
        <Notice tone="success">
          ანგარიში შენახულია. შემდეგ ჯერზე {email}-ით შედით და შეკვეთების
          ისტორია ადგილზე დაგხვდებათ.
        </Notice>
      </div>
    );
  }

  return (
    <Card className="w-full p-5 text-left">
      <p className="font-display text-base font-semibold text-gray-900">
        შეინახეთ შეკვეთების ისტორია
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-gray-600">
        დააყენეთ პაროლი და შემდეგ ჯერზე მისამართის შევსება აღარ დაგჭირდებათ.
        ერთი ველია, დანარჩენი უკვე ვიცით.
      </p>

      <form onSubmit={save} className="mt-4 flex flex-col gap-3">
        <Field label="პაროლი" required hint={`ანგარიში: ${email}`}>
          <Input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>

        {error && <Notice>{error}</Notice>}

        <Button type="submit" disabled={busy}>
          {busy ? "ინახება" : "ანგარიშის შენახვა"}
        </Button>
      </form>
    </Card>
  );
}
