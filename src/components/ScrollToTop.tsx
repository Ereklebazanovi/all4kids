"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * გვერდის შეცვლისას ზემოთ აქაჩვა.
 *
 * რატომ გვჭირდება ხელით: Next.js ავტომატურად ზემოთ არ ხტება. მისი
 * ნაგულისხმევი ქცევა სქროლის პოზიციის შენარჩუნებაა და ზემოთ მხოლოდ მაშინ
 * აქაჩავს, თუ ახალი გვერდის პირველი ელემენტი ეკრანზე აღარ ჩანს. ჩვენს
 * განლაგებაში `main` მთელ ეკრანს იკავებს, ანუ ის ყოველთვის „ჩანს" და
 * პოზიცია რჩება. შედეგად კატალოგიდან პროდუქტზე გადასვლისას ადამიანი
 * გვერდის შუაში ვარდებოდა და ეგონა, რომ რაღაც გაფუჭდა.
 *
 * უკან და წინ ღილაკებს ხელს არ ვახლებთ: `popstate`-ის შემდეგ აქაჩვას
 * ვტოვებთ, რომ ბრაუზერმა თავისი დამახსოვრებული პოზიცია აღადგინოს.
 * ეს ის შემთხვევაა, როცა პოზიციის შენარჩუნება მართლა სწორია.
 */
export default function ScrollToTop() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const cameFromHistory = useRef(false);
  const firstRender = useRef(true);

  useEffect(() => {
    const onPop = () => {
      cameFromHistory.current = true;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    // პირველი ჩატვირთვა: გვერდი ისედაც ზემოდან იწყება
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }

    if (cameFromHistory.current) {
      cameFromHistory.current = false;
      return;
    }

    // ღუზიანი მისამართი (#) კონკრეტულ ადგილს ითხოვს და მას არ ვუშლით
    if (window.location.hash) return;

    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname, search]);

  return null;
}
