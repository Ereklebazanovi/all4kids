"use client";

import { useEffect, useState } from "react";
import { Check, Minus, Plus, ShoppingCart } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { useCart } from "@/lib/cartStore";
import type { Product } from "@/types";

export default function AddToCartButton({ product }: { product: Product }) {
  const add = useCart((state) => state.add);
  const items = useCart((state) => state.items);
  const [mounted, setMounted] = useState(false);
  const [added, setAdded] = useState(false);
  const [wanted, setWanted] = useState(1);

  // კალათა localStorage-იდან იტვირთება, ამიტომ hydration-მდე ლიმიტს არ ვითვლით
  useEffect(() => setMounted(true), []);

  const inCart = mounted
    ? (items.find((item) => item.productId === product.id)?.quantity ?? 0)
    : 0;
  /** კიდევ რამდენის დამატება შეიძლება: მარაგს კალათაში უკვე ჩადებული აკლდება */
  const remaining = Math.max(0, product.stock - inCart);
  const maxedOut = mounted && remaining === 0;

  /* რაოდენობა ყოველთვის ჭერზე იჭრება რენდერისას და არა ეფექტში.
     კალათაში დამატების შემდეგ ჭერი მცირდება, ხოლო ეფექტით შესწორება
     ზედმეტ რენდერს ნიშნავს და იმავე წამს არასწორ რიცხვს აჩვენებდა. */
  const quantity = Math.min(wanted, Math.max(1, remaining));

  if (product.stock === 0) {
    return (
      <Button disabled size="lg" full variant="outline">
        მარაგში არ არის
      </Button>
    );
  }

  function handleAdd() {
    if (maxedOut) return;
    add(
      {
        productId: product.id,
        vendorId: product.vendorId,
        name: product.name,
        price: product.salePrice ?? product.price,
        image: product.images[0] ?? "",
      },
      quantity
    );
    setWanted(1);
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  return (
    <div className="flex flex-col gap-2.5">
      {/* რაოდენობა ღილაკის გვერდით და არა კალათაში.
          ერთი ცალის დამატება იმას ნიშნავს, რომ ორის მსურველი ან ორჯერ
          აჭერს, ან კალათაში შედის და იქ ასწორებს. ჭერი მარაგია, ანუ
          ღილაკი ფიზიკურად ვერ გასცდება იმას, რაც მაღაზიას აქვს. */}
      <div className="flex items-stretch gap-2.5">
        <div className="flex shrink-0 items-center rounded-md border border-gray-300 bg-white">
          <button
            onClick={() => setWanted(Math.max(1, quantity - 1))}
            disabled={quantity <= 1}
            aria-label="რაოდენობის შემცირება"
            className="px-3 py-3 text-gray-600 transition-colors hover:text-primary-600 disabled:text-gray-300"
          >
            <Minus size={16} />
          </button>
          <span className="tnum w-8 text-center text-base font-semibold text-gray-900">
            {quantity}
          </span>
          <button
            onClick={() => setWanted(Math.min(remaining, quantity + 1))}
            disabled={quantity >= remaining}
            aria-label="რაოდენობის გაზრდა"
            className="px-3 py-3 text-gray-600 transition-colors hover:text-primary-600 disabled:text-gray-300"
          >
            <Plus size={16} />
          </button>
        </div>

        <Button size="lg" full onClick={handleAdd} disabled={maxedOut}>
          {maxedOut ? (
            "მთელი მარაგი კალათაშია"
          ) : added ? (
            <>
              <Check size={18} />
              დაემატა კალათაში
            </>
          ) : (
            <>
              <ShoppingCart size={18} />
              კალათაში დამატება
            </>
          )}
        </Button>
      </div>

      {mounted && inCart > 0 && (
        <ButtonLink href="/cart" size="lg" variant="outline" full>
          კალათაში გადასვლა ({inCart})
        </ButtonLink>
      )}

      {product.stock <= 5 && (
        <p className="text-center text-sm text-accent-700">
          დარჩა სულ {product.stock} ცალი
        </p>
      )}
    </div>
  );
}
