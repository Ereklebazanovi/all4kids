"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { getSearchMisses } from "@/services/search-misses";
import LoadError from "@/components/ui/LoadError";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import { Card, EmptyState, Skeleton } from "@/components/ui/Surface";
import { formatDate } from "@/lib/format";
import type { SearchMiss } from "@/types";

/* ==========================================================================
   ძებნის ჩიხები.

   ეს არ არის სტატისტიკა ცნობისმოყვარეობისთვის. ეს არის სია იმისა, **რაც
   კატალოგს აკლია**, დაწერილი თავად მშობლების სიტყვებით. ცარიელი შედეგი
   ერთადერთი მომენტია, როცა ის პირდაპირ გვეუბნება, რას ეძებდა და ვერ იპოვა.

   ორი გზა აქვს თითოეულ სტრიქონს და ორივე კონკრეტულია: ან ნივთი ნამდვილად
   არ გვაქვს და ეს არის არგუმენტი, რომელი მაღაზია მოვიწვიოთ, ან გვაქვს და
   უბრალოდ სხვა სიტყვით ჰქვია, და მაშინ ეს სინონიმების ფაილის საქმეა
   (`src/lib/search-synonyms.mjs`).
   ========================================================================== */

export default function AdminSearchMissesPage() {
  const [misses, setMisses] = useState<SearchMiss[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    getSearchMisses()
      .then(setMisses)
      .catch((caught: unknown) =>
        setError(caught instanceof Error ? caught.message : "სია ვერ ჩაიტვირთა")
      )
      .finally(() => setLoading(false));
  }, []);

  /* ორივე რიცხვი ერთსა და იმავეს არ ამბობს: სიტყვების რაოდენობა აჩვენებს,
     რამდენად ფართოა ხარვეზი, ძებნების ჯამი კი იმას, რამდენად ხშირია. */
  const totalSearches = misses.reduce((sum, item) => sum + item.count, 0);

  return (
    <>
      <PanelHeading
        title="ძებნის ჩიხები"
        description="სიტყვები, რომლებზეც კატალოგმა ვერაფერი იპოვა. ან ნივთი მართლა არ გვაქვს, ან სხვა სიტყვით ჰქვია. ჩანაწერი მხოლოდ ფილტრების გარეშე გაკეთებულ ძებნაზე კეთდება და ორ თვეში თავისით იშლება."
      />

      {error && (
        <div className="mb-5">
          <LoadError message={error} onRetry={() => window.location.reload()} />
        </div>
      )}

      {loading ? (
        <Skeleton className="h-48" />
      ) : error && misses.length === 0 ? null : misses.length === 0 ? (
        <EmptyState
          title="ჩიხი ჯერ არ დაფიქსირებულა"
          description="აქ სიტყვა მაშინ გამოჩნდება, როცა მშობელი მას საძიებოში ჩაწერს და კატალოგი ვერაფერს დააბრუნებს."
        />
      ) : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2">
            <StatTile
              label="სიტყვა"
              value={String(misses.length)}
              hint="რამდენ სხვადასხვა რამეს ვერ პოულობენ"
            />
            <StatTile
              label="ძებნა"
              value={String(totalSearches)}
              hint="სულ რამდენჯერ დარჩა ეკრანი ცარიელი"
              tone="warning"
            />
          </div>

          <ul className="flex flex-col gap-2.5">
            {misses.map((miss) => (
              <Card
                key={miss.id}
                as="li"
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0">
                  <p className="font-medium text-gray-900">{miss.term}</p>
                  <p className="tnum text-sm text-gray-500">
                    {miss.count} ძებნა
                    <span className="text-gray-400">
                      {" · "}
                      ბოლოს {formatDate(miss.lastAt)}
                    </span>
                  </p>
                </div>

                {/* ბმული კატალოგზე იმავე სიტყვით: ჩანაწერი შეიძლება
                    დაძველებული იყოს, ანუ პირველი კითხვა ყოველთვის ისაა,
                    დღესაც ცარიელია თუ არა. */}
                <Link
                  href={`/products?q=${encodeURIComponent(miss.term)}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-800 transition-colors hover:border-gray-400 hover:bg-gray-50"
                >
                  კატალოგში შემოწმება
                  <ArrowUpRight size={14} />
                </Link>
              </Card>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
