import Link from "next/link";
import Image from "next/image";
import { cn } from "@/lib/cn";
import { catalogHref, toggleAge, type CatalogParams } from "@/lib/catalog-url";
import { AGE_GROUPS, GENDER_FILTERS } from "@/lib/taxonomy";
import { GENDER_FACES } from "@/lib/gender-faces";
import { ageFilterTint } from "@/lib/age-tints";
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
      /* ვიწრო ეკრანზე ჩარჩო, ფონი და padding ქრება.

         მიზეზი ადგილია: ჩარჩო და შიდა padding 34 პიქსელს ჭამდა, ხოლო
         ტელეფონზე პირველი პროდუქტი ისედაც 909 პიქსელზე იწყებოდა, ანუ
         844-პიქსელიან ეკრანზე კატალოგი ერთ ნივთსაც არ აჩვენებდა.

         ვიზუალურად არაფერი იკარგება: ფილები ისედაც თეთრია და გვერდის
         ნაცრისფერ ფონზე ისინი თავადვე იკითხება ბლოკად, ზუსტად ისე,
         როგორც ვიტრინის ასაკის ამრჩევი დგას. */
      className="mb-4 sm:mb-6 sm:rounded-lg sm:border sm:border-gray-200 sm:bg-white sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:gap-5 lg:flex-row lg:items-start lg:gap-8">
        {/* --- ასაკი --- */}
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-baseline gap-3 sm:mb-2.5">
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
              /* რიცხვი ეკრანზე აღარ იწერება, მაგრამ მაინც იკითხება: ნულოვანი
                 ვარიანტი უნდა გაფერმკრთალდეს, თორემ მშობელი ცარიელ ჩიხში
                 შედის. თავად ციფრი კი მოიხსნა: ასაკები ერთმანეთს ფარავს
                 (ერთი პროდუქტი ორ ჯგუფშია), ამიტომ მათი ჯამი კატალოგის
                 ჯამს არ ემთხვევა და ეკრანზე ორი რიცხვი ერთმანეთს ეკამათება.
                 კატეგორიების რიცხვები რჩება: იქ თითო პროდუქტი თითო
                 კატეგორიაშია და ჯამი მართლა ჯამია. */
              const count = ageCounts?.get(group.value);
              const empty = count === 0 && !active;

              /* ციფრი დომინირებს, „წელი" კი ქვეშ პატარაა.
                 ზუსტად იგივე ფორმაა, რაც ვიტრინის `AgePicker`-ში, და ეს
                 განზრახაა: ერთი და იგივე არჩევანი ორ ადგილას ერთნაირად უნდა
                 გამოიყურებოდეს. ამ ფორმას ერთი დამატებითი ღირსება აქვს, რის
                 გამოც იქ არჩეულია: რიგი რიცხვობრივ კიბედ იკითხება და არა
                 ექვს ერთნაირ ბლოკად. */
              const body = (
                <>
                  <span
                    className={cn(
                      "tnum font-display text-base font-bold sm:text-lg",
                      empty
                        ? "text-gray-400"
                        : active
                          ? "text-white"
                          : "text-gray-900"
                    )}
                  >
                    {group.value}
                  </span>
                  <span
                    className={cn(
                      "text-[11px] sm:text-xs",
                      empty
                        ? "text-gray-400"
                        : active
                          ? "text-primary-100"
                          : "text-gray-500"
                    )}
                  >
                    წელი
                  </span>
                </>
              );

              const shape =
                "flex flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-2.5 text-center transition-all sm:min-w-20 sm:px-3.5";

              /* ნულოვანი ვარიანტი მკრთალდება, მაგრამ არ ქრება: გამქრალი
                 ვარიანტი მომხმარებელს აფიქრებინებს, რომ ასაკი აღარ არსებობს. */
              if (empty) {
                return (
                  <span
                    key={group.value}
                    aria-disabled
                    aria-label={group.label}
                    className={cn(shape, "cursor-default border-gray-100 bg-gray-50")}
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
                  // თვალს ციფრი კმარა, ეკრანის წამკითხველს კი სრული წარწერა
                  aria-label={group.label}
                  className={cn(
                    shape,
                    /* არჩეული სავსე იასამნისფერია, აურჩეველი კი ასაკის
                       საკუთარ ტონში. ორივე ერთდროულად ვერ იქნება ფერადი:
                       თუ აურჩეველიც სავსეა და არჩეულიც, მაშინ „რომელი
                       მირჩევია" ფერით აღარ იკითხება. ღია ტონი და სავსე
                       ტონი კი ერთმანეთს არასდროს ერევა.

                       ტონი იმავე წყაროდან მოდის, რასაც ვიტრინის ჩიპი
                       კითხულობს: „3-6" ორივეგან ვარდისფერია. */
                    active
                      ? "border-primary-600 bg-primary-600"
                      : `hover:-translate-y-0.5 hover:shadow-sm ${ageFilterTint(group.value)}`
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
        {/* გამყოფი მობილურზეც. დესკტოპზე ის ვერტიკალურია, ვიწრო ეკრანზე კი
            ორი ბლოკი უბრალოდ ერთმანეთს მისდევდა და ერთ გრძელ სიად
            იკითხებოდა. */}
        <div className="border-t border-gray-200 pt-3 sm:pt-4 lg:w-56 lg:shrink-0 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <h2 className="label-caps mb-2 text-gray-500 sm:mb-2.5">ვისთვის</h2>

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
