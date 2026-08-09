/**
 * საიტის საჯარო მისამართი.
 *
 * ცალკე ფაილში იმიტომ, რომ სამი ადგილი მას იზიარებს და სამივეს **აბსოლუტური**
 * მისამართი სჭირდება: sitemap, robots და გაზიარების მეტამონაცემები. ფარდობითი
 * ბმული აქ არ გამოდგება, რადგან ამ ტექსტს Google და Facebook კითხულობენ და
 * არა ბრაუზერი, რომელმაც იცის, სად დგას.
 *
 * რიგი განზრახ ასეთია:
 *
 * `NEXT_PUBLIC_SITE_URL` ხელით დაყენებული, ანუ ყველაზე ძლიერი. სწორედ ეს
 * უნდა შეივსოს Vercel-ზე, როცა ნამდვილი დომენი მიება.
 *
 * `VERCEL_PROJECT_PRODUCTION_URL` Vercel-ის საკუთარი ცვლადია და პროექტის
 * მთავარ დომენს აბრუნებს. ის იმისთვისაა, რომ დომენის მიბმამდე sitemap
 * არარსებულ მისამართზე არ მიუთითებდეს.
 *
 * ბოლო საფეხური ნაგულისხმევია და არა ვარაუდი: დომენი ცნობილია, უბრალოდ
 * შეიძლება ჯერ არ იყოს ჩართული.
 */
function resolveSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/+$/, "")}`;

  return "https://all4kids.ge";
}

export const SITE_URL = resolveSiteUrl();

/** აბსოლუტური მისამართი ფარდობითი გზიდან */
export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
