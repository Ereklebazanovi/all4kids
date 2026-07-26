import Link from "next/link";
import { AGE_GROUPS } from "@/lib/taxonomy";

/**
 * ასაკის არჩევანი ვიტრინაზე.
 *
 * რატომ არ არის ჰორიზონტალური სქროლი: ასაკი ექვსია და ექვსი დარჩება.
 * სქროლი მაშინ სჭირდება სიას, როცა ელემენტების რაოდენობა წინასწარ არ იცი.
 * ექვსი ბლოკი ვიწრო ეკრანზეც ორ რიგში ჯდება, ანუ სქროლი მხოლოდ იმას
 * მალავდა, რომ „12+" საერთოდ არსებობს.
 *
 * რატომ დომინირებს ციფრი: ასე რიგი რიცხვობრივ კიბედ იკითხება და არა ექვს
 * ერთნაირ წარწერად. ფერი მხოლოდ primary-ია და მხოლოდ მაუსზე: ექვსი
 * სხვადასხვა ტონი ამ ადგილას გვერდს აჭრელებდა.
 */
export default function AgePicker() {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
      <p className="shrink-0 font-display text-base font-semibold text-gray-900">
        რამდენი წლისაა ბავშვი?
      </p>

      <div className="grid flex-1 grid-cols-3 gap-2 sm:grid-cols-6 sm:gap-3">
        {AGE_GROUPS.map((group) => (
          <Link
            key={group.value}
            /* encodeURIComponent აუცილებელია „12+"-ის გამო: მისამართში
               დაუშიფრავი პლიუსი ჰარს ნიშნავს, ანუ `?age=12+` სერვერზე „12"-ად
               ჩამოდის, `isAgeGroup` მას ვერ ცნობს და ფილტრი უხმაუროდ იკარგება.
               მომხმარებელი „12+"-ს აჭერდა და მთელ კატალოგს იღებდა. */
            href={`/products?age=${encodeURIComponent(group.value)}`}
            // ეკრანის წამკითხველს სრული წარწერა სჭირდება, თვალს კი ციფრი კმარა
            aria-label={group.label}
            className="group flex flex-col items-center justify-center gap-0.5 rounded-lg bg-white px-2 py-2.5 ring-1 ring-gray-200 transition-all hover:-translate-y-0.5 hover:bg-primary-50 hover:shadow-sm hover:ring-primary-300"
          >
            <span className="tnum font-display text-lg font-bold text-gray-900 transition-colors group-hover:text-primary-700 sm:text-xl">
              {group.value}
            </span>
            <span className="text-xs text-gray-500 transition-colors group-hover:text-primary-600">
              წელი
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
