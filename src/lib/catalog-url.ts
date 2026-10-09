import type { AgeGroup } from "@/types";
import { AGE_GROUPS } from "@/lib/taxonomy";

/**
 * კატალოგის მდგომარეობა მთლიანად URL-შია.
 * ასე ფილტრიანი გვერდი გასაზიარებელია, უკან დაბრუნება მუშაობს
 * და SSR-ს კლიენტის მდგომარეობა არ სჭირდება.
 */
export interface CatalogParams {
  category?: string;
  /** მძიმით გამოყოფილი ასაკები, მრავლობითი არჩევანი */
  age?: string;
  gender?: string;
  /** მძიმით გამოყოფილი ბრენდები, მრავლობითი არჩევანი */
  brand?: string;
  min?: string;
  max?: string;
  /** "1" → მხოლოდ მარაგში არსებული */
  stock?: string;
  /** "1" → მხოლოდ ფასდაკლებული */
  sale?: string;
  q?: string;
  sort?: string;
  page?: string;
}

/**
 * ბმული, რომელიც არსებულ ფილტრებს ინარჩუნებს და მხოლოდ მითითებულს ცვლის.
 * ფილტრის ნებისმიერი ცვლილება ავტომატურად აბრუნებს პირველ გვერდზე, თორემ
 * მომხმარებელი მეხუთე გვერდზე დარჩებოდა, სადაც ახალი შედეგი აღარ არსებობს.
 */
export function catalogHref(
  current: CatalogParams,
  patch: Partial<CatalogParams>
): string {
  const merged = { ...current, ...patch };
  const params = new URLSearchParams();

  const put = (key: keyof CatalogParams, value?: string) => {
    if (value) params.set(key, value);
  };

  put("category", merged.category);
  put("age", merged.age);
  put("gender", merged.gender);
  put("brand", merged.brand);
  put("min", merged.min);
  put("max", merged.max);
  put("stock", merged.stock);
  put("sale", merged.sale);
  put("q", merged.q);
  // "ახალი" ნაგულისხმევია, URL-ს ტყუილად არ ვტვირთავთ
  if (merged.sort && merged.sort !== "new") params.set("sort", merged.sort);

  const changedFilter = Object.keys(patch).some(
    (key) => key !== "page" && key !== "sort"
  );
  const page = changedFilter ? undefined : merged.page;
  if (page && page !== "1") params.set("page", page);

  const query = params.toString();
  return query ? `/products?${query}` : "/products";
}

/** ერთი მნიშვნელობის ჩართვა-გამორთვა მძიმით გამოყოფილ სიაში */
function toggleIn(list: string[], value: string): string[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

/** ასაკის ჩართვა-გამორთვა, სისტემური თანმიმდევრობის შენარჩუნებით */
export function toggleAge(active: AgeGroup[], group: AgeGroup): string | undefined {
  const next = toggleIn(active, group);
  const ordered = AGE_GROUPS.filter((item) => next.includes(item.value)).map(
    (item) => item.value
  );
  return ordered.join(",") || undefined;
}

/** ბრენდის ჩართვა-გამორთვა, ანბანური თანმიმდევრობით */
export function toggleBrand(active: string[], brand: string): string | undefined {
  return toggleIn(active, brand).sort().join(",") || undefined;
}

/** მძიმით გამოყოფილი პარამეტრის სუფთა სიად დაშლა */
export function parseList(value?: string): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}
