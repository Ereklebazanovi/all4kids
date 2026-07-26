"use client";

import { useEffect, useState } from "react";
import { Check, ShoppingCart } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { useCart } from "@/lib/cartStore";
import type { Product } from "@/types";

export default function AddToCartButton({ product }: { product: Product }) {
  const add = useCart((state) => state.add);
  const items = useCart((state) => state.items);
  const [mounted, setMounted] = useState(false);
  const [added, setAdded] = useState(false);

  // კალათა localStorage-იდან იტვირთება, ამიტომ hydration-მდე ლიმიტს არ ვითვლით
  useEffect(() => setMounted(true), []);

  const inCart = mounted
    ? (items.find((item) => item.productId === product.id)?.quantity ?? 0)
    : 0;
  const maxedOut = mounted && product.stock - inCart <= 0;

  if (product.stock === 0) {
    return (
      <Button disabled size="lg" full variant="outline">
        მარაგში არ არის
      </Button>
    );
  }

  function handleAdd() {
    if (maxedOut) return;
    add({
      productId: product.id,
      vendorId: product.vendorId,
      name: product.name,
      price: product.salePrice ?? product.price,
      image: product.images[0] ?? "",
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  return (
    <div className="flex flex-col gap-2.5">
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
