import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  PackageCheck,
  ShieldCheck,
  Truck,
} from "lucide-react";
import {
  getCategoryCounts,
  getLatestProducts,
  getProductCategories,
  getVendorNames,
} from "@/lib/server/catalog";
import ProductCard from "@/components/ProductCard";
import KidArt from "@/components/KidArt";
import { ButtonLink } from "@/components/ui/Button";
import { Container, EmptyState } from "@/components/ui/Surface";
import { AGE_GROUPS, buildCategoryTree } from "@/lib/taxonomy";

export const dynamic = "force-dynamic";

const assurances = [
  {
    icon: ShieldCheck,
    title: "ხარისხი და სანდოობა",
    text: "ჩვენთან წარმოდგენილია მხოლოდ ყურადღებით შერჩეული მაღაზიები და უსაფრთხო პროდუქცია.",
  },
  {
    icon: PackageCheck,
    title: "ერთი კალათა, ბევრი მაღაზია",
    text: "აირჩიეთ ნივთები სხვადასხვა გამყიდველისგან და გადაიხადეთ ერთიანად, ზედმეტი ძალისხმევის გარეშე.",
  },
  {
    icon: Truck,
    title: "პირდაპირი კომუნიკაცია",
    text: "შეძენისთანავე გამყიდველი თავად დაგიკავშირდებათ, რათა მიწოდების დეტალები სწრაფად შეათანხმოთ.",
  },
];


/* კატეგორიების ბარათების ტონები.
   ოთხივე იმავე პალიტრიდანაა, ამიტომ ფერადოვანია და არა ჭრელი.
   mint აქ განზრახ არ არის: ის სტატუსის ფერია (თანხა შემოვიდა, მიტანილია)
   და დეკორაციად გამოყენება მის მნიშვნელობას შლის. */
/* ასაკის ბარათების ფერები.
   თითოეულ საფეხურს თავისი ტონი აქვს: ერთი შეხედვით ჩანს, რომ ესენი
   ცალკეული არჩევანია და არა ერთი გრძელი სია. ბარათი ჩვეულებრივ თეთრია,
   ფერი მხოლოდ მაუსზე და ჩარჩოში ჩნდება, რომ ზოლი არ გაჭრელდეს.

   mint აქ დაშვებულია: სემანტიკურია მისი მაძღარი ბოლო (500-იდან ზემოთ),
   ღია ტონი კი უბრალოდ ზედაპირია. `sale` იმავე წესით, კაშკაშა წითელი
   ბეჯი სხვაა და ღია მარჯნისფერი ფონი სხვა. */
const ageTints: Record<string, string> = {
  "0-1": "hover:bg-mint-50 hover:ring-mint-300 hover:text-mint-800",
  "1-3": "hover:bg-accent-50 hover:ring-accent-300 hover:text-accent-800",
  "3-6": "hover:bg-secondary-50 hover:ring-secondary-300 hover:text-secondary-800",
  "6-9": "hover:bg-berry-50 hover:ring-berry-300 hover:text-berry-800",
  "9-12": "hover:bg-primary-50 hover:ring-primary-300 hover:text-primary-800",
  "12+": "hover:bg-sale-50 hover:ring-sale-300 hover:text-sale-800",
};

const tileTints = [
  "bg-accent-50 border-accent-200 hover:border-accent-400",
  "bg-berry-50 border-berry-200 hover:border-berry-400",
  "bg-primary-50 border-primary-200 hover:border-primary-400",
  "bg-secondary-50 border-secondary-200 hover:border-secondary-400",
];

export default async function Home() {
  const [products, allCategories, vendorNames] = await Promise.all([
    getLatestProducts(8),
    getProductCategories(),
    getVendorNames(),
  ]);

  // ვიტრინაზე მხოლოდ მთავარი განყოფილებები ჩანს, ქვე-კატეგორიები კატალოგშია
  const categories = buildCategoryTree(allCategories).map((node) => node.category);

  // რიცხვები აგრეგაციით: თითო განყოფილებაზე ერთი წაკითხვა და არა მთელი კატალოგი
  const counts = await getCategoryCounts(categories);

  return (
    <>
      {/* --- ვიტრინა ---
          ფონი თეთრია, რომ გვერდმა ამოისუნთქოს. ერთადერთი ფერადი ველი
          ბავშვის უკან დგას: დისკი ილუსტრაციაზე დიდია, ამიტომ ის ფორმად
          იკითხება და არა შემთხვევით ლაქად. */}
      <section className="relative overflow-hidden border-b border-gray-200 bg-white">
        <Container>
          <div className="grid items-end gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:gap-10">
            <div className="flex flex-col items-start pt-12 sm:pt-16 lg:py-20">
              <span
                className="label-caps rise-in rounded-full bg-primary-50 px-3 py-1.5 text-primary-700"
                style={{ animationDelay: "40ms" }}
              >
               საბავშვო ნივთების ყველაზე დიდი არჩევანი


              </span>

              <h1
                className="rise-in mt-5 max-w-xl font-display text-[2.125rem] leading-[1.12] font-bold text-gray-900 sm:text-5xl xl:text-6xl"
                style={{ animationDelay: "120ms" }}
              >
                ყველაფერი ბავშვებისთვის,{" "}
                <span className="text-primary-600">ერთ სივრცეში</span>
              </h1>

              {/* ქოფი შეგნებულად არ ჩამოთვლის კატეგორიებს: კატალოგის შემადგენლობა
                  ვენდორებზეა დამოკიდებული და ტექსტი არ უნდა მოძველდეს.
                  კატეგორიების სახელები მხოლოდ ბაზიდან ირენდერება. */}
              <p
                className="rise-in mt-4 max-w-lg leading-relaxed text-gray-600 sm:mt-5 sm:text-lg"
                style={{ animationDelay: "200ms" }}
              >
                ტანსაცმელი, სათამაშოები, განვითარება და მოვლა. აღმოაჩინეთ წამყვანი ქართული მაღაზიების პროდუქცია, შეაგროვეთ ერთ კალათაში და შეიძინეთ მარტივად.

              </p>

              <div
                className="rise-in mt-7 flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:gap-3"
                style={{ animationDelay: "280ms" }}
              >
                <ButtonLink
                  href="/products"
                  size="lg"
                  className="w-full rounded-full px-7 shadow-sm sm:w-auto"
                >
                  დაიწყე შოპინგი
                </ButtonLink>
                <Link
                  href="/become-partner"
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-gray-300 bg-white/70 px-6 text-base font-medium text-gray-800 transition-colors hover:border-gray-400 hover:bg-white sm:w-auto"
                >
                  გახდი პარტნიორი
                  <ArrowUpRight size={17} />
                </Link>
              </div>
            </div>

            <div
              className="rise-in flex justify-center lg:justify-end"
              style={{ animationDelay: "360ms" }}
            >
              {/* w-fit საჭიროა, რომ დისკი ზუსტად ბავშვზე იყოს დაცენტრებული
                  და არა მთელ სვეტზე. ღია ცისფერია და არა თბილი: ილუსტრაცია
                  თბილ ტონებშია, ამიტომ გრილი ფონი მას წინ წამოსწევს, თბილი
                  კი შეერწყმებოდა და ორივე დაიხუნებოდა. */}
              <div className="relative w-fit">
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-0 left-1/2 h-44 w-44 -translate-x-1/2 rounded-full bg-secondary-100 sm:h-56 sm:w-56 lg:h-80 lg:w-80"
                />
                <KidArt
                  kid={5}
                  priority
                  className="relative h-64 sm:h-80 lg:h-112"
                />
              </div>
            </div>
          </div>
        </Container>
      </section>

      {/* --- ასაკის ზოლი ---
          ადრე აქ კატეგორიების მოძრავი ლენტა იდგა, რომელიც მხოლოდ იმეორებდა
          ზემოთ ნათქვამს. ასაკი კი მშობლის რეალური კითხვაა და პირდაპირ
          გაფილტრულ კატალოგში შეჰყავს. */}
      {/* მზისფერი ზოლი ვიტრინის ცისფერი დისკის შემდეგ: ორი ტონი ერთმანეთს
          ცვლის და გვერდი მონოტონური აღარ არის */}
      <section className="border-b border-accent-200 bg-accent-50">
        <Container className="py-6">
          <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:gap-6">
            <p className="shrink-0 font-display text-base font-semibold text-gray-900">
              რამდენი წლისაა ბავშვი?
            </p>
            {/* ასაკები სუფთა თეთრი ბარათებია: ring თხელ საზღვარს იძლევა,
                ჩრდილი კი მათ ფონიდან წევს. ფერადი კონტური აღარ არის. */}
            <div className="-mx-4 flex gap-2.5 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
              {AGE_GROUPS.map((group) => (
                <Link
                  key={group.value}
                  href={`/products?age=${group.value}`}
                  className={`tnum shrink-0 rounded-full bg-white px-4 py-2 text-sm font-medium text-gray-800 shadow-sm ring-1 ring-gray-200 transition-all hover:-translate-y-0.5 hover:shadow-md ${
                    ageTints[group.value]
                  }`}
                >
                  {group.label}
                </Link>
              ))}
            </div>
          </div>
        </Container>
      </section>

      <Container className="py-12 sm:py-14">
        <div className="flex flex-col gap-14 sm:gap-16">
          {/* --- განყოფილებები --- */}
          {categories.length > 0 && (
            <section className="flex flex-col gap-5">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="label-caps text-primary-600">კატალოგი</p>
                  <h2 className="mt-1 font-display text-2xl font-bold text-gray-900 sm:text-3xl">
                    განყოფილებები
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

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {categories.map((category, index) => {
                  const count = counts.get(category.id) ?? 0;
                  return (
                    <Link
                      key={category.id}
                      href={`/products?category=${category.slug}`}
                      className={`group flex items-center justify-between gap-2 rounded-xl border px-4 py-3.5 transition-colors ${
                        tileTints[index % tileTints.length]
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-gray-900">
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
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          <section className="flex flex-col gap-5">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="label-caps text-primary-600">ახალი ვიტრინაზე</p>
                <h2 className="mt-1 font-display text-2xl font-bold text-gray-900 sm:text-3xl">
                  ბოლოს დამატებული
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
                description="პლატფორმა მზადების პროცესშია და პირველი მაღაზიები უკვე რეგისტრირდებიან."
                action={
                  <ButtonLink href="/become-partner" variant="outline">
                    გახდი პირველი პარტნიორი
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

          <section className="grid gap-7 rounded-xl border border-gray-200 bg-white p-6 sm:grid-cols-3 sm:gap-8 sm:p-10">
            {assurances.map((item, index) => {
              const iconTints = [
                "bg-primary-50 text-primary-600",
                "bg-secondary-50 text-secondary-600",
                "bg-accent-50 text-accent-700",
              ];
              return (
                <div key={item.title} className="flex flex-col gap-2.5">
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${iconTints[index]}`}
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
          </section>

          {/* ერთადერთი მუქი ბლოკი გვერდზე, რიტმისთვის */}
          <section className="flex flex-col items-start gap-6 rounded-xl bg-gray-900 p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-10">
            <div className="max-w-xl">
              <p className="label-caps text-accent-300">პარტნიორებს</p>
              <h2 className="mt-2 font-display text-xl font-bold sm:text-3xl">
                გაყიდეთ all4kids-ზე საკომისიოს გამჭვირვალე პირობებით
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-gray-300">
                თქვენი პანელი, თქვენი შეკვეთები, ფინანსური ჟურნალი და ზუსტი
                ინფორმაცია იმის შესახებ, რა თანხა და როდის მოგერიცხებათ.
              </p>
            </div>
            <ButtonLink
              href="/become-partner"
              size="lg"
              className="w-full shrink-0 rounded-full px-7 sm:w-auto"
            >
              განაცხადის გაგზავნა
            </ButtonLink>
          </section>
        </div>
      </Container>
    </>
  );
}
