"use client";

import { use, useEffect, useState, type FormEvent } from "react";
import { doc, getDoc } from "firebase/firestore";
import { CircleX, Phone, Store } from "lucide-react";
import { CldImage } from "next-cloudinary";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/context/AuthContext";
import { authErrorMessage, saveGuestAccount } from "@/services/auth";
import { getOrderParts, type CustomerOrderPart } from "@/services/orders";
import KidArt from "@/components/KidArt";
import PushAsk from "@/components/pwa/PushAsk";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";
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
  const [parts, setParts] = useState<CustomerOrderPart[]>([]);
  const [checking, setChecking] = useState(true);

  /* ნაწილები შეკვეთასთან ერთად იკითხება. „რა ვიყიდე" გადახდის შემდეგ
     პირველი კითხვაა, ხოლო მშობელი ჯერჯერობით მხოლოდ ნომერსა და თანხას
     ხედავდა, ანუ ზუსტად იმას, რაც ბანკის ამონაწერშიც ეწერება. */
  useEffect(() => {
    if (loading || !firebaseUser) return;
    Promise.all([getDoc(doc(db, COLLECTIONS.orders, id)), getOrderParts(id)])
      .then(([snap, found]) => {
        if (snap.exists()) setOrder({ ...(snap.data() as Order), id: snap.id });
        setParts(found);
      })
      .catch(() => {})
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
            ? "გმადლობთ! მაღაზიები შეტყობინებას მიიღებენ და დაგიკავშირდებიან მიტანის დასაზუსტებლად."
            : "თანხა არ ჩამოჭრილა და პროდუქტები მარაგში დაბრუნდა. შეგიძლიათ ხელახლა სცადოთ."}
        </p>

        {/* ანგარიშის შეთავაზება სწორედ აქ დგას და არა ყიდვამდე: ეს ის წამია,
            როცა ადამიანი კმაყოფილია და მოტივაცია მაქსიმალურია. ყიდვამდე
            იგივე თხოვნა მას უბრალოდ აბრკოლებდა. */}
        {paid && isGuest && order && (
          <SaveAccountCard email={order.customerEmail} name={order.customerName} />
        )}

        {/* შეტყობინებების თხოვნა იმავე ლოგიკით, რითიც ანგარიშის შეთავაზება
            ზემოთ: ყიდვის შემდეგ შემდეგი კითხვა ყოველთვის „როდის მოვა" არის,
            ანუ პასუხი სწორედ ის არის, რასაც ვთავაზობთ. სტუმარს არ ჩნდება,
            რადგან შეტყობინება ანგარიშს მიბმული. */}
        {paid && (
          <PushAsk
            className="w-full text-left"
            reason="შეკვეთის სტატუსის შეცვლისას, გაგზავნიდან ჩაბარებამდე, მაშინვე გაცნობებთ."
          />
        )}

        {order && (
          <Card className="w-full p-4 text-left">
            <div className="flex justify-between text-sm text-gray-600">
              <span>შეკვეთის ნომერი</span>
              <span className="font-mono text-xs">{order.id.slice(0, 12)}</span>
            </div>

            {/* რა იყიდა, მაღაზიების მიხედვით. ნომერზე დარეკვა იქვეა: სწორედ
                ამ მაღაზიასთან აქვს შესათანხმებელი მიტანის დრო, და ის ერთ
                გვერდზე ჯერ არსად ეწერა. */}
            {paid && parts.length > 0 && (
              <ul className="mt-3 flex flex-col gap-3 border-t border-gray-200 pt-3">
                {parts.map((part) => (
                  <li key={part.sub.vendorId} className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-gray-900">
                        <Store size={13} className="shrink-0 text-gray-400" />
                        <span className="truncate">{part.vendorName}</span>
                      </span>
                      {part.vendorPhone && (
                        <a
                          href={`tel:${part.vendorPhone}`}
                          className="tnum flex items-center gap-1 text-sm text-secondary-700 hover:underline"
                        >
                          <Phone size={13} />
                          {part.vendorPhone}
                        </a>
                      )}
                    </div>

                    <ul className="flex flex-col gap-2">
                      {part.sub.items.map((item) => (
                        <li
                          key={item.productId}
                          className="flex items-center gap-2.5"
                        >
                          {item.image ? (
                            <CldImage
                              src={item.image}
                              width={96}
                              height={96}
                              crop="fill"
                              alt=""
                              className="h-11 w-11 shrink-0 rounded-md object-cover"
                            />
                          ) : (
                            <div className="h-11 w-11 shrink-0 rounded-md bg-gray-100" />
                          )}
                          <span className="min-w-0 flex-1 text-sm text-gray-700">
                            <span className="line-clamp-2">{item.name}</span>
                            <span className="tnum text-xs text-gray-500">
                              {item.quantity} × {gel(item.price)}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}

            <div className="tnum mt-2 flex justify-between border-t border-gray-200 pt-2 font-semibold text-gray-900">
              <span>თანხა</span>
              <span>{gel(order.totalAmount)}</span>
            </div>
          </Card>
        )}

        {/* რა მოხდება შემდეგ. სამი წინადადება იმიტომ, რომ გადახდის შემდეგ
            ყველაზე ხშირი შფოთვა „ახლა რა ხდება" და არა „რა ვიყიდე" არის.
            მესამე პუნქტი მომსახურების პირობების 10.1-ს იმეორებს. */}
        {paid && (
          <div className="w-full rounded-lg border border-gray-200 bg-white p-4 text-left">
            <p className="label-caps mb-2 text-gray-500">რა მოხდება შემდეგ</p>
            <ol className="flex flex-col gap-1.5 text-sm leading-relaxed text-gray-700">
              <li>მაღაზია დაგიკავშირდებათ და მიტანის დროს დააზუსტებთ.</li>
              <li>
                თითოეული მაღაზია თავის ამანათს ცალკე აგზავნის, ამიტომ
                ამანათები შეიძლება სხვადასხვა დროს მოვიდეს.
              </li>
              <li>
                {`ჩაბარებიდან 14 დღის განმავლობაში ნივთის დაბრუნება უპირობოდ შეგიძლიათ. ღილაკი „ჩემს შეკვეთებში" გამოჩნდება.`}
              </li>
            </ol>
          </div>
        )}

        <div className="mt-2 flex flex-wrap justify-center gap-2.5">
          <ButtonLink href="/orders" size="lg" variant="outline">
            ჩემი შეკვეთები
          </ButtonLink>
          <ButtonLink href="/products" size="lg">
            ყიდვის გაგრძელება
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
          <PasswordInput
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
