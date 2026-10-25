"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { Container } from "@/components/ui/Surface";
import { Button, ButtonLink } from "@/components/ui/Button";

/**
 * გაუთვალისწინებელი შეცდომის გვერდი.
 *
 * აქამდე არ არსებობდა, ანუ სერვერული შეცდომისას Next-ის ნაგულისხმევი
 * ინგლისური გვერდი ჩნდებოდა. ეს არა მხოლოდ უცხოდ გამოიყურება: მომხმარებელი
 * ვერ ხვდება, სცადოს ხელახლა თუ დატოვოს საიტი.
 *
 * ტექსტი წესს მიჰყვება: რა მოხდა და რა ვქნა ახლა. ბოდიშს არ ვიხდით და
 * ბუნდოვნად არ ვწერთ. ტექნიკური დეტალი მომხმარებელს არ ეჩვენება, კონსოლში
 * მიდის, რომ დეველოპერს ხელი ჰქონდეს.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
    /* React-ის შეცდომის საზღვარი შეცდომას „ყლაპავს", ანუ Sentry მას თავად
       ვერ დაინახავდა. აქ ხელით ეგზავნება. */
    Sentry.captureException(error);
  }, [error]);

  return (
    <Container size="narrow" className="py-16 sm:py-24">
      <div className="flex flex-col items-start">
        <p className="label-caps text-sale-700">შეცდომა</p>

        <h1 className="mt-2 font-display text-3xl font-bold text-gray-900 sm:text-4xl">
          გვერდი ვერ ჩაიტვირთა
        </h1>

        <p className="mt-3 max-w-md leading-relaxed text-gray-600">
          დროებითი ხარვეზია. სცადეთ ხელახლა, და თუ განმეორდება, დაბრუნდით
          კატალოგში და ცოტა ხანში კიდევ სცადეთ.
        </p>

        <div className="mt-6 flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:gap-3">
          <Button onClick={reset} size="lg" className="rounded-full px-7">
            ხელახლა ცდა
          </Button>
          <ButtonLink
            href="/products"
            variant="outline"
            size="lg"
            className="rounded-full px-7"
          >
            კატალოგში გადასვლა
          </ButtonLink>
        </div>
      </div>
    </Container>
  );
}
