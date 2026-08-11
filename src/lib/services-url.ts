import { AGE_GROUPS } from "@/lib/taxonomy";
import type { AgeGroup } from "@/types";

/**
 * სერვისების სიის მდგომარეობა მთლიანად URL-შია, იმავე მიზეზით, რაც
 * კატალოგში: გვერდი გასაზიარებელია და უკან დაბრუნება მუშაობს.
 *
 * ცალკე ფაილია და არა `catalog-url.ts`-ის გაფართოება: სერვისს ბრენდი,
 * ფასის დიაპაზონი და მარაგი არ აქვს, სამაგიეროდ ქალაქი აქვს. ერთ ტიპში
 * შერევა ორივე გვერდზე იმ ველების ტარებას ნიშნავდა, რომლებიც იქ არ
 * არსებობს.
 */
export interface ServiceParams {
  category?: string;
  city?: string;
  /** მძიმით გამოყოფილი ასაკები, მრავლობითი არჩევანი */
  age?: string;
  q?: string;
  page?: string;
}

/** ბმული, რომელიც არსებულ ფილტრებს ინარჩუნებს და მხოლოდ მითითებულს ცვლის */
export function servicesHref(
  current: ServiceParams,
  patch: Partial<ServiceParams>
): string {
  const merged = { ...current, ...patch };
  const params = new URLSearchParams();

  const put = (key: keyof ServiceParams, value?: string) => {
    if (value) params.set(key, value);
  };

  put("category", merged.category);
  put("city", merged.city);
  put("age", merged.age);
  put("q", merged.q);

  /* ფილტრის ცვლილება პირველ გვერდზე აბრუნებს, თორემ მომხმარებელი მესამე
     გვერდზე დარჩებოდა, სადაც ახალი შედეგი აღარ არსებობს. */
  const changedFilter = Object.keys(patch).some((key) => key !== "page");
  const page = changedFilter ? undefined : merged.page;
  if (page && page !== "1") params.set("page", page);

  const query = params.toString();
  return query ? `/services?${query}` : "/services";
}

/** ასაკის ჩართვა-გამორთვა, სისტემური თანმიმდევრობის შენარჩუნებით */
export function toggleServiceAge(
  active: AgeGroup[],
  group: AgeGroup
): string | undefined {
  const next = active.includes(group)
    ? active.filter((item) => item !== group)
    : [...active, group];
  return (
    AGE_GROUPS.filter((item) => next.includes(item.value))
      .map((item) => item.value)
      .join(",") || undefined
  );
}
