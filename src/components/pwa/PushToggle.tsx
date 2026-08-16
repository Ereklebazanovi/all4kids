"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { stable } from "@/components/pwa/install-state";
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

export default function PushToggle() {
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

  if (permission === "unsupported") return null;

  if (permission === "denied" || deniedNow) {
    return (
      <div className="flex items-start gap-2.5 border-t border-gray-200 px-4 py-3">
        <BellOff size={15} className="mt-0.5 shrink-0 text-gray-400" />
        <p className="text-xs leading-relaxed text-gray-600">
          შეტყობინებები ამ ბრაუზერში დაბლოკილია. ჩართვა მისამართის ზოლში
          მდებარე ხატულადან შეგიძლიათ.
        </p>
      </div>
    );
  }

  // ჯერ არ ვიცით: ცარიელი ადგილი ჯობია ერთწამიან არასწორ ტექსტს
  if (subscribed === null) return null;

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
