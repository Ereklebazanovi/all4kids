"use client";

import { useRef, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";

/* ცოცხალი ძებნა კატალოგში, Enter ყველგან სხვაგან.
 *
 * ტაიმერი განზრახ `useEffect`-ში არ არის, არამედ თავად აკრეფის დამმუშავებელში.
 * მიზეზი ისაა, რომ ეს კომპონენტი ერთ გვერდზე რამდენჯერმე დგას: ჰედერს აქვს
 * დესკტოპისა და მობილურის ცალკე ასლი და ორივე DOM-ში ცოცხალია, მხოლოდ CSS
 * მალავს.
 *
 * როცა ტაიმერი ეფექტში იდგა, სამივე ასლი მისამართს თავის ტექსტს წერდა:
 * აკრეფდი ერთში, მისამართი ხდებოდა `?q=სა`, დანარჩენებს კი მეხსიერებაში
 * ცარიელი ტექსტი ჰქონდათ და 400 მილიწამში მისამართს ასუფთავებდნენ. შემდეგ
 * პირველი ისევ წერდა. ეს იყო უსასრულო მარყუჟი: ეკრანი ციმციმებდა და
 * ხანდახან „ვერაფერი მოიძებნა" ჩნდებოდა.
 *
 * დამმუშავებელში ტაიმერი ნიშნავს, რომ მისამართს **მხოლოდ ის ასლი ცვლის,
 * რომელშიც მართლა აკრიფეს.** დანარჩენები უბრალოდ ჩუმად დგანან.
 */

/** რამდენ ხანს ველოდებით აკრეფის შეწყვეტას */
const DEBOUNCE_MS = 450;

/**
 * სამზე მოკლე მოთხოვნა არ იგზავნება.
 *
 * ეს იგივე ზღვარია, რითიც პროდუქტის პრეფიქსები იწერება
 * (`MIN_TOKEN` ფაილში `src/lib/search-tokens.mjs`). ქართულში ორი ასო
 * სიტყვა არ არის: „სა" ერთნაირად ერგება სათამაშოს, საჩუქარს, სავარძელს
 * და საბავშვოს, ანუ კატალოგის ნახევარს. ორი ზღვარი ერთმანეთს უნდა
 * ემთხვეოდეს, თორემ ველი მოთხოვნას გააგზავნიდა და შედეგი ყოველთვის
 * ცარიელი იქნებოდა.
 */
const MIN_LENGTH = 3;

export default function SearchBar({
  className,
}: {
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeQuery = searchParams.get("q") ?? "";

  const [value, setValue] = useState(activeQuery);
  const timer = useRef<number | undefined>(undefined);

  function navigate(nextValue: string) {
    const query = nextValue.trim();
    if (query === activeQuery) return;

    // კატალოგში დგომისას ფილტრები ნარჩუნდება, სხვა გვერდიდან სუფთა ძებნაა
    const params = new URLSearchParams(
      pathname === "/products" ? searchParams.toString() : ""
    );
    if (query) params.set("q", query);
    else params.delete("q");
    params.delete("page");

    const suffix = params.toString();
    router.replace(`/products${suffix ? `?${suffix}` : ""}`, { scroll: false });
  }

  function handleChange(nextValue: string) {
    setValue(nextValue);
    window.clearTimeout(timer.current);

    /* ცოცხალი ძებნა მხოლოდ კატალოგში.
     *
     * ადრე ის ყველგან მუშაობდა და გვერდს აცლიდა ადამიანს: პროდუქტის
     * აღწერას კითხულობდი, საძიებოში ორი სიტყვა აკრიფე და ნახევარ წამში
     * ეკრანზე უკვე კატალოგი იდგა, თანაც Enter-ის გარეშე. კატალოგში იგივე
     * ქცევა სასურველია, რადგან შედეგი იქვეა და გვერდი არსად იცვლება. */
    if (pathname !== "/products") return;

    // ცარიელი ველი ძებნას ხსნის, ერთასოიანი კი უბრალოდ ელოდება
    const trimmed = nextValue.trim();
    if (trimmed.length > 0 && trimmed.length < MIN_LENGTH) return;

    timer.current = window.setTimeout(() => navigate(nextValue), DEBOUNCE_MS);
  }

  /** Enter ტაიმერს არ ელოდება */
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    window.clearTimeout(timer.current);
    navigate(value);
  }

  /* ფოკუსზე ველი მისამართს უსწორდება. დამალული ასლი შეიძლება ჩამორჩეს,
     თუ ძებნა სხვა ველიდან გაკეთდა, და აკრეფა ძველ ტექსტს გააგრძელებდა. */
  function handleFocus() {
    if (timer.current === undefined && value !== activeQuery) {
      setValue(activeQuery);
    }
  }

  /* აკრეფილია, მაგრამ ჯერ არ გაშვებულა. ამის თქმა აქვე ხდება და არა
     სერვერზე: ორასოიან მოთხოვნაზე გვერდის ხელახლა აწყობა ზედმეტია, ხოლო
     დუმილი მომხმარებელს აფიქრებინებდა, რომ ძებნა გაფუჭდა. */
  const tooShort = value.trim().length > 0 && value.trim().length < MIN_LENGTH;

  /* კატალოგს გარეთ ძებნა Enter-ს ელოდება, ანუ ეს უნდა ითქვას. ჩუმად ცდა
     უარესია: აკრეფ, არაფერი ხდება და გგონია, ველი გატყდა. */
  const needsEnter = pathname !== "/products" && value.trim().length >= MIN_LENGTH;

  return (
    <form
      onSubmit={handleSubmit}
      role="search"
      className={cn("relative", className)}
    >
      <Search
        size={16}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
      />
      <input
        type="search"
        name="q"
        value={value}
        onChange={(event) => handleChange(event.target.value)}
        onFocus={handleFocus}
        /* კონკრეტული მაგალითები და არა აღწერა.

           „მოძებნეთ პროდუქტი ან ბრენდი" ადამიანს იმას ეუბნებოდა, რაც ისედაც
           იცოდა (რომ ეს საძიებოა), და არაფერს ეუბნებოდა იმაზე, რა ჩაწეროს.
           სამი ნივთის სახელი ერთდროულად ეუბნება, რომ ნივთის სახელით ძებნა
           მუშაობს.

           კატეგორია აქ არც ერთი არ არის. `AGENTS.md` მათ ჩამოთვლას კრძალავს,
           რადგან ვენდორები რას ატვირთავენ, წინასწარ არ ვიცით და დაპირება
           ცრუვდება. „ეტლი", „კონსტრუქტორი" და „კაბა" განყოფილებები არ არის,
           ესენი ნივთებია, და სამივე გაზომილია ცოცხალ კატალოგზე: 6, 7 და 10
           შედეგი.

           ორი რამ განზრახ არ წერია და ორივე გაზომვის შედეგია.

           პირველი, ფრაზა. „4 წლის გოგონას კაბა" ბუნებრივად ჟღერს და ნულ
           შედეგს აბრუნებს: ძებნა ყველა სიტყვის დამთხვევას ითხოვს, ანუ უკვე
           „გოგონას კაბა" ცარიელია. მაგალითი, რომელიც პირველივე ცდაზე ჩიხში
           აგდებს, აღწერაზე უარესია.

           მეორე, სიგრძე. ველი მობილურზე 306 პიქსელს იტევს, დესკტოპზე 358-ს.
           ეს ტექსტი 236 პიქსელია, ანუ ორივეგან სრულად ჩანს. გრძელი ვარიანტი
           370 პიქსელი იყო და ორივეგან იჭრებოდა, ხოლო შუაზე მოჭრილი ფრაზა
           მოკლე და სრულ ფრაზაზე უარესია. */
        placeholder="მაგ: ეტლი, კონსტრუქტორი, კაბა"
        aria-label="პროდუქტების ძებნა"
        className="h-10 w-full rounded-full border border-gray-300 bg-white pl-9 pr-4 text-sm text-gray-900 transition-colors placeholder:text-gray-400 hover:border-gray-400 focus:border-secondary-500 focus:outline-none focus:ring-2 focus:ring-secondary-500/20"
      />

      {tooShort ? (
        <p
          role="status"
          className="absolute left-0 right-0 top-full z-20 mt-1 rounded-md border border-gray-200 bg-white px-3 py-2 text-xs leading-relaxed text-gray-600 shadow-sm"
        >
          ჩაწერეთ კიდევ {MIN_LENGTH - value.trim().length} ასო. ორი ასო
          ქართულში ძალიან ბევრ სიტყვას ერგება.
        </p>
      ) : (
        needsEnter && (
          <p
            role="status"
            className="absolute left-0 right-0 top-full z-20 mt-1 rounded-md border border-gray-200 bg-white px-3 py-2 text-xs leading-relaxed text-gray-600 shadow-sm"
          >
            {`დააჭირეთ Enter, რომ მოძებნოთ „${value.trim()}".`}
          </p>
        )
      )}
    </form>
  );
}
