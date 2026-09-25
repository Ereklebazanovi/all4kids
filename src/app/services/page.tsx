import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import {
  getServiceCategories,
  getServicePage,
  type ServiceFilters,
} from "@/lib/server/services-catalog";
import { getVendorNames } from "@/lib/server/catalog";
import ServiceCard from "@/components/ServiceCard";
import CitySelect from "@/components/services/CitySelect";
import Pagination from "@/components/catalog/Pagination";
import { ButtonLink } from "@/components/ui/Button";
import { Container, EmptyState } from "@/components/ui/Surface";
import { cn } from "@/lib/cn";
import { AGE_GROUPS, buildCategoryTree, isAgeGroup } from "@/lib/taxonomy";
import {
  servicesHref,
  toggleServiceAge,
  type ServiceParams,
} from "@/lib/services-url";
import { parseList } from "@/lib/catalog-url";
import { cityIn } from "@/lib/regions";
import { MIN_TOKEN as MIN_QUERY_LENGTH } from "@/lib/search-tokens.mjs";
import type { AgeGroup } from "@/types";

/* სერვისების სია იმავე მიზეზით არ არის წინასწარ აწყობილი, რაც კატალოგი:
   ფილტრები მისამართშია. ეკონომია მონაცემების დონეზეა, `services-catalog.ts`
   პასუხს ინახავს ფილტრების მიხედვით. */

/** ერთ გვერდზე რამდენი სერვისი ჩანს. ბადე 2, 3 და 4 სვეტიანია */
const PAGE_SIZE = 24;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<ServiceParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  if (!params.category) {
    return {
      title: "სერვისები",
      description:
        "საბავშვო სერვისები შემოწმებული შემსრულებლებისგან. მოძებნეთ თქვენს ქალაქში, ბავშვის ასაკის მიხედვით, და დატოვეთ ჯავშნის მოთხოვნა.",
    };
  }

  const categories = await getServiceCategories();
  const active = categories.find((item) => item.slug === params.category);
  if (!active) return { title: "სერვისები" };

  return {
    title: active.name,
    description:
      active.description ??
      `${active.name} თქვენს ქალაქში. აირჩიეთ ბავშვის ასაკის მიხედვით და დატოვეთ ჯავშნის მოთხოვნა.`,
  };
}

export default async function ServicesPage({
  searchParams,
}: {
  searchParams: Promise<ServiceParams>;
}) {
  const params = await searchParams;

  const activeAges = parseList(params.age).filter(isAgeGroup) as AgeGroup[];
  const city = params.city?.trim() || undefined;

  const categories = await getServiceCategories();
  const activeCategory = categories.find((item) => item.slug === params.category);
  const activeRoot = activeCategory
    ? (categories.find((item) => item.id === activeCategory.parentId) ??
      activeCategory)
    : undefined;

  const filters: ServiceFilters = {
    category: activeCategory,
    city,
    ageGroups: activeAges,
    query: params.q,
  };

  const tree = buildCategoryTree(categories);
  const rootChildren = activeRoot
    ? (tree.find((node) => node.category.id === activeRoot.id)?.children ?? [])
    : [];

  const page = Math.max(1, Number(params.page) || 1);

  const [result, vendorNames] = await Promise.all([
    getServicePage(filters, page, PAGE_SIZE),
    getVendorNames(),
  ]);

  const pageCount = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  const current: ServiceParams = {
    category: activeCategory?.slug,
    city,
    age: activeAges.join(",") || undefined,
    q: params.q,
    page: page > 1 ? String(page) : undefined,
  };

  const filterCount =
    (activeCategory ? 1 : 0) + activeAges.length + (city ? 1 : 0);

  const queryTooShort =
    Boolean(params.q?.trim()) &&
    (params.q?.trim().length ?? 0) < MIN_QUERY_LENGTH;

  const chip =
    "rounded-full border px-3.5 py-1.5 text-sm transition-colors whitespace-nowrap";

  return (
    <>
      <div className="border-b border-gray-200 bg-white">
        <Container className="py-5 sm:py-6">
          <nav
            aria-label="ნავიგაციის გზა"
            className="flex items-center gap-1 text-xs text-gray-500"
          >
            <Link href="/" className="transition-colors hover:text-gray-800">
              მთავარი
            </Link>
            <ChevronRight size={12} className="text-gray-300" />
            <Link href="/services" className="transition-colors hover:text-gray-800">
              სერვისები
            </Link>
            {activeRoot && activeRoot.id !== activeCategory?.id && (
              <>
                <ChevronRight size={12} className="text-gray-300" />
                <Link
                  href={`/services?category=${activeRoot.slug}`}
                  className="transition-colors hover:text-gray-800"
                >
                  {activeRoot.name}
                </Link>
              </>
            )}
            {activeCategory && (
              <>
                <ChevronRight size={12} className="text-gray-300" />
                <span className="text-gray-800">{activeCategory.name}</span>
              </>
            )}
          </nav>

          <div className="mt-2">
            <h1 className="font-display text-3xl font-bold text-gray-900">
              {activeCategory ? activeCategory.name : "სერვისები"}
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-gray-600">
              {activeCategory?.description ??
                "საიტზე გადახდა არ ხდება. დატოვეთ ჯავშნის მოთხოვნა, შემსრულებელი დაგიკავშირდებათ და თანხას ადგილზე გადაიხდით."}
            </p>
          </div>

          {/* კატეგორია ნავიგაციაა და არა ფილტრი, ამიტომ სათაურის ქვეშ დგას */}
          {(activeRoot ? [activeRoot, ...rootChildren] : tree.map((n) => n.category))
            .length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href={servicesHref(current, { category: undefined })}
                className={cn(
                  chip,
                  !activeCategory
                    ? "border-gray-900 bg-gray-900 font-medium text-white"
                    : "border-gray-300 bg-white text-gray-700 hover:border-gray-500"
                )}
              >
                ყველა
              </Link>
              {(activeRoot
                ? [activeRoot, ...rootChildren]
                : tree.map((node) => node.category)
              ).map((category) => (
                <Link
                  key={category.id}
                  href={servicesHref(current, { category: category.slug })}
                  className={cn(
                    chip,
                    activeCategory?.id === category.id
                      ? "border-gray-900 bg-gray-900 font-medium text-white"
                      : "border-gray-300 bg-white text-gray-700 hover:border-gray-500"
                  )}
                >
                  {category.name}
                </Link>
              ))}
            </div>
          )}
        </Container>
      </div>

      <Container className="py-6 sm:py-8">
        {/* ქალაქი და ასაკი ერთ რიგში: სერვისზე ეს ორი ფილტრი აკეთებს მთელ
            მუშაობას და გვერდით სვეტს არ იმსახურებს. */}
        <div className="flex flex-wrap items-center gap-3">
          <CitySelect current={current} />
          <div className="flex flex-wrap gap-2">
            {AGE_GROUPS.map((group) => {
              const active = activeAges.includes(group.value);
              return (
                <Link
                  key={group.value}
                  href={servicesHref(current, {
                    age: toggleServiceAge(activeAges, group.value),
                  })}
                  aria-pressed={active}
                  className={cn(
                    chip,
                    active
                      ? "border-primary-600 bg-primary-600 font-medium text-white"
                      : "border-gray-300 bg-white text-gray-700 hover:border-gray-500"
                  )}
                >
                  {group.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3">
          <p className="tnum text-sm text-gray-600">
            {result.total > 0
              ? `${result.total}${result.approximate ? "-ზე მეტი" : ""} სერვისი`
              : "შედეგი არ არის"}
          </p>
          {filterCount > 0 && (
            <Link
              href="/services"
              className="text-sm text-secondary-700 transition-colors hover:text-secondary-800"
            >
              ფილტრების გასუფთავება
            </Link>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-4">
          {result.services.length === 0 ? (
            <EmptyState
              title={
                queryTooShort
                  ? "ძებნისთვის მეტი ასოა საჭირო"
                  : params.q
                    ? "ამ ძებნაზე შედეგი არ არის"
                    : city
                      ? `${cityIn(city)} ასეთი სერვისი ჯერ არ არის`
                      : "ამ ფილტრით ჯერ არაფერია"
              }
              description={
                queryTooShort
                  ? `შეიყვანეთ მინიმუმ ${MIN_QUERY_LENGTH} ასო. ორი ასო ქართულში ძალიან ბევრ სიტყვას ერგება, ამიტომ შედეგი აზრს დაკარგავდა.`
                  : "სცადეთ სხვა ქალაქი ან ასაკი."
              }
              action={
                !queryTooShort && (filterCount > 0 || params.q) ? (
                  <ButtonLink href="/services" variant="outline">
                    ფილტრების გასუფთავება
                  </ButtonLink>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                {result.services.map((service) => (
                  <ServiceCard
                    key={service.id}
                    service={service}
                    vendorName={vendorNames.get(service.vendorId)}
                  />
                ))}
              </div>

              <Pagination
                current={page}
                total={pageCount}
                hrefFor={(target) =>
                  servicesHref(current, {
                    page: target === 1 ? undefined : String(target),
                  })
                }
              />
            </>
          )}
        </div>
      </Container>
    </>
  );
}
