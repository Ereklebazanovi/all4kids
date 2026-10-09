import type { Metadata } from "next";
import { after } from "next/server";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { recordSearchMiss } from "@/lib/server/search-misses";
import {
  countWithoutQuery,
  getBrandOptions,
  getCatalogFacets,
  getCatalogPage,
  getPriceRange,
  getProductCategories,
  getVendorNames,
  type CatalogFilters,
  type ProductSort,
} from "@/lib/server/catalog";
import { getSiteCopy } from "@/lib/server/copy";
import ProductCard from "@/components/ProductCard";
import ActiveFilters from "@/components/catalog/ActiveFilters";
import AudienceBar from "@/components/catalog/AudienceBar";
import CategoryTabs from "@/components/catalog/CategoryTabs";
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
import { MIN_TOKEN as MIN_QUERY_LENGTH } from "@/lib/search-tokens.mjs";
import type { AgeGroup, Gender } from "@/types";

/* კატალოგი წინასწარ ვერ აეწყობა: ფილტრები მისამართშია და ვარიანტების
   რაოდენობა უსასრულოა. `force-dynamic` აქ ზედმეტი იყო, `searchParams`-ის
   წაკითხვა გვერდს ისედაც დინამიურად აქცევს, სამაგიეროდ ის ქეშირებას
   ზოგადად თიშავდა.

   ეკონომია მონაცემების დონეზეა: `src/lib/server/catalog.ts` პასუხს ინახავს
   ფილტრების მიხედვით, ანუ ერთსა და იმავე განყოფილებაში შემოსული ასი
   ადამიანი ერთ წაკითხვას იყოფს. */

/** ერთ გვერდზე რამდენი პროდუქტი ჩანს. ბადე 2, 3 და 4 სვეტიანია, ამიტომ 24 იყოფა */
const PAGE_SIZE = 24;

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
      title: params.sale === "1" ? "ფასდაკლებული ნივთები" : "პროდუქტები",
      description:
        "საბავშვო პროდუქტები ქართული მაღაზიებისგან. გაფილტრეთ ბავშვის ასაკის, კატეგორიისა და ფასის მიხედვით.",
    };
  }

  const categories = await getProductCategories();
  const active = categories.find((item) => item.slug === params.category);
  if (!active) return { title: "პროდუქტები" };

  return {
    title: params.sale === "1" ? `${active.name}: ფასდაკლებული ნივთები` : active.name,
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
  const onSale = params.sale === "1";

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
    onSale,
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

  const [result, facets, brandOptions, priceRange, vendorNames, copy] = await Promise.all([
    getCatalogPage(filters, page, PAGE_SIZE),
    getCatalogFacets(
      filters,
      visibleCategories,
      AGE_GROUPS.map((item) => item.value),
      GENDER_FILTERS.map((item) => item.value)
    ),
    // ბრენდები არჩეული განყოფილების ფარგლებში, თორემ სია ცარიელ ვარიანტებს ივსება
    getBrandOptions(activeRoot?.id),
    // რა ფასებია ამ არჩევანში: ველებს მინიშნება რეალობიდან სჭირდებათ
    getPriceRange(filters),
    getVendorNames(),
    getSiteCopy(),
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
    sale: onSale ? "1" : undefined,
    q: params.q,
    sort,
    page: page > 1 ? String(page) : undefined,
  };

  /* ყველა ჩართული ფილტრი: ცარიელი შედეგის ღილაკს და ჩიპების რიგს ეხება */
  const filterCount =
    (activeCategory ? 1 : 0) +
    activeAges.length +
    (activeGender ? 1 : 0) +
    activeBrands.length +
    (minPrice != null || maxPrice != null ? 1 : 0) +
    (inStock ? 1 : 0) +
    (onSale ? 1 : 0);

  /* შტორის ნიშნული მხოლოდ დაზუსტებას ითვლის. ასაკი და სქესი ეკრანზე ისედაც
     ჩანს, ანუ მათი ჩათვლა ღილაკზე რიცხვს ატყუებდა: მომხმარებელი შტორას
     გახსნიდა და იქ ვერაფერს იპოვიდა. */
  const refineCount =
    activeBrands.length +
    (minPrice != null || maxPrice != null ? 1 : 0) +
    (inStock ? 1 : 0) +
    (onSale ? 1 : 0);

  /** მოთხოვნა დაწერილია, მაგრამ პრეფიქსად გამოსადეგი არაა */
  const queryTooShort =
    Boolean(params.q?.trim()) &&
    (params.q?.trim().length ?? 0) < MIN_QUERY_LENGTH;

  /** ძებნისას რიცხვები არ ითვლება: ტექსტს Firestore ვერ აგრეგირებს */
  const categoryCounts = facets.available ? facets.categories : undefined;
  const ageCounts = facets.available ? facets.ages : undefined;

  /* ჩიხის საზომი: ძებნამ ნული დააბრუნა, ხოლო იმავე ფილტრებით სიტყვის
     გარეშე რამდენი იქნებოდა. მხოლოდ ამ ერთ გზაზე ითვლება, ანუ ჩვეულებრივი
     ჩატვირთვა ერთი აგრეგაციითაც არ ძვირდება. */
  const searchTerm = params.q?.trim() ?? "";
  const searchFoundNothing =
    result.products.length === 0 && Boolean(searchTerm) && !queryTooShort;
  const withoutQueryCount = searchFoundNothing
    ? await countWithoutQuery(filters)
    : 0;

  /* ჩიხის ჩაწერა ადმინისთვის: რა ეძებეს და ვერ იპოვეს.

     სამი პირობა და სამივე საჭიროა.

     `result.total === 0` და არა `products.length === 0`: მეხუთე გვერდი
     ცარიელია მაშინაც, როცა შედეგი ნამდვილად არსებობს, უბრალოდ პირველ
     გვერდზეა. ამის ჩაწერა ტყუილს დაწერდა.

     `filterCount === 0`: ფილტრებით მიღებული ნული ორაზროვანია. მშობელს
     შეიძლება ნივთი ნამდვილად გვქონდეს, უბრალოდ სხვა ასაკზე. ჩიხი მაშინაა
     ჩიხი, როცა მარტო სიტყვა დაიწერა და კატალოგმა ვერაფერი უპასუხა.

     `page === 1`: მეორე გვერდის გახსნა იმავე სიტყვას მეორედ ითვლიდა.

     `after()`-ის შიგნით: ეს ლოგია და მშობელი მას არ ელოდება. ჩაწერა
     პასუხის გაგზავნის შემდეგ ხდება, ანუ ცარიელი ეკრანი ერთი ჩაწერით
     უფრო ნელა არ დაიხატება. */
  if (searchFoundNothing && result.total === 0 && filterCount === 0 && page === 1) {
    after(() => recordSearchMiss(searchTerm));
  }

  const panel = (
    <FilterPanel
      activeBrands={activeBrands}
      inStock={inStock}
      onSale={onSale}
      brandOptions={brandOptions}
      priceRange={priceRange}
      current={current}
    />
  );

  return (
    <>
      {/* --- გვერდის თავი: სად ვარ და რას ვხედავ --- */}
      <div className="border-b border-gray-200 bg-white">
        <Container className="py-4 sm:py-6">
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
              {/* ვიწრო ეკრანზე ერთი საფეხურით პატარა: სამსტრიქონიანი
                  სერიფის სათაური ტელეფონზე მარტო ბადეს კიდევ ორმოც
                  პიქსელზე ჩამოაგდებდა და ისედაც არაფერს ამბობდა, რაც
                  პურის ნამცეცში უკვე არ ეწერა. */}
              <h1 className="font-display text-2xl font-bold text-gray-900 sm:text-3xl">
                {onSale
                  ? "ფასდაკლებული ნივთები"
                  : activeCategory ? activeCategory.name : copy.catalogDefaultTitle}
              </h1>
              {activeCategory?.description && (
                <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-gray-600">
                  {activeCategory.description}
                </p>
              )}
            </div>
          </div>

          {/* --- კატეგორია: ნავიგაცია და არა ფილტრი ---
              ის ადრე ფილტრების სვეტში იდგა ასაკისა და ბრენდის გვერდით, ერთი
              და იმავე ფორმით. ახლა სათაურის ქვეშაა, სადაც ნავიგაციას ეძებენ,
              და სვეტში მხოლოდ დაზუსტება რჩება. */}
          <CategoryTabs
            tree={tree}
            activeCategory={activeCategory}
            activeRoot={activeRoot}
            counts={categoryCounts}
            current={current}
          />
        </Container>
      </div>

      <Container className="py-4 sm:py-8">
        {/* --- მთავარი ღერძი: ბადის თავზე და არა გვერდით სვეტში --- */}
        <AudienceBar
          activeAges={activeAges}
          activeGender={activeGender}
          ageCounts={ageCounts}
          current={current}
        />

        <div className="lg:grid lg:grid-cols-[15rem_1fr] lg:gap-10">
          {/* --- ფილტრები: დესკტოპზე მუდმივი სვეტი --- */}
          <aside className="hidden lg:block">
            <div className="sticky top-28 max-h-[calc(100vh-8rem)] overflow-y-auto pb-6 pr-1">
              {panel}
            </div>
          </aside>

          <div className="flex flex-col gap-4">
            {/* სამი ელემენტი ერთ რიგში, ვიწრო ეკრანზეც.

                ადრე ეს ორი ჯგუფი იყო `justify-between`-ით და 390 პიქსელზე
                აღარ ეტეოდა: რიცხვი ორ სტრიქონად იშლებოდა („58" და ქვემოთ
                „პროდუქტი"), დალაგების ველი კი მარჯვნივ გადმოდიოდა. ახლა
                ორივე კიდე ფიქსირებული სიგანისაა და მხოლოდ შუა ტექსტი
                იკუმშება, რადგან სწორედ ის არის აქ ყველაზე ნაკლებად საჭირო. */}
            <div className="flex items-center gap-2 sm:gap-3">
              <FilterDrawer count={refineCount}>{panel}</FilterDrawer>

              {/* ჭერს რომ მივაღწიეთ, ზუსტი რიცხვი არ ვიცით: წავიკითხეთ
                  შემოსაზღვრული ფანჯარა და მის იქით კიდევ არის. ადრე აქ
                  „300-ზე მეტი" ეწერა, ჭერი კი 400-ია, ანუ ტექსტი კოდს
                  დაშორდა. ახლა რიცხვი თავად ნაპოვნიდან მოდის და ვეღარ
                  დაშორდება: „120-ზე მეტი" ნიშნავს, რომ ეს ნამდვილად
                  ვიპოვეთ და ეს ნამდვილად არ არის ყველა. */}
              {/* „ნივთი" და არა „პროდუქტი": მობილურზე ამ სტრიქონს
                  დაახლოებით 120 პიქსელი რჩება ფილტრსა და დალაგებას შორის
                  და „289 პროდუქტი" იქ „289 პროდუქ..."-ად იჭრებოდა, რაც
                  შეცდომად იკითხება. ვიტრინაზე იმავე რიცხვს ისედაც „ნივთი"
                  ჰქვია, ანუ ორი ეკრანი ერთ სიტყვას იყენებს. */}
              <p className="tnum min-w-0 flex-1 truncate text-sm text-gray-600">
                {result.total > 0
                  ? `${result.total}${result.approximate ? "-ზე მეტი" : ""} ნივთი`
                  : "შედეგი არ არის"}
              </p>

              <SortSelect current={current} />
            </div>

            <ActiveFilters
              current={current}
              activeBrands={activeBrands}
              inStock={inStock}
              onSale={onSale}
              totalCount={filterCount + (params.q ? 1 : 0)}
            />

            {result.products.length === 0 ? (
              /* სამი სხვადასხვა მიზეზი, სამი სხვადასხვა ტექსტი და, რაც
                 მთავარია, სამი სხვადასხვა გამოსავალი.

                 ძალიან მოკლე მოთხოვნაზე ძებნა საერთოდ არ გაშვებულა, ანუ
                 „ვერაფერი მოიძებნა" აქ ტყუილი იქნებოდა.

                 ცარიელ ძებნაზე მთავარი ღილაკი მხოლოდ სიტყვას ხსნის და
                 ფილტრებს ტოვებს. ეს ის ჩიხია, რომელიც ხელით ტესტირებამ
                 იპოვა: აკრიფე გაუგებარი სიტყვა, მერე მონიშნე 6-9 წელი და
                 ეკრანი კვლავ ცარიელია, რადგან ტექსტი ისევ მოთხოვნაშია.
                 სიტყვის ავტომატური მოხსნა არასწორი იქნებოდა: სისტემა სხვა
                 კითხვას უპასუხებდა, ვიდრე დაისვა. */
              searchFoundNothing ? (
                <EmptyState
                  title={`ვერაფერი მოიძებნა: „${searchTerm}"`}
                  description={
                    /* „თეგები" მშობლისთვის სიტყვა არ არის: ის ვენდორის
                       ფორმის ტერმინია და აქ მხოლოდ აბნევს. ჩამონათვალი
                       იმას ასახელებს, რასაც `searchTokens` ნამდვილად
                       შეიცავს, ანუ დაპირება ზუსტია. */
                    filterCount > 0
                      ? "ძებნა ნივთის სახელს, ბრენდსა და კატეგორიას ამოწმებს. მოხსენით სიტყვა, მონიშნული ფილტრები ადგილზე დარჩება."
                      : "ძებნა ნივთის სახელს, ბრენდსა და კატეგორიას ამოწმებს. სცადეთ სხვა ან უფრო ზოგადი სიტყვა."
                  }
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      {/* `catalogHref` ფილტრის ცვლილებაზე გვერდს თავად
                          აბრუნებს პირველზე, ანუ `page` აქ ზედმეტია */}
                      <ButtonLink href={catalogHref(current, { q: undefined })}>
                        {withoutQueryCount === 0
                          ? "ძებნის სიტყვის მოხსნა"
                          : filterCount > 0
                            ? `ძებნის გარეშე ჩვენება (${withoutQueryCount})`
                            : `მთელი კატალოგი (${withoutQueryCount})`}
                      </ButtonLink>
                      {filterCount > 0 && (
                        <ButtonLink
                          href={catalogHref({ sort: current.sort }, {})}
                          variant="outline"
                        >
                          ყველაფრის გასუფთავება
                        </ButtonLink>
                      )}
                    </div>
                  }
                />
              ) : (
                <EmptyState
                  title={
                    queryTooShort
                      ? "ძებნისთვის მეტი ასოა საჭირო"
                      : "ამ ფილტრით ჯერ არაფერია"
                  }
                  description={
                    queryTooShort
                      ? `შეიყვანეთ მინიმუმ ${MIN_QUERY_LENGTH} ასო. ორი ასო ქართულში ძალიან ბევრ სიტყვას ერგება, ამიტომ შედეგი აზრს დაკარგავდა.`
                      /* „ახალი პროდუქცია ყოველდღიურად ემატება" აქედან
                         ამოღებულია: გაშვებამდე ეს დაპირება არავის შეუძლია
                         შეასრულოს, შესრულებული კი ისედაც არ ჩანს. */
                      : "შეამცირეთ ფილტრები ან სცადეთ სხვა ასაკი."
                  }
                  action={
                    !queryTooShort && filterCount > 0 ? (
                      <ButtonLink
                        href={catalogHref({ sort: current.sort }, {})}
                        variant="outline"
                      >
                        ფილტრების გასუფთავება
                      </ButtonLink>
                    ) : undefined
                  }
                />
              )
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                  {result.products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      vendorName={vendorNames.get(product.vendorId)}
                      ageFiltered={activeAges.length > 0}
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
