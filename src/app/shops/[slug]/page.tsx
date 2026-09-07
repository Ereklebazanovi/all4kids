import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, Package, Phone, Truck } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import JsonLd from "@/components/JsonLd";
import Pagination from "@/components/catalog/Pagination";
import ProductCard from "@/components/ProductCard";
import ServiceCard from "@/components/ServiceCard";
import { Badge, Card, Container, EmptyState } from "@/components/ui/Surface";
import {
  getShopProducts,
  getShopServices,
  getVendorBySlug,
} from "@/lib/server/catalog";
import { breadcrumbJsonLd } from "@/lib/jsonld";
import { absoluteUrl } from "@/lib/site";
import { getPlatformSettings } from "@/lib/server/settings";
import { deliveryTermsOf } from "@/lib/delivery";
import { gel } from "@/lib/format";

/* ==========================================================================
   მაღაზიის საჯარო ვიტრინა.

   ხელშეკრულებაში ეს გვერდი არ წერია და მაინც აკლდა: ვენდორს დღემდე ბმული
   არ ჰქონდა. მისი ნივთები კატალოგში იფანტებოდა, მაღაზია მთლიანობაში არსად
   ჩანდა, ანუ მას საკუთარი აუდიტორიის მოყვანა არ შეეძლო. სწორედ ეს ბმული
   დგება ინსტაგრამის პროფილში.

   მისამართი `slug`-ით და არა `id`-ით: `vendors/{id}` მფლობელის
   ავტორიზაციის uid-ია, ის არც იკითხება ბმულში და არც საჯაროდ გამოსატანია.
   ერთხელ დამტკიცებული მაღაზიის მისამართი აღარ იცვლება, მაშინაც კი, როცა
   ვენდორი დასახელებას შეასწორებს: გაზიარებული ბმული 404-ზე არ უნდა
   მიდიოდეს.
   ========================================================================== */

const PAGE_SIZE = 12;

export const revalidate = 300;

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const shop = await getVendorBySlug(slug);
  if (!shop) return { title: "მაღაზია ვერ მოიძებნა" };

  const description =
    shop.description?.slice(0, 160) ||
    `${shop.businessName}: საბავშვო პროდუქცია all4kids.ge-ზე.`;

  return {
    title: shop.businessName,
    description,
    alternates: { canonical: absoluteUrl(`/shops/${shop.slug}`) },
    openGraph: {
      title: shop.businessName,
      description,
      url: absoluteUrl(`/shops/${shop.slug}`),
    },
  };
}

export default async function ShopPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);

  const shop = await getVendorBySlug(slug);
  if (!shop) notFound();

  const [{ products, total }, services, settings] = await Promise.all([
    getShopProducts(shop.id, page, PAGE_SIZE),
    getShopServices(shop.id),
    getPlatformSettings(),
  ]);

  const pageCount = Math.ceil(total / PAGE_SIZE);

  /* მიტანა ყიდვის გადაწყვეტილების ნაწილია და არა წვრილმანი: მაღაზია,
     რომელსაც რეგიონებში არაფერი მიაქვს, ამას აქ უნდა ამბობდეს და არა
     კალათაში, სადაც მშობელს უკვე რამდენიმე ნივთი აქვს არჩეული. */
  const terms = deliveryTermsOf(shop, settings.defaultDeliveryFee);
  const delivery =
    terms.tbilisi === null && terms.regions === null
      ? null
      : [
          terms.tbilisi !== null ? `თბილისი ${gel(terms.tbilisi)}` : null,
          terms.regions !== null ? `რეგიონები ${gel(terms.regions)}` : "რეგიონებში არ ზიდავს",
        ]
          .filter(Boolean)
          .join(", ");

  return (
    <Container size="wide" className="py-8">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "მთავარი", path: "/" },
          { name: shop.businessName, path: `/shops/${shop.slug}` },
        ])}
      />

      {/* --- მაღაზიის თავი ---
          ლოგო, დასახელება და ის სამი ფაქტი, რომელიც მყიდველს ყიდვამდე
          აინტერესებს: სად ზიდავს, რა ღირს მიტანა და როგორ დაუკავშირდეს. */}
      <Card className="mb-8 flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:gap-6">
        {shop.logoUrl ? (
          <CloudImage
            src={shop.logoUrl}
            width={160}
            height={160}
            crop="fill"
            alt=""
            className="h-20 w-20 shrink-0 rounded-lg object-cover sm:h-24 sm:w-24"
          />
        ) : (
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-primary-50 sm:h-24 sm:w-24">
            <Package size={28} className="text-primary-300" />
          </span>
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="font-display text-2xl leading-tight font-bold text-gray-900 sm:text-3xl">
              {shop.businessName}
            </h1>
            <p className="tnum text-sm text-gray-500">
              {total} პროდუქტი
              {services.length > 0 && `, ${services.length} სერვისი`}
            </p>
          </div>

          {shop.description && (
            <p className="max-w-2xl text-sm leading-relaxed text-gray-600">
              {shop.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {delivery && (
              <Badge tone="neutral">
                <Truck size={12} />
                {delivery}
              </Badge>
            )}
            {shop.address && (
              <Badge tone="neutral">
                <MapPin size={12} />
                {shop.address}
              </Badge>
            )}
            {shop.contacts.phone && (
              <a
                href={`tel:+995${shop.contacts.phone}`}
                className="tnum inline-flex items-center gap-1 rounded-full bg-secondary-50 px-2.5 py-1 text-xs font-semibold text-secondary-800 transition-colors hover:bg-secondary-100"
              >
                <Phone size={12} />
                {shop.contacts.phone}
              </a>
            )}
          </div>

          {/* იურიდიული იდენტობა წვრილად, მაგრამ არსებობს: მყიდველმა უნდა
              იცოდეს, ვისთან დებს ნასყიდობის ხელშეკრულებას. */}
          {shop.legalName && (
            <p className="text-xs text-gray-500">
              გამყიდველი: {shop.legalName}
              {shop.taxId && `, ს/ნ ${shop.taxId}`}
            </p>
          )}
        </div>
      </Card>

      {services.length > 0 && (
        <section className="mb-10 flex flex-col gap-4">
          <h2 className="font-display text-xl font-bold text-gray-900">სერვისები</h2>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((service) => (
              <ServiceCard key={service.id} service={service} />
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-xl font-bold text-gray-900">პროდუქცია</h2>

        {products.length === 0 ? (
          <EmptyState
            title="პროდუქტი ჯერ არ არის"
            description="მაღაზია ახლა ავსებს ვიტრინას. შემოგვიარეთ მოგვიანებით."
            action={
              <Link
                href="/products"
                className="text-sm font-semibold text-primary-700 hover:text-primary-800"
              >
                მთელი კატალოგის ნახვა
              </Link>
            }
          />
        ) : (
          <div className="flex flex-col gap-8">
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </ul>

            <Pagination
              current={page}
              total={pageCount}
              hrefFor={(next) =>
                next === 1
                  ? `/shops/${shop.slug}`
                  : `/shops/${shop.slug}?page=${next}`
              }
            />
          </div>
        )}
      </section>
    </Container>
  );
}
