"use client";

import { useEffect, useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { CldImage } from "next-cloudinary";
import { countVendors, itemsSubtotal, useCart } from "@/lib/cartStore";
import { getDeliveryTotal } from "@/services/delivery";
import {
  getProductsStock,
  type CartProductState,
} from "@/services/products";
import { ButtonLink } from "@/components/ui/Button";
import {
  Card,
  Container,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { gel } from "@/lib/format";

export default function CartPage() {
  const { items, setQuantity, remove } = useCart();
  const [mounted, setMounted] = useState(false);
  const [delivery, setDelivery] = useState<number | null>(null);
  const [state, setState] = useState<Map<string, CartProductState>>(new Map());
  const [adjusted, setAdjusted] = useState(false);

  /* მიტანა ვენდორების მიხედვით ითვლება და არა რაოდენობაზე გამრავლებით:
     ტარიფი თითოეულს შეიძლება თავისი ჰქონდეს. ეს გასაღები იმისთვისაა, რომ
     რაოდენობის ყოველი ცვლილება ბაზას აღარ მიაკითხოს: მიტანა მხოლოდ მაშინ
     იცვლება, როცა კალათაში ვენდორების ნაკრები შეიცვალა. */
  const vendorKey = [...new Set(items.map((item) => item.vendorId))]
    .sort()
    .join(",");

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    getDeliveryTotal(useCart.getState().items)
      .then(setDelivery)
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

  if (!mounted) {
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
          description="დაათვალიერეთ პროდუქტები და დაამატეთ ის, რაც მოგეწონებათ."
          action={<ButtonLink href="/products">პროდუქტების ნახვა</ButtonLink>}
        />
      </Container>
    );
  }

  const subtotal = itemsSubtotal(items);
  const vendorCount = countVendors(items);

  return (
    <Container size="narrow" className="py-10">
      <div className="flex flex-col gap-6">
        <h1 className="font-display text-3xl font-bold text-gray-900">კალათა</h1>

        {adjusted && (
          <Notice tone="pending">
            ზოგიერთი პროდუქტის რაოდენობა შემცირდა, რადგან მარაგი შეიცვალა.
          </Notice>
        )}

        <ul className="flex flex-col gap-3">
          {items.map((item) => {
            const fresh = state.get(item.productId);
            const available = fresh?.stock ?? item.quantity;
            const atMax = item.quantity >= available;
            // მოხსნილი და ამოწურული ერთი და იგივე არაა
            const withdrawn = fresh != null && !fresh.onSale;

            return (
              <Card
                as="li"
                key={item.productId}
                className="flex items-center gap-4 p-3"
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
                  <p className="truncate font-medium text-gray-900">{item.name}</p>
                  <p className="tnum text-sm text-gray-500">{gel(item.price)}</p>
                  {withdrawn ? (
                    <p className="text-xs text-primary-600">
                      ეს ნივთი აღარ იყიდება, წაშალეთ კალათიდან
                    </p>
                  ) : available === 0 ? (
                    <p className="text-xs text-primary-600">პროდუქტი ამოიწურა</p>
                  ) : (
                    atMax && (
                      <p className="text-xs text-accent-700">
                        მარაგშია {available} ცალი
                      </p>
                    )
                  )}
                </div>

                <div className="flex items-center rounded-md border border-gray-300">
                  <button
                    onClick={() => setQuantity(item.productId, item.quantity - 1)}
                    className="p-2 text-gray-600 transition-colors hover:text-primary-600"
                    aria-label="რაოდენობის შემცირება"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="tnum w-8 text-center text-sm font-medium">
                    {item.quantity}
                  </span>
                  <button
                    onClick={() => setQuantity(item.productId, item.quantity + 1)}
                    disabled={atMax}
                    className="p-2 text-gray-600 transition-colors hover:text-primary-600 disabled:text-gray-300"
                    aria-label="რაოდენობის გაზრდა"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                <p className="tnum hidden w-24 text-right font-semibold text-gray-900 sm:block">
                  {gel(item.price * item.quantity)}
                </p>

                <button
                  onClick={() => remove(item.productId)}
                  className="rounded-md p-2 text-gray-400 transition-colors hover:bg-primary-50 hover:text-primary-600"
                  aria-label={`${item.name} კალათიდან წაშლა`}
                >
                  <Trash2 size={16} />
                </button>
              </Card>
            );
          })}
        </ul>

        <Card className="flex flex-col gap-2.5 p-5">
          <div className="tnum flex justify-between text-sm text-gray-600">
            <span>პროდუქტები</span>
            <span>{gel(subtotal)}</span>
          </div>
          <div className="tnum flex justify-between text-sm text-gray-600">
            <span>
              მიტანა
              {vendorCount > 1 ? ` (${vendorCount} გამყიდველი)` : ""}
            </span>
            <span>{delivery != null ? gel(delivery) : "..."}</span>
          </div>
          {vendorCount > 1 && (
            <p className="text-xs leading-relaxed text-gray-500">
              კალათაში {vendorCount} სხვადასხვა გამყიდველის პროდუქტია. მიტანის
              ტარიფი თითოეულს ცალკე ერიცხება, რადგან ამანათებიც ცალკე მოდის.
            </p>
          )}
          <div className="tnum mt-2 flex justify-between border-t border-gray-200 pt-3 text-lg font-bold text-gray-900">
            <span>სულ</span>
            <span>{delivery != null ? gel(subtotal + delivery) : "..."}</span>
          </div>
        </Card>

        <ButtonLink href="/checkout" size="lg" full>
          შეკვეთის გაფორმება
        </ButtonLink>
      </div>
    </Container>
  );
}
