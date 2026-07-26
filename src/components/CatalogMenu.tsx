"use client";

import { useEffect, useState, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, LayoutGrid } from "lucide-react";
import { getCategories } from "@/services/products";
import { buildCategoryTree, AGE_GROUPS } from "@/lib/taxonomy";
import { cn } from "@/lib/cn";
import type { Category } from "@/types";

/** კატეგორიები იშვიათად იცვლება, ამიტომ ერთხელ ვიღებთ და მოდულში ვინახავთ */
let cached: Category[] | null = null;

/**
 * კატალოგის პანელი ჰედერში.
 * ჰორიზონტალური სქროლის ნაცვლად ერთი ღილაკი, რომელიც მთელ სტრუქტურას
 * ერთდროულად აჩვენებს: მთავარი განყოფილებები თავისი ქვე-კატეგორიებით,
 * გვერდით კი ასაკი, რომელიც საბავშვო კატალოგში ყველაზე ძლიერი ღერძია.
 */
export default function CatalogMenu() {
  const [categories, setCategories] = useState<Category[]>(cached ?? []);
  const pathname = usePathname();

  /* ვინახავთ არა „ღიაა თუ არა", არამედ „რომელ გვერდზე გაიხსნა".
     სხვა გვერდზე გადასვლისას პანელი თავისით იკეტება, ეფექტის გარეშე. */
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  const close = () => setOpenAt(null);

  useEffect(() => {
    if (cached) return;
    getCategories("product").then((list) => {
      cached = list;
      setCategories(list);
    });
  }, []);

  /* ერთსა და იმავე გვერდზე მხოლოდ query იცვლება და pathname არ ამოძრავდება,
     ამიტომ ბმულზე დაჭერას თავად ვიჭერთ. useSearchParams-ს განზრახ ვერიდებით:
     ჰედერი ყველა გვერდზეა და მას Suspense-ის საზღვარი დასჭირდებოდა. */
  function closeOnLink(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("a")) close();
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenAt(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const tree = buildCategoryTree(categories);

  return (
    <>
      <button
        onClick={() => setOpenAt(open ? null : pathname)}
        aria-expanded={open}
        className={cn(
          "flex h-10 shrink-0 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors",
          open
            ? "bg-gray-900 text-white"
            : "text-gray-800 hover:bg-gray-100"
        )}
      >
        <LayoutGrid size={16} />
        <span className="hidden sm:inline">კატალოგი</span>
        <ChevronDown
          size={14}
          className={cn("transition-transform", open && "rotate-180")}
        />
      </button>

      {open && (
        <>
          {/* ფონი: გარეთ დაჭერა ხურავს */}
          <button
            aria-label="კატალოგის დახურვა"
            onClick={close}
            className="fixed inset-0 top-25 z-30 cursor-default bg-gray-900/20"
          />

          <div
            onClick={closeOnLink}
            className="absolute inset-x-0 top-full z-40 max-h-[75vh] overflow-y-auto border-b border-gray-200 bg-white shadow-lg"
          >
            <div className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-6">
              {tree.length === 0 ? (
                <div className="grid gap-6 sm:grid-cols-3 lg:grid-cols-4">
                  {[0, 1, 2, 3].map((key) => (
                    <div key={key} className="flex flex-col gap-2">
                      <span className="h-4 w-24 animate-pulse rounded bg-gray-200/70" />
                      <span className="h-3 w-20 animate-pulse rounded bg-gray-100" />
                      <span className="h-3 w-16 animate-pulse rounded bg-gray-100" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid gap-8 lg:grid-cols-[1fr_12rem]">
                  <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
                    {tree.map((node) => (
                      <div key={node.category.id} className="flex flex-col">
                        <Link
                          href={`/products?category=${node.category.slug}`}
                          className="font-display text-sm font-semibold text-gray-900 transition-colors hover:text-primary-700"
                        >
                          {node.category.name}
                        </Link>

                        {node.children.length > 0 && (
                          <ul className="mt-2 flex flex-col gap-1">
                            {node.children.map((child) => (
                              <li key={child.id}>
                                <Link
                                  href={`/products?category=${child.slug}`}
                                  className="text-sm text-gray-600 transition-colors hover:text-primary-700"
                                >
                                  {child.name}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* ასაკი: ცალკე სვეტად, რადგან მშობელი ასაკით ეძებს */}
                  <div className="border-t border-gray-200 pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                    <p className="label-caps text-gray-500">ასაკის მიხედვით</p>
                    <ul className="mt-3 flex flex-wrap gap-2 lg:flex-col lg:gap-1.5">
                      {AGE_GROUPS.map((group) => (
                        <li key={group.value}>
                          <Link
                            href={`/products?age=${group.value}`}
                            className="inline-flex rounded-md border border-gray-200 px-2.5 py-1 text-sm text-gray-700 transition-colors hover:border-primary-300 hover:bg-primary-50 hover:text-primary-800 lg:border-0 lg:px-0 lg:py-0 lg:hover:bg-transparent"
                          >
                            {group.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
