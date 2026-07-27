import Link from "next/link";
import Image from "next/image";
import type { ReactNode } from "react";
import { Check, ChevronLeft } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  catalogHref,
  toggleAge,
  toggleBrand,
  type CatalogParams,
} from "@/lib/catalog-url";
import { AGE_GROUPS, GENDER_FILTERS, type CategoryNode } from "@/lib/taxonomy";
import { GENDER_FACES } from "@/lib/gender-faces";
import type { CatalogFacets } from "@/lib/server/catalog";
import type { AgeGroup, Category, Gender } from "@/types";

/* ფილტრების სვეტი.
   მთავარი პრინციპი: თითოეულ ღერძს თავისი ფორმა აქვს, რომ ერთი შეხედვით
   გაირჩეს რა არის ნავიგაცია, რა არჩევანი და რა შეყვანილი მნიშვნელობა.
   კატეგორია = სია, ატრიბუტი = მოსანიშნი, ფასი = ველი. */

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-gray-200 py-5 first:border-t-0 first:pt-0">
      <h3 className="label-caps mb-3 text-gray-500">{title}</h3>
      {children}
    </section>
  );
}

/**
 * რიცხვი ვარიანტის გვერდით. ნულოვანი ვარიანტი მკრთალდება, მაგრამ არ ქრება.
 * ძებნისას რიცხვი საერთოდ არ ჩანს: ტექსტს Firestore ვერ ითვლის და
 * მიახლოებითი რიცხვის ჩვენება ტყუილი იქნებოდა.
 */
function Count({ value, muted }: { value?: number; muted?: boolean }) {
  if (value == null) return <span className="ml-auto" />;
  return (
    <span
      className={cn(
        "tnum ml-auto pl-2 text-xs",
        muted ? "text-gray-300" : "text-gray-400"
      )}
    >
      {value}
    </span>
  );
}

/** მოსანიშნი რიგი: მრავლობითი არჩევანი ერთი შეხედვით უნდა ჩანდეს */
function CheckRow({
  href,
  label,
  count,
  active,
}: {
  href: string;
  label: string;
  count?: number;
  active: boolean;
}) {
  const empty = count === 0 && !active;

  const body = (
    <>
      <span
        aria-hidden
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border transition-colors",
          active
            ? "border-primary-600 bg-primary-600 text-white"
            : empty
              ? "border-gray-200"
              : "border-gray-300 bg-white group-hover:border-gray-500"
        )}
      >
        {active && <Check size={11} strokeWidth={3} />}
      </span>
      <span className="truncate">{label}</span>
      <Count value={count} muted={empty} />
    </>
  );

  const shape =
    "group flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors";

  if (empty) {
    return (
      <span className={cn(shape, "cursor-default text-gray-400")} aria-disabled>
        {body}
      </span>
    );
  }

  return (
    <Link
      href={href}
      className={cn(
        shape,
        active
          ? "font-medium text-gray-900"
          : "text-gray-700 hover:bg-gray-50 hover:text-gray-900"
      )}
    >
      {body}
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
  tree: CategoryNode[];
  activeCategory?: Category;
  activeRoot?: Category;
  activeAges: AgeGroup[];
  activeGender?: Gender;
  activeBrands: string[];
  inStock: boolean;
  facets: CatalogFacets;
  /** ბრენდების სია ცალკე დოკუმენტიდან, პროდუქტების სკანირების გარეშე */
  brandOptions: string[];
  current: CatalogParams;
}

export default function FilterPanel({
  tree,
  activeCategory,
  activeRoot,
  activeAges,
  activeGender,
  activeBrands,
  inStock,
  facets,
  brandOptions,
  current,
}: FilterPanelProps) {
  const children =
    tree.find((node) => node.category.id === activeRoot?.id)?.children ?? [];

  /** ძებნისას რიცხვები არ ითვლება, ამიტომ undefined მიდის და ისინი არ ჩანს */
  const n = (value: number | undefined) =>
    facets.available ? (value ?? 0) : undefined;

  return (
    <div className="flex flex-col">
      {/* --- კატეგორია: ნავიგაციაა, ამიტომ ტექსტის სიაა და არა ღილაკი --- */}
      <Section title="კატეგორია">
        {activeRoot ? (
          <div className="flex flex-col gap-0.5">
            <Link
              href={catalogHref(current, { category: undefined })}
              className="mb-1 flex items-center gap-1 text-sm text-secondary-700 transition-colors hover:text-secondary-800"
            >
              <ChevronLeft size={14} />
              ყველა კატეგორია
            </Link>

            <Link
              href={catalogHref(current, { category: activeRoot.slug })}
              className={cn(
                "flex items-center rounded-md px-2 py-1.5 text-sm transition-colors",
                activeCategory?.id === activeRoot.id
                  ? "bg-primary-50 font-semibold text-primary-800"
                  : "font-medium text-gray-900 hover:bg-gray-50"
              )}
            >
              {activeRoot.name}
              <Count value={n(facets.categories.get(activeRoot.id))} />
            </Link>

            {children.map((child) => {
              const count = n(facets.categories.get(child.id));
              const active = activeCategory?.id === child.id;
              return (
                <Link
                  key={child.id}
                  href={catalogHref(current, { category: child.slug })}
                  className={cn(
                    "ml-2 flex items-center border-l border-gray-200 py-1.5 pl-3 pr-2 text-sm transition-colors",
                    active
                      ? "border-primary-500 font-medium text-primary-800"
                      : count === 0
                        ? "text-gray-400"
                        : "text-gray-700 hover:border-gray-400 hover:text-gray-900"
                  )}
                >
                  <span className="truncate">{child.name}</span>
                  <Count value={count} muted={count === 0} />
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            {tree.map((node) => {
              const count = n(facets.categories.get(node.category.id));
              return (
                <Link
                  key={node.category.id}
                  href={catalogHref(current, { category: node.category.slug })}
                  className={cn(
                    "flex items-center rounded-md px-2 py-1.5 text-sm transition-colors",
                    count === 0
                      ? "text-gray-400"
                      : "text-gray-700 hover:bg-gray-50 hover:text-gray-900"
                  )}
                >
                  <span className="truncate">{node.category.name}</span>
                  <Count value={count} muted={count === 0} />
                </Link>
              );
            })}
          </div>
        )}
      </Section>

      {/* --- ასაკი: მთავარი ღერძი საბავშვო კატალოგში --- */}
      <Section title="ასაკი">
        <div className="flex flex-col gap-0.5">
          {AGE_GROUPS.map((group) => (
            <CheckRow
              key={group.value}
              href={catalogHref(current, {
                age: toggleAge(activeAges, group.value),
              })}
              label={group.label}
              count={n(facets.ages.get(group.value))}
              active={activeAges.includes(group.value)}
            />
          ))}
        </div>
      </Section>

      {/* --- ვისთვის: ერთი არჩევანი, ამიტომ სეგმენტირებული გადამრთველი.
             უნისექსი ცალკე ღილაკად არ არის, ის ორივე არჩევანში ისედაც ჩანს. --- */}
      <Section title="ვისთვის">
        {/* სახეები იგივეა, რაც ვიტრინაზე. ერთი და იგივე არჩევანი ორ ადგილას
            ერთნაირად უნდა გამოიყურებოდეს, თორემ მომხმარებელი ორ სხვადასხვა
            რაღაცად აღიქვამს. არჩეულზე სახე თეთრ წრეში გადადის, რომ ლურჯ
            ფონზე გამოირჩეოდეს. */}
        <div className="flex rounded-md border border-gray-300 bg-white p-0.5">
          {GENDER_FILTERS.map((option) => {
            const active = activeGender === option.value;
            return (
              <Link
                key={option.value}
                href={catalogHref(current, {
                  gender: active ? undefined : option.value,
                })}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-sm px-2 py-1.5 text-center text-sm transition-colors",
                  active
                    ? "bg-secondary-600 font-medium text-white"
                    : "text-gray-700 hover:bg-gray-50"
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full transition-colors",
                    active ? "bg-white" : "bg-gray-100"
                  )}
                >
                  <Image
                    src={GENDER_FACES[option.value]}
                    alt=""
                    aria-hidden
                    width={48}
                    height={48}
                    className="h-5 w-5 object-contain"
                  />
                </span>
                {option.label}
              </Link>
            );
          })}
        </div>
      </Section>

      {/* --- ფასი: შეყვანილი მნიშვნელობაა, ამიტომ ველი და არა ღილაკი --- */}
      <Section title="ფასი, ₾">
        <form action="/products" method="get" className="flex flex-col gap-2">
          <HiddenParams current={current} omit={["min", "max"]} />
          <div className="flex items-center gap-2">
            <input
              type="number"
              name="min"
              min={0}
              defaultValue={current.min ?? ""}
              placeholder="0"
              aria-label="მინიმალური ფასი"
              className="tnum w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-900 transition-colors placeholder:text-gray-400 hover:border-gray-400 focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-500/20"
            />
            <span className="shrink-0 text-sm text-gray-400">–</span>
            <input
              type="number"
              name="max"
              min={0}
              defaultValue={current.max ?? ""}
              placeholder="999"
              aria-label="მაქსიმალური ფასი"
              className="tnum w-full rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-900 transition-colors placeholder:text-gray-400 hover:border-gray-400 focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-500/20"
            />
          </div>
          <button
            type="submit"
            className="h-8 rounded-md border border-gray-300 bg-white text-sm font-medium text-gray-800 transition-colors hover:border-gray-500 hover:bg-gray-50"
          >
            ფასის გამოყენება
          </button>
        </form>
      </Section>

      {/* --- მარაგი --- */}
      <Section title="ხელმისაწვდომობა">
        <Link
          href={catalogHref(current, { stock: inStock ? undefined : "1" })}
          className="group flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-gray-700 transition-colors hover:bg-gray-50"
        >
          <span
            aria-hidden
            className={cn(
              "flex h-4 w-4 shrink-0 items-center justify-center rounded-xs border transition-colors",
              inStock
                ? "border-primary-600 bg-primary-600 text-white"
                : "border-gray-300 bg-white group-hover:border-gray-500"
            )}
          >
            {inStock && <Check size={11} strokeWidth={3} />}
          </span>
          მხოლოდ მარაგში არსებული
        </Link>
      </Section>

      {/* --- ბრენდი: ჩნდება მხოლოდ მაშინ, როცა ვენდორებმა შეავსეს --- */}
      {brandOptions.length > 0 && (
        <Section title="ბრენდი">
          {/* რიცხვები აქ განზრახ არ ჩანს: ბრენდზე დათვლა ცალკე აგრეგაციებს
              მოითხოვდა და სარგებელი ხარჯს არ ამართლებს. */}
          <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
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
        </Section>
      )}
    </div>
  );
}
