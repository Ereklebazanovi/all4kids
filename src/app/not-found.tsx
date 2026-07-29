import { Suspense } from "react";
import { Container } from "@/components/ui/Surface";
import { ButtonLink } from "@/components/ui/Button";
import SearchBar from "@/components/SearchBar";

/**
 * 404. აქამდე ეს გვერდი არ არსებობდა და Next-ის ნაგულისხმევი ინგლისური
 * „This page could not be found" ჩნდებოდა, რაც ქართულ საიტზე გატეხილად
 * იკითხება.
 *
 * ილუსტრაცია განზრახ არ არის: ხელთ მხოლოდ მოხტუნავე ბავშვები გვაქვს და
 * მოხტუნავე ბავშვი წარწერაზე „გვერდი ვერ მოიძებნა" მომხმარებელს დასცინის.
 * მშვიდი პოზა როცა დაემატება, `art` სლოტი მზადაა.
 *
 * ძებნა აქ ღილაკებზე მეტად სასარგებლოა: ვინც არასწორ მისამართზე მოხვდა,
 * ჩვეულებრივ კონკრეტულ ნივთს ეძებს და არა მთავარ გვერდს.
 */
export default function NotFound() {
  return (
    <Container size="narrow" className="py-16 sm:py-24">
      <div className="flex flex-col items-start">
        <p className="label-caps tnum text-primary-600">404</p>

        <h1 className="mt-2 font-display text-3xl font-bold text-gray-900 sm:text-4xl">
          გვერდი ვერ მოიძებნა
        </h1>

        <p className="mt-3 max-w-md leading-relaxed text-gray-600">
          მისამართი არასწორია, ან გვერდი წაშლილია. სცადეთ ძებნა ან დაბრუნდით
          კატალოგში.
        </p>

        {/* Suspense: ძებნა `useSearchParams`-ს იყენებს, ეს გვერდი კი
            სტატიკურად აიწყობა. ჩარჩოს გარეშე ბილდი ჩავარდება. */}
        <div className="mt-6 w-full max-w-md">
          <Suspense fallback={<div className="h-10 rounded-full bg-gray-100" />}>
            <SearchBar />
          </Suspense>
        </div>

        <div className="mt-6 flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:gap-3">
          <ButtonLink href="/products" size="lg" className="rounded-full px-7">
            კატალოგში გადასვლა
          </ButtonLink>
          <ButtonLink
            href="/"
            variant="outline"
            size="lg"
            className="rounded-full px-7"
          >
            მთავარი გვერდი
          </ButtonLink>
        </div>
      </div>
    </Container>
  );
}
