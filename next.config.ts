import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        /* დაცვის ჰედერები ყველა გვერდზე.

           `frame-ancestors` და `X-Frame-Options`: საიტს სხვა საიტი ჩარჩოში
           ვერ ჩასვამს. ამის გარეშე ადმინისა და მაღაზიის პანელი უხილავად
           შეიძლება ჩაესვათ უცხო გვერდზე და ადამიანი თავისი ხელით
           დააჭერინონ ღილაკს (clickjacking). ჩვენ არც ერთ გვერდს ჩარჩოში
           არ ვაჩვენებთ, ანუ აკრძალვა არაფერს ტეხს. ორივე იწერება, რადგან
           ძველი ბრაუზერი მხოლოდ მეორეს კითხულობს.

           სრული Content-Security-Policy (რომელი სკრიპტი საიდან) აქ
           შეგნებულად არ არის: Cloudinary, ბანკი, Google-ით შესვლა და
           Sentry ერთად მას ფრთხილ აწყობას და ცალკე შემოწმებას ითხოვს,
           ნაჩქარევი კი ბრაუზერში ჩუმად გატეხავს გადახდას ან შესვლას.

           HSTS-ს Vercel თავად აბრუნებს, ამიტომ აქ აღარ მეორდება. */
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
          },
        ],
      },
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
