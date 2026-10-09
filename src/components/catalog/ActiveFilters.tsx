import Link from "next/link";
import { X } from "lucide-react";
import {
  catalogHref,
  toggleBrand,
  type CatalogParams,
} from "@/lib/catalog-url";

/* ჩართული ფილტრები ერთ ადგილას.
 *
 * აქ მხოლოდ ის ჩანს, რაც ეკრანზე სხვაგან **არ** ჩანს: ძებნის ტექსტი, ფასი,
 * ბრენდი, ფასდაკლება და მარაგი. ასაკი და სქესი ბადის თავზეა და თავადვე ითიშება,
 * კატეგორია კი ტაბებშია: მათი აქ გამეორება ერთსა და იმავე არჩევანს ორ
 * ადგილას აჩენდა და ორივეს ასუსტებდა.
 *
 * ეს ერთადერთი ადგილია, სადაც მრგვალი ფერადი ჩიპი გვხვდება: აქ ის მართლა
 * მოქმედებაა და არა დეკორაცია. თითოეული იხსნება ჯვრით.
 */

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
  activeBrands,
  inStock,
  onSale,
  totalCount,
}: {
  current: CatalogParams;
  activeBrands: string[];
  inStock: boolean;
  onSale: boolean;
  /** ყველა ჩართული ფილტრი, ასაკისა და კატეგორიის ჩათვლით.
      „მოხსნა" მათზეც უნდა მოქმედებდეს, თუნდაც ჩიპად აქ არ ჩანდნენ. */
  totalCount: number;
}) {
  const hasPrice = Boolean(current.min || current.max);
  const shown =
    (current.q ? 1 : 0) + activeBrands.length + (hasPrice ? 1 : 0) +
    (inStock ? 1 : 0) + (onSale ? 1 : 0);

  if (shown === 0 && totalCount === 0) return null;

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
        <Chip href={catalogHref(current, { stock: undefined })}>მარაგშია</Chip>
      )}

      {onSale && (
        <Chip href={catalogHref(current, { sale: undefined })}>ფასდაკლებული</Chip>
      )}

      {totalCount > 1 && (
        <Link
          href={catalogHref({ sort: current.sort }, {})}
          className="ml-1 text-sm text-gray-500 underline-offset-2 transition-colors hover:text-gray-800 hover:underline"
        >
          ყველა ფილტრის მოხსნა
        </Link>
      )}
    </div>
  );
}
