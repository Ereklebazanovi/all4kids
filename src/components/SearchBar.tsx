"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";

/** ნამდვილი ძებნა: form GET აგზავნის /products?q=... */
export default function SearchBar({
  defaultValue = "",
  className,
}: {
  defaultValue?: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeQuery = searchParams.get("q") ?? "";
  const [value, setValue] = useState(defaultValue || activeQuery);

  const updateResults = useCallback(
    (nextValue: string) => {
      const query = nextValue.trim();
      if (query === activeQuery) return;

      const params = new URLSearchParams(
        pathname === "/products" ? searchParams.toString() : ""
      );
      if (query) {
        params.set("q", query);
      } else {
        params.delete("q");
      }
      params.delete("page");

      const suffix = params.toString();
      router.replace(`/products${suffix ? `?${suffix}` : ""}`, {
        scroll: false,
      });
    },
    [activeQuery, pathname, router, searchParams]
  );

  useEffect(() => {
    const timeout = window.setTimeout(() => updateResults(value), 400);
    return () => window.clearTimeout(timeout);
  }, [updateResults, value]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateResults(value);
  }

  return (
    <form onSubmit={handleSubmit} role="search" className={cn("relative", className)}>
      <Search
        size={16}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
      />
      <input
        type="search"
        name="q"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        /* კატეგორიებს არ ჩამოვთვლით: ვენდორები რას ატვირთავენ, წინასწარ არ
           ვიცით და „სათამაშო, ტანსაცმელი" მოძველებული დაპირება იყო. ბრენდი
           კატეგორია არ არის და ძებნა მას მართლა ამოწმებს (matchesQuery). */
        placeholder="მოძებნეთ პროდუქტი ან ბრენდი"
        aria-label="პროდუქტების ძებნა"
        className="h-10 w-full rounded-full border border-gray-300 bg-white pl-9 pr-4 text-sm text-gray-900 transition-colors placeholder:text-gray-400 hover:border-gray-400 focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-500/20"
      />
    </form>
  );
}
