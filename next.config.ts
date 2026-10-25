import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        /* Service worker არასდროს უნდა დაიქეშოს.
           ბრაუზერს უფლება აქვს, `sw.js` 24 საათით შეინახოს, ხოლო worker
           სწორედ ის ფაილია, რომლის შესწორებაც დაუყოვნებლივ უნდა
           მოქმედებდეს: მისი ხარვეზი მთელ საიტს კეტავს და მომხმარებელს
           გასწორების მოლოდინში ვერაფრით დავეხმარებით. */
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
        ],
      },
    ];
  },
};

/* Sentry: build-ის ბოლოს კოდის რუკები (source maps) Sentry-ში იტვირთება,
   რომ შეცდომის რეპორტში ჩვენი ფაილი და ხაზი ჩანდეს და არა შეკუმშული კოდი.
   ორგანიზაცია, პროექტი და ტოკენი Vercel-შია (Sentry-ს ინტეგრაციამ ჩაწერა).
   ლოკალურად ტოკენი არ არის და ატვირთვა უბრალოდ გამოიტოვება. რუკები
   ატვირთვის შემდეგ იშლება, რომ საიტზე ჩვენი წყარო-კოდი არ გამოჩნდეს.

   `tunnelRoute`: ბრაუზერი შეცდომას ჩვენს დომენზე, `/monitoring`-ზე
   აგზავნის, Next კი Sentry-ს გადასცემს. რეკლამის ბლოკერები sentry.io-ს
   ბლოკავენ, და მის გარეშე შეცდომების ნაწილი ვერ მოვიდოდა. */
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  tunnelRoute: "/monitoring",
  sourcemaps: { deleteSourcemapsAfterUpload: true },
  telemetry: false,
});
