import type { NextConfig } from "next";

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

export default nextConfig;
