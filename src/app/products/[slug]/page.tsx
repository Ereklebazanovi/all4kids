import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ChevronRight,
  ImageOff,
  PackageCheck,
  PackageX,
  Phone,
  ShieldCheck,
  Store,
  TriangleAlert,
  Truck,
} from "lucide-react";
import CloudImage from "@/components/CloudImage";
import JsonLd from "@/components/JsonLd";
import AddToCartButton from "@/components/AddToCartButton";
import ReturnNote from "@/components/ReturnNote";
import RecentlyViewed from "@/components/RecentlyViewed";
import RelatedProducts from "@/components/catalog/RelatedProducts";
import ReviewList from "@/components/reviews/ReviewList";
import Stars from "@/components/reviews/Stars";
import {
  getProductBySlug,
  getProductCategories,
  getVendorPublic,
} from "@/lib/server/catalog";
import { getPlatformSettings } from "@/lib/server/settings";
import { deliveryTermsOf } from "@/lib/delivery";
import { breadcrumbJsonLd, productJsonLd } from "@/lib/jsonld";
import { getReviews } from "@/lib/server/reviews";
import { Container } from "@/components/ui/Surface";
import { gel } from "@/lib/format";
import { photoTintFor } from "@/lib/photo-tint";
import { AGE_GROUPS, genderLabel } from "@/lib/taxonomy";
import { ageTint } from "@/lib/age-tints";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return { title: "პროდუქტი ვერ მოიძებნა" };

  const description = product.description.slice(0, 160);

  /* `images` აქ განზრახ აღარ წერია: ბარათს იმავე საქაღალდის
     `opengraph-image.tsx` ხატავს და Next მას თავად აბამს. ცხადად ჩაწერილი
     სია ფაილურ ვარიანტს გადაფარავდა, ანუ ისევ ნედლი ფოტო წავიდოდა
     სახელისა და ფასის გარეშე, თანაც კვადრატი 1.91:1 ჩარჩოში მოჭრილი. */
  return {
    title: product.name,
    description,
    openGraph: {
      title: product.name,
      description,
    },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  const [vendor, reviews, settings, categories] = await Promise.all([
    getVendorPublic(product.vendorId),
    getReviews(product.id),
    getPlatformSettings(),
    getProductCategories(),
  ]);
  const hasSale = product.salePrice != null;
  const inStock = product.stock > 0;

  /* ასაკი და სქესი. ორივე ბაზაში დიდი ხანია წერია და ბარათზეც ჩანს,
     ამ გვერდზე კი არასდროს დახატულა, ანუ ყიდვის გადაწყვეტილების წერტილში
     მშობელს ზუსტად ის ფაქტი აკლდა, რომლითაც კატალოგში ფილტრავდა.

     ეს უბრალო გამოტოვება არ ყოფილა, ორი გადაწყვეტილება ერთმანეთს
     დაემთხვა. `ProductCard` ასაკის ჩიპს განზრახ მალავს, როცა ასაკის
     ფილტრი ჩართულია (ფილტრისგან განსხვავებული რიცხვი ბარათზე გატეხილ
     ფილტრად იკითხება), ანუ მშობელი, რომელმაც „3-6 წელი" აირჩია, ასაკს
     ვერსად ხედავდა: ბარათზე დამალული იყო, გვერდზე კი არ არსებობდა.
     ბარათის ქცევა უცვლელი რჩება, რადგან მისი მიზეზი ისევ ძალაშია.
     პასუხი იქ უნდა იდგეს, სადაც კითხვაა, ანუ აქ.

     ჩიპები ცალ-ცალკეა და არა ერთ მონაკვეთად შეკრული („1-6 წელი"),
     როგორც ბარათზე. ბადეში მონაკვეთი სწორია, რადგან იქ ერთ სტრიქონს
     ვიწრო ბარათი აქვს. აქ კი ჩიპი იმავე ექვსეულიდანაა, საიდანაც მთავარი
     გვერდის ასაკის ფილტრი, ტონიც იგივე აქვს (`age-tints.ts`), ანუ ვინც
     ვარდისფერ „3-6"-ს დააჭირა, ზუსტად იმავე ვარდისფერ „3-6"-ს ხედავს
     ფასის გვერდით. სწორედ ამისთვის არსებობს ეს ფერები.

     რიგი `AGE_GROUPS`-იდან მოდის და არა დოკუმენტიდან: Firestore-ში მასივი
     იმ რიგითაა ჩაწერილი, რა რიგითაც ვენდორმა მონიშნა. */
  const ages = AGE_GROUPS.filter((group) =>
    product.ageGroups?.includes(group.value)
  );
  /* „უნისექსი" განზრახ არ იწერება: ის პასუხია კითხვაზე, რომელიც არავის
     დაუსვამს, და მხოლოდ ხმაურია იმ სტრიქონში, სადაც ასაკი დგას. */
  const genderText =
    product.gender && product.gender !== "unisex"
      ? genderLabel(product.gender)
      : null;

  /* მიტანის პირობები ყიდვის გადაწყვეტილების ნაწილია და არა წვრილმანი
     ფუტერში: მაღაზია, რომელსაც რეგიონებში არაფერი მიაქვს, ამას აქ უნდა
     ამბობდეს და არა კალათაში, სადაც მშობელს უკვე სამი ნივთი აქვს არჩეული. */
  const delivery = vendor
    ? deliveryTermsOf(vendor, settings.defaultDeliveryFee)
    : null;

  /* გამყიდველის რეკვიზიტები. ნასყიდობა მყიდველსა და ვენდორს შორის იდება,
     ანუ მყიდველმა ყიდვამდე უნდა იცოდეს, ვისთან დებს მას. ძველ ვენდორებს ეს
     ველები არ აქვთ, ამიტომ სია შეიძლება ცარიელი დარჩეს და ბლოკიც არ დაიხატოს. */
  /* კატეგორიის გზა: ჯერ განყოფილება, მერე ქვე-კატეგორია. ორივე იმ
     სიიდან მოდის, რომელსაც კატალოგი ისედაც კითხულობს და ქეშირებულია. */
  const own = categories.find((item) => item.id === product.categoryId);
  const parent = own?.parentId
    ? categories.find((item) => item.id === own.parentId)
    : undefined;
  const trail = [parent, own].filter((item) => item !== undefined);

  const vendorDetails: [string, string][] = [];
  if (vendor?.legalName) {
    vendorDetails.push([
      vendor.legalType === "individual"
        ? "გამყიდველი (ფიზიკური პირი)"
        : "იურიდიული დასახელება",
      vendor.legalName,
    ]);
  }
  if (vendor?.taxId) {
    vendorDetails.push(["საიდენტიფიკაციო კოდი", vendor.taxId]);
  }
  if (vendor?.address) {
    vendorDetails.push(["მისამართი", vendor.address]);
  }

  return (
    <Container className="py-8">
      {/* სტრუქტურირებული მონაცემები: ზუსტად ის ფაქტები, რაც ქვემოთ ისედაც
          წერია. გზაც იგივეა, რაც ნავიგაციაში. */}
      <JsonLd
        data={[
          productJsonLd(product, vendor, own?.name),
          breadcrumbJsonLd([
            { name: "მთავარი", path: "/" },
            { name: "კატალოგი", path: "/products" },
            ...trail.map((item) => ({
              name: item.name,
              path: `/products?category=${item.slug}`,
            })),
            { name: product.name, path: `/products/${product.slug}` },
          ]),
        ]}
      />

      {/* გზა კატეგორიის გავლით და არა პირდაპირ კატალოგში.

          ადრე აქ ორი რგოლი იდგა, „პროდუქტები" და ნივთის სახელი, ანუ
          ერთადერთი გასასვლელი მთელი კატალოგი იყო. ვინც ბოტინკს უყურებს,
          ბოტინკებში უნდა დაბრუნდეს და არა სამასივე ნივთში. */}
      <nav
        aria-label="ნავიგაციის გზა"
        className="mb-6 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-gray-500"
      >
        <Link href="/" className="transition-colors hover:text-gray-800">
          მთავარი
        </Link>
        <ChevronRight size={14} className="shrink-0 text-gray-300" />
        <Link href="/products" className="transition-colors hover:text-gray-800">
          კატალოგი
        </Link>
        {trail.map((item) => (
          <Fragment key={item.id}>
            <ChevronRight size={14} className="shrink-0 text-gray-300" />
            <Link
              href={`/products?category=${item.slug}`}
              className="transition-colors hover:text-gray-800"
            >
              {item.name}
            </Link>
          </Fragment>
        ))}
        <ChevronRight size={14} className="shrink-0 text-gray-300" />
        <span className="truncate text-gray-800">{product.name}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          {/* ფოტოს გარეშე აქ ცარიელი ჩარჩო რჩებოდა: სიმაღლე ნულამდე ეშვებოდა
              და გვერდის ნახევარი უბრალოდ ქრებოდა. ახლა ბარათის იმავე ღია
              ტონში ჩნდება, ანუ სლოტი ჩანს და გვერდი გატეხილი არ არის. */}
          <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
            {product.images[0] ? (
              <CloudImage
                src={product.images[0]}
                width={900}
                height={900}
                crop="fill"
                alt={product.name}
                priority
                className="aspect-square w-full object-cover"
              />
            ) : (
              <div
                className={`flex aspect-square w-full items-center justify-center ${photoTintFor(
                  product.id
                )}`}
              >
                <ImageOff size={56} strokeWidth={1.25} />
              </div>
            )}
          </div>

          {product.images.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {product.images.slice(1).map((image) => (
                <CloudImage
                  key={image}
                  src={image}
                  width={160}
                  height={160}
                  crop="fill"
                  alt=""
                  className="h-20 w-20 rounded-md border border-gray-200 object-cover"
                />
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <h1 className="font-display text-3xl leading-tight font-bold text-gray-900">
              {product.name}
            </h1>

            {/* რეიტინგი სათაურის ქვეშ და არა ბოლოში: ის ყიდვის
                გადაწყვეტილებას ეხება და არა აღწერას. ღილაკი შეფასებების
                სიაზე გადაჰყავს, სადაც ისინი ისედაც ამ გვერდზეა. */}
            {product.ratingCount > 0 && (
              <a
                href="#shefasebebi"
                className="flex w-fit items-center gap-2 text-sm text-gray-600 transition-colors hover:text-gray-900"
              >
                <Stars value={product.ratingAvg} />
                <span className="tnum font-medium text-gray-900">
                  {product.ratingAvg}
                </span>
                <span className="tnum text-gray-500">
                  ({product.ratingCount})
                </span>
              </a>
            )}

            <div className="tnum flex items-baseline gap-3">
              <span className="text-3xl font-bold text-gray-900">
                {gel(hasSale ? product.salePrice! : product.price)}
              </span>
              {hasSale && (
                <s className="text-lg text-gray-400">{gel(product.price)}</s>
              )}
            </div>

            {/* „ამოიწურა" ადრე primary-ში იყო, ანუ ბრენდის ფერში. დიზაინ-
                სისტემაში primary ბრენდი და მთავარი მოქმედებაა და სხვა
                არაფერი, ამიტომ უარყოფითი მდგომარეობა მასში არ უნდა
                ლაპარაკობდეს. მარაგის ამოწურვა არც შეცდომაა და არც საფრთხე,
                უბრალოდ ფაქტია, ამიტომ ნეიტრალურია. მარაგშია კი mint-ია,
                სადაც სემანტიკა ზუსტად ემთხვევა. */}
            <p
              className={`flex items-center gap-1.5 text-sm font-medium ${
                inStock ? "text-mint-600" : "text-gray-600"
              }`}
            >
              {inStock ? (
                <>
                  <PackageCheck size={16} />
                  მარაგშია
                </>
              ) : (
                <>
                  <PackageX size={16} />
                  ამოიწურა
                </>
              )}
            </p>

            {/* ასაკი ფასსა და კალათის ღილაკს შორის დგას და არა აღწერაში:
                სწორედ აქ იღებს მშობელი გადაწყვეტილებას და სწორედ ეს
                კითხვა („ჩემი ბავშვისთვისაა თუ არა") მიჰყავს მას აღწერამდე,
                კომენტარებამდე და უკან კატალოგში. */}
            {(ages.length > 0 || genderText) && (
              <div className="flex flex-wrap items-center gap-2">
                {ages.map((group) => (
                  <span
                    key={group.value}
                    className={`tnum rounded-full px-3 py-1 text-sm font-semibold text-gray-900 ring-1 ${ageTint(
                      group.value
                    )}`}
                  >
                    {group.label}
                  </span>
                ))}
                {/* სქესი ნეიტრალურია: ასაკი აქ მთავარი ფაქტია და ორი
                    ფერადი ჩიპი ერთმანეთს ასუსტებს. */}
                {genderText && (
                  <span className="rounded-full px-3 py-1 text-sm font-medium text-gray-700 ring-1 ring-gray-200">
                    {genderText}
                  </span>
                )}
              </div>
            )}

            {/* უსაფრთხოების გაფრთხილება ასაკის ჩიპების ქვეშ.

                ჩიპის გვერდით ვერ დადგებოდა და ეს გაზომვის საკითხია და არა
                გემოვნების: ველი 120 სიმბოლომდეა, ანუ ტელეფონზე ორ-სამ
                სტრიქონს იკავებს, მრგვალი აბრა კი ერთსტრიქონიანი ფორმაა.
                ამიტომ ის სტრიქონია ჩიპების უშუალოდ ქვემოთ, ისევ ღილაკის
                ზემოთ, ანუ იმავე ბლოკში, სადაც მშობელი წყვეტს.

                ტონი `accent`-ია: დიზაინ-სისტემაში სწორედ ის ნიშნავს
                „ყურადღება", ხოლო `sale` აკრძალულია იმ შემთხვევისთვის,
                როცა რაღაცის გამოკვეთა გვინდა. წვრილი დეტალების შესახებ
                შენიშვნა წითელ განგაშად რომ დახატულიყო, მშობელი
                გაფრთხილებას ნივთის ნაკლად წაიკითხავდა.

                ცარიელზე არაფერი იხატება: არც სათაური, არც ჩარჩო. „ველი
                შეუვსებელია" მშობლისთვის ინფორმაცია არ არის. */}
            {product.safetyWarning && (
              <p className="flex items-start gap-2 rounded-md bg-accent-100 px-3 py-2 text-sm leading-relaxed text-gray-900">
                <TriangleAlert
                  size={16}
                  className="mt-0.5 shrink-0 text-accent-700"
                />
                {product.safetyWarning}
              </p>
            )}

            {/* კომერციული გარანტია. კანონისმიერი უფლებები ამის გარეშეც
                მოქმედებს, ამიტომ ეს ხაზი დაპირებაა და არა შეზღუდვა. */}
            {product.warrantyMonths != null && (
              <p className="flex items-center gap-1.5 text-sm text-gray-600">
                <ShieldCheck size={16} className="text-secondary-600" />
                <span className="tnum">
                  გარანტია {product.warrantyMonths} თვე
                </span>
              </p>
            )}
          </div>

          <AddToCartButton product={product} />

          {delivery && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-gray-200 bg-white p-4">
              <p className="flex items-center gap-2 text-sm font-medium text-gray-900">
                <Truck size={16} className="text-secondary-600" />
                მიტანა ამ მაღაზიიდან
              </p>
              {/* თბილისზეც `null` შეიძლება იყოს: ეს ის მაღაზიაა, რომელმაც
                  მიტანის პირობები ჯერ არ შეავსო. ასეთი ნივთი კალათაში
                  ისედაც ჩერდება, ამიტომ აქ პირდაპირ ვწერთ და მშობელს
                  ტყუილად არ ვატარებთ კალათამდე. */}
              {delivery.tbilisi == null && delivery.regions == null ? (
                <p className="text-sm font-medium text-gray-900">
                  მაღაზიას მიტანის პირობები ჯერ არ მიუთითებია
                </p>
              ) : (
                /* ორი ზონა ორ ხაზად და არა ერთში წერტილით გაყოფილი:
                   ვადის დამატების შემდეგ ერთ სტრიქონში ოთხი ფაქტი ჯდებოდა
                   და ტელეფონზე სამ რიგად იშლებოდა. ვადა თავისივე ზონის
                   გვერდით დგას, თორემ მშობელი ვერ მიხვდებოდა, რომელი
                   რომელს ეკუთვნის. */
                <div className="flex flex-col gap-1">
                  <p className="tnum text-sm text-gray-700">
                    {delivery.tbilisi == null ? (
                      <span className="font-medium text-gray-900">
                        თბილისში არ მიაქვს
                      </span>
                    ) : (
                      <>
                        თბილისში {gel(delivery.tbilisi)}
                        <span className="text-gray-300"> · </span>
                        {delivery.daysTbilisi.exact ? "" : "სავარაუდოდ "}
                        {delivery.daysTbilisi.days} სამუშაო დღე
                      </>
                    )}
                  </p>
                  <p className="tnum text-sm text-gray-700">
                    {delivery.regions == null ? (
                      <span className="font-medium text-gray-900">
                        რეგიონებში არ მიაქვს
                      </span>
                    ) : (
                      <>
                        რეგიონებში {gel(delivery.regions)}
                        <span className="text-gray-300"> · </span>
                        {delivery.daysRegions.exact ? "" : "სავარაუდოდ "}
                        {delivery.daysRegions.days} სამუშაო დღე
                      </>
                    )}
                  </p>
                </div>
              )}
              {/* „100 ლარიდან" და არა „100.00 ₾-დან": სიმბოლოზე მიბმული
                  ბრუნვის სუფიქსი ქართულად უხერხულად იკითხება, სიტყვა კი
                  ჩვეულებრივ იბრუნება. */}
              {delivery.freeOver != null && (
                <p className="tnum text-sm text-mint-700">
                  უფასო მიტანა {delivery.freeOver} ლარიდან
                </p>
              )}
            </div>
          )}

          {/* დაბრუნება მიტანის ბლოკის ქვეშ: ორივე ერთსა და იმავე კითხვას
              ეკუთვნის, „რა მოხდება ყიდვის შემდეგ", და ორივე ღილაკამდე
              უნდა იდგეს. ფასი გადაეცემა, რადგან 30 ლარამდე ნივთზე
              უპირობო დაბრუნება არ მოქმედებს და საერთო ფრაზა სწორედ იაფ
              ნივთზე იქნებოდა სიცრუე. */}
          <ReturnNote price={product.salePrice ?? product.price} />

          {product.description && (
            <div className="flex flex-col gap-2 border-t border-gray-200 pt-6">
              <h2 className="font-display text-base font-semibold text-gray-900">
                აღწერა
              </h2>
              <p className="text-sm leading-relaxed whitespace-pre-line text-gray-700">
                {product.description}
              </p>
            </div>
          )}

          {vendor && (
            <div className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-md bg-secondary-50 text-secondary-600">
                    <Store size={18} />
                  </span>
                  <div>
                    <p className="label-caps text-gray-500">გამყიდველი</p>
                    {/* ბმული მაღაზიის ვიტრინაზე: მყიდველი, რომელსაც ერთი
                        ნივთი მოეწონა, ხშირად იმავე მაღაზიის დანარჩენსაც
                        ათვალიერებს. ეს არის cross-selling-ის ყველაზე იაფი
                        ფორმა და ის ერთი ბმულია. ძველ ვენდორებს `slug` არ
                        აქვთ, ამიტომ სახელი მაშინ უბრალო ტექსტად რჩება. */}
                    {vendor.slug ? (
                      <Link
                        href={`/shops/${vendor.slug}`}
                        className="font-medium text-gray-900 transition-colors hover:text-primary-700"
                      >
                        {vendor.businessName}
                      </Link>
                    ) : (
                      <p className="font-medium text-gray-900">
                        {vendor.businessName}
                      </p>
                    )}
                  </div>
                </div>
                {vendor.contacts.phone && (
                  <a
                    href={`tel:${vendor.contacts.phone}`}
                    className="tnum flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-800 transition-colors hover:border-gray-400 hover:bg-gray-50"
                  >
                    <Phone size={14} />
                    {vendor.contacts.phone}
                  </a>
                )}
              </div>

              {vendorDetails.length > 0 && (
                <dl className="grid gap-x-6 gap-y-2 border-t border-gray-200 pt-4 text-sm sm:grid-cols-[max-content_1fr]">
                  {vendorDetails.map(([label, value]) => (
                    <Fragment key={label}>
                      <dt className="text-gray-500">{label}</dt>
                      <dd className="text-gray-800">{value}</dd>
                    </Fragment>
                  ))}
                </dl>
              )}
            </div>
          )}

          <div id="shefasebebi" className="scroll-mt-24">
            <ReviewList
              reviews={reviews}
              ratingAvg={product.ratingAvg}
              ratingCount={product.ratingCount}
            />
          </div>
        </div>
      </div>

      {/* ორივე ბლოკი ბადის გარეთ დგას და არა მარჯვენა სვეტში: ისინი მთელ
          სიგანეზე იშლება და ბადეს ეკუთვნის, და არა ამ ერთი ნივთის
          აღწერას. რიგიც განზრახია: ჯერ ის, რაც ჩვენ ვთავაზობთ, მერე ის,
          რაც მშობელმა თავად ნახა. */}
      <RelatedProducts product={product} />

      <RecentlyViewed
        id={product.id}
        slug={product.slug}
        name={product.name}
        price={product.price}
        salePrice={product.salePrice}
        image={product.images[0]}
      />
    </Container>
  );
}
