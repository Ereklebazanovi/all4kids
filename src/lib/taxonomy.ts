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

/**
 * რამდენიმე ასაკობრივი ჯგუფი ერთ მოკლე წარწერად.
 * ["3-6","6-9"] იძლევა „3-9 წელი", რადგან ბარათზე სამი ცალკე ბეჯი ზედმეტია.
 */
export function ageRangeLabel(groups?: AgeGroup[]): string | null {
  if (!groups?.length) return null;

  const ordered = AGE_GROUPS.filter((item) => groups.includes(item.value));
  if (ordered.length === 0) return null;
  if (ordered.length === 1) return ordered[0].label;

  const from = ordered[0].value.split("-")[0];
  const last = ordered[ordered.length - 1].value;
  // „12+" ზედა ზღვარს არ იძლევა, ამიტომ ღია დიაპაზონად ვწერთ
  if (last === "12+") return `${from} წლიდან`;
  return `${from}-${last.split("-")[1]} წელი`;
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
