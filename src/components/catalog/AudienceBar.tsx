import Link from "next/link";
import Image from "next/image";
import { cn } from "@/lib/cn";
import { catalogHref, toggleAge, type CatalogParams } from "@/lib/catalog-url";
import { AGE_GROUPS, GENDER_FILTERS } from "@/lib/taxonomy";
import { GENDER_FACES } from "@/lib/gender-faces";
import type { AgeGroup, Gender } from "@/types";

/* ვისთვის ეძებ: კატალოგის მთავარი ღერძი.
 *
 * მშობელი „სათამაშოს" არ ეძებს, ის ეძებს „რა ვაჩუქო 4 წლის ბიჭს". ასაკი
 * კატეგორიაზე ძლიერი ფილტრია და მონაცემიც ამას ადასტურებს: ერთი ასაკობრივი
 * ჯგუფი კატალოგის მესამედს ფარავს, მეორე კი მეათედს.
 *
 * ამიტომ ეს ორი ღერძი ბადის თავზეა და არა გვერდით სვეტში: ისინი არასდროს
 * იმალება მობილურის შტორაში, სადაც მთავარ კითხვას დაჭერა სჭირდება.
 * სვეტში მხოლოდ დაზუსტება რჩება (ფასი, მარაგი, ბრენდი).
 *
 * ფორმაც განზრახ განსხვავდება: ასაკი ორსტრიქონიანი ფილაა რიცხვით, კატეგორია
 * კი თხელი ტაბი. თუ ორივე ერთნაირი ჩიპია, თვალისთვის ისინი ერთი და იმავე
 * წონის არჩევანია, რაც ზუსტად ის პრობლემაა, რასაც ვასწორებთ.
 */

export default function AudienceBar({
  activeAges,
  activeGender,
  ageCounts,
  current,
}: {
  activeAges: AgeGroup[];
  activeGender?: Gender;
  /** ასაკი → პროდუქტების რაოდენობა. ძებნისას undefined: ტექსტს ვერ ვითვლით. */
  ageCounts?: Map<AgeGroup, number>;
  current: CatalogParams;
}) {
  const hasAge = activeAges.length > 0;

  return (
    <section
      aria-label="ასაკი და ვისთვის"
      className="mb-6 rounded-lg border border-gray-200 bg-white p-4 sm:p-5"
    >
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-8">
        {/* --- ასაკი --- */}
        <div className="min-w-0 flex-1">
          <div className="mb-2.5 flex items-baseline gap-3">
            <h2 className="label-caps text-gray-500">ბავშვის ასაკი</h2>
            {hasAge && (
              <Link
                href={catalogHref(current, { age: undefined })}
                className="text-xs text-gray-500 underline-offset-2 transition-colors hover:text-gray-900 hover:underline"
              >
                გასუფთავება
              </Link>
            )}
          </div>

          {/* მობილურზე ბადე და არა თავისუფალი გადატანა.

              ჩიპები შიგთავსის სიგანისა იყო, ანუ რიგები არათანაბრად ივსებოდა
              (სამი, ორი, ერთი) და ბოლო ჩიპი ეკრანიდან გადმოდიოდა. სამი
              თანაბარი სვეტი ორ სუფთა რიგს იძლევა და ყველა ჩიპს ერთსა და
              იმავე დასაჭერ ფართობს აძლევს. დესკტოპზე გადატანა რჩება: იქ
              სივრცე ბევრია და თანაბარი სვეტები ცარიელ ადგილს ჭიმავდა. */}
          <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
            {AGE_GROUPS.map((group) => {
              const active = activeAges.includes(group.value);
              const count = ageCounts?.get(group.value);
              const empty = count === 0 && !active;

              const body = (
                <>
                  {/* ვიწრო ეკრანზე ერთი საფეხურით პატარა: „12 წელზე მეტი"
                      სამსვეტიან უჯრაში მხოლოდ ასე ეტევა ერთ სტრიქონად. */}
                  <span className="text-[13px] font-medium sm:text-sm">
                    {group.label}
                  </span>
                  {count != null && (
                    <span
                      className={cn(
                        "tnum text-xs",
                        active ? "text-primary-200" : "text-gray-400"
                      )}
                    >
                      {count}
                    </span>
                  )}
                </>
              );

              const shape =
                "flex flex-col items-center gap-0.5 rounded-lg border px-2 py-2 text-center transition-colors sm:min-w-20 sm:px-3.5";

              /* ნულოვანი ვარიანტი მკრთალდება, მაგრამ არ ქრება: გამქრალი
                 ვარიანტი მომხმარებელს აფიქრებინებს, რომ ასაკი აღარ არსებობს. */
              if (empty) {
                return (
                  <span
                    key={group.value}
                    aria-disabled
                    className={cn(
                      shape,
                      "cursor-default border-gray-100 bg-gray-50 text-gray-400"
                    )}
                  >
                    {body}
                  </span>
                );
              }

              return (
                <Link
                  key={group.value}
                  href={catalogHref(current, {
                    age: toggleAge(activeAges, group.value),
                  })}
                  aria-pressed={active}
                  className={cn(
                    shape,
                    active
                      ? "border-primary-600 bg-primary-600 text-white"
                      : "border-gray-200 bg-white text-gray-800 hover:border-primary-400 hover:bg-primary-50 hover:text-primary-900"
                  )}
                >
                  {body}
                </Link>
              );
            })}
          </div>
        </div>

        {/* --- ვისთვის ---
            ერთი არჩევანი, ამიტომ სეგმენტირებული გადამრთველი და არა ჩიპები.
            უნისექსი ცალკე ღილაკად არ არის: ის ორივე არჩევანში ისედაც ჩანს. */}
        <div className="lg:w-56 lg:shrink-0 lg:border-l lg:border-gray-200 lg:pl-8">
          <h2 className="label-caps mb-2.5 text-gray-500">ვისთვის</h2>

          {/* გამყოფი ხაზი ორ ნახევარს შორის.

              ერთი ჩარჩო გამყოფის გარეშე ერთ ველად იკითხებოდა და არა ორ
              დასაჭერ ღილაკად: ტესტირებისას ზუსტად ეს შენიშვნა მოვიდა.
              ხაზი იმავე სეგმენტირებულ გადამრთველს ტოვებს (ერთი არჩევანი
              ორიდან) და მაინც ამბობს, რომ ორი მხარეა. */}
          <div className="flex divide-x divide-gray-300 rounded-md border border-gray-300 bg-white p-0.5">
            {GENDER_FILTERS.map((option) => {
              const active = activeGender === option.value;
              return (
                <Link
                  key={option.value}
                  href={catalogHref(current, {
                    gender: active ? undefined : option.value,
                  })}
                  aria-pressed={active}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-sm px-2 py-2 text-center text-sm transition-colors sm:py-1.5",
                    active
                      ? "bg-secondary-600 font-medium text-white"
                      : "text-gray-700 hover:bg-gray-50"
                  )}
                >
                  {/* სახეები იგივეა, რაც ვიტრინაზე: ერთი და იგივე არჩევანი ორ
                      ადგილას ერთნაირად უნდა გამოიყურებოდეს. */}
                  <span
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full transition-colors",
                      active ? "bg-white" : "bg-gray-100"
                    )}
                  >
                    <Image
                      src={GENDER_FACES[option.value]}
                      alt=""
                      aria-hidden
                      width={48}
                      height={48}
                      className="h-5 w-5 object-contain"
                    />
                  </span>
                  {option.label}
                </Link>
              );
            })}
          </div>

          {/* უნისექსის ახსნა მხოლოდ მაშინ, როცა არჩევანი გაკეთებულია.
              ამის გარეშე მშობელი ფიქრობს, რომ ნახევარი კატალოგი დაეკარგა. */}
          {activeGender && (
            <p className="mt-2 text-xs leading-relaxed text-gray-500">
              ნაჩვენებია შესაბამისი და უნისექს პროდუქტები.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
