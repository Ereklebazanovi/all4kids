import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { ChevronRight } from "lucide-react";
import {
  getBrandOptions,
  getCatalogFacets,
  getCatalogPage,
  getProductCategories,
  getVendorNames,
  type CatalogFilters,
  type ProductSort,
} from "@/lib/server/catalog";
import ProductCard from "@/components/ProductCard";
import SearchBar from "@/components/SearchBar";
import ActiveFilters from "@/components/catalog/ActiveFilters";
import FilterDrawer from "@/components/catalog/FilterDrawer";
import FilterPanel from "@/components/catalog/FilterPanel";
import Pagination from "@/components/catalog/Pagination";
import SortSelect from "@/components/catalog/SortSelect";
import { ButtonLink } from "@/components/ui/Button";
import { Container, EmptyState } from "@/components/ui/Surface";
import {
  AGE_GROUPS,
  GENDER_FILTERS,
  buildCategoryTree,
  isAgeGroup,
  isGender,
} from "@/lib/taxonomy";
import { catalogHref, parseList, type CatalogParams } from "@/lib/catalog-url";
import { cn } from "@/lib/cn";
import { GENDER_FACES } from "@/lib/gender-faces";
import type { AgeGroup, Gender } from "@/types";

export const dynamic = "force-dynamic";

/** ერთ გვერდზე რამდენი პროდუქტი ჩანს. ბადე 2, 3 და 4 სვეტიანია, ამიტომ 24 იყოფა */
const PAGE_SIZE = 24;

/** ქვე-კატეგორიის ჩიპი გვერდის თავში. არჩეული სავსეა, დანარჩენი კონტურით */
function chipClass(active: boolean): string {
  return cn(
    "rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
    active
      ? "bg-primary-600 text-white"
      : "bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-primary-50 hover:text-primary-800 hover:ring-primary-300"
  );
}

/** ფასის ველი მომხმარებელს შეაქვს, ამიტომ სანდო არ არის */
function toPrice(value?: string): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<CatalogParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  if (!params.category) {
    return {
      title: "პროდუქტები",
      description:
        "საბავშვო პროდუქტები ქართული მაღაზიებისგან. გაფილტრეთ ბავშვის ასაკის, კატეგორიისა და ფასის მიხედვით.",
    };
  }

  const categories = await getProductCategories();
  const active = categories.find((item) => item.slug === params.category);
  if (!active) return { title: "პროდუქტები" };

  return {
    title: active.name,
    description:
      active.description ??
      `${active.name} ქართული მაღაზიებისგან. აირჩიეთ ბავშვის ასაკის მიხედვით და გადაიხადეთ ერთხელ.`,
  };
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<CatalogParams>;
}) {
  const params = await searchParams;

  const sort: ProductSort =
    params.sort === "price-asc" || params.sort === "price-desc"
      ? params.sort
      : "new";
  const activeAges = parseList(params.age).filter(isAgeGroup) as AgeGroup[];
  const activeGender: Gender | undefined =
    params.gender && isGender(params.gender) && params.gender !== "unisex"
      ? params.gender
      : undefined;
  const activeBrands = parseList(params.brand);
  const minPrice = toPrice(params.min);
  const maxPrice = toPrice(params.max);
  const inStock = params.stock === "1";

  const categories = await getProductCategories();
  const activeCategory = categories.find((item) => item.slug === params.category);
  const activeRoot = activeCategory
    ? (categories.find((item) => item.id === activeCategory.parentId) ??
      activeCategory)
    : undefined;

  const filters: CatalogFilters = {
    category: activeCategory,
    ageGroups: activeAges,
    gender: activeGender,
    brands: activeBrands,
    minPrice,
    maxPrice,
    inStock,
    query: params.q,
    sort,
  };

  const tree = buildCategoryTree(categories);

  /** არჩეული განყოფილების ქვე-კატეგორიები: გვერდის თავში მეორე რიგად ჩანს */
  const rootChildren = activeRoot
    ? (tree.find((node) => node.category.id === activeRoot.id)?.children ?? [])
    : [];

  /* ფასეტებში მხოლოდ ის კატეგორიები ითვლება, რომლებიც ეკრანზე ჩანს:
     ან რვა მთავარი, ან არჩეული განყოფილება თავის შვილებთან ერთად.
     ყოველი ზედმეტი ვარიანტი ერთი ზედმეტი აგრეგაციაა. */
  const visibleCategories = activeRoot
    ? [activeRoot, ...rootChildren]
    : tree.map((node) => node.category);

  const page = Math.max(1, Number(params.page) || 1);

  const [result, facets, brandOptions, vendorNames] = await Promise.all([
    getCatalogPage(filters, page, PAGE_SIZE),
    getCatalogFacets(
      filters,
      visibleCategories,
      AGE_GROUPS.map((item) => item.value),
      GENDER_FILTERS.map((item) => item.value)
    ),
    getBrandOptions(),
    getVendorNames(),
  ]);

  const pageCount = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  // URL-ის მიმდინარე მდგომარეობა, ნორმალიზებული
  const current: CatalogParams = {
    category: activeCategory?.slug,
    age: activeAges.join(",") || undefined,
    gender: activeGender,
    brand: activeBrands.join(",") || undefined,
    min: minPrice != null ? String(minPrice) : undefined,
    max: maxPrice != null ? String(maxPrice) : undefined,
    stock: inStock ? "1" : undefined,
    q: params.q,
    sort,
    page: page > 1 ? String(page) : undefined,
  };

  const filterCount =
    (activeCategory ? 1 : 0) +
    activeAges.length +
    (activeGender ? 1 : 0) +
    activeBrands.length +
    (minPrice != null || maxPrice != null ? 1 : 0) +
    (inStock ? 1 : 0);

  const audienceLabel = activeGender === "boy" ? "ბიჭისთვის" : "გოგოსთვის";

  const panel = (
    <FilterPanel
      tree={tree}
      activeCategory={activeCategory}
      activeRoot={activeRoot}
      activeAges={activeAges}
      activeGender={activeGender}
      activeBrands={activeBrands}
      inStock={inStock}
      facets={facets}
      brandOptions={brandOptions}
      current={current}
    />
  );

  return (
    <>
      {/* --- გვერდის თავი: სად ვარ და რას ვხედავ --- */}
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
            <Link
              href="/products"
              className="transition-colors hover:text-gray-800"
            >
              კატალოგი
            </Link>
            {activeRoot && activeRoot.id !== activeCategory?.id && (
              <>
                <ChevronRight size={12} className="text-gray-300" />
                <Link
                  href={`/products?category=${activeRoot.slug}`}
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

          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-bold text-gray-900">
                {activeCategory ? activeCategory.name : "ყველა პროდუქტი"}
              </h1>
              {activeCategory?.description && (
                <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-gray-600">
                  {activeCategory.description}
                </p>
              )}
              {activeGender && (
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-secondary-200 bg-secondary-50 px-3 py-2.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white ring-1 ring-secondary-200">
                    <Image
                      src={GENDER_FACES[activeGender]}
                      alt=""
                      aria-hidden
                      width={80}
                      height={80}
                      className="h-9 w-9 object-contain"
                    />
                  </span>
                  <div>
                    <p className="label-caps text-secondary-700">შერჩეულია</p>
                    <p className="font-display text-lg font-semibold text-secondary-900">
                      {audienceLabel}
                    </p>
                  </div>
                  <p className="basis-full text-xs leading-relaxed text-secondary-800 sm:basis-auto sm:text-sm">
                    ნაჩვენებია შესაბამისი და უნისექს პროდუქტები.
                  </p>
                  <Link
                    href={catalogHref(current, { gender: undefined })}
                    className="text-sm font-medium text-secondary-800 underline-offset-2 transition-colors hover:text-secondary-900 hover:underline"
                  >
                    არჩევანის შეცვლა
                  </Link>
                </div>
              )}
            </div>
            <SearchBar
              defaultValue={params.q ?? ""}
              className="w-full max-w-sm md:w-80"
            />
          </div>

          {/* --- ქვე-კატეგორიები: მეორე რიგი ---
              ტაქსონომია ორდონიანია და ჰედერში მხოლოდ მშობლები ჩანს, თორემ
              ერთ ჩამოსაშლელში ორმოცდაათი ბმული გროვდება. ქვე-კატეგორია
              სწორედ აქ ჩნდება, მშობლის არჩევის შემდეგ.

              რიგი იხვევა და არ სქროლავს: შვილი მაქსიმუმ ექვსია, ანუ ორ
              სტრიქონში ვიწრო ეკრანზეც ჯდება. ჰორიზონტალური სქროლი მალავს,
              რომ სიას გაგრძელება აქვს. */}
          {rootChildren.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href={catalogHref(current, { category: activeRoot!.slug })}
                className={chipClass(activeCategory?.id === activeRoot!.id)}
              >
                ყველა
              </Link>

              {rootChildren.map((child) => (
                <Link
                  key={child.id}
                  href={catalogHref(current, { category: child.slug })}
                  className={chipClass(activeCategory?.id === child.id)}
                >
                  {child.name}
                </Link>
              ))}
            </div>
          )}
        </Container>
      </div>

      <Container className="py-6 sm:py-8">
        <div className="lg:grid lg:grid-cols-[15rem_1fr] lg:gap-10">
          {/* --- ფილტრები: დესკტოპზე მუდმივი სვეტი --- */}
          <aside className="hidden lg:block">
            <div className="sticky top-28 max-h-[calc(100vh-8rem)] overflow-y-auto pb-6 pr-1">
              {panel}
            </div>
          </aside>

          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <FilterDrawer count={filterCount}>{panel}</FilterDrawer>
                <p className="tnum text-sm text-gray-600">
                  {result.total > 0
                    ? `${result.approximate ? "300-ზე მეტი" : result.total} პროდუქტი`
                    : "შედეგი არ არის"}
                </p>
              </div>
              <SortSelect current={current} />
            </div>

            <ActiveFilters
              current={current}
              activeCategory={activeCategory}
              activeAges={activeAges}
              activeGender={activeGender}
              activeBrands={activeBrands}
              inStock={inStock}
            />

            {result.products.length === 0 ? (
              <EmptyState
                title={
                  params.q
                    ? "ამ ძებნაზე შედეგი არ არის"
                    : "ამ ფილტრით ჯერ არაფერია"
                }
                description="შეამცირეთ ფილტრები ან სცადეთ სხვა ასაკი. ახალი პროდუქცია ყოველდღიურად ემატება."
                action={
                  filterCount > 0 || params.q ? (
                    <ButtonLink
                      href={catalogHref({ sort: current.sort }, {})}
                      variant="outline"
                    >
                      ფილტრების გასუფთავება
                    </ButtonLink>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                  {result.products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      vendorName={vendorNames.get(product.vendorId)}
                    />
                  ))}
                </div>

                <Pagination current={page} total={pageCount} params={current} />
              </>
            )}
          </div>
        </div>
      </Container>
    </>
  );
}
