import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import type { MarqueeItem } from "@/types";

/**
 * მორბენალი სტრიქონი მთავარ გვერდზე (ROADMAP C4).
 *
 * ტექსტი აქ არ იწერება და არც ნაგულისხმევი ჩანაწერი არსებობს: ცარიელი სია
 * ნიშნავს, რომ სტრიქონი საერთოდ არ დგას გვერდზე. მორბენალი ხაზი მხოლოდ
 * მაშინ მუშაობს, როცა მასში ვადიანი სიმართლე წერია (უფასო მიტანის ზღვარი,
 * ახალი მაღაზია, აქცია); მუდმივი ლოზუნგი ორ კვირაში უხილავი ხდება და მერე
 * მხოლოდ ადგილს იკავებს. გამოგონილი placeholder-ი სწორედ ასეთ ლოზუნგად
 * იქცეოდა პირველივე დღეს.
 *
 * პირველი ვერსია ყვითელ ზოლზე მშრალი ტექსტი იყო და ორი რამ აკლდა. ჯერ
 * ერთი, ვადიან ამბავს თითქმის ყოველთვის მისამართი აქვს („ახალი მაღაზია"
 * მის ვიტრინაზე, „გაზიარებულია 12 ნივთი" გაზიარების სივრცეში), ანუ
 * ტექსტი, რომელსაც დაწკაპუნება არ შეუძლია, გზას აჩვენებს და არსად უშვებს.
 * მეორეც,
 * კიდიდან კიდემდე გადებული ფერადი ზოლი ბანერის ჟანრია, გვერდის დანარჩენი
 * ენა კი თეთრი ბარათია მომწვანო ფონზე. ახლა ჩანაწერი ზუსტად ასეთი
 * კაფსულაა და ლენტას საკუთარი ფონი აღარ აქვს.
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
/** ბეიჯის ასო 12px-ია, ანუ ვიწრო */
const BADGE_CHAR_PX = 6;
/** კაფსულის საკუთარი padding პლუს მეზობელთან დაშორება */
const PILL_PX = 44;
/** ბეიჯის padding და მისი დაშორება ტექსტამდე */
const BADGE_PX = 26;
/** ისარი და მისი დაშორება */
const ARROW_PX = 21;
/** ყველაზე განიერი ეკრანი, რომელსაც ერთი რიგი უნდა ფარავდეს */
const MIN_ROW_PX = 1800;
/** წაკითხვადი სიჩქარე: სწრაფი ხაზი რეკლამის ბანერია და არა ინფორმაცია */
const SPEED_PX_PER_SECOND = 60;

function widthOf(item: MarqueeItem): number {
  return (
    item.text.length * CHAR_PX +
    PILL_PX +
    (item.badge ? item.badge.length * BADGE_CHAR_PX + BADGE_PX : 0) +
    (item.href ? ARROW_PX : 0)
  );
}

/* კაფსულის სახე. იგივე ენაა, რაც `Card`-ს: თეთრი, ნაზი კონტური, რბილი
   ჩრდილი. განსხვავება მხოლოდ ფორმაა, რადგან ერთწინადადებიანი ამბავი
   ბარათი არაა. */
const SHELL =
  "flex shrink-0 items-center gap-2 rounded-full border border-gray-200 bg-white " +
  "py-1.5 text-sm font-medium text-gray-800 shadow-xs";

/**
 * ერთი ჩანაწერი.
 *
 * `decorative` ნიშნავს, რომ ეს ასლი მოძრავ ლენტაშია. ასლი თაგვს ისევე
 * ემორჩილება, როგორც ორიგინალი (ვინც ხედავს, ის აწკაპუნებს), მაგრამ
 * კლავიატურის რიგში არ დგას: ლენტა `aria-hidden`-ია, ხოლო `aria-hidden`-ის
 * შიგნით მოხვედრილი ფოკუსი ეკრანის წამკითხველს „არარსებულ" ბმულზე აყენებს.
 * კლავიატურას ნამდვილი სია ემსახურება, რომელიც ფოკუსზე ჩნდება.
 */
function Pill({ item, decorative = false }: { item: MarqueeItem; decorative?: boolean }) {
  const padding = cn(item.badge ? "pl-1.5" : "pl-4", item.href ? "pr-3" : "pr-4");

  const body = (
    <>
      {item.badge && (
        <span className="shrink-0 rounded-full bg-leaf-100 px-2 py-0.5 text-xs leading-5 font-semibold text-leaf-800">
          {item.badge}
        </span>
      )}
      <span className="whitespace-nowrap">{item.text}</span>
      {/* ისარი ჩიპთან ერთად მუქდება: ის ერთადერთი ნიშანია, რომელიც ამბობს,
          რომ ეს ჩანაწერი სადმე მიდის, და hover-ზე სწორედ ამას ადასტურებს. */}
      {item.href && (
        <ArrowUpRight
          size={13}
          className="shrink-0 text-gray-400 transition-colors group-hover:text-primary-600"
        />
      )}
    </>
  );

  /* ბმულის გარეშე ეს ბმული არ არის. მისამართის მქონე და უმისამართო
     ჩანაწერი ერთნაირად რომ გამოიყურებოდეს, კურსორი ერთზე იცვლებოდა და
     მეორეზე არა, ანუ ფორმა დაპირებას დებდა, რომელსაც ვერ ასრულებდა. */
  if (!item.href) {
    return <span className={cn(SHELL, padding)}>{body}</span>;
  }

  return (
    <Link
      href={item.href}
      tabIndex={decorative ? -1 : undefined}
      className={cn(
        SHELL,
        padding,
        "group transition-all duration-200 hover:border-primary-300 hover:shadow-sm"
      )}
    >
      {body}
    </Link>
  );
}

interface MarqueeProps {
  items: MarqueeItem[];
}

export default function Marquee({ items }: MarqueeProps) {
  if (items.length === 0) return null;

  const rowPx = items.reduce((sum, item) => sum + widthOf(item), 0);
  const repeat = Math.max(1, Math.ceil(MIN_ROW_PX / rowPx));
  const seconds = Math.max(12, Math.round((rowPx * repeat) / SPEED_PX_PER_SECOND));

  /* ერთი რიგი: ჩანაწერები `repeat`-ჯერ. ორივე ასლი ერთნაირია, თორემ
     ნახევარზე დაბრუნება ნახტომად გამოჩნდება. */
  const row = (copy: string) => (
    <ul key={copy} className="flex shrink-0 items-center gap-3 pr-3">
      {Array.from({ length: repeat }).flatMap((_, pass) =>
        items.map((item, index) => (
          <li key={`${pass}-${index}`} className="flex">
            <Pill item={item} decorative />
          </li>
        ))
      )}
    </ul>
  );

  return (
    <section
      aria-label="საიტის სიახლეები"
      tabIndex={0}
      style={{ "--marquee-seconds": `${seconds}s` } as CSSProperties}
      className="marquee py-3.5 focus-visible:outline-offset-[-3px] sm:py-5"
    >
      {/* ნამდვილი სია: ერთხელ, ნამდვილი ბმულებით. ეკრანის წამკითხველი და
          კლავიატურა მას ხედავენ, ლენტა კი მათთვის არ არსებობს. */}
      <ul data-plain className="flex flex-wrap items-center justify-center gap-3 px-4">
        {items.map((item, index) => (
          <li key={`${item.text}-${index}`} className="flex">
            <Pill item={item} />
          </li>
        ))}
      </ul>

      <div data-track aria-hidden="true">
        {row("a")}
        {row("b")}
      </div>
    </section>
  );
}
