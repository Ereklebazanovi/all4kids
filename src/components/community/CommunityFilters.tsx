import Link from "next/link";
import { cn } from "@/lib/cn";
import { AGE_GROUPS } from "@/lib/taxonomy";
import { CITIES } from "@/lib/regions";
import { KINDS } from "@/lib/community-input";
import type { CommunityFilters as Filters } from "@/lib/server/community";

/**
 * დაფის ფილტრები.
 *
 * ბმულებია და არა ღილაკები, იმავე მიზეზით რაც კატალოგში: მდგომარეობა
 * მისამართშია, გაზიარებადია და უკან დაბრუნება მუშაობს. ეს ასევე ნიშნავს,
 * რომ სერვერული გვერდი კლიენტურ მდგომარეობას არ ელოდება.
 *
 * ასაკი აქ ერთია და არა მრავალი: კატალოგში მშობელი ორ ასაკს ერთდროულად
 * ირჩევს, დაფაზე კი განცხადებების რაოდენობა ისეთია, რომ ერთი საკმარისზე
 * მეტიც კია. ტიპი მაინც `AgeGroup[]`-ია, რომ სერვერის მხარემ ორივე
 * შემთხვევა ერთნაირად დაამუშაოს.
 */

/** მისამართის აწყობა, მხოლოდ არსებული პარამეტრებით */
function hrefWith(current: Filters, patch: Partial<Filters>): string {
  const next = { ...current, ...patch };
  const params = new URLSearchParams();

  if (next.kind) params.set("kind", next.kind);
  if (next.city) params.set("city", next.city);
  if (next.ageGroups?.length) {
    /* „12+" აუცილებლად დაშიფრული: მისამართში დაუშიფრავი პლიუსი ჰარს
       ნიშნავს, ანუ პარამეტრი სერვერამდე „12"-ად ჩამოდის და ფილტრი
       უხმაუროდ იკარგება. `URLSearchParams` ამას თავად აკეთებს. */
    params.set("age", next.ageGroups[0]);
  }
  if (next.query) params.set("q", next.query);

  const qs = params.toString();
  return qs ? `/community?${qs}` : "/community";
}

const chip =
  "inline-flex items-center rounded-full px-3 py-1.5 text-sm transition-colors";
const on = "bg-primary-600 text-white";
const off = "bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-primary-50";

export default function CommunityFilters({ filters }: { filters: Filters }) {
  const age = filters.ageGroups?.[0];

  return (
    <div className="flex flex-col gap-4">
      {/* ძებნა და ქალაქი ერთ ფორმაშია და არა ორ კონტროლად: ორივე აკრეფილი
          არჩევანია და ერთი ღილაკით უნდა გაიგზავნოს. ტიპი და ასაკი ჩიპებია,
          რადგან ისინი ერთი დაწკაპუნებით იცვლება. */}
      <form action="/community" className="flex flex-col gap-2 sm:flex-row">
        {/* არსებული ჩიპები ძებნისას არ უნდა დაიკარგოს */}
        {filters.kind && <input type="hidden" name="kind" value={filters.kind} />}
        {age && <input type="hidden" name="age" value={age} />}

        <input
          type="search"
          name="q"
          defaultValue={filters.query ?? ""}
          placeholder="ეძებთ კონკრეტულ ნივთს?"
          aria-label="ძებნა დაფაზე"
          className="flex-1 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:border-primary-500 focus:outline-none"
        />

        <select
          name="city"
          defaultValue={filters.city ?? ""}
          aria-label="ქალაქი"
          className="rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 focus:border-primary-500 focus:outline-none"
        >
          <option value="">ყველა ქალაქი</option>
          {CITIES.map((city) => (
            <option key={city} value={city}>
              {city}
            </option>
          ))}
        </select>

        <button
          type="submit"
          className="rounded-md bg-primary-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-700"
        >
          ძებნა
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={hrefWith(filters, { kind: undefined })}
          className={cn(chip, filters.kind ? off : on)}
        >
          ყველა
        </Link>
        {/* „ყველა" სამივეს აჩვენებს და „ვეძებ" მასში ჩათვლილია: ხმაურის
            შიშით მისი გამოცალკევება ზუსტად იმ ეფექტს კლავს, რისთვისაც ის
            არსებობს. მთავაზებელი თხოვნას უთხოვნელად უნდა ხედავდეს. */}
        {KINDS.map((item) => (
          <Link
            key={item.value}
            href={hrefWith(filters, { kind: item.value })}
            className={cn(chip, filters.kind === item.value ? on : off)}
          >
            {item.badge}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="label-caps mr-1 text-gray-500">ასაკი</span>
        <Link
          href={hrefWith(filters, { ageGroups: [] })}
          className={cn(chip, age ? off : on)}
        >
          ყველა
        </Link>
        {AGE_GROUPS.map((group) => (
          <Link
            key={group.value}
            href={hrefWith(filters, { ageGroups: [group.value] })}
            className={cn(chip, "tnum", age === group.value ? on : off)}
          >
            {group.value}
          </Link>
        ))}
      </div>

    </div>
  );
}
