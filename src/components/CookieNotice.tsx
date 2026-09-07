"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Surface";
import {
  acceptCookies,
  readCookieConsent,
  serverCookieConsent,
  subscribeToCookieConsent,
} from "@/lib/cookie-consent";

/* ==========================================================================
   Cookie შეტყობინება.

   **ერთი ღილაკია და არა ორი, და ეს არჩევანი განზრახია.** კონფიდენციალურობის
   პოლიტიკის მე-9 მუხლი ამბობს, რომ პლატფორმა მხოლოდ იმ ტექნოლოგიებს
   იყენებს, რომლებიც მუშაობისთვისაა აუცილებელი: შესვლა, კალათა და სტუმრის
   შეკვეთაზე წვდომა. სარეკლამო და თვალთვალის cookie არ გვაქვს, ანუ უარის
   ღილაკს უარი არაფერზე ექნებოდა სათქმელი: მისი დაჭერა ან არაფერს შეცვლიდა
   (ანუ მოტყუება იქნებოდა), ან შესვლას და კალათას გათიშავდა. თუ ოდესმე
   ანალიტიკა დაემატა, სწორედ აქ ჩნდება მეორე ღილაკი და არა ერთი დღით ადრე.

   ზოლია და არა მოდალი. ფარდა პირველივე ეკრანს ბლოკავს, კონვერსიას ჭამს და
   იმას ნიშნავს, რომ ადამიანი საიტს ვერ ხედავს, სანამ იურიდიულ ტექსტს არ
   უპასუხებს. აქ არავითარი overlay არ არის: გვერდი ბოლომდე მუშაობს ზოლის
   უკან.

   `z-50` ინსტალაციის ბანერზე მაღლა (`z-40`), მაგრამ ის ისედაც არ გამოჩნდება
   სანამ ეს ზოლი დგას: `InstallPrompt` იმავე მდგომარეობას უსმენს. ორივე
   ეკრანის ბოლოშია და ერთდროულად ორი ზოლი მობილურზე ერთმანეთს ფარავდა.
   ========================================================================== */

export default function CookieNotice() {
  const answered = useSyncExternalStore(
    subscribeToCookieConsent,
    readCookieConsent,
    serverCookieConsent
  );

  if (answered) return null;

  return (
    <div
      role="region"
      aria-label="Cookie შეტყობინება"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white shadow-lg"
    >
      <Container className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:gap-5">
        <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-md bg-secondary-50 text-secondary-600 sm:flex">
          <Cookie size={18} />
        </span>

        <p className="min-w-0 flex-1 text-sm leading-relaxed text-gray-700">
          თქვენს ბრაუზერში ვინახავთ მხოლოდ იმას, რაც საიტის მუშაობისთვისაა
          საჭირო: შესვლას, კალათას და სტუმრის შეკვეთაზე წვდომას. სარეკლამო და
          თვალთვალის cookie არ გვაქვს.{" "}
          <Link
            href="/privacy#muxli-9"
            className="font-medium text-secondary-700 underline underline-offset-2 transition-colors hover:text-secondary-800"
          >
            კონფიდენციალურობის პოლიტიკა
          </Link>
        </p>

        <Button
          onClick={acceptCookies}
          size="sm"
          className="shrink-0 self-start sm:self-auto"
        >
          გასაგებია
        </Button>
      </Container>
    </div>
  );
}
