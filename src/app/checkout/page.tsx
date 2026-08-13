"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Store } from "lucide-react";
import { CldImage } from "next-cloudinary";
import { itemsSubtotal, useCart } from "@/lib/cartStore";
import PaymentMethods from "@/components/PaymentMethods";
import { getDeliveryQuote, type DeliveryQuote } from "@/services/delivery";
import { startGuestSession } from "@/services/auth";
import { useAuth } from "@/context/AuthContext";
import CityPicker from "@/components/CityPicker";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/Field";
import PhoneInput from "@/components/ui/PhoneInput";
import { PHONE_ERROR, isValidPhone, phoneDigits } from "@/lib/phone";
import { EMAIL_ERROR, isValidEmail } from "@/lib/email";
import {
  Card,
  Container,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { gel } from "@/lib/format";

export default function CheckoutPage() {
  const router = useRouter();
  const { firebaseUser, profile, loading } = useAuth();
  const { items, city, setCity } = useCart();

  const [mounted, setMounted] = useState(false);
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  /* მიტანა იმავე წესით ითვლება, რითიც სერვერზე: ერთი საერთო ფუნქცია
     `@/lib/delivery`-ში. ქალაქის შეცვლა ჯამს მაშინვე ასწორებს. */
  useEffect(() => {
    if (!mounted) return;
    getDeliveryQuote(useCart.getState().items, city)
      .then(setQuote)
      .catch(() => {});
  }, [mounted, city]);

  /* დარეგისტრირებულს ველები წინასწარ ევსება, სტუმარს ცარიელი დახვდება.
     ნომერი ციფრებამდე ჩამოდის: პროფილში ის შეიძლება ძველი ფორმატით იდოს
     („+995 555 12 34 56"), ველი კი მხოლოდ ციფრებს იცნობს. */
  useEffect(() => {
    if (profile?.displayName) setName(profile.displayName);
    if (profile?.phone) setPhone(phoneDigits(profile.phone));
    if (profile?.email) setEmail(profile.email);
  }, [profile]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");

    /* ნომერი და ელფოსტა გაგზავნამდე მოწმდება და არა პასუხის მიღების
       შემდეგ: ორივე იმისთვისაა, რომ შეკვეთის შემდეგ ადამიანს მივწვდეთ,
       ხოლო შეცდომის გასწორება მაშინ, როცა ფული უკვე გადახდილია, აღარავის
       შეუძლია. იმავეს სერვერიც ამოწმებს. */
    if (!isValidPhone(phone)) {
      setError(PHONE_ERROR);
      return;
    }
    if (!isValidEmail(email)) {
      setError(EMAIL_ERROR);
      return;
    }
    if (!agreed) {
      setError("შეკვეთის გასაფორმებლად დაეთანხმეთ წესებსა და პირობებს");
      return;
    }

    setSubmitting(true);

    try {
      /* სტუმრის სესია სწორედ აქ იწყება და არა გვერდზე შესვლისას: ანონიმური
         ანგარიში მაშინ იქმნება, როცა ის მართლა სჭირდება. დათვალიერებაზე
         ყოველი სტუმარი ცარიელ ანგარიშს ტოვებდა. */
      const user = firebaseUser ?? (await startGuestSession());
      const token = await user.getIdToken();

      const response = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          items: items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
          customerName: name.trim(),
          customerPhone: phone.trim(),
          customerEmail: email.trim(),
          city,
          deliveryAddress: address.trim(),
          deliveryNote: note.trim(),
          termsAccepted: agreed,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "შეკვეთის გაფორმება ვერ მოხერხდა");
        setSubmitting(false);
        return;
      }
      router.push(`/checkout/pay/${data.orderId}`);
    } catch {
      setError("ქსელის შეცდომა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.");
      setSubmitting(false);
    }
  }

  /* ნივთები მაღაზიების მიხედვით, იმავე რიგით, რა რიგითაც კალათაშია.
     `fee` სამ მდგომარეობას ატარებს და სამივე სხვადასხვას ნიშნავს:
     `undefined` ჯერ არ ვიცით, `null` ამ ქალაქში არ ზიდავს, რიცხვი კი
     ტარიფია. */
  const groups = useMemo(() => {
    const order: string[] = [];
    const byVendor = new Map<string, typeof items>();
    for (const item of items) {
      const existing = byVendor.get(item.vendorId);
      if (existing) {
        existing.push(item);
      } else {
        byVendor.set(item.vendorId, [item]);
        order.push(item.vendorId);
      }
    }
    return order.map((vendorId) => {
      const line = quote?.lines.find((item) => item.vendorId === vendorId);
      return {
        vendorId,
        vendorName: line?.vendorName ?? "გამყიდველი",
        fee: line === undefined ? undefined : line.fee,
        items: byVendor.get(vendorId) ?? [],
      };
    });
  }, [items, quote]);

  if (!mounted || loading) {
    return (
      <Container size="narrow" className="py-10">
        <Skeleton className="h-64" />
      </Container>
    );
  }

  if (items.length === 0) {
    return (
      <Container size="narrow" className="py-16">
        <EmptyState
          title="კალათა ცარიელია"
          action={<ButtonLink href="/products">პროდუქტების ნახვა</ButtonLink>}
        />
      </Container>
    );
  }

  const subtotal = itemsSubtotal(items);
  const blocked = quote != null && quote.unavailable.length > 0;

  return (
    <Container size="narrow" className="py-10">
      <h1 className="font-display text-3xl font-bold text-gray-900">
        შეკვეთის გაფორმება
      </h1>

      {/* ავტორიზაცია აღარ არის წინაპირობა. ვინც ანგარიშს ისურვებს, ყიდვის
          შემდეგ შეინახავს, და მაშინ მოტივაციაც მაქსიმალურია. */}
      {!firebaseUser && (
        <p className="mt-2 leading-relaxed text-gray-600">
          ანგარიშის შექმნა საჭირო არ არის. თუ უკვე გაქვთ,{" "}
          <a
            href="/login?next=/checkout"
            className="font-medium text-secondary-700 hover:underline"
          >
            შედით
          </a>{" "}
          და ველები თავისით შეივსება.
        </p>
      )}

      <div className="mt-8 grid gap-8 md:grid-cols-[1fr_20rem]">
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <h2 className="font-display text-lg font-semibold text-gray-900">
            მიმღები და მისამართი
          </h2>

          <Field label="სახელი, გვარი" required>
            <Input
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>

          {/* შეცდომა მხოლოდ მაშინ, როცა ველი აკრეფილია და მაინც არასწორია.
              ცარიელ ველზე წითელი ტექსტი ისეთ შეცდომას აჩენს, რომელიც
              მომხმარებელს ჯერ არ დაუშვია. */}
          <Field
            label="ტელეფონი"
            required
            hint="გამყიდველი ამ ნომერზე დაგიკავშირდებათ"
            error={phone.length > 0 && !isValidPhone(phone) ? PHONE_ERROR : undefined}
          >
            <PhoneInput value={phone} onChange={setPhone} required />
          </Field>

          <Field
            label="ელფოსტა"
            required
            hint="შეკვეთის დადასტურებას აქ მიიღებთ"
            error={email.length > 0 && !isValidEmail(email) ? EMAIL_ERROR : undefined}
          >
            <Input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>

          <CityPicker value={city} onChange={setCity} />

          <Field label="მისამართი" required hint="ქუჩა, კორპუსი, ბინა">
            <Textarea
              required
              rows={2}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </Field>

          <Field
            label="კომენტარი კურიერს"
            hint="სადარბაზოს კოდი, დარეკვის თხოვნა და მისთანები"
          >
            <Input
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>

          {/* `danger` და არა `pending`: ეს გაფრთხილება შეკვეთას აჩერებს.
              ქალაქი ფრჩხილებში სახელობით ფორმაშია, რადგან ქართული ბრუნვა
              სუფიქსის მიბმით არ კეთდება. */}
          {blocked && (
            <Notice tone="danger">
              <span className="font-semibold">მიწოდება შეზღუდულია: {city}</span>
              <br />
              {quote!.unavailable.join(", ")} არჩეულ ქალაქში ({city}) მიწოდებას
              არ უზრუნველყოფს. დაბრუნდით კალათაში და ამოიღეთ მისი ნივთები.
            </Notice>
          )}

          {/* თანხმობა გადახდის ღილაკის წინ დგას და არა გვერდის თავში:
              მყიდველი მას ზუსტად მაშინ ხედავს, როცა გადაწყვეტილებას იღებს.
              ბმულები ახალ ჩანართში იხსნება, თორემ შევსებული ფორმა დაიკარგება. */}
          <Checkbox
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
          >
            ვეთანხმები{" "}
            <a
              href="/terms"
              target="_blank"
              rel="noopener"
              className="font-medium text-secondary-700 hover:underline"
            >
              წესებსა და პირობებს
            </a>{" "}
            და{" "}
            <a
              href="/privacy"
              target="_blank"
              rel="noopener"
              className="font-medium text-secondary-700 hover:underline"
            >
              კონფიდენციალურობის პოლიტიკას
            </a>
            .
          </Checkbox>

          {error && <Notice>{error}</Notice>}

          {/* ღილაკი მონიშვნის გარეშეც აქტიურია: გამორთული ღილაკი მიზეზს არ
              ხსნის და კლავიატურით ფოკუსსაც ვერ იღებს. დაჭერისას მყიდველი
              ტექსტს კითხულობს და არა ჩამქრალ ღილაკს ხედავს. */}
          <Button type="submit" size="lg" disabled={submitting || blocked}>
            {submitting ? "მუშავდება" : "გადახდაზე გადასვლა"}
          </Button>
        </form>

        <div className="flex h-fit flex-col gap-4 md:sticky md:top-24">
        <Card as="section" className="flex flex-col gap-3 p-5">
          <h2 className="font-display text-base font-semibold text-gray-900">
            თქვენი შეკვეთა
          </h2>

          {/* ნივთები ფოტოებით და მაღაზიების მიხედვით დაჯგუფებული.

              ბრტყელი სია ორ კითხვას ტოვებდა უპასუხოდ: „ეს ნამდვილად ის
              ნივთია, რომელიც ავირჩიე" და „მიტანა რატომ არის ამდენი".
              ფოტო პირველს ხურავს, დაჯგუფება მეორეს, და ორივე იმ ეკრანზეა,
              სადაც ადამიანი ბარათის ნომრის შეყვანას აპირებს. */}
          <ul className="flex flex-col gap-3 border-b border-gray-200 pb-3">
            {groups.map((group) => (
              <li key={group.vendorId} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex min-w-0 items-center gap-1.5 text-gray-500">
                    <Store size={12} className="shrink-0 text-gray-400" />
                    <span className="truncate">{group.vendorName}</span>
                  </span>
                  <span className="tnum shrink-0 text-gray-500">
                    {group.fee === undefined
                      ? ""
                      : group.fee == null
                        ? "არ ზიდავს"
                        : group.fee === 0
                          ? "მიტანა უფასოდ"
                          : `მიტანა ${gel(group.fee)}`}
                  </span>
                </div>

                <ul className="flex flex-col gap-2">
                  {group.items.map((item) => (
                    <li key={item.productId} className="flex items-center gap-2.5">
                      {item.image ? (
                        <CldImage
                          src={item.image}
                          width={112}
                          height={112}
                          crop="fill"
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-md object-cover"
                        />
                      ) : (
                        <div className="h-12 w-12 shrink-0 rounded-md bg-gray-100" />
                      )}
                      <span className="min-w-0 flex-1 text-sm text-gray-800">
                        <span className="line-clamp-2">{item.name}</span>
                        <span className="tnum text-xs text-gray-500">
                          {item.quantity} × {gel(item.price)}
                        </span>
                      </span>
                      <span className="tnum shrink-0 text-sm font-medium text-gray-900">
                        {gel(item.price * item.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>

          <div className="tnum flex justify-between text-sm text-gray-600">
            <span>პროდუქტები</span>
            <span>{gel(subtotal)}</span>
          </div>
          <div className="tnum flex justify-between text-sm text-gray-600">
            <span>მიტანა, {city}</span>
            <span>
              {quote == null
                ? "..."
                : quote.total == null
                  ? "ვერ მოხერხდება"
                  : quote.total === 0
                    ? "უფასო"
                    : gel(quote.total)}
            </span>
          </div>
          <div className="tnum flex justify-between text-lg font-bold text-gray-900">
            <span>სულ</span>
            <span>
              {quote?.total != null ? gel(subtotal + quote.total) : "..."}
            </span>
          </div>
        </Card>

        {/* ბარათის ნიშნები სწორედ აქ და არა მხოლოდ ფუტერში: გადახდის
            ღილაკამდე ბოლო კითხვა „ვის ვაძლევ ბარათის ნომერს" არის. */}
        <PaymentMethods />
        </div>
      </div>
    </Container>
  );
}
