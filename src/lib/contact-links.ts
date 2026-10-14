import { formatPhone, isValidPhone, phoneDigits } from "@/lib/phone";
import type { VendorContacts } from "@/types";

/* ==========================================================================
   სწრაფი საკონტაქტო არხები (დანართი 2.2).

   ვენდორი ველებს თავისუფლად ავსებს: ერთი წერს „@all4kids", მეორე
   „instagram.com/all4kids", მესამე მთელ მისამართს `https://`-ით. ბმული კი
   სამივე შემთხვევაში ერთი და იგივე უნდა გამოვიდეს, თორემ ღილაკი 404-ზე
   მიდის და მშობელი ფიქრობს, რომ მაღაზია აღარ არსებობს.

   ცალკე ფაილში იმიტომ, რომ ეს ნორმალიზაცია ორ ადგილას სჭირდებათ: სერვისის
   საჯარო გვერდს, სადაც ღილაკები დგას, და ადმინის სიას, სადაც განაცხადის
   შემოწმება ხდება. იქ ის უკვე ხელით ეწერა, აქ კი ერთი წესია.

   ტელეფონი ბაზაში ცხრა ციფრადაა (იხ. `phone.ts`), ხოლო WhatsApp და Viber
   ქვეყნის კოდს ითხოვს, ამიტომ 995 აქ ემატება და არა შენახვისას: შენახული
   ფორმა ერთი უნდა დარჩეს.
   ========================================================================== */

/** საქართველოს კოდი. WhatsApp და Viber ნომერს მის გარეშე ვერ ხსნიან */
const COUNTRY = "995";

/** რა არხზეა ღილაკი. ხატულას არჩევა ამ ველით ხდება */
export type ContactChannel =
  | "phone"
  | "whatsapp"
  | "viber"
  | "facebook"
  | "instagram"
  | "website";

export interface ContactLink {
  channel: ContactChannel;
  /** რა წერია ღილაკზე */
  label: string;
  href: string;
  /** გარე საიტი: ახალ ფანჯარაში იხსნება. `tel:` და `viber:` აპლიკაციაა */
  external: boolean;
  /**
   * ნომერი ადამიანისთვის, მხოლოდ Viber-ზე. `viber://` მხოლოდ აპლიკაციას
   * ხსნის: კომპიუტერზე, სადაც Viber Desktop არ არის, დაჭერა ჩუმად არაფერს
   * აკეთებს. მაშინ ღილაკი ამ ნომერს აკოპირებს და აჩვენებს (`ContactLinkAnchor`).
   */
  number?: string;
}

/** `https://` პრეფიქსისა და ბოლო დახრილის გარეშე */
function bareUrl(value: string): string {
  return value
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

/** სოციალური ქსელის ველი: მისამართიც შეიძლება ეწეროს და მხოლოდ სახელიც */
function socialUrl(value: string, host: string): string | null {
  const bare = bareUrl(value).replace(/^@/, "");
  if (!bare) return null;
  return bare.includes(host) ? `https://${bare}` : `https://${host}/${bare}`;
}

/**
 * ღილაკების სია იმ თანმიმდევრობით, რომლითაც ისინი უნდა დაიხატოს.
 *
 * ცარიელი ველი გამოტოვებულია: „WhatsApp" წარწერა ბმულის გარეშე მშობელს
 * ეუბნება, რომ არხი არსებობს, და შემდეგ არსად მიჰყავს.
 *
 * რიგი შემთხვევითი არ არის. ზარი ყველაზე პირდაპირია, WhatsApp და Viber
 * საქართველოში სწორედ ის ორი აპლიკაციაა, რომლითაც მშობელი ვენდორს წერს,
 * სოციალური ქსელი კი უფრო დათვალიერებაა, ვიდრე კონტაქტი.
 */
export function contactLinks(contacts: VendorContacts): ContactLink[] {
  const links: ContactLink[] = [];

  const phone = phoneDigits(contacts.phone ?? "");
  if (phone) {
    links.push({
      channel: "phone",
      label: formatPhone(phone),
      href: `tel:+${COUNTRY}${phone}`,
      external: false,
    });
  }

  /* WhatsApp და Viber მხოლოდ მაშინ, თუ ნომერი ვარგისია.
     `phoneDigits` ჭარბ ციფრებს ჭრის, ანუ ბაზაში მოხვედრილი
     თერთმეტციფრიანი ნომერი ჩუმად გახდებოდა სხვა, არსებული ნომერი, და
     ღილაკი მშობელს უცნობ ადამიანთან მიიყვანდა. ზარის ნომერი სხვა
     შემთხვევაა: იქ ციფრები წარწერაშივე წერია და ადამიანი თავად ხედავს,
     რასაც რეკავს. */
  const whatsapp = contacts.whatsapp ?? "";
  if (isValidPhone(whatsapp)) {
    links.push({
      channel: "whatsapp",
      label: "WhatsApp",
      href: `https://wa.me/${COUNTRY}${phoneDigits(whatsapp)}`,
      external: true,
    });
  }

  const viber = phoneDigits(contacts.viber ?? "");
  if (isValidPhone(contacts.viber ?? "")) {
    links.push({
      channel: "viber",
      /* `viber://` და არა `https://`: ვებ ვერსია ჩატს ვერ ხსნის, ტელეფონზე
         კი სწორედ აპლიკაცია უნდა გაიხსნას. */
      label: "Viber",
      href: `viber://chat?number=%2B${COUNTRY}${viber}`,
      external: false,
      number: `+${COUNTRY} ${formatPhone(viber)}`,
    });
  }

  if (contacts.facebook) {
    const href = socialUrl(contacts.facebook, "facebook.com");
    if (href) links.push({ channel: "facebook", label: "Facebook", href, external: true });
  }

  if (contacts.instagram) {
    const href = socialUrl(contacts.instagram, "instagram.com");
    if (href) links.push({ channel: "instagram", label: "Instagram", href, external: true });
  }

  if (contacts.website) {
    const bare = bareUrl(contacts.website);
    if (bare) {
      links.push({
        channel: "website",
        label: "ვებგვერდი",
        href: `https://${bare}`,
        external: true,
      });
    }
  }

  return links;
}
