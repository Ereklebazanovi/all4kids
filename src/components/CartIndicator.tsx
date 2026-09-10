"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { useCart } from "@/lib/cartStore";

/** კალათის ღილაკი რაოდენობის ბეჯით.
 *
 *  ბეჯი მხოლოდ hydration-ის შემდეგ ჩნდება, რომ სერვერისა და კლიენტის
 *  რენდერი არ განსხვავდებოდეს: კალათა ბრაუზერის მეხსიერებაშია და სერვერი
 *  მას ვერ ხედავს.
 *
 *  ღილაკს საკუთარი კონტური აქვს და არა მხოლოდ ხატულა. ჰედერში ის სხვა
 *  ბმულებს შორის უჩარჩოოდ იდგა, ანუ ნავიგაციის ტექსტისგან არაფრით
 *  განსხვავდებოდა, თუმცა ერთადერთია, რომელსაც ყიდვისას მართლა ეძებენ.
 *
 *  ბეჯი `primary`-ია და არა `sale`. წითელი ამ პროექტში სამუშაოა და არა
 *  ხაზგასმა: ის ფასდაკლებას და წაშლას ეკუთვნის. კალათაში სამი ნივთი
 *  არც ერთია და არც მეორე.
 *
 *  `ring-2 ring-white` დეკორაცია არ არის: ბეჯი ღილაკის კიდეზე ზის და
 *  კონტურის გარეშე ორი მრგვალი ფორმა ერთმანეთს ეხება, რაც ციფრს ლაქად
 *  აქცევს. */
export default function CartIndicator() {
  const items = useCart((state) => state.items);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const count = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <Link
      href="/cart"
      className="relative rounded-full border border-gray-200 bg-white p-2.5 text-gray-700 transition-colors hover:border-primary-300 hover:bg-primary-50 hover:text-primary-700"
      aria-label={count > 0 ? `კალათა, ${count} ნივთი` : "კალათა"}
    >
      <ShoppingBag size={20} />
      {mounted && count > 0 && (
        <span className="tnum absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-600 px-1.5 text-[0.6875rem] font-bold text-white ring-2 ring-white">
          {count}
        </span>
      )}
    </Link>
  );
}
