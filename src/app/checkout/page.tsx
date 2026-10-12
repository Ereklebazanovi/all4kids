"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Store } from "lucide-react";
import { CldImage } from "next-cloudinary";
import { itemsSubtotal, useCart } from "@/lib/cartStore";
import { useHydrated } from "@/lib/useHydrated";
import PaymentMethods from "@/components/PaymentMethods";
import { getDeliveryQuote, type DeliveryQuote } from "@/services/delivery";
import { startGuestSession } from "@/services/auth";
import { useAuth } from "@/context/AuthContext";
import CityPicker from "@/components/CityPicker";
import ReturnNote from "@/components/ReturnNote";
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
import { cityIn } from "@/lib/regions";

export default function CheckoutPage() {
  const router = useRouter();
  const { firebaseUser, profile, loading } = useAuth();
  const { items, city, setCity } = useCart();

  /* კალათა `localStorage`-შია: სერვერის HTML მას ვერ აღწერს, ამიტომ მიტანის
     დათვლა hydration-ის შემდეგ იწყება. */
  const mounted = useHydrated();
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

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
     („+995 555 12 34 56"), ველი კი მხოლოდ ციფრებს იცნობს.

     შევსება რენდერისას ხდება და არა ეფექტში. ეფექტი აქ ერთი რიგით გვიან
     მუშაობდა: ფორმა ჯერ ცარიელი იხატებოდა და მხოლოდ შემდეგ ივსებოდა, ანუ
     ადამიანი ცარიელ ველებს ხედავდა და ხანდახან წერას იწყებდა კიდეც, რასაც
     შევსება მაშინვე გადააწერდა. `filledFor` იმას ინახავს, რომელი ანგარიშით
     შეივსო ფორმა, ანუ შევსება ერთხელ ხდება და შეყვანილ ტექსტს აღარ ეხება,
     ხოლო ანგარიშის შეცვლა ველებს ახალი პატრონისას ავსებს.

     ანგარიშიდან გასვლისას ან სხვა ანგარიშზე გადასვლისას ველები ჯერ
     სუფთავდება: ადრე ახალი პროფილი მხოლოდ თავის შევსებულ ველებს
     გადააწერდა, და წინა ადამიანის ნომერი და მისამართი ეკრანზე რჩებოდა
     (j6-account A1). ფორმა ანგარიშზე `key`-ით ვერ მიება: სტუმრის სესია
     სწორედ გაგზავნისას იქმნება, და ახალი uid შეკვეთას შუაში გადატვირთავდა.
     ამიტომ ითვლება მხოლოდ ნამდვილი ანგარიში, ანონიმური სესია კი არა. */
  const owner = firebaseUser && !firebaseUser.isAnonymous ? firebaseUser.uid : null;
  const [ownerShown, setOwnerShown] = useState<string | null>(null);
  const [filledFor, setFilledFor] = useState<string | null>(null);
  if (owner !== ownerShown) {
    setOwnerShown(owner);
    // სტუმარი, რომელიც შევიდა, იგივე ადამიანია: მისი აკრეფილი რჩება
    if (ownerShown !== null) {
      setName("");
      setPhone("");
      setEmail("");
      setAddress("");
      setNote("");
      setAgreed(false);
      setFilledFor(null);
    }
  }
  if (profile && profile.uid === owner && profile.uid !== filledFor) {
    setFilledFor(profile.uid);
    if (profile.displayName) setName(profile.displayName);
    if (profile.phone) setPhone(phoneDigits(profile.phone));
    if (profile.email) setEmail(profile.email);
  }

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
    // ელფოსტა არჩევითია, მაგრამ ჩაწერილი სწორი უნდა იყოს
    if (email.trim() && !isValidEmail(email)) {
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
      /* ბანკის რეჟიმში სერვერი ბანკის გვერდის მისამართს აბრუნებს. ეს სრული
         გადასვლაა და არა `router.push`: სხვა საიტზე მივდივართ. სატესტო
         რეჟიმში მისამართი არ მოდის და მყიდველი იმიტაციის გვერდზე გადადის.
         `submitting` განზრახ რჩება `true`: გვერდი იცვლება და ღილაკზე
         მეორე დაჭერა მეორე შეკვეთას გახსნიდა. */
      if (typeof data.redirectUrl === "string") {
        window.location.assign(data.redirectUrl);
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
      const group = byVendor.get(vendorId) ?? [];
      return {
        vendorId,
        vendorName: line?.vendorName ?? "მაღაზია",
        /* ვისთან იდება ნასყიდობა. ძველ ვენდორს ეს ველი არ აქვს, ამიტომ
           ბრენდი რჩება: ცარიელი სტრიქონი აქ არაფერს გვეუბნება. */
        legalName: line?.legalName || (line?.vendorName ?? "მაღაზია"),
        fee: line === undefined ? undefined : line.fee,
        days: line?.days,
        daysExact: line?.daysExact ?? false,
        units: group.reduce((sum, item) => sum + item.quantity, 0),
        items: group,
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
            hint="მაღაზია ამ ნომერზე დაგიკავშირდებათ"
            error={phone.length > 0 && !isValidPhone(phone) ? PHONE_ERROR : undefined}
          >
            <PhoneInput value={phone} onChange={setPhone} required />
          </Field>

          {/* არჩევითია: ბევრ მშობელს ფოსტა ან არ აქვს, ან წლობით არ გაუხსნია.
              ქვითარი და შეკვეთის ბმული SMS-ით ისედაც მიდის, ტელეფონი კი
              სავალდებულოა, რადგან კურიერს სჭირდება. */}
          <Field
            label="ელფოსტა"
            hint="არასავალდებულო. შეკვეთის ბმულს SMS-ით მიიღებთ, ქვითარი კი აქაც მოვა."
            error={email.length > 0 && !isValidEmail(email) ? EMAIL_ERROR : undefined}
          >
            <Input
              type="email"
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
            hint="სადარბაზოს კოდი, დარეკვის თხოვნა და ა.შ"
          >
            <Input
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>

          {/* `danger` და არა `pending`: ეს გაფრთხილება შეკვეთას აჩერებს.
              ქალაქი `cityIn`-ით იბრუნება, თორემ „გორიში" გამოვიდოდა. */}
          {blocked && (
            <Notice tone="danger">
              <span className="font-semibold">
                {cityIn(city)} მიტანა არ არის
              </span>
              <br />
              {quote!.unavailable.join(", ")} აქ მიტანას არ ახორციელებს.
              დაბრუნდით კალათაში და ამოიღეთ მისი ნივთები.
            </Notice>
          )}

          {/* --- ვისგან ყიდულობთ ---

              ჩაშლა მარცხენა სვეტშია და არა მარჯვენა ბარათში, სადაც
              ნივთები წერია. მიზეზი განლაგებაა: ბადე ერთსვეტიანი ხდება
              `md`-ზე ქვემოთ და ფორმა DOM-ში პირველია, ანუ ტელეფონზე
              მარჯვენა ბარათი ღილაკის **ქვემოთ** აღმოჩნდება. იქ დადებული
              ჩაშლა მყიდველს დადასტურების შემდეგ დახვდებოდა.

              ფული აქ განზრახ არ წერია: მარჯვენა ბარათი თანხაზე პასუხობს,
              ეს ბლოკი კი კითხვებზე „ვისგან" და „როდის". ერთი და იგივე
              ციფრი ორ ადგილას ეჭვს აჩენს და არა ნდობას.

              სახელი `legalName`-იდან მოდის: მყიდველი ბრენდს იცნობს,
              ხელშეკრულებას კი შპს-სთან დებს, და სწორედ ეს არის ის, რასაც
              ქვემოთ ადასტურებს. */}
          <Card as="section" className="flex flex-col gap-3 p-4">
            <h2 className="font-display text-base font-semibold text-gray-900">
              ვისგან ყიდულობთ
            </h2>

            <ul className="flex flex-col gap-3">
              {groups.map((group, index) => (
                <li
                  key={group.vendorId}
                  className="flex flex-col gap-0.5 border-l-2 border-gray-200 pl-3"
                >
                  {/* ნუმერაცია მხოლოდ მაშინ, როცა ამანათი ერთზე მეტია:
                      „ამანათი 1 / 1" კითხვას აჩენს და არ პასუხობს. */}
                  {groups.length > 1 && (
                    <span className="label-caps text-gray-500">
                      ამანათი {index + 1} / {groups.length}
                    </span>
                  )}
                  {/* ბრენდი თავში, იურიდიული სახელი ქვეშ.

                      ადრე მხოლოდ `legalName` ეწერა და მიზეზიც სწორი იყო:
                      ხელშეკრულება იურიდიულ პირთან იდება და მყიდველი სწორედ
                      ამას ადასტურებს ჩექბოქსით. შედეგი კი არასწორი იყო:
                      იმავე ეკრანზე მარჯვენა ბარათი ბრენდს წერდა, ანუ ერთი
                      ამანათი ორი სხვადასხვა სახელით ჩანდა და მყიდველი ვერ
                      მიხვდებოდა, რომ ეს ერთი მაღაზიაა.

                      ორივე ერთად ორივე პრობლემას ხურავს. დუბლირება მაშინ
                      არ ხდება, როცა სახელები ემთხვევა: ძველ ვენდორს
                      `legalName` არ აქვს და მაშინ ბრენდი ისედაც ერთადერთია. */}
                  <p className="text-sm font-medium text-gray-900">
                    {group.vendorName}
                  </p>
                  {group.legalName !== group.vendorName && (
                    <p className="text-xs text-gray-500">{group.legalName}</p>
                  )}
                  {/* სამი მდგომარეობა, სამი სხვადასხვა წინადადება: ჯერ არ
                      ვიცით, ამ ქალაქში არ ზიდავს, ან ვადა. უარზე ვადის
                      დაწერა დაპირება იქნებოდა, რომელსაც არავინ ასრულებს. */}
                  <p className="tnum text-xs text-gray-600">
                    {group.fee === undefined ? (
                      "მიტანა ითვლება"
                    ) : group.fee === null ? (
                      <span className="font-medium text-sale-700">
                        {cityIn(city)} არ მიაქვს
                      </span>
                    ) : (
                      <>
                        {group.daysExact ? "" : "სავარაუდოდ "}
                        {group.days} სამუშაო დღე
                      </>
                    )}
                    <span className="text-gray-300"> · </span>
                    {group.units} ნივთი
                  </p>
                </li>
              ))}
            </ul>

            {groups.length > 1 && (
              <p className="text-sm leading-relaxed text-gray-600">
                შეკვეთა {groups.length} ამანათად მოგივათ, თითოეული თავისი
                ვადით და თავისი კურიერით.
              </p>
            )}
          </Card>

          {/* თანხმობა გადახდის ღილაკის წინ დგას და არა გვერდის თავში:
              მყიდველი მას ზუსტად მაშინ ხედავს, როცა გადაწყვეტილებას იღებს.
              ბმულები ახალ ჩანართში იხსნება, თორემ შევსებული ფორმა დაიკარგება.

              მონიშვნა ერთია და არა თითო მაღაზიაზე ერთი. სამვენდორიან
              კალათაში სამი მონიშვნა ბოლო ეკრანზეა, სადაც ყოველი ზედმეტი
              დაჭერა შეკვეთას კარგავს, თანხმობას კი წონას მონიშვნების
              რაოდენობა არ მატებს: მას წონას ის აძლევს, რომ ფაქტი ზუსტად
              მის თავზე წერია. `Order.acceptedTerms` ერთი ჩანაწერია ერთ
              შეკვეთაზე და მონაცემიც იმავეს ამბობს. */}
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
            .{" "}
            {groups.length > 1
              ? "ვადასტურებ, რომ ზემოთ ჩამოთვლილი მაღაზიებისგან ვყიდულობ და ამანათებს ცალ-ცალკე მივიღებ."
              : "ვადასტურებ, რომ ზემოთ მითითებული მაღაზიისგან ვყიდულობ."}
          </Checkbox>

          {/* დაბრუნება თანხმობის მონიშვნის ქვეშ და არა მასში: მონიშვნა
              უკვე სამ ბმულს ითვლის და მეოთხე მას ტექსტის კედლად აქცევდა.
              ეს კი ცალკე ფაქტია, რომლის წაკითხვაც შეიძლება ისე, რომ
              არაფერს დაეთანხმო. */}
          <ReturnNote />

          {error && <Notice>{error}</Notice>}

          {/* ღილაკი მონიშვნის გარეშეც აქტიურია: გამორთული ღილაკი მიზეზს არ
              ხსნის და კლავიატურით ფოკუსსაც ვერ იღებს. დაჭერისას მყიდველი
              ტექსტს კითხულობს და არა ჩამქრალ ღილაკს ხედავს. */}
          <Button type="submit" size="lg" disabled={submitting || blocked}>
            {submitting ? "მუშავდება" : "გადახდაზე გადასვლა"}
          </Button>

          {/* ბარათის ნიშნები ფორმაში გადმოვიდა, ღილაკის ქვეშ. ადრე ისინი
              მარჯვენა სვეტში იდგნენ, რაც დესკტოპზე მუშაობდა და ტელეფონზე
              პირიქით: იქ ბადე ერთსვეტიანია, ანუ ისინი ღილაკიდან მთელი
              ფორმით შორს ხვდებოდნენ. კომენტარი, რომლითაც ისინი აქ
              მოხვდნენ, სწორედ ამას ამბობს: „ვის ვაძლევ ბარათის ნომერს"
              ბოლო კითხვაა გადახდამდე, ანუ მან ღილაკის გვერდით უნდა
              იდგეს და არა ერთი ეკრანით ქვემოთ. */}
          <PaymentMethods align="start" />
        </form>

        {/* ტელეფონზე ჯამი ფორმის **ზემოთ** ადის და დესკტოპზე მარჯვენა
            სვეტში რჩება.

            მიზეზი განლაგებაა. `md`-ზე ქვემოთ ბადე ერთსვეტიანი ხდება და
            DOM-ის რიგი ეკრანის რიგი ხდება, ანუ ფორმის შემდეგ მდგარი
            ბარათი გადახდის ღილაკის **ქვემოთ** ხვდებოდა. შედეგად
            ტელეფონზე მყიდველი checkout-ს მხოლოდ ცარიელ ველებად ხედავდა:
            რა იყიდა, რამდენი ამანათია, რა ჯდება მიტანა და სულ რამდენია,
            ყველაფერი ღილაკს მიღმა რჩებოდა. იმავე ეკრანის კომენტარი
            („ვისგან ყიდულობთ" ბლოკი) ამ ხაფანგს უკვე ამჩნევდა, მაგრამ
            მაშინ მხოლოდ ერთი ბლოკი გადმოვიდა, თანხიანი ბარათი კი დარჩა.

            `order-first` და არა DOM-ში ადგილის შეცვლა: მარჯვენა სვეტმა
            ბადეში მეორე უნდა დარჩეს, თორემ დესკტოპზე ფართო სვეტში
            მოხვდება. */}
        <div className="order-first flex h-fit flex-col gap-4 md:order-0 md:sticky md:top-24">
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
                        ? "მიტანა არ აქვს"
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
        </div>
      </div>
    </Container>
  );
}
