import Link from "next/link";
import { ImageOff } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import Stars from "@/components/reviews/Stars";
import { cn } from "@/lib/cn";
import { gel } from "@/lib/format";
import { photoTintFor } from "@/lib/photo-tint";
import { ageRangeLabel } from "@/lib/taxonomy";
import type { Product } from "@/types";

/**
 * პროდუქტის ბარათი კატალოგსა და ვიტრინაზე.
 *
 * ბადე ერთფეროვნად იკითხებოდა და მიზეზი ის აღმოჩნდა, რომ **ტექსტის სვეტი
 * ხუთსტრიქონიან აბზაცად იყო აწყობილი**: მაღაზია, სახელი, ასაკის ნაცრისფერი
 * კუბიკი, ფასი და მარაგი, ყველა თითქმის ერთი ზომისა და ერთი ტონის. ოცი
 * ბარათი ეკრანზე ოც ერთნაირ ნაცრისფერ აბზაცს ნიშნავდა.
 *
 * ბაზამ აჩვენა, სად იყო რეალური სიმშრალე (289 დამტკიცებული პროდუქტი):
 * ფოტო აქვს 95 პროცენტს, ასაკი 100-ს, ფასდაკლება მხოლოდ 12-ს, შეფასება კი
 * ჯერ არცერთს. ანუ ერთადერთი, რაც ყველა ბარათზე მეორდებოდა, ასაკის
 * ნაცრისფერი კუბიკი იყო, ხოლო ვარსკვლავების ბლოკი, რომელიც იერარქიაში
 * ადგილს იკავებდა, პრაქტიკაში არასდროს ხატულა.
 *
 * სამი ცვლილება, სამივე იერარქიაზე და არა დეკორაციაზე:
 *
 * 1. ასაკი ფოტოზე ავიდა. ის კატალოგში მთავარი ფილტრია, ანუ ინფორმაციაა და
 *    არა წვრილმანი, ხოლო ტექსტის სვეტიდან გასვლით ბადემ ის ოცი ერთნაირი
 *    კუბიკი დაკარგა, რომელიც სიმშრალეს ქმნიდა. ფერს არ იღებს: ეს
 *    გადაწყვეტილება ორჯერ იქნა მიღებული (`AgePicker.tsx`) და ექვსი ტონი
 *    ბადეს აჭრელებდა.
 *
 * 2. ფასი გახდა ბარათის ყველაზე ძლიერი ელემენტი. ადრე ის სახელზე ორი
 *    პიქსელით დიდი იყო, ანუ მაღაზიაში ფასს ვერ პოულობდი თვალით.
 *
 * 3. ფასდაკლებულ ფასს `sale` ტონი აქვს. ადრე განსხვავება მხოლოდ კუთხეში
 *    მდგარი ბეჯი იყო, ახლა კი 12 პროცენტი ბადეში თავად ფასითაც გამოირჩევა.
 *
 * მაღაზიის სახელი სახელის ქვემოთ ჩამოვიდა: პირველი წაკითხვა ნივთს ეკუთვნის,
 * მაგრამ მრავალვენდორიან კატალოგში მყიდველმა უნდა იცოდეს, ვისგან ყიდულობს.
 */
export default function ProductCard({
  product,
  vendorName,
  ageFiltered = false,
}: {
  product: Product;
  /** მრავალვენდორიან კატალოგში მყიდველმა უნდა იცოდეს, ვისგან ყიდულობს */
  vendorName?: string;
  /**
   * მოქმედებს თუ არა ასაკის ფილტრი. ასეთ დროს ჩიპი არ იხატება.
   *
   * ეს რეალურ ჩივილზე გაკეთდა და მიზეზი ღირს დამახსოვრებას. მშობელი
   * ირჩევს „1-3 წელი"-ს, კატალოგი 109 სწორ პროდუქტს აბრუნებს, ბარათებზე
   * კი წერია „0-3", „1-6" და „1-12": 109-იდან 75-ზე ფილტრისგან
   * განსხვავებული რიცხვი დგას. შედეგი სწორია (სამივე მართლაც მოიცავს
   * 1-3-ს), მაგრამ ეკრანი გატეხილ ფილტრად იკითხება.
   *
   * ჩიპი პასუხობს კითხვას „რომელი ასაკისთვისაა ეს". როცა ფილტრი უკვე
   * ჩართულია, ამ კითხვას მშობელმა თავად უპასუხა, ანუ ჩიპი აღარაფერს
   * ამბობს და მხოლოდ ეწინააღმდეგება არჩევანს. ფილტრის გარეშე ის ისევ
   * ჩანს, სადაც ის მართლა ინფორმაციაა.
   */
  ageFiltered?: boolean;
}) {
  const hasSale = product.salePrice != null;
  const soldOut = product.stock === 0;
  const lowStock = !soldOut && product.stock <= 3;
  const age = ageFiltered ? null : ageRangeLabel(product.ageGroups);

  // ფასდაკლების პროცენტი კონკრეტულია, სიტყვა „ფასდაკლება" კი არაფერს ამბობს
  const discount = hasSale
    ? Math.round((1 - product.salePrice! / product.price) * 100)
    : 0;

  return (
    <Link
      href={`/products/${product.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white transition-all hover:border-gray-300 hover:shadow-md"
    >
      {/* ფოტოს არსებობისას ფონს მნიშვნელობა არ აქვს, სურათი მთლიანად ფარავს.
          ფოტოს გარეშე კი ეს ფონი ერთადერთი, რაც ჩანს, ამიტომ ის ღია ტონია. */}
      <div
        className={cn(
          "relative aspect-square overflow-hidden",
          product.images[0] ? "bg-gray-100" : photoTintFor(product.id)
        )}
      >
        {product.images[0] ? (
          <CloudImage
            src={product.images[0]}
            width={480}
            height={480}
            crop="fill"
            alt={product.name}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          /* ფოტოს გარეშე ბარათი გატეხილი არ უნდა ჩანდეს.
             აიქონს ფერს არ ვაძლევთ: ის მშობლის ტონს იმემკვიდრეობს, ანუ
             ფონთან ყოველთვის ერთ ოჯახშია. */
          <div className="flex h-full w-full items-center justify-center">
            <ImageOff size={28} strokeWidth={1.5} />
          </div>
        )}

        {discount > 0 && !soldOut && (
          <span className="tnum absolute left-2.5 top-2.5 rounded-full bg-sale-600 px-2.5 py-1 text-xs font-semibold text-white">
            -{discount}%
          </span>
        )}

        {/* ასაკი ფოტოს ქვედა კიდეზე. თეთრი ნახევრადგამჭვირვალე ბალიში
            საჭიროა იმიტომ, რომ ფოტო ნებისმიერი ტონის შეიძლება იყოს და
            ერთფერიან ნაცრისფერზე წარწერა ხან იკითხებოდა, ხან არა.

            ამოწურულზე არ ჩანს: იქ მთელ ფოტოს თეთრი ფარდა ადევს და ჩიპი
            მის ქვეშ ჭუჭყად გამოიყურებოდა. */}
        {age && !soldOut && (
          <span className="tnum absolute bottom-2.5 left-2.5 rounded-full bg-white/90 px-2.5 py-1 text-xs font-medium text-gray-700 shadow-xs">
            {age}
          </span>
        )}

        {/* მარაგის ნაშთი ფოტოზეა და არა ფასის ქვეშ. ეს ბადის რიგის
            გასწორებაა: `mt-auto` ფასის ბლოკს ბარათის ძირში აჭერს, ანუ
            როცა ქვემოთ კიდევ ერთი სტრიქონი ჩნდებოდა, ამ ერთი ბარათის ფასი
            მეზობლებზე ოცი პიქსელით მაღლა ადგებოდა და რიგი ტეხილი ჩანდა.
            თერთმეტ პროცენტს აქვს დაბალი მარაგი, ანუ ეს ყოველ რიგში ჩანდა.

            ტონი თეთრია და ტექსტი `accent`: ჩიპის ფორმა ასაკისას იმეორებს
            (ორივე ფოტოზე დგას), ფერი კი განასხვავებს.

            ზემოთ დგას და არა ასაკის გვერდით: მობილურზე ბარათი დაახლოებით
            170 პიქსელია და „12 წელზე მეტი" პლუს „დარჩა 2" ქვედა კიდეზე
            ერთმანეთს გადაფარავდა. ფასდაკლების ბეჯი მარცხნივ დგას, ანუ ეს
            ორი ერთმანეთს არ ხვდება. */}
        {lowStock && (
          <span className="tnum absolute right-2.5 top-2.5 rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-accent-700 shadow-xs">
            დარჩა {product.stock}
          </span>
        )}

        {soldOut && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/70">
            <span className="label-caps rounded-full bg-gray-900 px-3 py-1.5 text-white">
              ამოიწურა
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3.5">
        {/* სახელი პირველია და მუქი: ბადეში სწორედ ის არის ის სტრიქონი,
            რომელსაც მშობელი ეძებს. */}
        <p className="line-clamp-2 text-sm leading-snug font-medium text-gray-900 group-hover:text-primary-700">
          {product.name}
        </p>

        {vendorName && (
          <p className="truncate text-xs text-gray-500">{vendorName}</p>
        )}

        {/* რეიტინგი მხოლოდ მაშინ, როცა მართლა არსებობს. ცარიელი ვარსკვლავები
            ყველა ბარათზე იმას ეუბნება მშობელს, რომ არაფერი მოსწონთ, მაშინ
            როცა უბრალოდ ჯერ არავის უწერია. */}
        {product.ratingCount > 0 && (
          <p className="flex items-center gap-1">
            <Stars value={product.ratingAvg} size={12} />
            <span className="tnum text-xs text-gray-500">
              ({product.ratingCount})
            </span>
          </p>
        )}

        {/* ფასი სახელის შემდეგ ბარათის ყველაზე ხმამაღალი ელემენტია.

            კატალოგში ადამიანი ათეულობით ბარათს გადაუქროლებს და თითოეულს
            წამზე ნაკლებს უთმობს. სახელს ის კითხულობს, ფასს კი მხოლოდ ხედავს,
            ანუ ფასი გაჩერების გარეშე უნდა იკითხებოდეს.

            `flex-wrap` ორსვეტიანი ბადისთვისაა: ფასდაკლებულ ბარათზე ერთ
            სტრიქონში ორი რიცხვი დგას და ვიწრო ეკრანზე ისინი ბარათს
            გადასწვდებოდნენ. გადატანა აქ ჰორიზონტალურ სქროლს სჯობს.

            გადახაზული ფასი `gray-500`-ია და არა `gray-400`: 400 თეთრზე
            2.47-ს იძლევა და AA-ს ვერ გადის, ანუ ძველი ფასი ნაცრისფერ ლაქად
            იკითხებოდა. 500 იმავე მეორეხარისხოვან როლს ინარჩუნებს (5.08) და
            თანაც წაკითხვადია. */}
        <div className="mt-auto pt-2">
          <p className="tnum flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span
              className={cn(
                "text-xl leading-tight font-bold tracking-tight",
                hasSale ? "text-sale-700" : "text-gray-900"
              )}
            >
              {gel(hasSale ? product.salePrice! : product.price)}
            </span>
            {hasSale && (
              <s className="text-xs text-gray-500">{gel(product.price)}</s>
            )}
          </p>
        </div>
      </div>
    </Link>
  );
}
