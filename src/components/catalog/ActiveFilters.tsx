import Link from "next/link";
import { X } from "lucide-react";
import {
  catalogHref,
  toggleAge,
  toggleBrand,
  type CatalogParams,
} from "@/lib/catalog-url";
import { ageGroupLabel, genderLabel } from "@/lib/taxonomy";
import type { AgeGroup, Category, Gender } from "@/types";

/* ჩართული ფილტრები ერთ ადგილას.
   ეს ერთადერთი ადგილია, სადაც მრგვალი ფერადი ჩიპი გვხვდება: აქ ის მართლა
   მოქმედებაა და არა დეკორაცია. თითოეული იხსნება ჯვრით. */

function Chip({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex shrink-0 items-center gap-1.5 rounded-full border border-primary-200 bg-primary-50 py-1 pl-3 pr-2 text-sm text-primary-800 transition-colors hover:border-primary-300 hover:bg-primary-100"
    >
      {children}
      <X size={13} className="text-primary-500" />
    </Link>
  );
}

export default function ActiveFilters({
  current,
  activeCategory,
  activeAges,
  activeGender,
  activeBrands,
  inStock,
}: {
  current: CatalogParams;
  activeCategory?: Category;
  activeAges: AgeGroup[];
  activeGender?: Gender;
  activeBrands: string[];
  inStock: boolean;
}) {
  const hasPrice = Boolean(current.min || current.max);
  const count =
    (activeCategory ? 1 : 0) +
    activeAges.length +
    (activeGender ? 1 : 0) +
    activeBrands.length +
    (hasPrice ? 1 : 0) +
    (inStock ? 1 : 0) +
    (current.q ? 1 : 0);

  if (count === 0) return null;

  const priceLabel = current.min
    ? current.max
      ? `${current.min} – ${current.max} ₾`
      : `${current.min} ₾-დან`
    : `${current.max} ₾-მდე`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {current.q && (
        <Chip href={catalogHref(current, { q: undefined })}>
          ძებნა: {current.q}
        </Chip>
      )}

      {activeCategory && (
        <Chip href={catalogHref(current, { category: undefined })}>
          {activeCategory.name}
        </Chip>
      )}

      {activeAges.map((group) => (
        <Chip
          key={group}
          href={catalogHref(current, { age: toggleAge(activeAges, group) })}
        >
          {ageGroupLabel(group)}
        </Chip>
      ))}

      {activeGender && (
        <Chip href={catalogHref(current, { gender: undefined })}>
          {genderLabel(activeGender)}
        </Chip>
      )}

      {activeBrands.map((brand) => (
        <Chip
          key={brand}
          href={catalogHref(current, { brand: toggleBrand(activeBrands, brand) })}
        >
          {brand}
        </Chip>
      ))}

      {hasPrice && (
        <Chip href={catalogHref(current, { min: undefined, max: undefined })}>
          {priceLabel}
        </Chip>
      )}

      {inStock && (
        <Chip href={catalogHref(current, { stock: undefined })}>
          მარაგშია
        </Chip>
      )}

      {count > 1 && (
        <Link
          href={catalogHref({ sort: current.sort }, {})}
          className="ml-1 text-sm text-gray-500 underline-offset-2 transition-colors hover:text-gray-800 hover:underline"
        >
          ყველაფრის მოხსნა
        </Link>
      )}
    </div>
  );
}
