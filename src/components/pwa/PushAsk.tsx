"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { Bell, Check, Loader2, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/Button";
import { stable } from "@/components/pwa/install-state";
import { usePush } from "@/components/pwa/use-push";

/* ==========================================================================
   შეტყობინებების თხოვნა იმ მომენტში, როცა მას აზრი აქვს.

   ჩამრთველი პარამეტრებში საკმარისი არ არის და ეს არ არის ვარაუდი: ზარის
   სიის ბოლოში ან აპლიკაციის გვერდზე მდგარ ჩამრთველს მხოლოდ ის იპოვის,
   ვინც ისედაც ეძებდა. დანარჩენი ვერასდროს გაიგებს, რომ ეს არსებობს.

   ამიტომ ვეკითხებით თავად, მაგრამ მხოლოდ სამ ადგილას, სადაც შეტყობინება
   პასუხია უკვე დასმულ კითხვაზე:

   შეკვეთის გაფორმების შემდეგ, სადაც შემდეგი კითხვა ყოველთვის „როდის
   მოვა" არის. ჯავშნის გაგზავნის შემდეგ, სადაც ადამიანი პასუხს ელოდება.
   და ვენდორის პანელში, სადაც ახალი შეკვეთის დაგვიანებით გაგება
   პირდაპირ ფულის დაკარგვაა.

   ამ ლოგიკას ეს პროექტი უკვე იყენებს: `SaveAccountCard` ანგარიშს სწორედ
   გადახდის შემდეგ სთავაზობს, კომენტარით „ეს ის წამია, როცა ადამიანი
   კმაყოფილია და მოტივაცია მაქსიმალურია".

   **ბრაუზერის ფანჯარა არასდროს ჩნდება თავისით.** ჯერ ჩვენი ბარათია და
   ნებართვას მხოლოდ ღილაკზე დაჭერის შემდეგ ვითხოვთ. მიზეზი ტექნიკურია და
   არა თავაზიანობის: დაუკითხავად ამოსული ფანჯარა ბრაუზერის სასჯელს
   იწვევს, უარყოფილი ნებართვა კი სამუდამოა და მეორედ ვეღარ ვიკითხავთ.

   რას **არ** აკეთებს: არ ჩნდება iPhone-ის ბრაუზერში, სადაც Apple ამ
   შესაძლებლობას საერთოდ არ იძლევა (იქ ჯერ აპლიკაციის დაყენებაა საჭირო,
   რასაც `/app` ხსნის), და არ ჩნდება უარის შემდეგ.
   ========================================================================== */

/** უარის შემდეგ ორ თვეს ვჩუმდებით. ერთი და იგივე გასაღები სამივე ადგილზე */
const SNOOZE_DAYS = 60;
const SNOOZE_KEY = "a4k-push-asked";

function readSnoozed(): boolean {
  try {
    const until = Number(window.localStorage.getItem(SNOOZE_KEY) ?? 0);
    return Number.isFinite(until) && until > Date.now();
  } catch {
    // პირად რეჟიმში localStorage შეიძლება საერთოდ არ არსებობდეს
    return false;
  }
}

export default function PushAsk({
  reason,
  className,
}: {
  /** რას შეიტყობს. ერთი წინადადება, ამ კონკრეტულ მომენტზე მორგებული */
  reason: string;
  className?: string;
}) {
  const { isSignedIn } = useAuth();
  const { supported, blocked, subscribed, busy, error, enable } = usePush();
  const [closed, setClosed] = useState(false);
  const [justEnabled, setJustEnabled] = useState(false);

  const snoozed = useSyncExternalStore(stable, readSnoozed, () => true);

  const dismiss = useCallback(() => {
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

  const accept = useCallback(async () => {
    await enable();
    setJustEnabled(true);
    /* ჩართვის შემდეგაც ვიმახსოვრებთ: სხვა შემთხვევაში იმავე ბარათს
       მეორე მოწყობილობაზე ხელახლა შესთავაზებდა. */
    try {
      window.localStorage.setItem(
        SNOOZE_KEY,
        String(Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000)
      );
    } catch {
      // იგივე რაც ზემოთ
    }
  }, [enable]);

  if (justEnabled) {
    return (
      <div
        className={`flex items-center gap-2.5 rounded-lg border border-mint-200 bg-mint-50 p-4 ${className ?? ""}`}
      >
        <Check size={17} className="shrink-0 text-mint-700" />
        <p className="text-sm font-medium text-mint-700">
          შეტყობინებები ჩართულია
        </p>
      </div>
    );
  }

  /* ყველა პირობა ერთად: შესული უნდა იყოს (შეტყობინება კონკრეტულ
     ანგარიშს ეხება), ბრაუზერს უნდა შეეძლოს, ჯერ არ უნდა ჰქონდეს
     ჩართული, უარი არ უნდა ეთქვას და ბოლო უარიდან ორი თვე უნდა იყოს
     გასული. */
  if (closed || !isSignedIn || !supported || blocked || snoozed) return null;
  if (subscribed !== false) return null;

  return (
    <div
      className={`flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-4 ${className ?? ""}`}
    >
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-50 text-primary-600">
        <Bell size={17} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="font-medium text-gray-900">შეგატყობინოთ ტელეფონზე?</p>
        <p className="mt-1 text-sm leading-relaxed text-gray-600">{reason}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={accept} disabled={busy}>
            {busy && <Loader2 size={14} className="animate-spin" />}
            ჩართვა
          </Button>
          <Button size="sm" variant="ghost" onClick={dismiss} disabled={busy}>
            არა, მადლობა
          </Button>
        </div>

        {error && <p className="mt-2 text-sm text-sale-700">{error}</p>}
      </div>

      <button
        type="button"
        onClick={dismiss}
        aria-label="დახურვა"
        className="-mt-1 -mr-1 rounded-md p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
      >
        <X size={16} />
      </button>
    </div>
  );
}
