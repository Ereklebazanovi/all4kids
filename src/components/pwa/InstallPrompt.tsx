"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  promptInstall,
  readInAppBrowser,
  readOffer,
  readPlatform,
  readStandalone,
  stable,
  subscribeToDisplayMode,
  subscribeToOffer,
} from "@/components/pwa/install-state";
import {
  readCookieConsent,
  serverCookieConsent,
  subscribeToCookieConsent,
} from "@/lib/cookie-consent";

/* ==========================================================================
   ავტომატური შეთავაზება.

   ეს ბანერია და არა ინსტრუქცია: სრული ინსტრუქცია `/app`-ზეა, აქ კი
   მხოლოდ ის ეტევა, რაც ერთი შეხედვით იკითხება. iOS-ზე და შიდა
   ბრაუზერებში ის სწორედ იქ გზავნის, რადგან ორნაბიჯიანი ინსტრუქციაც კი
   ეკრანის ბოლოში მიკრულ ზოლში იკარგება.

   რატომ არ ჩნდება ყველგან: checkout-ზე, კალათაში და პანელებში ადამიანი
   საქმეს აკეთებს, და ეკრანის ბოლოში ამოსული ზოლი იქ ხელს უშლის.
   ========================================================================== */

/** რამდენ ხანს არ ვჩნდებით უარის შემდეგ */
const SNOOZE_DAYS = 30;
const SNOOZE_KEY = "a4k-install-dismissed";

/** სად არ ჩნდება: ფულის, პანელის და თავად აპლიკაციის გვერდები */
const BUSY_PATHS = [
  "/checkout",
  "/cart",
  "/vendor",
  "/admin",
  "/login",
  "/register",
  "/app",
];

function readSnoozed(): boolean {
  try {
    const until = Number(window.localStorage.getItem(SNOOZE_KEY) ?? 0);
    return Number.isFinite(until) && until > Date.now();
  } catch {
    // პირად რეჟიმში localStorage შეიძლება საერთოდ არ არსებობდეს
    return false;
  }
}

export default function InstallPrompt() {
  const pathname = usePathname();
  const [closed, setClosed] = useState(false);

  const standalone = useSyncExternalStore(
    subscribeToDisplayMode,
    readStandalone,
    () => true
  );
  const hasOffer = useSyncExternalStore(subscribeToOffer, readOffer, () => false);
  const platform = useSyncExternalStore(stable, readPlatform, () => "desktop" as const);
  const inApp = useSyncExternalStore(stable, readInAppBrowser, () => false);
  const snoozed = useSyncExternalStore(stable, readSnoozed, () => true);

  /* Cookie-ს ზოლიც ეკრანის ბოლოშია. ორი ზოლი ერთდროულად მობილურზე
     ერთმანეთს ფარავს და ორივე გატეხილად გამოიყურება, ამიტომ ეს ბანერი
     ელოდება. მოცდა იაფია: cookie-ს ზოლს ერთი შეხება ხურავს სამუდამოდ,
     ინსტალაციის შეთავაზება კი არსად ქრება. */
  const cookiesAnswered = useSyncExternalStore(
    subscribeToCookieConsent,
    readCookieConsent,
    serverCookieConsent
  );

  const snooze = useCallback(() => {
    try {
      window.localStorage.setItem(
        SNOOZE_KEY,
        String(Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000)
      );
    } catch {
      // მხოლოდ დამახსოვრება იკარგება, დახურვა მაინც მუშაობს
    }
    setClosed(true);
  }, []);

  const install = useCallback(async () => {
    const accepted = await promptInstall();
    /* უარის შემდეგაც ვმალავთ და ვიმახსოვრებთ: ბრაუზერი იმავე სესიაზე
       მეორედ არ იკითხავს, ანუ ღილაკი უპასუხოდ დარჩებოდა. */
    if (accepted === false) snooze();
    else setClosed(true);
  }, [snooze]);

  if (closed || standalone || snoozed || !cookiesAnswered) return null;
  if (BUSY_PATHS.some((path) => pathname.startsWith(path))) return null;

  /* შიდა ბრაუზერში ბანერი უაზროა: იქ დაყენება არც ღილაკით მუშაობს და
     არც ხელით, ჯერ ჩვეულებრივ ბრაუზერში გახსნაა საჭირო. ამას ერთი
     ზოლი ვერ ხსნის, `/app` კი ხსნის. */
  const guideOnly = !hasOffer;
  if (guideOnly && platform === "desktop" && !inApp) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white p-4 shadow-lg sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-sm sm:rounded-lg sm:border">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary-50 text-primary-600">
          <Smartphone size={18} />
        </span>

        <div className="min-w-0 flex-1">
          <p className="font-medium text-gray-900">all4kids ეკრანზე</p>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">
            დაყენდება ერთ წუთში, App Store-ისა და Play Store-ის გარეშე.
          </p>

          <div className="mt-3">
            {guideOnly ? (
              <Link
                href="/app"
                onClick={() => setClosed(true)}
                className="inline-flex h-8 items-center rounded-md bg-primary-600 px-3 text-sm font-medium text-white transition-colors hover:bg-primary-700"
              >
                როგორ დავაყენო
              </Link>
            ) : (
              <Button size="sm" onClick={install}>
                დაყენება
              </Button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={snooze}
          aria-label="დახურვა"
          className="-mt-1 -mr-1 rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
