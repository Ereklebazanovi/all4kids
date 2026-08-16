"use client";

import { useEffect } from "react";

/**
 * Service worker-ის რეგისტრაცია.
 *
 * ცალკე კომპონენტი და არა განლაგებაში ჩაწერილი სკრიპტი: ასე ის ერთ
 * ადგილას წერია და გამორთვა ერთი ხაზის წაშლაა.
 *
 * `load`-ის შემდეგ იწერება განზრახ. რეგისტრაცია ქსელის მოთხოვნაა, და თუ
 * ის გვერდის ჩატვირთვას შეეჯიბრება, პირველი გახსნა ნელდება ზუსტად იმ
 * მომხმარებელთან, რომელსაც ჯერ არაფერი დაუყენებია.
 *
 * `updateViaCache: "none"`: სხვა შემთხვევაში ბრაუზერს თავად შეუძლია
 * `sw.js` 24 საათით დაიტოვოს, ანუ worker-ის შესწორება ერთ დღეს
 * დაგვიანებით მოქმედებდა.
 *
 * dev-ში არ ირთვება: Turbopack ფაილებს ყოველ ცვლილებაზე თავიდან ხატავს,
 * worker კი ძველ ვერსიას იჭერს და შედეგად გვერდი ხან იტვირთება, ხან არა.
 * ეს ის ჯიშის დაბნეულობაა, რომელიც საათებს ჭამს.
 */
export default function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch((error) => {
          /* ჩავარდნა მხოლოდ ინსტალაციის შესაძლებლობას კარგავს და არა
             საიტს, ამიტომ მომხმარებელს არაფერი ეუბნება. */
          console.error("service worker registration failed", error);
        });
    };

    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register);
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
