import type { CSSProperties } from "react";

/**
 * მორბენალი სტრიქონი მთავარ გვერდზე (ROADMAP C4).
 *
 * ტექსტი აქ არ იწერება და არც ნაგულისხმევი ჩანაწერი არსებობს: ცარიელი სია
 * ნიშნავს, რომ სტრიქონი საერთოდ არ დგას გვერდზე. სწორედ ეს წესია მთავარი.
 * მორბენალი ხაზი მხოლოდ მაშინ მუშაობს, როცა მასში ვადიანი სიმართლე წერია
 * (უფასო მიტანის ზღვარი, ახალი მაღაზია, აქცია); მუდმივი ლოზუნგი ორ კვირაში
 * უხილავი ხდება და მერე მხოლოდ ადგილს იკავებს. გამოგონილი placeholder-ი
 * სწორედ ასეთ ლოზუნგად იქცეოდა პირველივე დღეს.
 *
 * ანიმაციის მექანიკა `globals.css`-შია, `marquee` უტილიტაში.
 */

/* --- რამდენჯერ უნდა გამეორდეს რიგი და რამდენ ხანს უნდა გარბოდეს ---

   ორივე პასუხს ერთი რიცხვი განსაზღვრავს: რიგის სიგანე პიქსელებში. სერვერზე
   ტექსტის გაზომვა შეუძლებელია, ამიტომ ის ასოების რაოდენობით ფასდება.

   შეფასება განზრახ დაბალია (ქართული ასო 14px-ზე ამაზე ოდნავ განიერია): თუ
   ვცდებით, რიგი ჭეშმარიტზე ვიწროდ ჩაითვლება, გამეორება ერთით მეტი გამოვა
   და ხაზი მაინც უწყვეტი დარჩება. საწინააღმდეგო შეცდომა ეკრანზე ჩანს, ცარიელი
   ადგილის სახით. */
const CHAR_PX = 7;
/** ჩანაწერს შორის დაშორება პლუს გამყოფი წერტილი */
const ITEM_PX = 56;
/** ყველაზე განიერი ეკრანი, რომელსაც ერთი რიგი უნდა ფარავდეს */
const MIN_ROW_PX = 1800;
/** წაკითხვადი სიჩქარე: სწრაფი ხაზი რეკლამის ბანერია და არა ინფორმაცია */
const SPEED_PX_PER_SECOND = 60;

interface MarqueeProps {
  items: string[];
}

export default function Marquee({ items }: MarqueeProps) {
  if (items.length === 0) return null;

  const itemsPx = items.reduce((sum, item) => sum + item.length * CHAR_PX + ITEM_PX, 0);
  const repeat = Math.max(1, Math.ceil(MIN_ROW_PX / itemsPx));
  const seconds = Math.max(12, Math.round((itemsPx * repeat) / SPEED_PX_PER_SECOND));

  /* ერთი რიგი: ჩანაწერები `repeat`-ჯერ. ორივე ასლი ერთნაირია, თორემ
     ნახევარზე დაბრუნება ნახტომად გამოჩნდება. */
  const row = (copy: string) => (
    <ul key={copy} className="flex shrink-0 items-center gap-6 pr-6">
      {Array.from({ length: repeat }).flatMap((_, pass) =>
        items.map((item, index) => (
          <li
            key={`${pass}-${index}`}
            className="flex shrink-0 items-center gap-6 whitespace-nowrap text-sm font-medium text-gray-900"
          >
            {item}
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-500" />
          </li>
        ))
      )}
    </ul>
  );

  /* --- რატომ `accent` და რატომ 200 ---

     ღერძი აქ არჩევანი არაა: `accent` სწორედ ხაზგასმისა და „ყურადღება
     სჭირდება"-ს ფერია, ვადიანი ამბავი კი ზუსტად ეს არის. `primary` ბრენდისა
     და მთავარი მოქმედებისაა, `sale` ფასდაკლებისა და წაშლის, `mint`
     სტატუსის: სამივე სხვა რამეს იტყოდა.

     საფეხური კი გაზომილია და არა შერჩეული: 100 ჯერ სცადა და გვერდის
     მომწვანო ფონზე ის ორმოცპიქსელიან ზოლად ვერ იკითხებოდა, ორივე ხომ
     ღია ტონია. სიმაღლე ამ არჩევანს ცვლის: დიდ ზედაპირზე 100 საკმარისია,
     თხელ ლენტაზე ფერს გამოსაჩენად ნაკლები ადგილი აქვს. `gray-900`
     `accent-200`-ზე 13.41-ია, იხილეთ `contrast-check.mjs`. */
  return (
    <section
      aria-label="საიტის სიახლეები"
      tabIndex={0}
      style={{ "--marquee-seconds": `${seconds}s` } as CSSProperties}
      className="marquee border-y border-accent-300 bg-accent-200 py-2.5 focus-visible:outline-offset-[-3px]"
    >
      {/* ჩანაწერები ერთხელ: წამკითხველისთვის და უმოძრაო რეჟიმისთვის */}
      <ul data-plain className="px-4 text-sm font-medium text-gray-900">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <div data-track aria-hidden="true">
        {row("a")}
        {row("b")}
      </div>
    </section>
  );
}
