"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import "./globals.css";

/**
 * შეცდომა თავად საიტის ჩარჩოში (root layout).
 *
 * `error.tsx` ამას ვერ იჭერს, რადგან ის ჩარჩოს შიგნით ცხოვრობს. ეს გვერდი
 * ჩარჩოს ცვლის, ამიტომ თავისი `<html>` და `<body>` აქვს, და ამიტომაა
 * მარტივი: სათაური, ტექსტი და ღილაკი, ჩვენი ტოკენებით. იშვიათი შემთხვევაა,
 * მაგრამ სწორედ ის, რომლის შესახებაც Sentry-მ აუცილებლად უნდა გაიგოს.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="ka">
      <body className="font-sans text-gray-900">
        <main className="mx-auto flex max-w-xl flex-col items-start px-4 py-16 sm:py-24">
          <p className="label-caps text-sale-700">შეცდომა</p>
          <h1 className="mt-2 font-display text-3xl font-bold">საიტი ვერ ჩაიტვირთა</h1>
          <p className="mt-3 leading-relaxed text-gray-600">
            დროებითი ხარვეზია. სცადეთ ხელახლა, და თუ განმეორდება, ცოტა ხანში
            დაბრუნდით.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-6 rounded-full bg-primary-600 px-7 py-3 font-medium text-white hover:bg-primary-700"
          >
            ხელახლა ცდა
          </button>
        </main>
      </body>
    </html>
  );
}
