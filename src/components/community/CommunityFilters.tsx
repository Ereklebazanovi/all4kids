import Link from "next/link";
import { Gift, Search, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { AGE_GROUPS } from "@/lib/taxonomy";
import { CITIES } from "@/lib/regions";
import { KINDS } from "@/lib/community-input";
import type { CommunityFilters as Filters } from "@/lib/server/community";
import type { CommunityKind } from "@/types";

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

/* ==========================================================================
   განცხადების ტიპი: ფილები და არა ნაცრისფერი ჩიპები.

   ეს ერთდროულად ორ პრობლემას ხსნის.

   პირველი, ახსნა. გვერდის თავში ხუთსტრიქონიანი აბზაცი ეწერა, რომელიც
   ტიპებს სიტყვებით ჩამოთვლიდა. ხატულა იმავეს ერთი შეხედვით ამბობს და
   ტექსტს აღარ ითხოვს: სწორედ ეს არის „ნაკლები მიწებებული ტექსტი".

   მეორე, ფერი. დაფა მთლიანად იასამნისფერსა და ნაცრისფერში იყო, ანუ
   ერთფეროვანი. ხატულებს ფერი **არჩევის გარეშეც** აქვთ, ანუ რიგი
   ჩატვირთვისთანავე ფერადია და არა მხოლოდ დაჭერის შემდეგ.

   ტონები ახალი არ არის: ზუსტად იგივე შესაბამისობაა, რაც ბარათების
   ბეჯებზე უკვე დგას (`CommunityCard`). ორი სხვადასხვა ფერის სისტემა ერთ
   გვერდზე იმას ნიშნავს, რომ არცერთს არ დაუჯერებენ.

   არჩეული ფილა შევსებული არ არის და ეს გაზომვის შედეგია: თეთრი ტექსტი
   `leaf-600`-ზე 4.98-ს იძლევა, მაგრამ `accent-600`-ზე მხოლოდ 3.16-ს, ანუ
   შევსებული ფილა ორ ტიპზე ორნაირად მოიქცეოდა. ღია ტონი მუქი წარწერით
   ორივეზე 5.29-ს ზემოთაა და თანაც უფრო ჰაეროვანია, რასაც დიზაინ-სისტემა
   ისედაც ითხოვს.

   „ჩუქება" `mint`-იდან `leaf`-ზე გადავიდა. `mint` სემანტიკურია და
   „თანხა შემოვიდა, ჩაბარდა, დამტკიცდა" ჰქვია, აქ კი ის განცხადების ტიპს
   აღნიშნავდა, ანუ სტატუსის ფერი დეკორაციად იყო ნასესხები. `leaf` ზუსტად
   ამისთვის შემოვიდა: იგივე მწვანე შეგრძნება, სტატუსის დატვირთვის გარეშე.
   ========================================================================== */

const KIND_ICONS: Record<CommunityKind, LucideIcon> = {
  giveaway: Gift,
  looking: Search,
};

/** ხატულის ფერი და არჩეული ფილის ტონი, ტიპების მიხედვით */
const KIND_TONES: Record<CommunityKind, { icon: string; active: string }> = {
  giveaway: { icon: "text-leaf-700", active: "border-leaf-300 bg-leaf-50" },
  looking: { icon: "text-accent-700", active: "border-accent-300 bg-accent-50" },
};

export default function CommunityFilters({ filters }: { filters: Filters }) {
  const age = filters.ageGroups?.[0];

  return (
    <div className="flex flex-col gap-4">
      {/* „ყველა" ცალკე ფილა არ არის: მას ფერი არ ეკუთვნის და რიგს
          არღვევდა. გასუფთავება მხოლოდ მაშინ ჩნდება, როცა მართლაც არის
          გასასუფთავებელი, ზუსტად ისე, როგორც კატალოგში ასაკზე.

          „ყველა" ორივეს აჩვენებს და „ვეძებ" მასში ჩათვლილია: ხმაურის
          შიშით მისი გამოცალკევება ზუსტად იმ ეფექტს კლავს, რისთვისაც ის
          არსებობს. მთავაზებელი თხოვნას უთხოვნელად უნდა ხედავდეს. */}
      <div className="flex flex-col gap-2">
        {filters.kind && (
          <Link
            href={hrefWith(filters, { kind: undefined })}
            className="self-start text-xs text-gray-500 underline-offset-2 transition-colors hover:text-gray-900 hover:underline"
          >
            ყველა ტიპი
          </Link>
        )}

        <div className="grid grid-cols-2 gap-2 sm:gap-3">
          {KINDS.map((item) => {
            const Icon = KIND_ICONS[item.value];
            const tone = KIND_TONES[item.value];
            const active = filters.kind === item.value;

            return (
              <Link
                key={item.value}
                href={hrefWith(filters, { kind: item.value })}
                aria-pressed={active}
                className={cn(
                  "flex flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-3 text-center transition-all",
                  active
                    ? tone.active
                    : "border-gray-200 bg-white hover:-translate-y-0.5 hover:shadow-sm"
                )}
              >
                <Icon size={20} className={cn("shrink-0", tone.icon)} />
                <span className="text-sm font-medium text-gray-900">
                  {item.badge}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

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
          aria-label="ძებნა განცხადებებში"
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

        {/* კონტურიანი და არა შევსებული.

            ტელეფონზე ორივე ღილაკი მთელ სიგანეზე იჭიმებოდა და ერთმანეთის
            ქვეშ ორი ერთნაირი იასამნისფერი ზოლი იდგა: „განცხადების დადება"
            და „ძებნა". დიზაინ-სისტემაში `primary` ბრენდი და **მთავარი**
            მოქმედებაა, ანუ ორი მთავარი მოქმედება ნიშნავს, რომ არცერთი არაა
            მთავარი. დაფაზე მთავარი დადებაა, ძებნა კი დაზუსტება. */}
        <button
          type="submit"
          className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 transition-colors hover:border-gray-400 hover:bg-gray-50"
        >
          ძებნა
        </button>
      </form>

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
