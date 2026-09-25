import type { Metadata } from "next";
import { Bell, Smartphone, Zap } from "lucide-react";
import InstallGuide from "@/components/pwa/InstallGuide";
import PushToggle from "@/components/pwa/PushToggle";
import { Container } from "@/components/ui/Surface";
import { SITE_URL } from "@/lib/site";

/**
 * აპლიკაციის დაყენების გვერდი.
 *
 * მუდმივი მისამართი და არა მხოლოდ ავტომატური ბანერი. სამი მიზეზი:
 *
 * ბანერს ბრაუზერი წყვეტს. Chrome შეთავაზებას მაშინ იძლევა, როცა თვითონ
 * ჩათვლის საჭიროდ, iOS კი საერთოდ არ იძლევა. ანუ ბანერზე დაყრდნობა
 * ნიშნავს, რომ მომხმარებელთა ნახევარი დაყენების შესაძლებლობას ვერასდროს
 * გაიგებს.
 *
 * ბმული გასაზიარებელია. მისი Instagram-ის ბიოში, წერილში ან ვენდორთან
 * მიმოწერაში ჩაგდება შესაძლებელია, ბანერისა კი არა.
 *
 * და ბოლოს, აქ იმის ადგილიც არის, რომ ითქვას, **რატომ** ღირს დაყენება.
 * ბანერში ერთი წინადადება ეტევა.
 */
export const metadata: Metadata = {
  title: "აპლიკაცია",
  description:
    "დააყენეთ all4kids.ge ტელეფონის ეკრანზე. App Store-ისა და Play Store-ის გარეშე, ერთ წუთში.",
};

const benefits = [
  {
    icon: Smartphone,
    title: "ეკრანზე, ჩვეულებრივი აპლიკაციასავით",
    text: "ხატულა სხვა აპლიკაციების გვერდით დადგება და მისამართის აკრეფა აღარ დაგჭირდებათ.",
  },
  {
    icon: Zap,
    title: "სწრაფად იხსნება",
    text: "ბრაუზერის ზოლების გარეშე, მთელი ეკრანი კატალოგისთვის.",
  },
  {
    icon: Bell,
    title: "მაღაზიიდან პასუხი არ იკარგება",
    text: "შეკვეთისა და ჯავშნის სიახლეები ტელეფონზე მოგივათ, საიტის გახსნის გარეშე.",
  },
];

export default function AppPage() {
  return (
    <Container size="narrow" className="py-12 sm:py-16">
      <p className="label-caps text-primary-600">აპლიკაცია</p>

      <h1 className="mt-2 font-display text-3xl leading-tight font-bold text-gray-900 sm:text-4xl">
        all4kids თქვენს ტელეფონში
      </h1>

      {/* App Store და Play Store განზრახ არის ნახსენები: პირველი კითხვა
          სწორედ ეს არის, და პასუხი უპირატესობაა და არა ნაკლი. */}
      <p className="mt-3 max-w-md leading-relaxed text-gray-600">
        დაყენება ერთ წუთში სრულდება, App Store-ისა და Play Store-ის გარეშე.
        ადგილს თითქმის არ იკავებს.
      </p>

      <div className="mt-8 flex flex-col gap-4">
        <InstallGuide url={SITE_URL.replace(/^https?:\/\//, "")} />

        {/* ჩამრთველი დაყენების ქვემოთ და არა ცალკე გვერდზე: ჩართვა
            ზუსტად მაშინ არის ბუნებრივი, როცა ადამიანი აპლიკაციას ახლა
            აწყობს. იგივე ჩამრთველი ზარის სიაშიც დგას, მათთვის, ვინც
            ამ გვერდზე აღარ დაბრუნდება. */}
        <PushToggle variant="card" />
      </div>

      <ul className="mt-10 flex flex-col gap-6 border-t border-gray-200 pt-8">
        {benefits.map((benefit) => (
          <li key={benefit.title} className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-50 text-primary-600">
              <benefit.icon size={17} />
            </span>
            <div>
              <p className="font-medium text-gray-900">{benefit.title}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-gray-600">
                {benefit.text}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Container>
  );
}
