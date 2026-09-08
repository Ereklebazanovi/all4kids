"use client";

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import {
  ChevronRight,
  ConciergeBell,
  Gift,
  type LucideIcon,
  LogOut,
  Menu,
  Newspaper,
  Package,
  PackageCheck,
  ShieldCheck,
  Smartphone,
  Store,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { logout } from "@/services/auth";
import CartIndicator from "@/components/CartIndicator";
import NotificationBell from "@/components/NotificationBell";
import CatalogMenu from "@/components/CatalogMenu";
import SearchBar from "@/components/SearchBar";
import Logo from "@/components/Logo";
import InstallLink from "@/components/pwa/InstallLink";
import { ButtonLink } from "@/components/ui/Button";
import { Container } from "@/components/ui/Surface";

/** ძებნის ჩარჩო ჩატვირთვამდე. იმავე სიმაღლისა, რომ ჰედერი არ ხტუნავდეს. */
function SearchBarSkeleton({ className }: { className?: string }) {
  return (
    <div className={className}>
      <div className="h-10 w-full rounded-full border border-gray-200 bg-gray-50" />
    </div>
  );
}

/* ==========================================================================
   მობილური მენიუს რიგი.

   ადრე აქ ხუთი ერთნაირი ნაცრისფერი სტრიქონი ეწყო და მენიუ სიად იკითხებოდა
   და არა ნავიგაციად: საბავშვო მაღაზიის ერთადერთი მენიუ ტელეფონზე ისეთივე
   იყო, როგორიც პარამეტრების გვერდი.

   ხატულა ფერად ბალიშზე დგას, ზუსტად ისე, როგორც ეს პროექტში სხვაგან უკვე
   კეთდება (ინსტალაციის ბანერი, პროდუქტის გვერდზე გამყიდველის ბლოკი). ეს
   ერთდროულად ორ საქმეს აკეთებს: ფერს ამატებს და თითოეულ პუნქტს საკუთარ
   ნიშანს აძლევს, ანუ მეორედ შემოსული ადამიანი მას ტექსტის კითხვის გარეშე
   პოულობს.

   ტონები განზრახ სამია და არა ხუთი. ექვსი სხვადასხვა ფერი ზუსტად ის
   შეცდომაა, რაც კატალოგის ბადეზე უკვე გავასწორეთ: ერთნაირი მნიშვნელობის
   ელემენტები ერთ ოჯახში რჩება, გამორჩეული კი მართლა გამოირჩევა.
   ========================================================================== */

type MenuTone = "secondary" | "primary" | "berry" | "gray";

const MENU_TONES: Record<MenuTone, string> = {
  secondary: "bg-secondary-50 text-secondary-600",
  primary: "bg-primary-50 text-primary-600",
  // `berry` დიზაინ-სისტემაში მხოლოდ დეკორატიულია, ანუ სტატუსად ვერ წაიკითხება
  berry: "bg-berry-50 text-berry-600",
  gray: "bg-gray-100 text-gray-500",
};

const MENU_ROW =
  "flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-gray-50 active:bg-gray-100";

function MenuChip({ icon: Icon, tone }: { icon: LucideIcon; tone: MenuTone }) {
  return (
    <span
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
        MENU_TONES[tone]
      )}
    >
      <Icon size={17} />
    </span>
  );
}

function MenuRow({
  href,
  icon,
  tone,
  children,
}: {
  href: string;
  icon: LucideIcon;
  tone: MenuTone;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={MENU_ROW}>
      <MenuChip icon={icon} tone={tone} />
      <span className="min-w-0 flex-1 text-sm font-medium text-gray-800">
        {children}
      </span>
      {/* ისარი ეუბნება, რომ ეს გადასვლაა და არა გადამრთველი */}
      <ChevronRight size={15} className="shrink-0 text-gray-300" />
    </Link>
  );
}

export default function Header() {
  /* `isSignedIn` და არა `firebaseUser`: სტუმარს ნამდვილი uid აქვს, მაგრამ
     ინტერფეისისთვის შესულად არ ითვლება. მას სახელი არ აქვს და „გასვლა"
     უაზრო იქნებოდა, ამიტომ ჰედერში „შესვლა" ხედავს, შეკვეთებს კი კითხულობს. */
  const { firebaseUser, profile, loading, isSignedIn } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  /* ვინახავთ, რომელ გვერდზე გაიხსნა მენიუ. გვერდის შეცვლისას ის თავისით
     იკეტება და ეფექტში მდგომარეობის ცვლილება აღარ გვჭირდება. */
  const [menuAt, setMenuAt] = useState<string | null>(null);
  const menuOpen = menuAt === pathname;

  async function handleLogout() {
    await logout();
    setMenuAt(null);
    router.push("/");
  }

  const panel =
    profile?.role === "superadmin"
      ? { href: "/admin", label: "ადმინის პანელი", icon: ShieldCheck }
      : profile?.role === "vendor"
        ? { href: "/vendor", label: "ჩემი პანელი", icon: Store }
        : null;

  return (
    <header className="sticky top-0 z-40 min-w-0">
      {/* ზოლი 1: ბრენდის დაპირებები.
          თითქმის შავი ზოლი გვერდის თავზე საბავშვო საიტს ამძიმებდა და
          პირველივე შეხედვით ტონს აგებდა. ბრენდის ცისფერი იმავე ფუნქციას
          ასრულებს, მაგრამ არ იღუშება. */}
      <div className="bg-secondary-700 text-secondary-100">
        <Container>
          <div className="flex h-9 items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-5">
              <span className="flex items-center gap-1.5">
                <PackageCheck size={13} className="text-accent-300" />
                შემოწმებული მაღაზიები
              </span>
              {/* მეორე დაპირება `md`-იდან და არა `sm`-იდან: 640 პიქსელზე მისი
                  ადგილი დაფის ბმულს დასჭირდა. ნავიგაცია, რომელიც სხვაგან
                  არსად ჩანს, ბრენდის მეორე დაპირებაზე მეტად საჭიროა. */}
              <span className="hidden items-center gap-1.5 md:flex">
                <Truck size={13} className="text-accent-300" />
                მიტანის სერვისი
              </span>
            </div>

            <div className="flex items-center gap-5">
              {/* --- დაფა ---
                  ზედა ზოლში დგას და არა მთავარ ნავიგაციაში, ორი მიზეზით.

                  პირველი, ადგილი: მთავარი ზოლი სავსეა. 1024 პიქსელზე შესულ
                  მომხმარებელს იქ უკვე დგას ლოგო, კატალოგი, სერვისები, პანელი,
                  შეკვეთები, კალათა, ზარი, სახელი და გასვლა, ანუ მეოთხე ბმული
                  ძებნის ველს პრაქტიკულად ნულამდე კუმშავს.

                  მეორე, ჯიში: ეს იგივე კლასის ბმულია, რაც აპლიკაციისა.
                  ყველა გვერდზე ხელმისაწვდომი მეორეხარისხოვანი მისამართი,
                  რომელიც ყიდვის გზას არ ეჯიბრება. სწორედ ამიტომ აქვს მას
                  იმავე სახე და არა ყურადღების მიმპყრობი აქცენტი: ზოლში
                  აქცენტი ერთია და ის „გაყიდეთ all4kids-ზე"-ს ეკუთვნის.

                  `sm`-იდან ჩნდება, რადგან 360 პიქსელზე ეს ზოლი სამ ბმულს ვერ
                  იტევს. ქვემოთ მას ჰამბურგერის მენიუ ფარავს, რომელიც სწორედ
                  `sm`-ზე ქრება: ორი ერთმანეთს ზუსტად ავსებს, ხვრელისა და
                  გადაფარვის გარეშე. სწორედ ეს ხვრელი იყო პრობლემა, რომ
                  640-დან 1024 პიქსელამდე დაფამდე მისვლა მხოლოდ ფუტერიდან
                  შეიძლებოდა. */}
              {/* პილულა და არა უბრალო ტექსტი. სამი ტექსტური ბმული ერთ ზოლში
                  ერთ ნაცრისფერ სტრიქონად იკითხებოდა: დაფა მაღაზიისგან
                  განსხვავებული რამაა და თვალს ეს უნდა ესმოდეს.

                  `berry` და არა `accent`: აქცენტი ამ ზოლში უკვე დაკავებულია
                  („გაყიდეთ all4kids-ზე") და ორი აქცენტი ერთმანეთს ანულებს.
                  `berry` დიზაინ-სისტემაში მხოლოდ დეკორატიულია, ანუ ის ვერც
                  სტატუსად წაიკითხება, რაც აქ ზუსტად საჭიროა.

                  600 და არა 500: თეთრი ტექსტი `berry-500`-ზე 4.38-ს იძლევა
                  და AA-ს ვერ გადის, 600-ზე კი 5.91-ს. სწორედ ამიტომ იწყება
                  ფერადი შევსება 600-იდან. */}
              <Link
                href="/community"
                className="group hidden items-center gap-1.5 rounded-full bg-berry-600 py-1 pl-2.5 pr-3 font-medium text-white transition-colors hover:bg-berry-700 sm:flex"
              >
                <Gift size={13} className="shrink-0 gift-nudge" />
                ბარტერი და გაჩუქება
              </Link>

              {/* აპლიკაციის შესასვლელი ზედა ზოლში და არა მთავარ ნავიგაციაში:
                  ის ყველა გვერდზე ჩანს, მაგრამ ყიდვის გზას არ ეჯიბრება.
                  დაინსტალირებულ აპლიკაციაში თავისით ქრება.

                  `md`-იდან და არა `sm`-იდან, იმავე მიზეზით, რაც მიტანის
                  დაპირებას აქვს. 640-დან 768-მდე ის ფუტერშია („აპლიკაცია"),
                  ხოლო ტელეფონზე, სადაც ის მართლა საჭიროა, მენიუშია. */}
              <InstallLink
                withIcon
                className="hidden items-center gap-1.5 transition-colors hover:text-white md:flex"
              />

              <Link
                href="/become-partner"
                className="font-medium text-accent-300 transition-colors hover:text-accent-200"
              >
                გაყიდეთ all4kids-ზე
              </Link>
            </div>
          </div>
        </Container>
      </div>

      {/* ზოლი 2: ლოგო, კატალოგი, ძებნა, მოქმედებები.
          relative სჭირდება, რომ კატალოგის პანელი ზუსტად ამის ქვეშ გაიშალოს. */}
      {/* ფონი თეთრია და არა `--page`: ვიტრინა თეთრია, ანუ ნაცრისფერი ჰედერი
          მის ზემოთ ერთსაფეხურიან ნაკერს ქმნიდა. სხვა გვერდებზე გვერდის ფონი
          ნაცრისფერია, ანუ თეთრი ჰედერი იქ ისედაც სწორად, ამაღლებულად ჩანს. */}
      <div className="relative border-b border-gray-200 bg-white/95 backdrop-blur">
        <Container>
          <div className="flex h-16 items-center gap-3 md:gap-5">
            <Logo className="shrink-0" />

            <CatalogMenu />

            {/* სერვისები ცალკე ბმულია და არა კატალოგის მენიუს პუნქტი: ეს სხვა
                ტიპის ყიდვაა (გადახდა ადგილზე, ჯავშნის მოთხოვნა) და მისი
                კატეგორიების ხეც ცალკეა. მენიუში ჩადებული ის კალათის ლოგიკას
                დაპირდებოდა, რომელიც იქ არ არსებობს. */}
            <Link
              href="/services"
              className="hidden h-10 shrink-0 items-center rounded-md px-3 text-sm font-medium text-gray-800 transition-colors hover:bg-gray-100 sm:flex"
            >
              სერვისები
            </Link>

            {/* ძებნას ჭერი აქვს: `flex-1` მარტო მას ჰედერის ნახევარზე მეტს
                აძლევდა და პირველ ეკრანზე ვიტრინაზე მეტ ყურადღებას იპარავდა.

                Suspense აუცილებელია: ცოცხალი ძებნა `useSearchParams`-ს
                იყენებს, ჰედერი კი ყველა გვერდზეა. მისი გარეშე სტატიკური
                გვერდების აწყობა ჩავარდებოდა. ჩარჩო მხოლოდ ძებნას ეხება,
                ანუ ჰედერის დანარჩენი ნაწილი სტატიკური რჩება. */}
            <Suspense fallback={<SearchBarSkeleton className="hidden flex-1 md:block md:max-w-lg" />}>
              <SearchBar className="hidden flex-1 md:block md:max-w-lg" />
            </Suspense>

            <div className="ml-auto flex items-center gap-1 md:ml-0 md:shrink-0">
              {panel && (
                <Link
                  href={panel.href}
                  className="hidden items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-secondary-700 transition-colors hover:bg-secondary-50 lg:flex"
                >
                  <panel.icon size={15} />
                  {panel.label}
                </Link>
              )}

              {/* „სად არის ჩემი შეკვეთა" ყიდვის შემდეგ პირველი კითხვაა.
                  ნეიტრალურია და არა ფერადი: ეს ნავიგაციაა და არა მოქმედება. */}
              {/* სტუმარსაც უჩანს: uid ნამდვილია და შეკვეთები მას ეკუთვნის */}
              {firebaseUser && (
                <Link
                  href="/orders"
                  className="hidden items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 lg:flex"
                >
                  <Package size={15} />
                  შეკვეთები
                </Link>
              )}

              <CartIndicator />

              {/* ზარი კალათის გვერდით: ორივე „რა მოხდა ჩემთან" ტიპისაა.
                  სტუმარს არ ეჩვენება, რადგან მისთვის ჩაწერილი შეტყობინება
                  არსად ინახება (`users/{uid}` მას არ აქვს). */}
              <NotificationBell />

              {loading ? (
                <div className="h-9 w-20 animate-pulse rounded-md bg-gray-200/70" />
              ) : isSignedIn && firebaseUser ? (
                <div className="hidden items-center gap-1 sm:flex">
                  <span className="flex max-w-36 items-center gap-1.5 truncate px-2 text-sm text-gray-700">
                    <UserRound size={15} className="shrink-0 text-gray-400" />
                    {profile?.displayName || firebaseUser.email}
                  </span>
                  <button
                    onClick={handleLogout}
                    className="rounded-md p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900"
                    aria-label="გასვლა"
                  >
                    <LogOut size={16} />
                  </button>
                </div>
              ) : (
                /* რეგისტრაცია ორ ეტაპად დაწყნარდა.
                   ჯერ იყო `bg-gray-900`, თითქმის შავი, ანუ პირველ ეკრანზე
                   ყველაზე მძიმე ლაქა. მერე ბრენდის ფერში გადავიდა, მაგრამ
                   მაშინ პირველ ეკრანზე ორი სავსე იასამნისფერი ღილაკი დადგა
                   და ერთმანეთს ეჯიბრებოდნენ.

                   ახლა კონტურიანია. სავსე იასამნისფერი მხოლოდ ვიტრინის
                   ღილაკზე რჩება, ანუ ერთი შეხედვით ჩანს, რომელია მთავარი. */
                <div className="hidden items-center gap-2 sm:flex">
                  <ButtonLink href="/login" variant="ghost" size="sm">
                    შესვლა
                  </ButtonLink>
                  <ButtonLink
                    href="/register"
                    variant="outline"
                    size="sm"
                    className="rounded-full px-4"
                  >
                    რეგისტრაცია
                  </ButtonLink>
                </div>
              )}

              <button
                onClick={() => setMenuAt(menuOpen ? null : pathname)}
                className="rounded-md p-2 text-gray-700 transition-colors hover:bg-gray-100 sm:hidden"
                aria-label={menuOpen ? "მენიუს დახურვა" : "მენიუ"}
                aria-expanded={menuOpen}
              >
                {menuOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </div>

          <div className="pb-3 md:hidden">
            <Suspense fallback={<SearchBarSkeleton />}>
              <SearchBar />
            </Suspense>
          </div>
        </Container>
      </div>

      {menuOpen && (
        <div className="border-b border-gray-200 bg-white sm:hidden">
          <Container>
            <nav className="flex flex-col py-2">
              {/* მობილურზე ჰედერის ბმული დამალულია, ანუ სერვისებამდე მისვლის
                  ერთადერთი გზა სწორედ ეს მენიუა. */}
              <MenuRow href="/services" icon={ConciergeBell} tone="secondary">
                სერვისები
              </MenuRow>

              {/* ბლოგი მენიუშია და არა ზედა ზოლში: ზოლი ვიწრო ეკრანზე ისედაც
                  სავსეა, ხოლო ბლოგში მშობელი ჩვეულებრივ Google-იდან შემოდის
                  და არა ნავიგაციით. */}
              <MenuRow href="/blog" icon={Newspaper} tone="secondary">
                ბლოგი
              </MenuRow>

              {/* დაფა აქაც რჩება და ეს დუბლიკატი არ არის: ზედა ზოლის ბმული
                  `sm`-იდან ჩნდება, ეს მენიუ კი `sm`-ზე ქრება. ანუ ერთი და
                  იგივე მისამართი არცერთ სიგანეზე არ ჩანს ორჯერ.

                  ერთადერთი `berry` ამ სიაში, ისევე როგორც ზედა ზოლში ის
                  ერთადერთი პილულაა: ორივე ეკრანზე დაფას ერთი და იგივე
                  ნიშანი აქვს. */}
              <MenuRow href="/community" icon={Gift} tone="berry">
                ბარტერი და გაჩუქება
              </MenuRow>

              <MenuRow
                href={panel ? panel.href : "/become-partner"}
                icon={panel?.icon ?? Store}
                tone="primary"
              >
                {panel ? panel.label : "გახდით პარტნიორი"}
              </MenuRow>

              {/* მობილურ მენიუში ზედა ზოლის ბმული დამალულია, აპლიკაცია კი
                  სწორედ ტელეფონზეა საჭირო.

                  `withIcon` გამორთულია და ბალიშს თავად ვდებთ: ხატულა სხვა
                  რიგებთან ერთსა და იმავე ფორმაში უნდა იდგეს, თორემ ერთი
                  პუნქტი მთელ სიას არღვევს. */}
              <InstallLink className={MENU_ROW}>
                <MenuChip icon={Smartphone} tone="secondary" />
                <span className="min-w-0 flex-1 text-sm font-medium text-gray-800">
                  აპლიკაციის დაყენება
                </span>
                <ChevronRight size={15} className="shrink-0 text-gray-300" />
              </InstallLink>

              <div className="my-2 border-t border-gray-200" />

              {/* შეკვეთების ბმული სტუმარსაც: uid ნამდვილია */}
              {firebaseUser && (
                <MenuRow href="/orders" icon={Package} tone="gray">
                  ჩემი შეკვეთები
                </MenuRow>
              )}

              {isSignedIn && firebaseUser ? (
                <>
                  <span className="px-2 py-2 text-xs text-gray-500">
                    {profile?.displayName || firebaseUser.email}
                  </span>
                  <button
                    onClick={handleLogout}
                    className="rounded-md px-2 py-3 text-left text-sm text-primary-700 hover:bg-primary-50"
                  >
                    გასვლა
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="rounded-md px-2 py-3 text-sm text-gray-800 hover:bg-gray-50"
                  >
                    შესვლა
                  </Link>
                  <Link
                    href="/register"
                    className="rounded-md px-2 py-3 text-sm font-medium text-primary-700 hover:bg-primary-50"
                  >
                    რეგისტრაცია
                  </Link>
                </>
              )}
            </nav>
          </Container>
        </div>
      )}
    </header>
  );
}
