"use client";

import { useEffect, useMemo, useState } from "react";
import { Minus, Plus, Store, Trash2 } from "lucide-react";
import { CldImage } from "next-cloudinary";
import { countVendors, itemsSubtotal, useCart } from "@/lib/cartStore";
import { useHydrated } from "@/lib/useHydrated";
import { useAuth } from "@/context/AuthContext";
import CityPicker from "@/components/CityPicker";
import ReturnNote from "@/components/ReturnNote";
import {
  loadDeliveryTerms,
  quoteDelivery,
  type DeliveryLine,
  type DeliveryTermsSnapshot,
} from "@/services/delivery";
import {
  getProductsStock,
  type CartProductState,
} from "@/services/products";
import { Button, ButtonLink } from "@/components/ui/Button";
import {
  Card,
  Container,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { gel } from "@/lib/format";
import { cityIn } from "@/lib/regions";
import type { CartItem } from "@/types";

/**
 * მიტანის სტრიქონი მაღაზიის სათაურში.
 *
 * ქალაქის სახელი აქ განზრახ არ წერია: სტრიქონი მაღაზიის სახელის გვერდით
 * დგას და მოკლე უნდა იყოს. ქალაქს ქვემოთ, თავად გაფრთხილება ასახელებს,
 * `cityIn`-ით ბრუნვაში დაყენებულს.
 */
function deliveryLabel(line: DeliveryLine | null): string {
  if (!line) return "მიტანა ითვლება";
  if (line.fee === null) return "მიტანა არ აქვს";
  if (line.fee === 0) return "მიტანა უფასოდ";
  return `მიტანა ${gel(line.fee)}`;
}

/**
 * ვადა, იმავე სტრიქონის მეორე ნახევარი.
 *
 * ცალკე ფუნქცია და ცალკე `span`, რადგან ის ფასის ხაზიდან განსხვავებულ
 * კითხვას პასუხობს და უარზე საერთოდ არ იხატება: მაღაზიაზე, რომელსაც აქ
 * არაფერი მიაქვს, ვადის დაწერა დაპირება იქნებოდა, რომელსაც არავინ
 * ასრულებს. „სავარაუდოდ" აჩვენებს, რომ ვადა პლატფორმისაა და არა
 * მაღაზიის მიერ დაპირებული (ხელშეკრულების 8.5).
 */
function daysLabel(line: DeliveryLine | null): string | null {
  if (!line || line.fee === null) return null;
  return `${line.daysExact ? "" : "სავარაუდოდ "}${line.days} სამუშაო დღე`;
}

export default function CartPage() {
  const { items, setQuantity, remove, removeVendor, city, setCity } = useCart();
  const { firebaseUser } = useAuth();
  /* კალათა `localStorage`-შია, ანუ სერვერის HTML მას ვერ აღწერს და
     ჩატვირთვები hydration-ის შემდეგ იწყება. */
  const mounted = useHydrated();
  /* პირობებს თან ახლავს გასაღები, რომლისთვისაც ისინი წაიკითხა. ვენდორის
     დამატების შემდეგ ძველი პირობებით დათვლილი ფასი ერთი წამით ეკრანზე
     დარჩებოდა და მყიდველი მას მოასწრებდა წაკითხვას. */
  const [terms, setTerms] = useState<{
    key: string;
    data: DeliveryTermsSnapshot;
  } | null>(null);
  const [state, setState] = useState<Map<string, CartProductState>>(new Map());
  const [adjusted, setAdjusted] = useState(false);

  /* პირობები ბაზიდან მხოლოდ მაშინ იკითხება, როცა ვენდორების ნაკრები
     შეიცვალა. ფასი მათგან ადგილზე ითვლება, ანუ პლიუსზე დაჭერაც და ქალაქის
     შეცვლაც უფასოა. */
  const vendorKey = [...new Set(items.map((item) => item.vendorId))]
    .sort()
    .join(",");

  useEffect(() => {
    if (!mounted) return;
    loadDeliveryTerms(useCart.getState().items.map((item) => item.vendorId))
      .then((data) => setTerms({ key: vendorKey, data }))
      .catch(() => {});
  }, [mounted, vendorKey]);

  // მარაგს ბაზიდან ვამოწმებთ, რადგან კალათაში დამატების შემდეგ შეიძლება შეცვლილიყო
  useEffect(() => {
    if (!mounted) return;
    const ids = useCart.getState().items.map((item) => item.productId);
    if (ids.length === 0) return;

    getProductsStock(ids).then((fresh) => {
      setState(fresh);
      let changed = false;
      for (const item of useCart.getState().items) {
        const available = fresh.get(item.productId)?.stock ?? 0;
        if (item.quantity > available) {
          useCart.getState().setQuantity(item.productId, available);
          changed = true;
        }
      }
      if (changed) setAdjusted(true);
    });
    // ერთხელ, კალათის გახსნისას
  }, [mounted]);

  const quote = useMemo(
    () =>
      terms && terms.key === vendorKey
        ? quoteDelivery(items, city, terms.data)
        : null,
    [items, city, terms, vendorKey]
  );

  /* კალათა მაღაზიებადაა დაჯგუფებული და არა ერთ სიად. მიზეზი ის ჩიხია,
     რომელიც ცოცხალ ტესტზე გამოჩნდა: „მზეჭაბუკი გორში არ ზიდავს" ბრტყელ
     სიაში სახელია ჰაერში, რადგან მყიდველი ვერ ხვდება, სამი ნივთიდან
     რომელი არის მისი. მიტანაც ვენდორზე ითვლება, ანუ ჯგუფი ისედაც
     კალკულაციის ერთეულია. */
  const groups = useMemo(() => {
    const order: string[] = [];
    const byVendor = new Map<string, CartItem[]>();
    for (const item of items) {
      const existing = byVendor.get(item.vendorId);
      if (existing) {
        existing.push(item);
      } else {
        byVendor.set(item.vendorId, [item]);
        order.push(item.vendorId);
      }
    }
    return order.map((vendorId) => ({
      vendorId,
      items: byVendor.get(vendorId) ?? [],
      line: quote?.lines.find((line) => line.vendorId === vendorId) ?? null,
    }));
  }, [items, quote]);

  if (!mounted) {
    return (
      <Container size="narrow" className="py-10">
        <Skeleton className="h-64" />
      </Container>
    );
  }

  if (items.length === 0) {
    /* სათაური ცარიელ კალათაზეც რჩება. მის გარეშე გვერდს ერთადერთი
       სათაურიც კი არ ჰქონდა: ბრაუზერით გავლისას აღმოჩნდა, რომ ცარიელი
       კალათა `h1`-ის გარეშე იხატებოდა, ანუ ეკრანის წამკითხველისთვის და
       ძებნისთვის ეს გვერდი უსახელო იყო. */
    return (
      <Container size="narrow" className="py-10">
        <div className="flex flex-col gap-8">
          <h1 className="font-display text-3xl font-bold text-gray-900">კალათა</h1>
          <EmptyState
            title="კალათა ცარიელია"
            description="დაათვალიერეთ პროდუქტები და დაამატეთ ის, რაც მოგეწონებათ."
            action={<ButtonLink href="/products">პროდუქტების ნახვა</ButtonLink>}
          />
        </div>
      </Container>
    );
  }

  const subtotal = itemsSubtotal(items);
  const vendorCount = countVendors(items);
  const blocked = groups.filter((group) => group.line?.fee === null);
  /* საკუთარ ნივთს ვენდორი ვერ იყიდის. სერვერი ამას ისედაც აჩერებს, მაგრამ
     გადახდის წამს გაჩერება უხერხულია: აქ ის ერთი შეხედვით ჩანს. */
  const ownGroups = groups.filter((group) => group.vendorId === firebaseUser?.uid);

  return (
    <Container size="narrow" className="py-10">
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-3xl font-bold text-gray-900">კალათა</h1>

        {adjusted && (
          <Notice tone="pending">
            ზოგიერთი პროდუქტის რაოდენობა შემცირდა, რადგან მარაგი შეიცვალა.
          </Notice>
        )}

        {ownGroups.length > 0 && (
          <Notice tone="danger">
            კალათაში თქვენივე მაღაზიის ნივთია. საკუთარი ნივთის ყიდვა არ
            შეიძლება, ამოიღეთ ის და შეკვეთა გაგრძელდება.
          </Notice>
        )}

        <ul className="flex flex-col gap-4">
          {groups.map((group) => {
            const unavailable = group.line?.fee === null;

            return (
              <Card as="li" key={group.vendorId} className="flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-gray-200 px-4 py-3">
                  <p className="flex min-w-0 items-center gap-1.5 font-medium text-gray-900">
                    <Store size={15} className="shrink-0 text-gray-400" />
                    <span className="truncate">
                      {group.line?.vendorName ?? "მაღაზია"}
                    </span>
                  </p>
                  <span
                    className={`tnum text-sm ${
                      unavailable ? "font-semibold text-sale-700" : "text-gray-500"
                    }`}
                  >
                    {deliveryLabel(group.line)}
                    {daysLabel(group.line) && (
                      <>
                        <span className="text-gray-300"> · </span>
                        {daysLabel(group.line)}
                      </>
                    )}
                  </span>
                </div>

                <ul className="flex flex-col divide-y divide-gray-100">
                  {group.items.map((item) => {
                    const fresh = state.get(item.productId);
                    const available = fresh?.stock ?? item.quantity;
                    const atMax = item.quantity >= available;
                    // მოხსნილი და ამოწურული ერთი და იგივე არაა
                    const withdrawn = fresh != null && !fresh.onSale;

                    return (
                      /* ტელეფონზე რიგი ორ სტრიქონად იშლება: ზემოთ ფოტო,
                         სახელი და წაშლა, ქვემოთ რაოდენობა და ჯამი.

                         ერთ სტრიქონში სახელის სვეტს 390 პიქსელიან ეკრანზე
                         დაახლოებით 94 პიქსელი რჩებოდა, ანუ დაახლოებით ცხრა
                         ქართული ასო: „სუპერგმირი კოსტიუმ..." ორ სტრიქონშიც
                         იჭრებოდა. ახლა სახელს ორჯერ მეტი აქვს.

                         `order` მხოლოდ ვიწრო ეკრანისთვისაა: `sm`-დან ზემოთ
                         რიგი ისევ ერთია და თანმიმდევრობაც ძველი. ჯამი
                         ტელეფონზეც ჩნდება, რადგან მეორე სტრიქონზე ადგილი
                         ისედაც არის, ხოლო ბოლო ეკრანზე ფასის დამალვა
                         ზუსტად ის იყო, რაზეც ტესტი ჩიოდა. */
                      <li
                        key={item.productId}
                        className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap sm:gap-4"
                      >
                        {item.image ? (
                          <CldImage
                            src={item.image}
                            width={144}
                            height={144}
                            crop="fill"
                            alt=""
                            className="h-18 w-18 shrink-0 rounded-md object-cover"
                          />
                        ) : (
                          <div className="h-18 w-18 shrink-0 rounded-md bg-gray-100" />
                        )}

                        <div className="min-w-0 flex-1">
                          {/* ორი სტრიქონი და არა ერთი. `truncate` ქართულ
                              სახელს ტელეფონზე დაახლოებით ოც ასოზე ჭრიდა
                              („კონსტრუქტორი მანქან..."), ანუ ბოლო ეკრანი,
                              სადაც მყიდველი ამოწმებს, სწორი ნივთი იყიდა
                              თუ არა, სწორედ იმ სიტყვებს მალავდა, რომლითაც
                              ორი მსგავსი ნივთი ერთმანეთისგან განსხვავდება.
                              checkout-ის ჯამი ისედაც `line-clamp-2`-ია,
                              ანუ ორი ეკრანი ერთსა და იმავე სახელს ორნაირად
                              აჩვენებდა. */}
                          <p className="line-clamp-2 font-medium text-gray-900">
                            {item.name}
                          </p>
                          <p className="tnum text-sm text-gray-500">
                            {gel(item.price)}
                          </p>
                          {withdrawn ? (
                            <p className="text-xs text-primary-600">
                              ეს ნივთი აღარ იყიდება. წაშალეთ კალათიდან.
                            </p>
                          ) : available === 0 ? (
                            <p className="text-xs text-primary-600">
                              ეს ნივთი ამოიწურა
                            </p>
                          ) : (
                            atMax && (
                              <p className="text-xs text-accent-700">
                                მარაგშია {available} ცალი
                              </p>
                            )
                          )}
                        </div>

                        <div className="order-4 flex w-full items-center justify-between gap-3 sm:order-3 sm:w-auto sm:justify-start">
                          <div className="flex items-center rounded-md border border-gray-300">
                            <button
                              onClick={() =>
                                setQuantity(item.productId, item.quantity - 1)
                              }
                              className="p-2 text-gray-600 transition-colors hover:text-primary-600"
                              aria-label="რაოდენობის შემცირება"
                            >
                              <Minus size={14} />
                            </button>
                            <span className="tnum w-8 text-center text-sm font-medium">
                              {item.quantity}
                            </span>
                            <button
                              onClick={() =>
                                setQuantity(item.productId, item.quantity + 1)
                              }
                              disabled={atMax}
                              className="p-2 text-gray-600 transition-colors hover:text-primary-600 disabled:text-gray-300"
                              aria-label="რაოდენობის გაზრდა"
                            >
                              <Plus size={14} />
                            </button>
                          </div>

                          <p className="tnum w-24 text-right font-semibold text-gray-900">
                            {gel(item.price * item.quantity)}
                          </p>
                        </div>

                        <button
                          onClick={() => remove(item.productId)}
                          className="order-3 shrink-0 rounded-md p-2 text-gray-400 transition-colors hover:bg-primary-50 hover:text-primary-600 sm:order-4"
                          aria-label={`${item.name} კალათიდან წაშლა`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {/* გამოსავალი იქვეა, სადაც ჩიხია. ადრე ჩივილი ერთ საერთო
                    სტრიქონად იდგა კალათის ბოლოში და მყიდველს რჩებოდა
                    კითხვა „რომელი ნივთი მოვხსნა".

                    ფერი `sale`-ია და არა `accent`: ეს გაფრთხილება არ არის
                    „მიაქციე ყურადღება", ის შეკვეთას აჩერებს. ყვითელი ბლოკი
                    გვერდზე სხვა ყვითელ ბლოკებს ჰგავდა და გვერდის ავლა
                    ადვილი იყო. */}
                {unavailable && (
                  <div className="flex flex-col items-start gap-2.5 border-t border-sale-200 bg-sale-50 p-4">
                    <p className="font-semibold text-sale-800">
                      {cityIn(city)} მიტანა არ აქვს
                    </p>
                    {/* ამოღება პირველია და ქალაქის შეცვლა მეორე: მყიდველი იქ
                        ცხოვრობს, სადაც ცხოვრობს, ანუ „აირჩიეთ სხვა ქალაქი"
                        მას გამოსავალს არ სთავაზობს. მეორე ვარიანტი მაინც
                        რჩება, რადგან საჩუქრის სხვა ქალაქში გაგზავნა
                        ჩვეულებრივი ამბავია. */}
                    <p className="text-sm leading-relaxed text-sale-800">
                      ამოიღეთ მისი ნივთები კალათიდან ან შეცვალეთ მიტანის
                      ქალაქი.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => removeVendor(group.vendorId)}
                    >
                      <Trash2 size={14} />
                      ამ მაღაზიის ნივთების მოხსნა
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </ul>

        <Card className="flex flex-col gap-4 p-5">
          {/* ქალაქი კალათაშივეა და არა მხოლოდ checkout-ზე: მიტანის ფასი მასზეა
              დამოკიდებული და მისი გარეშე ჯამი არასრული იყო. */}
          <CityPicker
            value={city}
            onChange={setCity}
            label="მიტანის ქალაქი"
            hint="ტარიფი ქალაქზეა დამოკიდებული"
          />

          <div className="flex flex-col gap-2.5 border-t border-gray-200 pt-4">
            <div className="tnum flex justify-between text-sm text-gray-600">
              <span>პროდუქტები</span>
              <span>{gel(subtotal)}</span>
            </div>
            <div className="tnum flex justify-between text-sm text-gray-600">
              <span>მიტანა</span>
              <span>
                {quote == null
                  ? "..."
                  : quote.total == null
                    ? "ვერ ითვლება"
                    : quote.total === 0
                      ? "უფასო"
                      : gel(quote.total)}
              </span>
            </div>
            {vendorCount > 1 && (
              <p className="text-xs leading-relaxed text-gray-500">
                მიტანა თითო მაღაზიაზე ცალკე ითვლება, რადგან ამანათებიც ცალკე
                მოდის. თითოეულის ტარიფი მის სახელთან წერია.
              </p>
            )}
            <div className="tnum mt-2 flex justify-between border-t border-gray-200 pt-3 text-lg font-bold text-gray-900">
              <span>სულ</span>
              <span>
                {quote == null
                  ? "..."
                  : quote.total == null
                    ? "ვერ ითვლება"
                    : gel(subtotal + quote.total)}
              </span>
            </div>
          </div>

          {/* დაბრუნების პირობა ჯამის ქვეშ, ღილაკის წინ. აქამდე მასზე
              ერთადერთი ბმული checkout-ის თანხმობის მონიშვნაში იდგა, ანუ
              კითხვა „რა მოხდება, თუ არ მოერგება" ყიდვის მთელ გზაზე
              უპასუხოდ რჩებოდა. ფასი აქ არ გადაეცემა: კალათაში სხვადასხვა
              ფასის ნივთია და ერთი რიცხვი არ არსებობს, ამიტომ ტექსტი
              ზღვარს ასახელებს. */}
          <ReturnNote />
        </Card>

        {/* ღილაკი ითიშება და არა უბრალოდ ჩივის: გადასვლა checkout-ზე
            მხოლოდ ერთი ეკრანით შორს გადადებდა იმავე ჩიხს, ოღონდ იქ
            კალათის რედაქტირება უკვე აღარ შეიძლება. */}
        {ownGroups.length > 0 ? (
          <div className="flex flex-col gap-2">
            <Button size="lg" full disabled>
              შეკვეთის გაფორმება
            </Button>
            <p className="text-center text-sm leading-relaxed text-gray-600">
              ჯერ ამოიღეთ თქვენივე მაღაზიის ნივთები.
            </p>
          </div>
        ) : blocked.length > 0 ? (
          <div className="flex flex-col gap-2">
            <Button size="lg" full disabled>
              შეკვეთის გაფორმება
            </Button>
            <p className="text-center text-sm leading-relaxed text-gray-600">
              {blocked.length === 1
                ? `„${blocked[0].line?.vendorName}" ${cityIn(city)} მიტანას არ ახორციელებს.`
                : `${blocked.length} მაღაზია ${cityIn(city)} მიტანას არ ახორციელებს.`}{" "}
              ამოიღეთ ეს ნივთები, რომ შეკვეთა გააგრძელოთ.
            </p>
          </div>
        ) : (
          <ButtonLink href="/checkout" size="lg" full>
            შეკვეთის გაფორმება
          </ButtonLink>
        )}
      </div>
    </Container>
  );
}
