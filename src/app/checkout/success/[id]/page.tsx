"use client";

import { use, useEffect, useState, type FormEvent } from "react";
import { doc, getDocFromServer as getDoc } from "firebase/firestore";
import { CircleX, Clock, Phone, Store } from "lucide-react";
import { CldImage } from "next-cloudinary";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/lib/cartStore";
import { authErrorMessage, saveGuestAccount } from "@/services/auth";
import { getOrderParts, type CustomerOrderPart } from "@/services/orders";
import KidArt from "@/components/KidArt";
import ReturnNote from "@/components/ReturnNote";
import PushAsk from "@/components/pwa/PushAsk";
import { Button, ButtonLink } from "@/components/ui/Button";
import LoadError from "@/components/ui/LoadError";
import { Field, Input } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Card, Container, Notice, Skeleton } from "@/components/ui/Surface";
import { gel, orderNumber } from "@/lib/format";
import { EMAIL_ERROR, isValidEmail } from "@/lib/email";
import { orderLinkPath } from "@/lib/order-link";
import type { Order } from "@/types";

/* ბანკთან გადამოწმება: რამდენჯერ და რა ინტერვალით. ჯამში დაახლოებით
   15 წამი, რაც callback-ის ჩვეულებრივ დაგვიანებას ფარავს და მყიდველს
   უსასრულოდ არ აცდის. */
const VERIFY_ATTEMPTS = 6;
const VERIFY_INTERVAL_MS = 2500;

/**
 * გვერდი ანგარიშზეა მიბმული (`key`). ერთ ბრაუზერში ანგარიშის შეცვლისას
 * წინა ადამიანის შეკვეთა ეკრანზე რჩებოდა: ახალი ანგარიშის წაკითხვა
 * წესებზე ვარდებოდა და გვერდი ძველს აჩვენებდა (j6-account A1). სტუმრის
 * ანგარიშად გადაქცევა uid-ს არ ცვლის (`linkWithCredential`), ანუ გვერდი
 * ამ დროს თავიდან არ იტვირთება.
 */
export default function OrderResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { firebaseUser } = useAuth();
  return <OrderResult key={firebaseUser?.uid ?? ""} params={params} />;
}

function OrderResult({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { firebaseUser, loading, isGuest } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [parts, setParts] = useState<CustomerOrderPart[]>([]);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  /** ბანკს ახლა ვეკითხებით: შეკვეთა `pending`-ია, პასუხი კი გზაშია */
  const [verifying, setVerifying] = useState(false);

  /* ნაწილები შეკვეთასთან ერთად იკითხება. „რა ვიყიდე" გადახდის შემდეგ
     პირველი კითხვაა, ხოლო მშობელი ჯერჯერობით მხოლოდ ნომერსა და თანხას
     ხედავდა, ანუ ზუსტად იმას, რაც ბანკის ამონაწერშიც ეწერება.

     ბანკიდან დაბრუნებული მყიდველი აქ ხშირად callback-ზე ადრე მოდის, ანუ
     შეკვეთა ჯერ `pending`-ია. ადრე ასეთ შეკვეთაზე „გადახდა ვერ შესრულდა"
     ეწერებოდა, რაც ეს-ესაა გადახდილ ადამიანს აშინებდა. ახლა გვერდი ბანკს
     თავად ეკითხება (`/api/orders/[id]/verify`) და პასუხამდე „მოწმდება"-ს
     წერს. ბმულის `?success`-ს არ ვენდობით: მისი აკრეფა ნებისმიერს შეუძლია. */
  useEffect(() => {
    if (loading || !firebaseUser) return;
    const user = firebaseUser;
    let alive = true;

    async function read() {
      const [snap, found] = await Promise.all([
        getDoc(doc(db, COLLECTIONS.orders, id)),
        getOrderParts(id),
      ]);
      return {
        order: snap.exists() ? ({ ...(snap.data() as Order), id: snap.id }) : null,
        parts: found,
      };
    }

    function show(current: { order: Order | null; parts: CustomerOrderPart[] }) {
      setOrder(current.order);
      setParts(current.parts);
      /* კალათა მხოლოდ დადასტურებულ გადახდაზე იცლება. ბანკში გადასვლამდე
         გაცლა ჩავარდნილი გადახდის შემდეგ ადამიანს ცარიელ კალათას
         დაახვედრებდა და ყველაფრის თავიდან მოძებნა მოუწევდა. */
      if (current.order?.paymentStatus === "paid") useCart.getState().clear();
    }

    (async () => {
      try {
        let current = await read();
        if (!alive) return;
        show(current);
        setChecking(false);

        if (current.order?.paymentStatus !== "pending" || !current.order.bogOrderId) {
          return;
        }

        setVerifying(true);
        for (let attempt = 0; attempt < VERIFY_ATTEMPTS && alive; attempt++) {
          if (attempt > 0) {
            await new Promise((resolve) => setTimeout(resolve, VERIFY_INTERVAL_MS));
          }
          const token = await user.getIdToken();
          const response = await fetch(`/api/orders/${id}/verify`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          });
          const data = (await response.json().catch(() => ({}))) as {
            paymentStatus?: string;
          };
          if (data.paymentStatus && data.paymentStatus !== "pending") {
            current = await read();
            if (alive) show(current);
            break;
          }
        }
      } catch (caught) {
        if (alive) setError((caught as { code?: string }).code === "permission-denied"
          ? "ამ შეკვეთაზე წვდომა არ გაქვთ. შედით იმ ანგარიშით, რომლითაც შეიძინეთ, ან გახსენით SMS-ში მიღებული ბმული."
          : "შეკვეთის შედეგი ვერ ჩაიტვირთა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.");
      } finally {
        if (alive) {
          setChecking(false);
          setVerifying(false);
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [id, firebaseUser, loading, attempt]);

  if (!loading && !firebaseUser) {
    return <Container size="form" className="py-16"><h1 className="text-2xl font-bold">შესვლა საჭიროა</h1><p className="my-4 text-gray-600">შეკვეთის სანახავად შედით იმ ანგარიშით, რომლითაც შეიძინეთ, ან გახსენით SMS-ში მიღებული ბმული.</p><ButtonLink href={`/login?next=${encodeURIComponent(`/checkout/success/${id}`)}`}>შესვლა</ButtonLink></Container>;
  }

  if (!loading && !checking && !order) {
    return <Container size="form" className="py-16"><LoadError message={error || "შეკვეთა ვერ მოიძებნა. გადაამოწმეთ ბმული ან გახსენით SMS-ში მიღებული შეკვეთის გვერდი."} onRetry={() => { setChecking(true); setError(""); setAttempt((value) => value + 1); }} /></Container>;
  }

  if (loading || checking) {
    return (
      <Container size="form" className="py-20">
        <Skeleton className="h-48" />
      </Container>
    );
  }

  const paid = order?.paymentStatus === "paid";
  const refunded = order?.paymentStatus === "refunded";
  /* `pending` ცალკე მდგომარეობაა და არა ჩავარდნა: ფული შეიძლება უკვე
     ჩამოჭრილი იყოს და დადასტურება გზაში. „ვერ შესრულდა" აქ ტყუილი იქნებოდა. */
  const pending = order?.paymentStatus === "pending";

  return (
    <Container size="form" className="py-8 sm:py-16">
      <div className="flex flex-col items-center gap-4 text-center">
        {error && <LoadError message={error} onRetry={() => { setError(""); setAttempt((value) => value + 1); }} />}
        {/* ილუსტრაცია მხოლოდ სიხარულის მომენტში. ჩავარდნილ გადახდაზე
            მოხტუნავე ბავშვი მომხმარებელს დასცინიდა. */}
        {paid ? (
          <KidArt kid={7} className="h-24 sm:h-64" />
        ) : pending || refunded ? (
          <Clock size={52} className="text-secondary-500" strokeWidth={1.5} />
        ) : (
          <CircleX size={52} className="text-primary-500" strokeWidth={1.5} />
        )}

        <h1 className="font-display text-2xl font-bold text-gray-900">
          {paid
            ? "შეკვეთა მიღებულია"
            : refunded
              ? "თანხა დაბრუნებულია"
            : pending
              ? "გადახდა მოწმდება"
              : "გადახდა ვერ შესრულდა"}
        </h1>

        {/* შედეგი, თანხა და პირადი ბმული ანგარიშის შეთავაზებამდე ჩანს,
            რომ სტუმარმა პირველივე ეკრანზე იცოდეს, რა მოხდა. */}
        {order && (
          <Card className="w-full p-4 text-left">
            <div className="flex flex-wrap justify-between gap-2 text-sm text-gray-600">
              <span>შეკვეთის ნომერი</span>
              <span className="font-mono text-xs">{orderNumber(order.id)}</span>
            </div>
            <div className="tnum mt-2 flex justify-between border-t border-gray-200 pt-2 font-semibold text-gray-900">
              <span>თანხა</span>
              <span>{gel(order.totalAmount)}</span>
            </div>
          </Card>
        )}

        {(paid || refunded) && order?.linkCode && (
          <div className="flex w-full flex-col items-center gap-1.5">
            <ButtonLink href={orderLinkPath(order.linkCode)} size="lg" variant="outline">
              შეკვეთის გვერდი
            </ButtonLink>
            <p className="text-sm text-gray-500">
              ეს ბმული SMS-შიც მოგივიდათ. მისით შეკვეთას ნებისმიერი ტელეფონიდან ნახავთ.
            </p>
          </div>
        )}

        <p className="max-w-sm leading-relaxed text-gray-600">
          {paid
            ? "გმადლობთ! მაღაზიები შეტყობინებას მიიღებენ და დაგიკავშირდებიან მიტანის დასაზუსტებლად."
            : refunded
              ? `დაბრუნებულია ${gel(order?.refundedAmount ?? order?.totalAmount ?? 0)}. თანხის ასახვის ვადა თქვენს ბანკზეა დამოკიდებული. დეტალები შეკვეთის გვერდზე ნახეთ.`
            : pending
              ? verifying
                ? "ბანკს ვეკითხებით, დასრულდა თუ არა გადახდა. ეს რამდენიმე წამს გრძელდება."
                : "ბანკს შედეგი ჯერ არ დაუდასტურებია. თუ თანხა ჩამოგეჭრათ, შეკვეთა ავტომატურად დადასტურდება და ქვითარს SMS-ით მიიღებთ. განაახლეთ გვერდი ერთ წუთში."
              : "თანხა არ ჩამოჭრილა და პროდუქტები მარაგში დაბრუნდა. შეგიძლიათ ხელახლა სცადოთ."}
        </p>

        {pending && !verifying && (
          <Button variant="outline" onClick={() => window.location.reload()}>
            განახლება
          </Button>
        )}

        {paid && parts.length > 0 && (
          <Card className="w-full p-4 text-left">
            {/* რა იყიდა, მაღაზიების მიხედვით. ნომერზე დარეკვა იქვეა: სწორედ
                ამ მაღაზიასთან აქვს შესათანხმებელი მიტანის დრო, და ის ერთ
                გვერდზე ჯერ არსად ეწერა. */}
            <ul className="flex flex-col gap-3">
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
              <li>ნივთის დაბრუნება შეკვეთის პირადი გვერდიდან შეგიძლიათ მოითხოვოთ. გახსენით ზემოთ მოცემული ან SMS-ში მიღებული ბმული.</li>
            </ol>
            <div className="mt-3"><ReturnNote /></div>
          </div>
        )}

        {/* დამატებითი შეთავაზებები შეკვეთის შედეგისა და დეტალების შემდეგაა. */}
        {paid && isGuest && order && (
          <SaveAccountCard email={order.customerEmail ?? ""} name={order.customerName} />
        )}

        {paid && (
          <PushAsk
            className="w-full text-left"
            reason="შეკვეთის სტატუსის შეცვლისას, გაგზავნიდან ჩაბარებამდე, მაშინვე გაცნობებთ."
          />
        )}

        <div className="mt-2 flex flex-wrap justify-center gap-2.5">
          {!isGuest && <ButtonLink href="/orders" size="lg" variant="outline">
            ჩემი შეკვეთები
          </ButtonLink>}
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
 * ელფოსტა შეკვეთაზე არჩევითია, ამიტომ თუ ის არ ჩაწერილა, აქ იკითხება:
 * ანგარიში ელფოსტის გარეშე ვერ შეიქმნება.
 */
function SaveAccountCard({ email: known, name }: { email: string; name: string }) {
  const [email, setEmail] = useState(known);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!isValidEmail(email)) {
      setError(EMAIL_ERROR);
      return;
    }
    setBusy(true);
    try {
      await saveGuestAccount(name, email.trim(), password);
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
        {!known && (
          <Field label="ელფოსტა" required hint="ანგარიშში ამით შეხვალთ">
            <Input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
        )}
        <Field label="პაროლი" required hint={known ? `ანგარიში: ${known}` : undefined}>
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
