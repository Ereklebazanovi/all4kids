"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useVendor } from "@/app/vendor/layout";
import { readinessGaps, type ReadinessPurpose } from "@/lib/vendor-readiness";
import { Notice } from "@/components/ui/Surface";

/**
 * მაღაზიის მზაობის შეხსენება და გამოქვეყნების ჭიშკარი.
 *
 * ხელით ტესტირებამ აჩვენა, რომ ვენდორს შეეძლო დამტკიცებიდან პირდაპირ
 * პროდუქტის გამოქვეყნება ისე, რომ მიტანაზე სიტყვაც არ ეთქვა და საბანკო
 * ანგარიში არ შეევსო. ორივე მარკეტპლეისისთვის სავალდებულოა: პირველის
 * გარეშე მყიდველმა არ იცის, მიუვა თუ არა ნივთი, მეორის გარეშე კი ვენდორს
 * ფული ვერსად გადავურიცხავთ.
 *
 * `blocking` ორ ტონს ცვლის და არა ლოგიკას. სიაში ეს შეხსენებაა (ვენდორს
 * უკვე აქვს პროდუქტები და მათ არაფერი ემუქრება), ახალი პროდუქტის გვერდზე
 * კი ჩიხი: იქ ფორმა საერთოდ არ ჩანს.
 */
export default function ReadinessGate({
  blocking = false,
  purpose = "product",
}: {
  blocking?: boolean;
  purpose?: ReadinessPurpose;
}) {
  const vendor = useVendor();
  const gaps = readinessGaps(vendor, purpose);

  if (gaps.length === 0) return null;

  const noun = purpose === "product" ? "პროდუქტის" : "სერვისის";

  return (
    <div className="mb-5">
      <Notice tone={blocking ? "danger" : "pending"}>
        <span className="font-semibold">
          {blocking
            ? `${noun} გამოსაქვეყნებლად ჯერ პროფილი შეავსეთ`
            : "მაღაზია ჯერ არ არის გასაყიდად მზად"}
        </span>
        <span className="mt-1.5 block leading-relaxed">
          {/* ჩამონათვალი და არა ერთი ზოგადი წინადადება: ვენდორმა უნდა
              იცოდეს, რომელი სამიდან რომელი აკლია. */}
          აკლია: {gaps.map((gap) => gap.label).join(", ")}.
        </span>
        <Link
          href={gaps[0].href}
          className="mt-2.5 inline-flex items-center gap-1.5 font-medium underline underline-offset-2"
        >
          პროფილის შევსება
          <ArrowRight size={14} />
        </Link>
      </Notice>
    </div>
  );
}
