import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { catalogHref, type CatalogParams } from "@/lib/catalog-url";

/**
 * გვერდების ნავიგაცია.
 * ბმულებია და არა ღილაკები, ამიტომ ძებნის სისტემა ყველა გვერდს ხედავს
 * და მომხმარებელს კონკრეტული გვერდის გაზიარება შეუძლია.
 */

/** ჩვენებადი ნომრები: ყოველთვის პირველი, ბოლო და მიმდინარეს მეზობლები */
function pageList(current: number, total: number): (number | "gap")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const pages = new Set([1, total, current, current - 1, current + 1]);
  const visible = [...pages]
    .filter((page) => page >= 1 && page <= total)
    .sort((a, b) => a - b);

  const out: (number | "gap")[] = [];
  visible.forEach((page, index) => {
    if (index > 0 && page - visible[index - 1] > 1) out.push("gap");
    out.push(page);
  });
  return out;
}

const cell =
  "tnum flex h-9 min-w-9 items-center justify-center rounded-md px-2 text-sm transition-colors";

export default function Pagination({
  current,
  total,
  params,
  hrefFor,
}: {
  current: number;
  total: number;
  /** პროდუქტების კატალოგისთვის. სერვისები `hrefFor`-ს გადმოსცემენ */
  params?: CatalogParams;
  /**
   * ბმულის აწყობა გვერდის ნომრიდან.
   *
   * სერვისების სიას სხვა პარამეტრები აქვს (ქალაქი, ბრენდის გარეშე), ანუ
   * `CatalogParams`-ში ვერ ჩაჯდება. მარკირება კი ერთი და იგივეა, და მისი
   * მეორედ დაწერა ნიშნავდა, რომ ერთი გასწორება ორ ადგილას უნდა გაკეთდეს.
   */
  hrefFor?: (page: number) => string;
}) {
  if (total <= 1) return null;

  const href = (page: number) =>
    hrefFor
      ? hrefFor(page)
      : catalogHref(params ?? {}, {
          page: page === 1 ? undefined : String(page),
        });

  return (
    <nav
      aria-label="გვერდები"
      className="flex items-center justify-center gap-1 pt-2"
    >
      {current > 1 ? (
        <Link
          href={href(current - 1)}
          aria-label="წინა გვერდი"
          className={cn(cell, "border border-gray-300 bg-white hover:border-gray-500")}
        >
          <ChevronLeft size={16} />
        </Link>
      ) : (
        <span className={cn(cell, "border border-gray-200 text-gray-300")}>
          <ChevronLeft size={16} />
        </span>
      )}

      {pageList(current, total).map((page, index) =>
        page === "gap" ? (
          <span key={`gap-${index}`} className={cn(cell, "text-gray-400")}>
            …
          </span>
        ) : (
          <Link
            key={page}
            href={href(page)}
            aria-current={page === current ? "page" : undefined}
            className={cn(
              cell,
              page === current
                ? "bg-gray-900 font-semibold text-white"
                : "border border-gray-300 bg-white text-gray-700 hover:border-gray-500"
            )}
          >
            {page}
          </Link>
        )
      )}

      {current < total ? (
        <Link
          href={href(current + 1)}
          aria-label="შემდეგი გვერდი"
          className={cn(cell, "border border-gray-300 bg-white hover:border-gray-500")}
        >
          <ChevronRight size={16} />
        </Link>
      ) : (
        <span className={cn(cell, "border border-gray-200 text-gray-300")}>
          <ChevronRight size={16} />
        </span>
      )}
    </nav>
  );
}
