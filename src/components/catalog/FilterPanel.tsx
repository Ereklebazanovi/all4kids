import Link from "next/link";
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  catalogHref,
  toggleBrand,
  type CatalogParams,
} from "@/lib/catalog-url";

/* დაზუსტების ფილტრები.
 *
 * აქ მხოლოდ ის დარჩა, რაც შედეგს **ავიწროებს** და არჩევანს არ განსაზღვრავს:
 * ფასი, ფასდაკლება, მარაგი და ბრენდი. კატეგორია ნავიგაციაა და გვერდის თავშია
 * (`CategoryTabs`), ასაკი და სქესი კი მთავარი ღერძია და ბადის თავზე დგას
 * (`AudienceBar`).
 *
 * ადრე ექვსივე ერთ სვეტში იდგა, ერთი და იმავე ფორმით. შედეგად მშობელი,
 * რომელიც ასაკს ეძებდა, ბრენდის სიას პირველად ხვდებოდა, თუმცა პროდუქტების
 * ნახევარს ბრენდი საერთოდ არ აქვს.
 *
 * ფორმა როლს მიჰყვება: ფასი შესაყვანი ველია, მარაგი და ბრენდი მოსანიშნი.
 */

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-gray-200 py-5 first:border-t-0 first:pt-0">
      <h3 className="label-caps mb-3 text-gray-500">{title}</h3>
      {children}
    </section>
  );
}

/** მოსანიშნი რიგი: მრავლობითი არჩევანი ერთი შეხედვით უნდა ჩანდეს */
function CheckRow({
  href,
  label,
  active,
}: {
  href: string;
  label: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors",
        active
          ? "font-medium text-gray-900"
          : "text-gray-700 hover:bg-gray-50 hover:text-gray-900"
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border transition-colors",
          active
            ? "border-primary-600 bg-primary-600 text-white"
            : "border-gray-300 bg-white group-hover:border-gray-500"
        )}
      >
        {active && <Check size={11} strokeWidth={3} />}
      </span>
      <span className="truncate">{label}</span>
    </Link>
  );
}

/** ფორმაში სხვა ფილტრები არ უნდა დაიკარგოს */
function HiddenParams({
  current,
  omit,
}: {
  current: CatalogParams;
  omit: (keyof CatalogParams)[];
}) {
  return (
    <>
      {(Object.keys(current) as (keyof CatalogParams)[])
        .filter((key) => !omit.includes(key) && current[key])
        .map((key) => (
          <input key={key} type="hidden" name={key} value={current[key]} />
        ))}
    </>
  );
}

export interface FilterPanelProps {
  activeBrands: string[];
  inStock: boolean;
  onSale: boolean;
  /** ბრენდების სია ცალკე დოკუმენტიდან, პროდუქტების სკანირების გარეშე */
  brandOptions: string[];
  /** რა ფასებია ამ არჩევანში. `null`, თუ დიაპაზონი ვერ დადგინდა. */
  priceRange: { min: number; max: number } | null;
  current: CatalogParams;
}

export default function FilterPanel({
  activeBrands,
  inStock,
  onSale,
  brandOptions,
  priceRange,
  current,
}: FilterPanelProps) {
  const inputClass =
    "tnum w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-900 transition-colors placeholder:text-gray-400 hover:border-gray-400 focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-500/20";

  return (
    <div className="flex flex-col">
      {/* --- ფასი: შეყვანილი მნიშვნელობაა, ამიტომ ველი და არა ღილაკი.
             ფიქსირებული საფეხურები აქ არ მუშაობს: კატალოგის მედიანა 55 ლარია,
             ეტლებში კი 400-ს აჭარბებს, ანუ ნებისმიერი საერთო საფეხური ერთ
             განყოფილებაში ზედმეტად ფართო იქნებოდა, მეორეში ზედმეტად ვიწრო.

             ამის ნაცვლად ველები თავად ამბობენ, რა დიაპაზონია ხელმისაწვდომი.
             ცარიელი ველი „0" და „999" მინიშნებით მშობელს შემთხვევით რიცხვს
             აკრეფინებდა და ხშირად ცარიელ შედეგს აბრუნებდა. --- */}
      <Section title="ფასი, ₾">
        <form action="/products" method="get" className="flex flex-col gap-2">
          <HiddenParams current={current} omit={["min", "max", "page"]} />
          <div className="flex items-center gap-2">
            <input
              type="number"
              name="min"
              min={0}
              defaultValue={current.min ?? ""}
              placeholder={priceRange ? String(priceRange.min) : "0"}
              aria-label="მინიმალური ფასი"
              className={inputClass}
            />
            <span className="shrink-0 text-sm text-gray-400">–</span>
            <input
              type="number"
              name="max"
              min={0}
              defaultValue={current.max ?? ""}
              placeholder={priceRange ? String(priceRange.max) : "999"}
              aria-label="მაქსიმალური ფასი"
              className={inputClass}
            />
          </div>

          {priceRange && (
            <p className="tnum text-xs leading-relaxed text-gray-500">
              ამ არჩევანში {priceRange.min} ₾-დან {priceRange.max} ₾-მდე
            </p>
          )}

          <button
            type="submit"
            className="h-8 rounded-md border border-gray-300 bg-white text-sm font-medium text-gray-800 transition-colors hover:border-gray-500 hover:bg-gray-50"
          >
            ფასის გამოყენება
          </button>
        </form>
      </Section>

      <Section title="ფასდაკლება">
        <CheckRow
          href={catalogHref(current, { sale: onSale ? undefined : "1" })}
          label="მხოლოდ ფასდაკლებული"
          active={onSale}
        />
      </Section>

      {/* --- მარაგი --- */}
      <Section title="ხელმისაწვდომობა">
        <CheckRow
          href={catalogHref(current, { stock: inStock ? undefined : "1" })}
          label="მხოლოდ მარაგში არსებული"
          active={inStock}
        />
      </Section>

      {/* --- ბრენდი ---
             ჩაკეცილია განზრახ: სია გრძელია და პროდუქტების ნახევარზე მეტს
             ბრენდი საერთოდ არ აქვს, ანუ გახსნილი სია ბევრს ჰპირდება და ცოტას
             აძლევს. ვინც ბრენდს ეძებს, მას მიზანმიმართულად ხსნის.
             `details` განზრახაა და არა კლიენტის კომპონენტი: მდგომარეობა
             ბრაუზერს აქვს და JavaScript არ სჭირდება. --- */}
      {brandOptions.length > 0 && (
        <Section title="ბრენდი">
          <details open={activeBrands.length > 0} className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between rounded-md px-2 py-1.5 text-sm text-gray-700 transition-colors hover:bg-gray-50 hover:text-gray-900">
              <span>
                {activeBrands.length > 0
                  ? `არჩეულია ${activeBrands.length}`
                  : "ბრენდის არჩევა"}
              </span>
              <span className="tnum text-xs text-gray-400 group-open:hidden">
                {brandOptions.length}
              </span>
            </summary>

            <div className="mt-1 flex max-h-64 flex-col gap-0.5 overflow-y-auto">
              {brandOptions.map((brand) => (
                <CheckRow
                  key={brand}
                  href={catalogHref(current, {
                    brand: toggleBrand(activeBrands, brand),
                  })}
                  label={brand}
                  active={activeBrands.includes(brand)}
                />
              ))}
            </div>
          </details>
        </Section>
      )}
    </div>
  );
}
