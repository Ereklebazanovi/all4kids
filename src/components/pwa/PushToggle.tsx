"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/Button";
import {
  readPlatform,
  readStandalone,
  stable,
  subscribeToDisplayMode,
} from "@/components/pwa/install-state";
import {
  PushError,
  disablePush,
  enablePush,
  pushPermission,
  pushSubscribed,
} from "@/services/push";

/* ==========================================================================
   ტელეფონის შეტყობინებების ჩამრთველი.

   ზარის სიის ბოლოში დგას და არა პარამეტრების ცალკე გვერდზე: ადამიანი
   შეტყობინებებზე ზუსტად მაშინ ფიქრობს, როცა ამ სიას ხსნის. ცალკე გვერდზე
   გატანილი ჩამრთველი ნიშნავს, რომ მას მხოლოდ ის იპოვის, ვინც ისედაც
   ეძებდა.

   ნებართვას მხოლოდ დაჭერით ვითხოვთ. დაუკითხავად ამოსული ფანჯარა
   ბრაუზერის სასჯელს იწვევს და მომხმარებელიც თითქმის ყოველთვის უარს
   ამბობს, ანუ ერთი ნაჩქარევი მოთხოვნა არხს სამუდამოდ კეტავს.

   უარყოფილი ნებართვა ცალკე მდგომარეობაა: მას ჩვენ ვეღარაფერს ვუშველით,
   რადგან ხელახლა კითხვის უფლება ბრაუზერს აღარ აქვს. ამიტომ იქ „სცადეთ
   ხელახლა" მატყუარა იქნებოდა და ტექსტი ბრაუზერის პარამეტრებზე
   მიუთითებს.
   ========================================================================== */

export default function PushToggle({
  variant = "menu",
}: {
  /**
   * `menu` ზარის სიის ბოლოსთვის, `card` აპლიკაციის გვერდისთვის.
   *
   * ორი ადგილი განზრახ: ზარი იმას ხვდება, ვინც შეტყობინებებს ისედაც
   * უყურებს, გვერდი კი იმას, ვინც აპლიკაციას ახლა აყენებს. სწორედ
   * დაყენების მომენტია ის, როცა ჩართვა ყველაზე ბუნებრივია.
   */
  variant?: "menu" | "card";
}) {
  const { isSignedIn } = useAuth();

  /* დაინსტალირებულია თუ არა და რომელი მოწყობილობაა: ორივე მხოლოდ
     ბარათისთვის სჭირდება, iPhone-ის ასახსნელად. */
  const standalone = useSyncExternalStore(
    subscribeToDisplayMode,
    readStandalone,
    () => false
  );
  const platform = useSyncExternalStore(stable, readPlatform, () => "desktop" as const);

  /* ნებართვა ბრაუზერის მდგომარეობაა და რენდერზე იკითხება, ანუ მისთვის
     ეფექტი არ არის საჭირო. სერვერზე „unsupported": იქ `Notification`
     არ არსებობს და ჩამრთველიც არაფრით გამოდგება. */
  const permission = useSyncExternalStore(
    stable,
    pushPermission,
    () => "unsupported" as const
  );

  /* გამოწერა კი მხოლოდ დაპირებით მოდის, ამიტომ ის ეფექტშია. `null`
     ნიშნავს „ჯერ არ ვიცით" და არა „გამორთულია": სხვა შემთხვევაში სია
     ერთი წამით არასწორ ტექსტს აჩვენებდა. */
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [deniedNow, setDeniedNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (permission !== "granted" && permission !== "default") return;

    /* `alive` იმიტომ, რომ სია დახურვადია: პასუხის მოსვლამდე კომპონენტი
       შეიძლება უკვე აღარ იყოს ეკრანზე. */
    let alive = true;
    pushSubscribed()
      .then((value) => {
        if (alive) setSubscribed(value);
      })
      .catch(() => {
        if (alive) setSubscribed(false);
      });

    return () => {
      alive = false;
    };
  }, [permission]);

  const toggle = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      if (subscribed) {
        await disablePush();
        setSubscribed(false);
      } else {
        await enablePush();
        setSubscribed(true);
      }
    } catch (caught) {
      if (caught instanceof PushError) {
        setError(caught.message);
        /* ნებართვის უარყოფა ცალკე მდგომარეობაა და არა უბრალოდ შეცდომა:
           ღილაკის ხელახლა ჩვენება იმის დაპირება იქნებოდა, რასაც ბრაუზერი
           აღარ უშვებს. */
        if (pushPermission() === "denied") setDeniedNow(true);
      } else {
        setError("ვერ მოხერხდა. სცადეთ ხელახლა.");
      }
    } finally {
      setBusy(false);
    }
  }, [subscribed]);

  const card = variant === "card";

  /* --- ბარათის საკუთარი შემთხვევები ---
     ზარის სიაში ეს ორივე ჩუმად იმალება: იქ ადგილი ცოტაა და ახსნა
     უადგილოა. გვერდზე კი პირიქით, ახსნის გარეშე ადამიანი ფიქრობს, რომ
     ფუნქცია გატეხილია. */
  if (card && !isSignedIn) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-5">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-gray-100 text-gray-500">
          <BellOff size={17} />
        </span>
        <div>
          <p className="font-medium text-gray-900">შეტყობინებები ტელეფონზე</p>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">
            ჩართვა ანგარიშზე შესვლის შემდეგ შეგიძლიათ: შეტყობინება
            კონკრეტულ შეკვეთას ან ჯავშანს ეხება.
          </p>
          <Link
            href="/login?next=/app"
            className="mt-3 inline-flex text-sm font-medium text-primary-700 hover:underline"
          >
            შესვლა
          </Link>
        </div>
      </div>
    );
  }

  /* iPhone-ზე შეტყობინებები მხოლოდ დაყენებულ აპლიკაციაში მუშაობს: Safari
     ბრაუზერში ამ შესაძლებლობას საერთოდ არ იძლევა (iOS 16.4-იდან, მხოლოდ
     ეკრანზე დამატებულისთვის). ამიტომ იქ `Notification` არც არსებობს და
     ჩამრთველი უბრალოდ გაქრებოდა, ადამიანს კი ეგონებოდა, რომ რაღაც
     გატეხილია. */
  if (card && permission === "unsupported" && platform === "ios" && !standalone) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-5">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-gray-100 text-gray-500">
          <Bell size={17} />
        </span>
        <div>
          <p className="font-medium text-gray-900">შეტყობინებები ტელეფონზე</p>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">
            iPhone-ზე შეტყობინებები აპლიკაციის ეკრანზე დაყენების შემდეგ
            ირთვება. დაამატეთ ზემოთ აღწერილი ნაბიჯებით, გახსენით ხატულადან
            და ჩამრთველი აქვე გამოჩნდება.
          </p>
        </div>
      </div>
    );
  }

  if (permission === "unsupported") return null;

  if (permission === "denied" || deniedNow) {
    const text =
      "შეტყობინებები ამ ბრაუზერში დაბლოკილია. ჩართვა მისამართის ზოლში მდებარე ხატულადან შეგიძლიათ.";
    return card ? (
      <div className="flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-5">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-gray-100 text-gray-500">
          <BellOff size={17} />
        </span>
        <div>
          <p className="font-medium text-gray-900">შეტყობინებები ტელეფონზე</p>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">{text}</p>
        </div>
      </div>
    ) : (
      <div className="flex items-start gap-2.5 border-t border-gray-200 px-4 py-3">
        <BellOff size={15} className="mt-0.5 shrink-0 text-gray-400" />
        <p className="text-xs leading-relaxed text-gray-600">{text}</p>
      </div>
    );
  }

  // ჯერ არ ვიცით: ცარიელი ადგილი ჯობია ერთწამიან არასწორ ტექსტს
  if (subscribed === null) return null;

  if (card) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-5">
        <div className="flex items-start gap-3">
          <span
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
              subscribed ? "bg-mint-50 text-mint-700" : "bg-primary-50 text-primary-600"
            }`}
          >
            {subscribed ? <Bell size={17} /> : <BellOff size={17} />}
          </span>
          <div>
            <p className="font-medium text-gray-900">
              {subscribed
                ? "შეტყობინებები ჩართულია"
                : "შეტყობინებები ტელეფონზე"}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-gray-600">
              {subscribed
                ? "შეკვეთისა და ჯავშნის ამბები ამ მოწყობილობაზე მოგივათ."
                : "შეკვეთისა და ჯავშნის ამბები მაშინვე მოგივათ, საიტზე შესვლის გარეშე."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            size="sm"
            variant={subscribed ? "outline" : "primary"}
            onClick={toggle}
            disabled={busy}
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            {subscribed ? "გამორთვა" : "ჩართვა"}
          </Button>
          {error && <p className="text-sm text-sale-700">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="border-t border-gray-200 px-4 py-3">
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        className="flex w-full items-start gap-2.5 text-left disabled:opacity-55"
      >
        {busy ? (
          <Loader2 size={15} className="mt-0.5 shrink-0 animate-spin text-gray-400" />
        ) : subscribed ? (
          <Bell size={15} className="mt-0.5 shrink-0 text-mint-600" />
        ) : (
          <BellOff size={15} className="mt-0.5 shrink-0 text-gray-400" />
        )}

        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-gray-900">
            {subscribed
              ? "ტელეფონზე შეტყობინებები ჩართულია"
              : "ჩართეთ შეტყობინებები ტელეფონზე"}
          </span>
          <span className="mt-0.5 block text-xs leading-relaxed text-gray-500">
            {subscribed
              ? "ამ მოწყობილობაზე გამორთვისთვის დააჭირეთ."
              : "შეკვეთისა და ჯავშნის ამბები მაშინვე მოგივათ, საიტზე შესვლის გარეშე."}
          </span>
        </span>
      </button>

      {error && <p className="mt-2 text-xs leading-relaxed text-sale-700">{error}</p>}
    </div>
  );
}
