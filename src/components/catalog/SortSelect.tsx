"use client";

import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { catalogHref, type CatalogParams } from "@/lib/catalog-url";

/** დალაგება ფილტრი არ არის, ამიტომ ის ღილაკების რიგი კი არა, ჩამონათვალია */
const options = [
  { value: "new", label: "ჯერ ახალი" },
  { value: "price-asc", label: "ჯერ იაფი" },
  { value: "price-desc", label: "ჯერ ძვირი" },
];

export default function SortSelect({ current }: { current: CatalogParams }) {
  const router = useRouter();

  return (
    <div className="relative">
      <select
        value={current.sort ?? "new"}
        onChange={(event) =>
          router.push(catalogHref(current, { sort: event.target.value }))
        }
        aria-label="დალაგება"
        className="h-9 appearance-none rounded-md border border-gray-300 bg-white pl-3 pr-8 text-sm text-gray-800 transition-colors hover:border-gray-500 focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-500/20"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={15}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400"
      />
    </div>
  );
}
