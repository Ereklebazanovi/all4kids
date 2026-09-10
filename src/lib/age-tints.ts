import type { AgeGroup } from "@/types";

/**
 * ასაკის ტონები.
 *
 * ექვსი ასაკი, ექვსი ღერძი. ეს გადაწყვეტილება ორჯერ შეიცვალა და ორივეჯერ
 * მიზეზით: ჯერ ექვსი შემთხვევით არჩეული ფერი იდგა და რიგი მართლა
 * ცისარტყელად იკითხებოდა, მერე ერთი ტონი, რომელმაც რიგი ერთ უხმო ზოლად
 * აქცია. ახლა ისევ ექვსია, ოღონდ რიგით: მეზობელი ტონები განზრახ
 * სხვადასხვა ღერძიდანაა და ორი მსგავსი გვერდიგვერდ არსად დგას.
 *
 * რატომ ღირს: ასაკი მშობლის მთავარი ფილტრია. ფერი მას მისამართს აძლევს,
 * ანუ „3-6" ყოველთვის ვარდისფერია და თვალი მეორედ მოსვლისას იმავე ადგილს
 * პოულობს, ნაცვლად იმისა, რომ ექვსივე წარწერა თავიდან წაიკითხოს.
 *
 * ტონები 50/100 საფეხურზეა, ანუ ჩვეულებრივი ზედაპირი. `mint` აქ სტატუსს
 * არ ნიშნავს იმავე მიზეზით, რითაც `sale-50` ფასდაკლებას არ ნიშნავს:
 * სემანტიკური მხოლოდ გაჯერებული ბოლოა (500-იდან ზემოთ).
 *
 * ორი ფორმა, ერთი წყარო. ვიტრინის ჩიპი რგოლით (`ring`) იხატება, კატალოგის
 * ფილტრი კი ჩარჩოთი (`border`), რადგან ფილტრს არჩეული მდგომარეობაც აქვს
 * და ის სავსე ჩარჩოთი ილაპარაკებს. კლასები Tailwind-ისთვის სრულად უნდა
 * ეწეროს, ანუ ორივე ვარიანტი ხელით წერია, სამაგიეროდ ერთსა და იმავე
 * ფაილში: რომელ ასაკს რომელი ღერძი ეკუთვნის, მაინც ერთხელ წყდება.
 * ორ კომპონენტში გაბნეული სია პირველივე შესწორებაზე დაშორდებოდა, და
 * სწორედ ის დაშორება წაშლიდა იმ ერთადერთ სარგებელს, რისთვისაც ფერი აქ
 * არსებობს.
 */
const TINTS: Record<AgeGroup, { chip: string; filter: string }> = {
  "0-1": {
    chip: "bg-leaf-100 ring-leaf-300 hover:bg-leaf-200 hover:ring-leaf-400",
    filter: "border-leaf-300 bg-leaf-100 hover:border-leaf-400 hover:bg-leaf-200",
  },
  "1-3": {
    chip: "bg-accent-100 ring-accent-300 hover:bg-accent-200 hover:ring-accent-400",
    filter:
      "border-accent-300 bg-accent-100 hover:border-accent-400 hover:bg-accent-200",
  },
  "3-6": {
    chip: "bg-berry-100 ring-berry-300 hover:bg-berry-200 hover:ring-berry-400",
    filter:
      "border-berry-300 bg-berry-100 hover:border-berry-400 hover:bg-berry-200",
  },
  "6-9": {
    chip: "bg-primary-100 ring-primary-300 hover:bg-primary-200 hover:ring-primary-400",
    filter:
      "border-primary-300 bg-primary-100 hover:border-primary-400 hover:bg-primary-200",
  },
  "9-12": {
    chip: "bg-secondary-100 ring-secondary-300 hover:bg-secondary-200 hover:ring-secondary-400",
    filter:
      "border-secondary-300 bg-secondary-100 hover:border-secondary-400 hover:bg-secondary-200",
  },
  "12+": {
    chip: "bg-mint-100 ring-mint-300 hover:bg-mint-200 hover:ring-mint-400",
    filter: "border-mint-300 bg-mint-100 hover:border-mint-400 hover:bg-mint-200",
  },
};

/** ნეიტრალური სათადარიგო: უცნობი ასაკი ნაცრისფერი ჩიპია და არა უფონო */
const FALLBACK = {
  chip: "bg-gray-50 ring-gray-200 hover:bg-gray-100",
  filter: "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50",
};

/**
 * ვიტრინის ჩიპი. ტონი ასაკზეა მიბმული და არა სიაში პოზიციაზე: სია ექვსია
 * და ექვსი დარჩება, ანუ „3-6" სამუდამოდ ვარდისფერია.
 */
export function ageTint(age: AgeGroup): string {
  return (TINTS[age] ?? FALLBACK).chip;
}

/** კატალოგის ფილტრი, არჩევის გარეშე მდგომარეობისთვის */
export function ageFilterTint(age: AgeGroup): string {
  return (TINTS[age] ?? FALLBACK).filter;
}
