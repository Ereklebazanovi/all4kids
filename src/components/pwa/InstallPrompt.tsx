"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Share, Plus, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/Button";

/* ==========================================================================
   „ეკრანზე დამატება" (დანართი 2.1).

   ორი სრულიად სხვადასხვა შემთხვევაა და ერთი კოდი ორივეს ვერ ემსახურება.

   Android და დესკტოპის Chrome: ბრაუზერი თავად ამბობს, რომ ინსტალაცია
   შესაძლებელია (`beforeinstallprompt`), და ჩვენ ამ მოვლენას ვიჭერთ, რომ
   ღილაკი ჩვენს დროს გამოჩნდეს და არა მისამართის ზოლში დამალული.

   iOS Safari: ასეთი მოვლენა არ არსებობს და პროგრამულად ინსტალაცია
   შეუძლებელია. ერთადერთი, რაც შეიძლება, ინსტრუქციაა: გაზიარება, შემდეგ
   „ეკრანზე დამატება". ამიტომ იქ ღილაკის ნაცვლად ორი ნაბიჯი წერია.

   რატომ არ ჩნდება ყველგან: checkout-ზე, კალათაში და პანელებში ადამიანი
   საქმეს აკეთებს, და ეკრანის ბოლოში ამოსული ზოლი იქ ხელს უშლის. ბანერი
   იმ გვერდებზეა, სადაც ის დათვალიერების ბუნებრივი გაგრძელებაა.
   ========================================================================== */

/** რამდენ ხანს არ ვჩნდებით უარის შემდეგ */
const SNOOZE_DAYS = 30;
const SNOOZE_KEY = "a4k-install-dismissed";

/** სად არ ჩნდება: ფულის და პანელის გვერდები */
const BUSY_PATHS = ["/checkout", "/cart", "/vendor", "/admin", "/login", "/register"];

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/* ---------- კლიენტის მდგომარეობა ეფექტის გარეშე ----------

   `useSyncExternalStore` და არა `useEffect` + `setState`. ორივე ცვლადი
   (დაყენებულია თუ არა, iOS-ია თუ არა) ბრაუზერის მდგომარეობაა და არა
   ჩვენი, ხოლო ეფექტიდან setState-ის გამოძახება კასკადურ რენდერს ნიშნავს.
   სერვერზე ორივე `false`-ია, ანუ ბანერი ჰიდრატაციამდე არ იხატება და
   განლაგება არ ხტება. */

function subscribeToDisplayMode(onChange: () => void) {
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function readStandalone(): boolean {
  /* iOS Safari `display-mode`-ს არ იყენებს და საკუთარ, სტანდარტს გარეთ
     დარჩენილ ველს წერს, რომელიც TypeScript-ის ტიპებში არ არსებობს. მის
     გარეშე დაინსტალირებულ iPhone-ზე ბანერი აპლიკაციის შიგნით გამოჩნდებოდა. */
  const iosInstalled =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return window.matchMedia("(display-mode: standalone)").matches || iosInstalled;
}

function subscribeToInstallOffer(onChange: () => void) {
  window.addEventListener("beforeinstallprompt", onChange);
  window.addEventListener("appinstalled", onChange);
  return () => {
    window.removeEventListener("beforeinstallprompt", onChange);
    window.removeEventListener("appinstalled", onChange);
  };
}

/* შეთავაზება მოდულის დონეზე ინახება და არა state-ში: მოვლენა ერთხელ
   ხდება და შეიძლება კომპონენტის ჩამონტაჟებამდე მოვიდეს. ბრაუზერი მას
   ხელახლა აღარ გაუშვებს, ანუ დაკარგული მოვლენა დაკარგული ღილაკია. */
let offer: InstallEvent | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    /* ნაგულისხმევი ბანერი ჩერდება, რომ ჩვენი ჩანაცვლდეს. Chrome სხვა
       შემთხვევაში საკუთარს აჩვენებს და ორი ერთდროულად ჩნდება. */
    event.preventDefault();
    offer = event as InstallEvent;
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
  });
}

function readOffer(): boolean {
  return offer !== null;
}

function readSnoozed(): boolean {
  try {
    const until = Number(window.localStorage.getItem(SNOOZE_KEY) ?? 0);
    return Number.isFinite(until) && until > Date.now();
  } catch {
    // პირადი რეჟიმში localStorage შეიძლება საერთოდ არ არსებობდეს
    return false;
  }
}

function readIOS(): boolean {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    /* iPad-ი iPadOS 13-იდან თავს Mac-ად აცხადებს. სენსორული ეკრანი ის
       ერთადერთი ნიშანია, რომლითაც ისინი ერთმანეთს განსხვავდებიან. */
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

const never = () => () => {};

export default function InstallPrompt() {
  const pathname = usePathname();
  const [closed, setClosed] = useState(false);

  const standalone = useSyncExternalStore(
    subscribeToDisplayMode,
    readStandalone,
    () => true
  );
  const hasOffer = useSyncExternalStore(subscribeToInstallOffer, readOffer, () => false);
  const isIOS = useSyncExternalStore(never, readIOS, () => false);
  const snoozed = useSyncExternalStore(never, readSnoozed, () => true);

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
    if (!offer) return;
    await offer.prompt();
    const choice = await offer.userChoice;
    offer = null;
    /* უარის შემდეგაც ვმალავთ და ვიმახსოვრებთ: ბრაუზერი იმავე სესიაზე
       მეორედ არ იკითხავს, ანუ ღილაკი უპასუხოდ დარჩებოდა. */
    if (choice.outcome === "dismissed") snooze();
    else setClosed(true);
  }, [snooze]);

  if (closed || standalone || snoozed) return null;
  if (BUSY_PATHS.some((path) => pathname.startsWith(path))) return null;
  // Android-ზე შეთავაზების გარეშე ღილაკი ვერაფერს გააკეთებდა
  if (!hasOffer && !isIOS) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white p-4 shadow-lg sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-sm sm:rounded-lg sm:border">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary-50 text-primary-600">
          <Smartphone size={18} />
        </span>

        <div className="min-w-0 flex-1">
          <p className="font-medium text-gray-900">all4kids ეკრანზე</p>

          {isIOS && !hasOffer ? (
            <>
              <p className="mt-1 text-sm leading-relaxed text-gray-600">
                დაამატეთ ეკრანზე და აპლიკაციასავით გაიხსნება, App Store-ის
                გარეშე.
              </p>
              <ol className="mt-2 flex flex-col gap-1 text-sm text-gray-700">
                <li className="flex items-center gap-1.5">
                  <Share size={14} className="shrink-0 text-gray-400" />
                  დააჭირეთ გაზიარების ღილაკს
                </li>
                <li className="flex items-center gap-1.5">
                  <Plus size={14} className="shrink-0 text-gray-400" />
                  აირჩიეთ {`„ეკრანზე დამატება"`}
                </li>
              </ol>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm leading-relaxed text-gray-600">
                დაყენდება ერთი შეხებით, App Store-ისა და Play Store-ის გარეშე.
              </p>
              <div className="mt-3">
                <Button size="sm" onClick={install}>
                  დაყენება
                </Button>
              </div>
            </>
          )}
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
