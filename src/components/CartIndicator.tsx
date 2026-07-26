"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cartStore";

/** კალათის ღილაკი რაოდენობის ბეჯით.
 *  ბეჯი მხოლოდ hydration-ის შემდეგ ჩნდება, რომ სერვერისა და კლიენტის
 *  რენდერი არ განსხვავდებოდეს. */
export default function CartIndicator() {
  const items = useCart((state) => state.items);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const count = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <Link
      href="/cart"
      className="relative rounded-md p-2 text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-900"
      aria-label={count > 0 ? `კალათა, ${count} ნივთი` : "კალათა"}
    >
      <ShoppingBag size={19} />
      {mounted && count > 0 && (
        <span className="tnum absolute -top-0.5 right-0 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary-600 px-1 text-[0.6875rem] font-semibold text-white">
          {count}
        </span>
      )}
    </Link>
  );
}
