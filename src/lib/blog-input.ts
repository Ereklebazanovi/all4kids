/* ==========================================================================
   რას აგზავნის ბლოგის ფორმა.

   იგივე მიზეზი, რაც `listing-input.ts`-ს აქვს: ერთსა და იმავე ფორმას ორივე
   მხარე უყურებს. ბრაუზერი ავსებს, სერვერი ამოწმებს და ინახავს, ანუ წესები ერთ
   ადგილას უნდა იწერებოდეს. ორ ასლს შორის განსხვავება ყოველთვის ერთნაირად ჩანს:
   ფორმა ამბობს „შენახულია", სერვერი კი უარს ამბობს.

   ეს არ არის შენახული დოკუმენტის ფორმა (`BlogPost`): აქ არც `slug`-ია, არც
   `publishedAt`, არც `readMinutes` და არც `authorName`. ისინი სერვერზე ივსება
   და ფორმის შემონატანიდან არასდროს მოდის.
   ========================================================================== */

/** სტატიის ფორმის ველები */
export interface BlogPostInput {
  title: string;
  /** რედაქტორის HTML. სერვერი მას `sanitizeHtml`-ს ატარებს ჩაწერამდე */
  contentHtml: string;
  /** ცარიელი შეიძლება: მაშინ სერვერი მას ტექსტის დასაწყისიდან აწყობს */
  excerpt: string;
  coverImage?: string;
  /** ხელმოწერა. ცარიელი ნიშნავს, რომ სტატიაზე ავტორი საერთოდ არ ჩანს */
  authorName?: string;
  published: boolean;
  metaTitle?: string;
  metaDescription?: string;
}

export const TITLE_MIN = 4;
export const TITLE_MAX = 120;
/** ხელმოწერის ჭერი. სახელი, ან „all4kids-ის რედაქცია" ტიპის დასახელება */
export const AUTHOR_MAX = 60;
/** ანოტაციის ჭერი 200-ია და არა 160: სიაში ის სრულად ჩანს და არა Google-ში */
export const EXCERPT_MAX = 200;
export const META_TITLE_MAX = 70;
export const META_DESCRIPTION_MAX = 160;

/**
 * ტექსტის მინიმუმი.
 *
 * ბლოგი SEO-სთვისაა და ორი წინადადება ორგანულ შედეგს არ იძლევა: Google მოკლე
 * გვერდს „თხელ შიგთავსად" კითხულობს და ინდექსში დაბლა სვამს. ეს ჭერი დაბალია
 * განზრახ, რადგან ის ხარისხს ვერ გაზომავს: ის მხოლოდ შემთხვევით ცარიელი
 * სტატიის გამოქვეყნებას აჩერებს.
 */
export const CONTENT_MIN_CHARS = 200;

/**
 * ფორმის შემოწმება.
 *
 * ერთი ფუნქცია ორივე მხარისთვის. აბრუნებს ქართულ ტექსტს ან `null`-ს, და ტექსტი
 * პირდაპირ ეკრანზე გამოსატანია: შეცდომა უნდა თქვას, რა მოხდა და რა ქნას.
 *
 * @param plainLength მარკირების გარეშე ტექსტის სიგრძე. ორივე მხარეს ის უკვე
 *   დათვლილია (რედაქტორმა იცის, სერვერზე `htmlToText` ითვლის), ხოლო აქ
 *   `html-sanitize.mjs`-ის იმპორტი კლიენტს ზედმეტ კოდს წააყოლებდა.
 */
export function validateBlogPost(
  input: BlogPostInput,
  plainLength: number
): string | null {
  const title = input.title.trim();
  if (title.length < TITLE_MIN) return "სათაური ძალიან მოკლეა.";
  if (title.length > TITLE_MAX) {
    return `სათაური ${TITLE_MAX} სიმბოლოზე გრძელია.`;
  }

  if (input.excerpt.trim().length > EXCERPT_MAX) {
    return `ანოტაცია ${EXCERPT_MAX} სიმბოლოზე გრძელია.`;
  }
  /* სიგრძის გარდა არაფერი მოწმდება: ხელმოწერა არჩევითია და ცარიელი
     სრულიად ნორმალური მდგომარეობაა. */
  if ((input.authorName ?? "").trim().length > AUTHOR_MAX) {
    return `ავტორის სახელი ${AUTHOR_MAX} სიმბოლოზე გრძელია.`;
  }
  if ((input.metaTitle ?? "").trim().length > META_TITLE_MAX) {
    return `SEO სათაური ${META_TITLE_MAX} სიმბოლოზე გრძელია.`;
  }
  if ((input.metaDescription ?? "").trim().length > META_DESCRIPTION_MAX) {
    return `SEO აღწერა ${META_DESCRIPTION_MAX} სიმბოლოზე გრძელია.`;
  }

  /* ტექსტის სიგრძე მხოლოდ გამოქვეყნებისას მოწმდება. დაუმთავრებელი სტატიის
     შენახვა უნდა შეიძლებოდეს ნებისმიერ მომენტში, თორემ ადმინი ან სამი
     წინადადებით დაწერილს გამოაქვეყნებს, ან ბრაუზერის ჩანართს ღიად დატოვებს. */
  if (input.published && plainLength < CONTENT_MIN_CHARS) {
    return `ტექსტი მოკლეა გამოსაქვეყნებლად: ${plainLength} სიმბოლოა, საჭიროა ${CONTENT_MIN_CHARS}. შეინახეთ მონახაზად და მოგვიანებით დაასრულეთ.`;
  }

  return null;
}

/**
 * ანოტაცია ტექსტიდან.
 *
 * ადმინს ხელით შევსება არ უნდა სჭირდებოდეს: ცარიელი ანოტაცია სიაშიც და
 * გაზიარებისასაც ცარიელ ადგილად ჩანს, ხოლო „აღწერის დაწერა" ის საქმეა,
 * რომელსაც ყველა გამოტოვებს. სიტყვა შუაზე არ იჭრება.
 */
export function excerptFromText(text: string, max = EXCERPT_MAX): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;

  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
