import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist_Mono, Noto_Sans_Georgian, Noto_Serif_Georgian } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import FaqWidget from "@/components/FaqWidget";
import ScrollToTop from "@/components/ScrollToTop";
import NumberWheelGuard from "@/components/NumberWheelGuard";
import CookieNotice from "@/components/CookieNotice";
import InstallPrompt from "@/components/pwa/InstallPrompt";
import ServiceWorker from "@/components/pwa/ServiceWorker";
import { getFaq } from "@/lib/server/faq";
import { IS_INDEXABLE, SITE_URL } from "@/lib/site";

const notoSansGe = Noto_Sans_Georgian({
  variable: "--font-noto-sans-ge",
  subsets: ["georgian", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const notoSerifGe = Noto_Serif_Georgian({
  variable: "--font-noto-serif-ge",
  subsets: ["georgian", "latin"],
  weight: ["600", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  /* აბსოლუტური მისამართების საყრდენი. მის გარეშე გაზიარების სურათი და
     კანონიკური ბმული ფარდობითი რჩება, ამ ტექსტს კი Google და Facebook
     კითხულობენ და არა ბრაუზერი, რომელმაც იცის, სად დგას საიტი. */
  metadataBase: new URL(SITE_URL),
  title: {
    default: "all4kids.ge | ყველაფერი ბავშვებისთვის",
    template: "%s | all4kids.ge",
  },
  description:
    "საბავშვო პროდუქტებისა და სერვისების ქართული მარკეტპლეისი. შემოწმებული მაღაზიები, ძებნა ბავშვის ასაკის მიხედვით, ერთი კალათა და ერთი გადახდა.",
  /* გაზიარებისას ეს ტექსტი ჩნდება ბარათზე. სურათი ცალკე ფაილიდან მოდის
     (`opengraph-image.tsx`) და Next მას თავად აბამს. */
  openGraph: {
    type: "website",
    locale: "ka_GE",
    siteName: "all4kids.ge",
    title: "all4kids.ge | ყველაფერი ბავშვებისთვის",
    description:
      "შემოწმებული ქართული მაღაზიები, ერთი კალათა, ერთი გადახდა. მოძებნეთ ზუსტად ბავშვის ასაკის მიხედვით.",
    url: SITE_URL,
  },
  twitter: {
    card: "summary_large_image",
    title: "all4kids.ge | ყველაფერი ბავშვებისთვის",
    description:
      "შემოწმებული ქართული მაღაზიები, ერთი კალათა, ერთი გადახდა. მოძებნეთ ზუსტად ბავშვის ასაკის მიხედვით.",
  },
  /* სანამ ნამდვილი დომენი არ ჩართულა, საიტი ინდექსში არ უნდა მოხვდეს:
     კატალოგში ჯერ სატესტო პროდუქტებია და ინდექსში მოხვედრილი ტყუილი
     კატალოგის ამოღება უფრო ძნელია, ვიდრე თავიდან არ დაშვება.

     `robots.txt`-თან ერთად და არა მის ნაცვლად: ის კითხვას კრძალავს, ეს კი
     ინდექსში მოხვედრას. სხვა საიტიდან მოსული ბმული პირველს გვერდს უვლის,
     Google-მა შეიძლება გვერდი საერთოდ არ წაიკითხოს და მაინც აჩვენოს. */
  ...(IS_INDEXABLE ? {} : { robots: { index: false, follow: false } }),

  /* --- დაინსტალირებული აპლიკაცია (ხელშეკრულება 1.1, დანართი 2.1) ---

     მანიფესტს Next თავად აბამს (`app/manifest.ts`), მაგრამ iOS მას
     ნაწილობრივ კითხულობს: სათაურსა და სტატუს-ზოლის რეჟიმს სწორედ ამ
     ორი მეტა-თეგიდან იღებს. მათ გარეშე iPhone-ზე დაყენებულ აპლიკაციას
     ხატულის ქვეშ მთელი გვერდის სათაური ეწერება. */
  applicationName: "all4kids",
  appleWebApp: {
    capable: true,
    title: "all4kids",
    /* `default` და არა `black-translucent`: გამჭვირვალე ზოლის დროს
       შიგთავსი მის ქვეშ ეშვება და ჰედერი ნაწილობრივ იმალება. */
    statusBarStyle: "default",
  },
};

/**
 * ბრაუზერის ინტერფეისის ფერი.
 *
 * `viewport`-ში და არა `metadata`-ში: Next-ის ახალ ვერსიაში `themeColor`
 * მეტამონაცემებიდან ამოღებულია და იქ დატოვება გაფრთხილებას იძლევა.
 * თეთრია, რადგან ჰედერიც თეთრია: სხვა ფერი ტელეფონზე აპლიკაციის თავზე
 * უცხო ზოლს დახატავდა.
 */
export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const faq = await getFaq();

  return (
    <html
      lang="ka"
      className={`${notoSansGe.variable} ${notoSerifGe.variable} ${geistMono.variable} h-full`}
    >
      {/* `min-w-0` სამივე ბავშვზე და არა მხოლოდ `main`-ზე.

          flex-სვეტში ხაზის განივი ზომა ყველაზე განიერი ბავშვის მიხედვით
          იზრდება, ხოლო `align-items: stretch` დანარჩენებსაც იმავე სიგანეზე
          ჭიმავს. ანუ ერთი გადაჭარბებული ელემენტი გვერდის შუაში მთელ საიტს
          აფართოებდა: მობილურზე ჰედერიც, ბადეც და ფუტერიც ეკრანს სცდებოდა,
          თითქოს ყველა მათგანი იყოს გატეხილი. `min-w-0` ამ ჯაჭვს წყვეტს და
          გადაჭარბება იქვე რჩება, სადაც დაიბადა. */}
      <body className="flex min-h-full flex-col">
        {/* Suspense აუცილებელია: ScrollToTop `useSearchParams`-ს იყენებს და
            მის გარეშე მთელი გვერდი კლიენტის მხარეს დარენდერდებოდა. */}
        <Suspense fallback={null}>
          <ScrollToTop />
        </Suspense>
        {/* რიცხვის ველზე ბორბალი მნიშვნელობას აღარ ცვლის. გლობალურად,
            რადგან ასეთი ველი სერვერულ კომპონენტებშიც არის. */}
        <NumberWheelGuard />
        <AuthProvider>
          <Header />
          <main className="min-w-0 flex-1">{children}</main>
          <Footer />
          <FaqWidget faq={faq} />
          {/* სამივე ინტერფეისს არაფერს უმატებს, სანამ საჭირო არ გახდება:
              worker რეგისტრაციაა ხატვის გარეშე, ინსტალაციის ბანერი მხოლოდ
              მაშინ ჩნდება, როცა ბრაუზერმა შემოგვთავაზა, cookie-ს ზოლი კი
              მხოლოდ მაშინ, სანამ მას არ უპასუხეს. ორივე ზოლი ეკრანის
              ბოლოშია, ამიტომ ინსტალაციისა ელოდება cookie-სას. */}
          <ServiceWorker />
          <InstallPrompt />
          <CookieNotice />
        </AuthProvider>
      </body>
    </html>
  );
}
