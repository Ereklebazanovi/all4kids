/** ქართული ასოების ლათინური შესატყვისები URL-ებისთვის */
const KA_TO_LATIN: Record<string, string> = {
  ა: "a", ბ: "b", გ: "g", დ: "d", ე: "e", ვ: "v", ზ: "z", თ: "t",
  ი: "i", კ: "k", ლ: "l", მ: "m", ნ: "n", ო: "o", პ: "p", ჟ: "zh",
  რ: "r", ს: "s", ტ: "t", უ: "u", ფ: "p", ქ: "k", ღ: "gh", ყ: "q",
  შ: "sh", ჩ: "ch", ც: "ts", ძ: "dz", წ: "ts", ჭ: "ch", ხ: "kh",
  ჯ: "j", ჰ: "h",
};

/**
 * ქმნის URL-ისთვის უსაფრთხო slug-ს.
 * ქართული ტრანსლიტერირდება ლათინურად, ასე ბმული იკითხება გაზიარებისას
 * და Google-შიც სწორად ინდექსირდება (`/products/satamasho-abc12`).
 */
export function makeSlug(name: string): string {
  const base = [...name.toLowerCase()]
    .map((ch) => KA_TO_LATIN[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  const suffix = Math.random().toString(36).slice(2, 7);
  return base ? `${base}-${suffix}` : `item-${suffix}`;
}
