"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { stable } from "@/components/pwa/install-state";
import {
  PushError,
  disablePush,
  enablePush,
  pushPermission,
  pushSubscribed,
} from "@/services/push";

/* ==========================================================================
   შეტყობინებების მდგომარეობა ერთხელ.

   ორი კომპონენტი ერთსა და იმავეს ითხოვს: ჩამრთველი (ზარში და
   აპლიკაციის გვერდზე) და კონტექსტური თხოვნა (შეკვეთის, ჯავშნის და
   ვენდორის პანელის შემდეგ). ლოგიკა ერთია, გარეგნობა სხვადასხვა, ამიტომ
   აქ მხოლოდ მდგომარეობაა და არც ერთი ტეგი.
   ========================================================================== */

export interface PushState {
  /** ბრაუზერს საერთოდ შეუძლია თუ არა (iOS Safari-ში ბრაუზერში: არა) */
  supported: boolean;
  /** ნებართვა უარყოფილია და ხელახლა კითხვის უფლება აღარ გვაქვს */
  blocked: boolean;
  /** `null` ნიშნავს „ჯერ არ ვიცით" და არა „გამორთულია" */
  subscribed: boolean | null;
  busy: boolean;
  error: string;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
}

export function usePush(): PushState {
  /* ნებართვა ბრაუზერის მდგომარეობაა და რენდერზე იკითხება, ანუ მისთვის
     ეფექტი არ არის საჭირო. სერვერზე „unsupported": იქ `Notification`
     არ არსებობს. */
  const permission = useSyncExternalStore(
    stable,
    pushPermission,
    () => "unsupported" as const
  );

  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [deniedNow, setDeniedNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (permission !== "granted" && permission !== "default") return;

    /* `alive` იმიტომ, რომ კომპონენტი შეიძლება პასუხის მოსვლამდე გაქრეს:
       ზარის სია დახურვადია და გვერდიც იცვლება. */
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

  const run = useCallback(async (action: () => Promise<void>, next: boolean) => {
    setBusy(true);
    setError("");
    try {
      await action();
      setSubscribed(next);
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
  }, []);

  return {
    supported: permission !== "unsupported",
    blocked: permission === "denied" || deniedNow,
    subscribed,
    busy,
    error,
    enable: useCallback(() => run(enablePush, true), [run]),
    disable: useCallback(() => run(disablePush, false), [run]),
  };
}
