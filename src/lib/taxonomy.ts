import type { AgeGroup, Category, Gender } from "@/types";

/** ასაკობრივი ჯგუფები ერთიანი თანმიმდევრობით და ქართული წარწერებით */
export const AGE_GROUPS: { value: AgeGroup; label: string }[] = [
  { value: "0-1", label: "0-1 წელი" },
  { value: "1-3", label: "1-3 წელი" },
  { value: "3-6", label: "3-6 წელი" },
  { value: "6-9", label: "6-9 წელი" },
  { value: "9-12", label: "9-12 წელი" },
  { value: "12+", label: "12 წელზე მეტი" },
];

/** სრული სია: ვენდორი პროდუქტის შექმნისას სამივედან ირჩევს */
export const GENDERS: { value: Gender; label: string }[] = [
  { value: "girl", label: "გოგონა" },
  { value: "boy", label: "ბიჭი" },
  { value: "unisex", label: "უნისექსი" },
];

/**
 * კატალოგის ფილტრში მხოლოდ ორი ვარიანტია.
 * მშობელი არასდროს ეძებს „უნისექსს", ის ეძებს გოგონასთვის ან ბიჭისთვის.
 * უნისექსი ორივე არჩევანში ავტომატურად ჩანს, ამიტომ მესამე ღილაკი მხოლოდ
 * აბნევდა და არაფერს ამატებდა.
 */
export const GENDER_FILTERS = GENDERS.filter(
  (item) => item.value !== "unisex"
);

export function ageGroupLabel(value: AgeGroup): string {
  return AGE_GROUPS.find((item) => item.value === value)?.label ?? value;
}

export function genderLabel(value: Gender): string {
  return GENDERS.find((item) => item.value === value)?.label ?? value;
}

/** ერთი მიმდევრობითი მონაკვეთი: [დასაწყისის ინდექსი, დასასრულის ინდექსი] */
type AgeRun = [number, number];

/** მონაკვეთის საზღვრები რიცხვებად: „1-3"-დან „6-9"-მდე იძლევა „1-9" */
function runBounds(run: AgeRun): { from: string; to: string | null } {
  /* `replace` აქ სავალდებულოა: „12+"-ს ტირე არ აქვს, ანუ `split("-")[0]`
     მთელ „12+"-ს აბრუნებს და ქვემოთ მიწერილი პლიუსი „12++"-ს იძლევა.
     ზუსტად ეს დაიჭირა ამომწურავმა შემოწმებამ. */
  const from = AGE_GROUPS[run[0]].value.split("-")[0].replace("+", "");
  const last = AGE_GROUPS[run[1]].value;
  // „12+" ზედა ზღვარს არ იძლევა
  return { from, to: last === "12+" ? null : last.split("-")[1] };
}

/**
 * რამდენიმე ასაკობრივი ჯგუფი ერთ მოკლე წარწერად.
 * ["3-6","6-9"] იძლევა „3-9 წელი", რადგან ბარათზე სამი ცალკე ბეჯი ზედმეტია.
 *
 * **მხოლოდ მიმდევრობითი ჯგუფები ერწყმის ერთმანეთს და ეს შესწორებაა.**
 * ადრე ფუნქცია უბრალოდ პირველსა და ბოლოს იღებდა, ანუ ხვრელს თავად
 * ავსებდა: ["1-3","9-12"] იწერებოდა როგორც „1-12 წელი", ["3-6","12+"]
 * კი როგორც „3 წლიდან". ორივე შემთხვევაში წარწერა ამბობდა იმას, რაც
 * ვენდორს არ უთქვამს, და თანაც ზუსტად იმ ასაკზე („ეს ხუთი წლისთვისაა"),
 * რომლისთვისაც ნივთი გამორიცხული იყო. ბაზაში ასეთი 290 დამტკიცებულიდან
 * 32 პროდუქტი აღმოჩნდა, ანუ ეს ერთეული გამონაკლისი არ იყო.
 *
 * ხვრელიანი ნაკრები ახლა ორ მონაკვეთად იწერება: „1-3, 9-12 წელი".
 * უფრო გრძელია ერთი სიმბოლოთი და სამაგიეროდ მართალია.
 */
export function ageRangeLabel(groups?: AgeGroup[]): string | null {
  if (!groups?.length) return null;

  const indexes = AGE_GROUPS.reduce<number[]>((found, item, index) => {
    if (groups.includes(item.value)) found.push(index);
    return found;
  }, []);
  if (indexes.length === 0) return null;
  if (indexes.length === 1) return AGE_GROUPS[indexes[0]].label;

  // მიმდევრობითი ჯგუფები ერთ მონაკვეთად იკრიბება, ხვრელი ახალს იწყებს
  const runs: AgeRun[] = [];
  for (const index of indexes) {
    const open = runs[runs.length - 1];
    if (open && index === open[1] + 1) open[1] = index;
    else runs.push([index, index]);
  }

  if (runs.length === 1) {
    const { from, to } = runBounds(runs[0]);
    return to === null ? `${from} წლიდან` : `${from}-${to} წელი`;
  }

  /* ხვრელიანი ნაკრები. ღია მონაკვეთი აქ „12+"-ია და არა „12 წლიდან":
     ერთ სტრიქონში ორი სრული ფრაზა ბეჯში აღარ ეტევა. */
  return `${runs
    .map((run) => {
      const { from, to } = runBounds(run);
      return to === null ? `${from}+` : `${from}-${to}`;
    })
    .join(", ")} წელი`;
}

export function isAgeGroup(value: string): value is AgeGroup {
  return AGE_GROUPS.some((item) => item.value === value);
}

export function isGender(value: string): value is Gender {
  return GENDERS.some((item) => item.value === value);
}

/** მთავარი კატეგორია ქვე-კატეგორიების სიასთან ერთად */
export interface CategoryNode {
  category: Category;
  children: Category[];
}

/** ბრტყელი სიიდან ორდონიანი ხე, სორტირებული */
export function buildCategoryTree(categories: Category[]): CategoryNode[] {
  const roots = categories
    .filter((item) => item.parentId === null)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return roots.map((category) => ({
    category,
    children: categories
      .filter((item) => item.parentId === category.id)
      .sort((a, b) => a.sortOrder - b.sortOrder),
  }));
}

/**
 * კატეგორიის id-ები, რომლებიც ფილტრში უნდა შევიდეს.
 * მთავარ კატეგორიაზე ფილტრაცია ავტომატურად მოიცავს ყველა ქვე-კატეგორიას.
 */
export function categoryIdsForFilter(
  categories: Category[],
  selected: Category
): string[] {
  if (selected.parentId !== null) return [selected.id];
  const childIds = categories
    .filter((item) => item.parentId === selected.id)
    .map((item) => item.id);
  return [selected.id, ...childIds];
}
