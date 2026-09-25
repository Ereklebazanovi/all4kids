import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Gift,
  ImageOff,
  PackageCheck,
  ShieldCheck,
  Truck,
} from "lucide-react";
import {
  getCategoryCounts,
  getCategoryCovers,
  getLatestProducts,
  getProductCategories,
  getVendorNames,
} from "@/lib/server/catalog";
import { getSiteCopy } from "@/lib/server/copy";
import CloudImage from "@/components/CloudImage";
import JsonLd from "@/components/JsonLd";
import ProductCard from "@/components/ProductCard";
import KidArt from "@/components/KidArt";
import Marquee from "@/components/Marquee";
import AgePicker from "@/components/AgePicker";
import GenderPicker from "@/components/GenderPicker";
import { ButtonLink } from "@/components/ui/Button";
import { Container, EmptyState } from "@/components/ui/Surface";
import { siteJsonLd } from "@/lib/jsonld";
import { buildCategoryTree } from "@/lib/taxonomy";

/**
 * მთავარი გვერდი წინასწარ იწყობა და ხუთ წუთში ერთხელ ახლდება.
 *
 * აქამდე აქ `force-dynamic` ეწერა, ანუ **ყოველი ვიზიტორი ცალკე კითხულობდა
 * ბაზას**: ბოლო რვა პროდუქტი, კატეგორიები, ვენდორები, რვა აგრეგაცია და რვა
 * გარეკანი, დაახლოებით ოცდაათი წაკითხვა ერთ ადამიანზე. ათასი ვიზიტორი
 * დღიური ლიმიტის ნახევარი იყო, თუმცა ყველა ერთსა და იმავე ეკრანს ხედავს.
 *
 * ახლა გვერდი ერთხელ იწყობა და მზა HTML-ად მიდის ყველასთან. ბაზას მხოლოდ
 * მაშინ მიაკითხავს, როცა ვადა გავა და ვინმე შემოვა, ანუ ხარჯი ტრაფიკს
 * აღარ მიჰყვება.
 *
 * რატომ 300 და არა მეტი: ვენდორი ახალ პროდუქტს დებს და ვიტრინაზე მისი
 * გამოჩენა ხუთ წუთზე მეტ ხანს არ უნდა დააყოვნოს, თორემ „არ მუშაობს"
 * იფიქრებს.
 *
 * ერთი შედეგი, რომელიც უნდა იცოდე: ბილდისას Next ამ გვერდს ნამდვილად
 * არენდერებს, ანუ ბილდს Firestore-თან წვდომა სჭირდება. ლოკალურად ეს
 * `.env.local`-იდან მოდის, Vercel-ზე გარემოს ცვლადებიდან.
 */
export const revalidate = 300;

/* სამივე ჩანაწერი შესრულებად დაპირებას ამბობს და არა განწყობას.
   ადრე მესამე „პირდაპირი კომუნიკაცია" ერქვა და ჰპირდებოდა, რომ ყიდვის
   შემდეგ გამყიდველი თავად დარეკავდა. ამას პლატფორმა ვერ უზრუნველყოფს:
   ვენდორს შეტყობინება მიდის, ზარი კი მასზეა. აიქონიც სატვირთო იდგა, ანუ
   სურათი მიტანაზე ლაპარაკობდა და წარწერა სულ სხვა რამეზე. ახლა სამივე
   ისეთ რამეს ამბობს, რაც ეკრანზე ნამდვილად ჩანს. */
const assurances = [
  {
    icon: ShieldCheck,
    title: "შემოწმებული მაღაზიები",
    text: "ყველა მაღაზია ადმინისტრაციის დადასტურებას გადის, ანუ იცით, ვისგან ყიდულობთ.",
  },
  {
    icon: PackageCheck,
    title: "ერთი კალათა, ბევრი მაღაზია",
    text: "აირჩიეთ ნივთები სხვადასხვა მაღაზიიდან და გადაიხადეთ ერთხელ, ერთი კალათიდან.",
  },
  {
    icon: Truck,
    title: "მიტანის პირობები წინასწარ",
    text: "ყიდვამდე ხედავთ, მიიტანს თუ არა მაღაზია ნივთს თქვენს ქალაქში და რა ღირს მიტანა.",
  },
];


/* კატეგორიების ბარათების ტონები.
   ხუთივე იმავე პალიტრიდანაა, ამიტომ ფერადოვანია და არა ჭრელი.
   mint აქ განზრახ არ არის: ის სტატუსის ფერია (თანხა შემოვიდა, მიტანილია)
   და დეკორაციად გამოყენება მის მნიშვნელობას შლის. სწორედ ამ ადგილისთვის
   გაჩნდა `leaf`: მწვანე, რომელიც ვიტრინას ათბობს და სტატუსს არაფერს
   ჰპირდება.

   საფეხური 100-ია და არა 50. 50 ერთი შეხედვით სწორი არჩევანი იყო, „ღია
   ზედაპირი", მაგრამ მისი სიჯერე 0.04-0.08-ია, ანუ თვალისთვის ის თეთრია.
   ხუთი უხილავი ტონი ზუსტად იმდენივე ფერს იძლევა, რამდენსაც ხუთი თეთრი
   ბარათი. 100 ზღვარს გადის და ბადე მართლა ფერადი ხდება. */
const tileTints = [
  "bg-accent-100 border-accent-300 hover:border-accent-500",
  "bg-leaf-100 border-leaf-300 hover:border-leaf-500",
  "bg-berry-100 border-berry-300 hover:border-berry-500",
  "bg-primary-100 border-primary-300 hover:border-primary-500",
  "bg-secondary-100 border-secondary-300 hover:border-secondary-500",
];

/* ტონი კატეგორიის id-ზეა მიბმული და არა სიაში პოზიციაზე.
   პოზიციაზე მიბმულს ერთი ნაკლი აქვს: ადმინი კატეგორიებს გადაალაგებს ან
   ერთს დაამატებს და მთელი ვიტრინა ფერს იცვლის. id არ იცვლება, ანუ
   „სათამაშოები" სამუდამოდ იმავე ტონში რჩება და ვიზუალური მეხსიერება მუშაობს. */
function tintFor(categoryId: string): string {
  let sum = 0;
  for (let i = 0; i < categoryId.length; i += 1) {
    sum = (sum * 31 + categoryId.charCodeAt(i)) % 9973;
  }
  return tileTints[sum % tileTints.length];
}

export default async function Home() {
  const [products, allCategories, vendorNames, copy] = await Promise.all([
    getLatestProducts(8),
    getProductCategories(),
    getVendorNames(),
    getSiteCopy(),
  ]);

  // ვიტრინაზე მხოლოდ მთავარი განყოფილებები ჩანს, ქვე-კატეგორიები კატალოგშია
  const categories = buildCategoryTree(allCategories).map((node) => node.category);

  /* რიცხვები აგრეგაციით და გარეკანები `limit(1)`-ით: თითო განყოფილებაზე
     თითო კითხვა და არა მთელი კატალოგი. ორივე ერთდროულად მიდის. */
  const [counts, covers] = await Promise.all([
    getCategoryCounts(categories),
    getCategoryCovers(categories),
  ]);

  return (
    <>
      {/* ვინ ვართ და როგორ გვეძებენ. მთავარ გვერდზე და არა ყველგან:
          `Organization`-ს Google სწორედ აქ ეძებს, ხოლო ძებნის ველი
          შედეგებში მხოლოდ საიტის ფესვს მიება. */}
      <JsonLd data={siteJsonLd()} />

      {/* --- ვიტრინა ---
          ფონი თეთრია, რომ გვერდმა ამოისუნთქოს. ერთადერთი ფერადი ველი
          ბავშვის უკან დგას: დისკი ილუსტრაციაზე დიდია, ამიტომ ის ფორმად
          იკითხება და არა შემთხვევით ლაქად. */}
      <section className="arc-b relative overflow-hidden bg-white pb-10 sm:pb-12">
        <Container>
          {/* სვეტების პროპორცია ტექსტისა და ილუსტრაციის რეალურ სიგანეს მიჰყვება.
              ადრე 1.15fr იყო, ტექსტი კი შიგნით max-w-lg-ით 512 პიქსელზე
              იჭრებოდა: სვეტის ბოლო და ილუსტრაციის დასაწყისი ერთმანეთს ვერ
              ხვდებოდა და შუაში დაახლოებით 380 პიქსელი ცარიელი რჩებოდა. */}
          <div className="grid items-end gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:gap-8">
            <div className="flex flex-col items-start pt-10 sm:pt-12 lg:py-12">
              {/* ჭიპი ნეიტრალურია და არა იასამნისფერი. სათაურის ფერადი
                  სტრიქონი მის ზუსტად ქვემოთ დგას: ორივე რომ იასამნისფერი
                  იყო, ერთმანეთს ასუსტებდნენ. ახლა ფერი მხოლოდ სათაურზეა
                  და უფრო ძლიერად ისმის. */}
              <span
                className="label-caps rise-in rounded-full bg-gray-100 px-3 py-1.5 text-gray-700"
                style={{ animationDelay: "40ms" }}
              >
                {/* ადრე „ყველაზე დიდი არჩევანი" წერდა, კატალოგი კი ჯერ
                    იმდენად პატარაა, რომ ამ განცხადებას რიცხვი არ უჭერს მხარს.
                    სუპერლატივი, რომელიც მომხმარებელს იმავე წამში უარყოფს,
                    სანდოობას აკლებს და არა მატებს. */}
                ქართული მარკეტპლეისი
              </span>

              {/* მეორე სტრიქონი ცალკე ბლოკია და არა შემთხვევითი გადატანა.
                  ადრე სათაური 60 პიქსელზე თავად იწყვებოდა მძიმის შემდეგ და
                  სად გაიწყვეტდა, ეკრანის სიგანეზე იყო დამოკიდებული. */}
              <h1
                className="rise-in mt-5 max-w-xl font-display text-[2rem] leading-[1.15] font-bold text-gray-900 sm:text-[2.5rem] xl:text-5xl"
                style={{ animationDelay: "120ms" }}
              >
                {copy.heroTitleLine1}
                <span className="block text-primary-600">{copy.heroTitleLine2}</span>
              </h1>

              {/* ქოფი შეგნებულად არ ჩამოთვლის კატეგორიებს: კატალოგის შემადგენლობა
                  ვენდორებზეა დამოკიდებული და ტექსტი არ უნდა მოძველდეს.
                  კატეგორიების სახელები მხოლოდ ბაზიდან ირენდერება. */}
              <p
                className="rise-in mt-4 max-w-lg leading-relaxed text-gray-600 sm:text-lg"
                style={{ animationDelay: "200ms" }}
              >
                {copy.heroSubtitle}
              </p>

              <div
                className="rise-in mt-6 flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:gap-3"
                style={{ animationDelay: "280ms" }}
              >
                <ButtonLink
                  href="/products"
                  size="lg"
                  className="w-full rounded-full px-7 shadow-sm sm:w-auto"
                >
                  დაიწყეთ ყიდვა
                </ButtonLink>
                <Link
                  href="/become-partner"
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-gray-300 bg-white/70 px-6 text-base font-medium text-gray-800 transition-colors hover:border-gray-400 hover:bg-white sm:w-auto"
                >
                  გახდით პარტნიორი
                  <ArrowUpRight size={17} />
                </Link>
              </div>
            </div>

            {/* ილუსტრაცია სვეტში დაცენტრებულია და არა მარჯვენა კიდეზე
                მიწებებული. ფიგურა სვეტზე ორჯერ ვიწროა, ამიტომ `justify-end`
                მთელ სიცარიელეს ერთ მხარეს, ტექსტთან აგროვებდა. */}
            <div
              className="rise-in flex justify-center"
              style={{ animationDelay: "360ms" }}
            >
              {/* w-fit საჭიროა, რომ დისკი ზუსტად ბავშვზე იყოს დაცენტრებული
                  და არა მთელ სვეტზე. ღია ცისფერია და არა თბილი: ილუსტრაცია
                  თბილ ტონებშია, ამიტომ გრილი ფონი მას წინ წამოსწევს, თბილი
                  კი შეერწყმებოდა და ორივე დაიხუნებოდა.

                  ფენები და არა ერთი დისკი. სიმშრალის ერთი მიზეზი ის იყო, რომ
                  გვერდზე არსად არაფერი არაფრის უკან არ იდგა: ყველაფერი ერთ
                  სიბრტყეზე იყო და თეთრი თეთრზე ეწყო. სამი ზომის ფორმა
                  ერთმანეთის უკან სიღრმეს იძლევა გრადიენტისა და ჩრდილის
                  გარეშე, რომლებსაც ეს პროექტი განზრახ არიდებს.

                  პატარა წერტილები `accent` და `leaf`-ია: ორივე მხოლოდ
                  დეკორატიულია და სტატუსს ვერ აღნიშნავს.

                  დიდი დისკები განზრახ რჩება ცისფერი. მწვანე წერტილი პატარაა,
                  ანუ ვიტრინას ათბობს ისე, რომ ილუსტრაციას ფონში არ ერევა:
                  მთელი დისკის გამწვანება სწორედ იმ შერწყმას გამოიწვევდა,
                  რისთვისაც ეს ფენები ცისფერი შეირჩა. */}
              <div className="relative w-fit">
                <span
                  aria-hidden
                  className="drift-slow pointer-events-none absolute -top-4 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full bg-secondary-100 sm:h-64 sm:w-64 lg:h-88 lg:w-88"
                />
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-0 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-secondary-200 sm:h-52 sm:w-52 lg:h-72 lg:w-72"
                />
                <span
                  aria-hidden
                  className="drift pointer-events-none absolute right-0 top-8 h-3 w-3 rounded-full bg-accent-400 sm:h-4 sm:w-4 lg:top-12"
                />
                <span
                  aria-hidden
                  className="drift-slow pointer-events-none absolute bottom-10 left-0 h-5 w-5 rounded-full bg-leaf-400 sm:h-7 sm:w-7"
                />
                <KidArt
                  kid={5}
                  priority
                  className="relative h-56 sm:h-72 lg:h-96"
                />
              </div>
            </div>
          </div>

          {/* --- ასაკის არჩევანი ---
              ადრე ეს ცალკე ყვითელი ზოლი იყო ვიტრინის ქვემოთ. ორი პრობლემა
              ჰქონდა. პირველი, `bg-accent-50` პლუს `border-accent-200`
              დიზაინ-სისტემაში `Notice tone="pending"`-ს ნიშნავს, ანუ
              ნავიგაცია გამაფრთხილებელი შეტყობინების ენით ლაპარაკობდა.
              მეორე, ცალკე სექცია მთელ ეკრანს ჭამდა და ლეპტოპზე კატალოგს
              ხედვის ქვემოთ ისროდა.

              ახლა ვიტრინის შიგნითაა, გამყოფი ხაზით. ასაკი მშობლის მთავარი
              ფილტრია, ამიტომ მთავარ ეკრანზე უნდა იდგეს და არა მის ქვემოთ. */}
          <div className="flex flex-col gap-4 border-t border-gray-200 py-5">
            <AgePicker />
            <GenderPicker />
          </div>
        </Container>
      </section>

      {/* --- მორბენალი სტრიქონი ---
          მხოლოდ აქ და არსად სხვაგან: ვადიანი ამბავი მთავარ გვერდზე ეუბნება
          ადამიანს „ახლა ეს ხდება", კატალოგში ან კალათაში კი იმ საქმეს უშლის
          ხელს, რომლის შუაშიც ის დგას.

          ადგილი ვიტრინის ქვემოთაა და არა ჰედერის ქვეშ. ზედა ზოლი უკვე
          არსებობს (ცისფერი, ბრენდის დაპირებებით) და ყველა გვერდზე დგას;
          მის ქვეშ მესამე ზოლის ჩადება გვერდის თავს სამსართულიან ბანერად
          აქცევდა. აქ კი მას მეორე საქმეც აქვს: თეთრ ვიტრინასა და
          განყოფილებებს შორის ჰორიზონტალური ბიჯი დგება, რაც გვერდის
          „ერთმანეთზე დაწყობილი ფილების" რიტმს არღვევს.

          ცარიელ სიაზე კომპონენტი `null`-ს აბრუნებს, ანუ ზოლი არ არსებობს. */}
      <Marquee items={copy.marqueeItems} />

      <Container className="py-12 sm:py-14">
        <div className="flex flex-col gap-14 sm:gap-16">
          {/* --- განყოფილებები --- */}
          {categories.length > 0 && (
            <section className="flex flex-col gap-5">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="label-caps text-primary-600">კატალოგი</p>
                  <h2 className="mt-1 font-display text-2xl font-bold text-gray-900 sm:text-3xl">
                    {copy.categoriesSectionTitle}
                  </h2>
                </div>
                <Link
                  href="/products"
                  className="flex shrink-0 items-center gap-1 text-sm font-medium text-secondary-700 hover:text-secondary-800"
                >
                  ყველას ნახვა
                  <ArrowRight size={14} />
                </Link>
              </div>

              {/* ბარათებს ფოტო აქვთ და არა მხოლოდ ფერი.
                  ბრტყელი ფერადი ოთხკუთხედების რიგი ზუსტად ფოტოებიანი
                  პროდუქტების ბადეს ზემოთ იდგა და სექცია დაუმთავრებელი
                  ჩანდა. ფოტო ბაზიდან მოდის: განყოფილებაში ბოლოს დამატებული
                  ნივთი. ფერი არ გამქრალა, ის ახლა ჩარჩოსა და წარწერის
                  ზოლშია, ანუ განყოფილებები ერთმანეთისგან ისევ გაირჩევა. */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {categories.map((category) => {
                  const count = counts.get(category.id) ?? 0;
                  const cover = covers.get(category.id);
                  return (
                    <Link
                      key={category.id}
                      href={`/products?category=${category.slug}`}
                      className={`group flex flex-col overflow-hidden rounded-2xl border transition-all duration-200 hover:-translate-y-1 hover:shadow-md ${tintFor(
                        category.id
                      )}`}
                    >
                      <div className="relative aspect-4/3 overflow-hidden bg-white">
                        {cover ? (
                          <CloudImage
                            src={cover}
                            width={480}
                            height={360}
                            crop="fill"
                            alt=""
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                          />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center text-gray-300">
                            <ImageOff size={22} strokeWidth={1.5} />
                          </span>
                        )}
                      </div>

                      {/* სახელი ორ სტრიქონამდე იშლება და არ იჭრება.
                          მოჭრილი „დღესასწაული და საჩუქრე..." ბარათზე
                          შეცდომად იკითხებოდა და არა დიზაინად. */}
                      <div className="flex items-center justify-between gap-2 px-3.5 py-3">
                        <span className="min-w-0">
                          <span className="block text-sm leading-snug font-medium text-gray-900">
                            {category.name}
                          </span>
                          <span className="tnum mt-0.5 block text-xs text-gray-500">
                            {count > 0 ? `${count} ნივთი` : "მალე"}
                          </span>
                        </span>
                        <ArrowRight
                          size={15}
                          className="shrink-0 text-gray-300 transition-all group-hover:translate-x-0.5 group-hover:text-primary-500"
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          <section className="flex flex-col gap-5">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="label-caps text-primary-600">სიახლეები</p>
                <h2 className="mt-1 font-display text-2xl font-bold text-gray-900 sm:text-3xl">
                  {copy.latestProductsSectionTitle}
                </h2>
              </div>
              <Link
                href="/products"
                className="flex shrink-0 items-center gap-1 text-sm font-medium text-secondary-700 hover:text-secondary-800"
              >
                ყველას ნახვა
                <ArrowRight size={14} />
              </Link>
            </div>

            {products.length === 0 ? (
              <EmptyState
                title="პროდუქტები მალე დაემატება"
                description="პლატფორმა ახლა იწყებს მუშაობას და პირველი მაღაზიები უკვე რეგისტრირდებიან."
                action={
                  <ButtonLink href="/become-partner" variant="outline">
                    გახდით პირველი პარტნიორი
                  </ButtonLink>
                }
              />
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    vendorName={vendorNames.get(product.vendorId)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* --- „გაჩუქება და ძებნა" დაფის სექცია ---
              დაფას საკუთარი გვერდი აქვს (`/community`), მთავარ გვერდზე კი
              აქამდე არსად არ ჩანდა და ვიზიტორმა მისი არსებობა უბრალოდ არ
              იცოდა. ტონად `leaf` აქვს, კომუნიტის „ჩუქება" ბეჯის ტონის
              იმეორებს და `mint`-ს ვერ ეხება, სტატუსის ფერს რომ არ დაეკარგოს
              მნიშვნელობა. */}
          <section className="flex flex-col gap-5 rounded-3xl border border-leaf-300 bg-leaf-100 p-6 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-8">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-leaf-700">
                <Gift size={22} />
              </span>
              <div>
                <p className="label-caps text-leaf-700">გაზიარების სივრცე</p>
                <h2 className="mt-1 font-display text-xl font-bold text-gray-900 sm:text-2xl">
                  {copy.communityTitle}
                </h2>
                <p className="mt-2 max-w-lg text-sm leading-relaxed text-gray-700">
                  {copy.communityDescription}
                </p>
              </div>
            </div>
            <ButtonLink
              href="/community"
              variant="outline"
              className="w-full shrink-0 rounded-full border-leaf-400 bg-white sm:w-auto"
            >
              ყველა განცხადება
              <ArrowRight size={15} />
            </ButtonLink>
          </section>
        </div>
      </Container>

      {/* --- დაპირებების ზოლი ---
          ადრე ეს თეთრი ბარათი იყო ღია ნაცრისფერ ფონზე, ანუ გვერდის მესამე
          თითქმის თეთრი ზედაპირი. სიმშრალის ერთი მიზეზი სწორედ ის იყო, რომ
          მთელ გვერდს ერთი და იგივე ტემპერატურა ჰქონდა და თვალს არსად არ
          ჰქონდა შესვენება.

          ახლა კიდიდან კიდემდე გადის და ლურჯია, არა იასამნისფერი. ეს გვერდის
          ყველაზე დიდი ფერადი ზედაპირია: იასამნისფრად ის ბრენდის ფერს ისედაც
          ჭარბ გვერდზე კიდევ ერთხელ იმეორებდა. ლურჯი მეორე ოჯახს შემოაქვს,
          ანუ გვერდი ორ ტონზე დგას და არა ერთზე, და სწორედ ეს ქმნის
          ჰაეროვნებას.

          როლები არ ერევა: ლურჯი აქ ზედაპირია და არა მოქმედება. მთავარი
          ღილაკი იასამნისფერი რჩება. */}
      <section className="arc-t arc-b relative overflow-hidden bg-secondary-50 py-4">
        <Container className="py-12 sm:py-14">
          <div className="grid gap-7 sm:grid-cols-3 sm:gap-8">
            {assurances.map((item, index) => {
              /* სამი ხატულა, სამი ტონი. ადრე სამივე თეთრ ფილაზე იჯდა და
                 ზოლი ერთფეროვანი იყო: ლურჯ ფონზე თეთრი კვადრატი ფორმას
                 ვერ იძლევა, მხოლოდ ხვრელს.

                 ტონები სამი სხვადასხვა ღერძიდანაა და მეზობლები არსად
                 ემსგავსებიან. სამივე წყვილი გაზომილია და AA-ს გადის
                 (5.97, 6.37, 6.35), იხილეთ `contrast-check.mjs`. */
              const iconTints = [
                "bg-leaf-100 text-leaf-700",
                "bg-berry-100 text-berry-700",
                "bg-accent-100 text-accent-800",
              ];
              return (
                <div key={item.title} className="flex flex-col gap-2.5">
                  <span
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl ${iconTints[index]}`}
                  >
                    <item.icon size={20} />
                  </span>
                  <p className="font-display text-base font-semibold text-gray-900">
                    {item.title}
                  </p>
                  <p className="text-sm leading-relaxed text-gray-600">
                    {item.text}
                  </p>
                </div>
              );
            })}
          </div>
        </Container>
      </section>

      <Container className="py-12 sm:py-14">
        {/* ერთადერთი მუქი ბლოკი გვერდზე, რიტმისთვის */}
        <section className="relative flex flex-col items-start gap-6 overflow-hidden rounded-3xl bg-gray-900 p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-10">
          {/* ორი ფორმა მუქ ზედაპირზე: ბლოკი კვადრატულ ლაქად აღარ იკითხება.
              ტონები დაბალი გამჭვირვალობითაა, ანუ ისინი მუქ ფონს ანათებენ
              და არა ფერავენ. */}
          <span
            aria-hidden
            className="drift-slow pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-primary-500/20"
          />
          <span
            aria-hidden
            className="drift pointer-events-none absolute -bottom-24 right-32 h-40 w-40 rounded-full bg-leaf-500/10"
          />
          <div className="relative max-w-xl">
            <p className="label-caps text-accent-300">პარტნიორებს</p>
            <h2 className="mt-2 font-display text-xl font-bold sm:text-3xl">
              გაყიდეთ all4kids-ზე საკომისიოს გამჭვირვალე პირობებით
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-gray-300">
              საკუთარი პანელი, შეკვეთების სია და ფინანსური ჟურნალი, სადაც
              ყოველი ჩარიცხვა და საკომისიო ცალკე წერია.
            </p>
          </div>
          <ButtonLink
            href="/become-partner"
            size="lg"
            className="relative w-full shrink-0 rounded-full px-7 sm:w-auto"
          >
            განაცხადის გაგზავნა
          </ButtonLink>
        </section>
      </Container>
    </>
  );
}
