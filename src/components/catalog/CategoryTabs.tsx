import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/cn";
import { catalogHref, type CatalogParams } from "@/lib/catalog-url";
import type { CategoryNode } from "@/lib/taxonomy";
import type { Category } from "@/types";

/* კატეგორიის ნავიგაცია გვერდის თავში.
 *
 * კატეგორია ფილტრი არ არის, ის ნავიგაციაა: პასუხობს კითხვას „სად ვარ",
 * და არა „რა გამომაკლდეს". ადრე ის ფილტრების სვეტში იდგა ასაკის, ფასისა და
 * ბრენდის გვერდით, ერთი და იმავე ფორმით, რაც ოთხივეს თანაბარ წონას აძლევდა.
 *
 * აქ ის ტაბების რიგია სათაურის ქვეშ, სადაც მომხმარებელი ნავიგაციას ეძებს.
 * ერთი დონე ერთდროულად: ან რვა განყოფილება, ან არჩეულის ქვე-კატეგორიები.
 * ორივე ერთად ორმოცდაათი ბმულია და არჩევანს კი არ აადვილებს, ამძიმებს.
 */

/* ვიწრო ეკრანზე ერთი გადასაფურცლი რიგი, დესკტოპზე გადატანა.

   რვა ჩიპი 390 პიქსელზე ხუთ რიგში ეწყობოდა და მარტო ისინი 230 პიქსელს
   იკავებდნენ. მთლიანობაში პირველი პროდუქტი 909 პიქსელზე იწყებოდა, ანუ
   ტელეფონის ეკრანზე (844) კატალოგი ერთ ნივთსაც არ აჩვენებდა, სანამ
   ადამიანი არ გადაასქროლებდა. ერთი რიგი ამას 180 პიქსელით ამცირებს.

   უარყოფითი მინდორი და მისივე ტოლი padding: რიგი ეკრანის კიდემდე გადის
   და ბოლო ჩიპი განზრახ ნახევრად ჩანს. სწორედ ეს მოჭრილი ჩიპი ეუბნება
   თითს, რომ იქით კიდევ არის, და სწორედ ამიტომ არ სჭირდება ისარი. */
// ზედა padding ჩიპის გარეთ დახატულ ჩარჩოს სქროლის რიგში ადგილს უტოვებს.
const CHIP_ROW =
  "no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 py-1 " +
  "sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:py-0";

function tabClass(active: boolean, empty: boolean): string {
  return cn(
    // `shrink-0` მხოლოდ ჰორიზონტალურ რიგს ეხება: მის გარეშე რვა ჩიპი
    // ერთმანეთს კუმშავს, სახელები კი იჭრება და ვერაფერი იკითხება
    "shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm transition-colors",
    active
      ? "bg-gray-900 font-medium text-white"
      : empty
        ? "bg-white text-gray-400 ring-1 ring-gray-200"
        : "bg-white text-gray-700 ring-1 ring-gray-200 hover:text-gray-900 hover:ring-gray-400"
  );
}

export default function CategoryTabs({
  tree,
  activeCategory,
  activeRoot,
  counts,
  current,
}: {
  tree: CategoryNode[];
  activeCategory?: Category;
  activeRoot?: Category;
  /** კატეგორიის id → პროდუქტების რაოდენობა. ძებნისას undefined. */
  counts?: Map<string, number>;
  current: CatalogParams;
}) {
  const children =
    tree.find((node) => node.category.id === activeRoot?.id)?.children ?? [];

  const countOf = (id: string) => counts?.get(id);

  // --- პირველი დონე: რვა განყოფილება ---
  if (!activeRoot) {
    return (
      <div className={CHIP_ROW}>
        {tree.map((node) => {
          const count = countOf(node.category.id);
          return (
            <Link
              key={node.category.id}
              href={catalogHref(current, { category: node.category.slug })}
              className={tabClass(false, count === 0)}
            >
              {node.category.name}
              {count != null && (
                <span className="tnum ml-1.5 text-xs text-gray-400">
                  {count}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    );
  }

  // --- მეორე დონე: არჩეული განყოფილება და მისი ქვე-კატეგორიები ---
  return (
    <div className={cn(CHIP_ROW, "items-center")}>
      {/* უკან დაბრუნება ცალკე ღილაკია და არა მხოლოდ პურის ნამცეცი:
          ქვე-კატეგორიების რიგში დგომისას თვალი აქ ეძებს გამოსავალს. */}
      <Link
        href={catalogHref(current, { category: undefined })}
        className="flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full py-1.5 pl-1.5 pr-3 text-sm text-gray-500 transition-colors hover:bg-white hover:text-gray-900"
      >
        <ChevronLeft size={15} />
        ყველა განყოფილება
      </Link>

      <span aria-hidden className="h-5 w-px shrink-0 bg-gray-200" />

      <Link
        href={catalogHref(current, { category: activeRoot.slug })}
        className={tabClass(activeCategory?.id === activeRoot.id, false)}
      >
        ყველა
        {countOf(activeRoot.id) != null && (
          <span
            className={cn(
              "tnum ml-1.5 text-xs",
              activeCategory?.id === activeRoot.id
                ? "text-gray-400"
                : "text-gray-400"
            )}
          >
            {countOf(activeRoot.id)}
          </span>
        )}
      </Link>

      {children.map((child) => {
        const count = countOf(child.id);
        const active = activeCategory?.id === child.id;
        return (
          <Link
            key={child.id}
            href={catalogHref(current, { category: child.slug })}
            className={tabClass(active, count === 0 && !active)}
          >
            {child.name}
            {count != null && (
              <span
                className={cn(
                  "tnum ml-1.5 text-xs",
                  active ? "text-gray-300" : "text-gray-400"
                )}
              >
                {count}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
