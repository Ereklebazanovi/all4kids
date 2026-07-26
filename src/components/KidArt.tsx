import Image from "next/image";
import { cn } from "@/lib/cn";

/**
 * ილუსტრირებული ბავშვი.
 *
 * წესები, რომლებზეც შევთანხმდით:
 * ერთ ეკრანზე მხოლოდ ერთი ჩნდება, სრული სიმკვეთრით და დიდი ზომით, არასდროს
 * მკრთალ ფონად. ჩნდება მხოლოდ იქ, სადაც პროდუქტის ფოტო არ არის: ვიტრინაზე,
 * შეკვეთის დადასტურებაზე და პარტნიორის გვერდზე. კატალოგში, კალათაში,
 * გადახდისას და პანელებში არასდროს.
 *
 * წყარო: ერთი ვექტორული ნაკრები, ავტომატურად დაჭრილი რვა ფაილად.
 */

/** რვავე ფიგურის ბუნებრივი პროპორცია, რომ განლაგება არ ხტუნავდეს */
const KIDS = [
  { src: "/illustrations/kids/kid-1.png", width: 794, height: 1200 },
  { src: "/illustrations/kids/kid-2.png", width: 961, height: 1200 },
  { src: "/illustrations/kids/kid-3.png", width: 548, height: 1200 },
  { src: "/illustrations/kids/kid-4.png", width: 948, height: 1200 },
  { src: "/illustrations/kids/kid-5.png", width: 793, height: 1200 },
  { src: "/illustrations/kids/kid-6.png", width: 738, height: 1200 },
  { src: "/illustrations/kids/kid-7.png", width: 790, height: 1200 },
  { src: "/illustrations/kids/kid-8.png", width: 762, height: 1200 },
] as const;

export type KidIndex = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export default function KidArt({
  kid,
  className,
  priority,
}: {
  kid: KidIndex;
  className?: string;
  /** მხოლოდ ვიტრინაზე, სადაც ილუსტრაცია პირველ ეკრანზეა */
  priority?: boolean;
}) {
  const art = KIDS[kid - 1];

  return (
    <Image
      src={art.src}
      width={art.width}
      height={art.height}
      // დეკორატიულია: შინაარსს არ ატარებს და ეკრანის წამკითხველმა უნდა გამოტოვოს
      alt=""
      aria-hidden
      priority={priority}
      /* ზომას ყოველთვის სიმაღლით ვაძლევთ და არა სიგანით.
         რვა ფიგურას განსხვავებული პროპორცია აქვს: ვიწრო გოგონა და განიერი
         ბიჭი ერთი და იმავე სიგანით სრულიად სხვადასხვა სიმაღლისა გამოდის და
         განლაგება ბავშვის შეცვლისთანავე იშლება. */
      className={cn("w-auto max-w-full select-none", className)}
    />
  );
}
