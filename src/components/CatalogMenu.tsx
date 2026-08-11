"use client";

import { useEffect, useState, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
} from "lucide-react";
import { getCategories } from "@/services/categories";
import { buildCategoryTree, type CategoryNode } from "@/lib/taxonomy";
import AgePicker from "@/components/AgePicker";
import GenderPicker from "@/components/GenderPicker";
import { cn } from "@/lib/cn";
import type { Category } from "@/types";

/** კატეგორიები იშვიათად იცვლება, ამიტომ ერთხელ ვიღებთ და მოდულში ვინახავთ */
let cached: Category[] | null = null;

/**
 * კატალოგის პანელი ჰედერში.
 *
 * სამი მიდგომა გამოვცადეთ და ორი ჩავარდა.
 *
 * პირველი: მთელი ტაქსონომია ერთდროულად, 8 მშობელი თავისი 36 შვილით, ჯამში
 * 50 ბმული. ლეპტოპზე ტექსტის კედელი, მობილურზე გრძელი სქროლი. არჩევანი,
 * რომელიც ერთი შეხედვით ვერ იკითხება, არჩევანი არ არის.
 *
 * მეორე: მხოლოდ 8 მშობელი. მშვიდი, მაგრამ შვილი სამ დაჭერზე გადავარდა და
 * კატეგორიების ზრდისას მენიუ ისევ გაიზრდებოდა.
 *
 * მესამე, მიმდინარე: ორი პანელი. მარცხნივ მშობლების სია, მარჯვნივ არჩეულის
 * შვილები. ეკრანზე ერთდროულად დაახლოებით 14 ელემენტია, ანუ ისეთივე მშვიდი,
 * როგორც მეორე ვარიანტი, მაგრამ შვილი ერთ დაჭერზეა.
 *
 * რატომ მასშტაბირდება: მენიუს სიმაღლე კატეგორიების რაოდენობაზე აღარ არის
 * დამოკიდებული. მშობლების სია საკუთარ ჭერს აწყდება და თავად სქროლავს,
 * შვილების პანელი კი ერთდროულად მხოლოდ ერთი განყოფილების შვილებს იტევს.
 * ორმოცი მშობელიც რომ იყოს, პანელი იმავე სიმაღლის რჩება.
 *
 * მობილურზე ორპანელიანი განლაგება არ ჯდება, ამიტომ იმავე მონაცემს
 * ორსაფეხურიან ჩაშვებად ვაჩვენებთ: მშობლების სია, შემდეგ შვილები უკან
 * დაბრუნების ღილაკით. ორივე საფეხური ერთ ეკრანზე ჯდება.
 */
export default function CatalogMenu() {
  const [categories, setCategories] = useState<Category[]>(cached ?? []);
  const pathname = usePathname();

  /* ვინახავთ არა „ღიაა თუ არა", არამედ „რომელ გვერდზე გაიხსნა".
     სხვა გვერდზე გადასვლისას პანელი თავისით იკეტება, ეფექტის გარეშე. */
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;

  /** დესკტოპი: რომელი განყოფილების შვილები ჩანს მარჯვენა პანელში */
  const [previewId, setPreviewId] = useState<string | null>(null);
  /** მობილური: რომელ განყოფილებაში შევედით. null → მშობლების სია */
  const [drilledId, setDrilledId] = useState<string | null>(null);

  function close() {
    setOpenAt(null);
    // შემდეგი გახსნა ყოველთვის პირველი საფეხურიდან უნდა დაიწყოს
    setDrilledId(null);
  }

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
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const tree = buildCategoryTree(categories);

  /* დესკტოპის მარჯვენა პანელი ცარიელი არასდროს არის: სანამ მაუსი არსად
     შესულა, პირველი განყოფილება ჩანს. ასე პანელი გახსნისთანავე შინაარსიანია
     და მომხმარებელს არ უწევს ცარიელ არეს მიხედვა. */
  const preview =
    tree.find((node) => node.category.id === previewId) ?? tree[0];
  const drilled = tree.find((node) => node.category.id === drilledId);

  const rowBase =
    "flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors";

  return (
    <>
      <button
        onClick={() => (open ? close() : setOpenAt(pathname))}
        aria-expanded={open}
        className={cn(
          "flex h-10 shrink-0 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors",
          /* ღია მდგომარეობა ნეიტრალურია. ღია მენიუ არც ბრენდია და არც
             მთავარი მოქმედება, უბრალოდ მდგომარეობაა, ამიტომ ფერს არ
             იმსახურებს. ადრე ჯერ თითქმის შავი იყო, მერე იასამნისფერი. */
          open ? "bg-gray-100 text-gray-900" : "text-gray-800 hover:bg-gray-100"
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
          {/* ფონი: გარეთ დაჭერა ხურავს.
              `top-full` და არა ფიქსირებული `top-25`: ჰედერის სიმაღლე ერთი არ
              არის, მობილურზე ძებნის რიგი ქვემოთ ემატება. */}
          <button
            aria-label="კატალოგის დახურვა"
            onClick={close}
            className="absolute inset-x-0 top-full z-30 h-screen cursor-default bg-gray-900/20"
          />

          <div
            onClick={closeOnLink}
            className="absolute inset-x-0 top-full z-40 max-h-[80vh] overflow-y-auto border-b border-gray-200 bg-white shadow-lg"
          >
            <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
              {tree.length === 0 ? (
                <div className="flex flex-col gap-2">
                  {[0, 1, 2, 3, 4, 5].map((key) => (
                    <span
                      key={key}
                      className="h-9 animate-pulse rounded-md bg-gray-100"
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-5">
                  {/* --- დესკტოპი: ორი პანელი --- */}
                  <div className="hidden lg:grid lg:grid-cols-[16rem_1fr] lg:gap-8">
                    {/* მშობლების სია საკუთარ ჭერს აწყდება და თავად სქროლავს.
                        სწორედ ეს ინახავს პანელს ერთი და იმავე სიმაღლის,
                        რამდენი კატეგორიაც არ უნდა დაემატოს. */}
                    <ul className="flex max-h-80 flex-col gap-0.5 overflow-y-auto border-r border-gray-200 pr-3">
                      {tree.map((node) => {
                        const active = preview?.category.id === node.category.id;
                        return (
                          <li key={node.category.id}>
                            <Link
                              href={`/products?category=${node.category.slug}`}
                              /* მაუსი მარჯვენა პანელს ცვლის, დაჭერა კი
                                 მთელ განყოფილებაში შეჰყავს. onFocus იმისთვის,
                                 რომ კლავიატურითაც იმუშაოს და არა მხოლოდ
                                 მაუსით. */
                              onMouseEnter={() => setPreviewId(node.category.id)}
                              onFocus={() => setPreviewId(node.category.id)}
                              className={cn(
                                rowBase,
                                active
                                  ? "bg-primary-50 font-medium text-primary-800"
                                  : "text-gray-700 hover:bg-gray-50"
                              )}
                            >
                              <span className="leading-snug">
                                {node.category.name}
                              </span>
                              <ChevronRight
                                size={14}
                                className={cn(
                                  "shrink-0",
                                  active ? "text-primary-500" : "text-gray-300"
                                )}
                              />
                            </Link>
                          </li>
                        );
                      })}
                    </ul>

                    {preview && <ChildPane node={preview} />}
                  </div>

                  {/* --- მობილური: ორსაფეხურიანი ჩაშვება --- */}
                  <div className="lg:hidden">
                    {drilled ? (
                      <div className="flex flex-col gap-1">
                        <button
                          onClick={() => setDrilledId(null)}
                          className="flex items-center gap-1.5 self-start rounded-md px-2 py-2 text-sm font-medium text-secondary-700 transition-colors hover:bg-gray-50"
                        >
                          <ChevronLeft size={15} />
                          ყველა განყოფილება
                        </button>

                        <Link
                          href={`/products?category=${drilled.category.slug}`}
                          className={cn(
                            rowBase,
                            "bg-primary-50 font-medium text-primary-800"
                          )}
                        >
                          ყველა {drilled.category.name}
                          <ArrowRight size={14} className="shrink-0" />
                        </Link>

                        {drilled.children.map((child) => (
                          <Link
                            key={child.id}
                            href={`/products?category=${child.slug}`}
                            className={cn(rowBase, "text-gray-700 hover:bg-gray-50")}
                          >
                            <span className="leading-snug">{child.name}</span>
                          </Link>
                        ))}
                      </div>
                    ) : (
                      <ul className="flex flex-col gap-0.5">
                        {tree.map((node) => (
                          <li key={node.category.id}>
                            {/* შვილიანი განყოფილება ღილაკია და არა ბმული:
                                დაჭერა შვილებს ხსნის. თუ შვილი არ აქვს,
                                ჩაშვებას აზრი არ აქვს და პირდაპირ ბმულია. */}
                            {node.children.length > 0 ? (
                              <button
                                onClick={() => setDrilledId(node.category.id)}
                                className={cn(
                                  rowBase,
                                  "text-gray-800 hover:bg-gray-50"
                                )}
                              >
                                <span className="leading-snug font-medium">
                                  {node.category.name}
                                </span>
                                <ChevronRight
                                  size={15}
                                  className="shrink-0 text-gray-400"
                                />
                              </button>
                            ) : (
                              <Link
                                href={`/products?category=${node.category.slug}`}
                                className={cn(
                                  rowBase,
                                  "text-gray-800 hover:bg-gray-50"
                                )}
                              >
                                <span className="leading-snug font-medium">
                                  {node.category.name}
                                </span>
                              </Link>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* ასაკი იმავე კომპონენტით, რაც ვიტრინაზეა. ერთი კონტროლი
                      ორ ადგილას ერთნაირად უნდა გამოიყურებოდეს. */}
                  <div className="flex flex-col gap-4 border-t border-gray-200 pt-5">
                    <AgePicker />
                    <GenderPicker />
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

/** დესკტოპის მარჯვენა პანელი: არჩეული განყოფილების შვილები */
function ChildPane({ node }: { node: CategoryNode }) {
  return (
    <div className="flex flex-col">
      <Link
        href={`/products?category=${node.category.slug}`}
        className="inline-flex w-fit items-center gap-1.5 font-display text-base font-semibold text-gray-900 transition-colors hover:text-primary-700"
      >
        ყველა {node.category.name}
        <ArrowRight size={15} className="text-gray-400" />
      </Link>

      {node.children.length > 0 ? (
        <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 xl:grid-cols-3">
          {node.children.map((child) => (
            <li key={child.id}>
              <Link
                href={`/products?category=${child.slug}`}
                className="text-sm leading-snug text-gray-600 transition-colors hover:text-primary-700"
              >
                {child.name}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-gray-500">
          ამ განყოფილებაში ქვე-კატეგორია ჯერ არ არის
        </p>
      )}
    </div>
  );
}
