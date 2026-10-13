"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { doc, onSnapshot } from "firebase/firestore";
import {
  CalendarClock,
  LayoutDashboard,
  Package,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Wallet,
} from "lucide-react";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/context/AuthContext";
import PanelShell, { type PanelNavItem } from "@/components/panel/PanelShell";
import { ButtonLink } from "@/components/ui/Button";
import { Container, EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import LoadError from "@/components/ui/LoadError";
import { COMPANY } from "@/content/legal/company";
import type { Vendor } from "@/types";

const navItems: PanelNavItem[] = [
  { href: "/vendor", label: "მიმოხილვა", icon: LayoutDashboard },
  { href: "/vendor/products", label: "პროდუქტები", icon: Package },
  { href: "/vendor/services", label: "სერვისები", icon: Sparkles },
  { href: "/vendor/orders", label: "შეკვეთები", icon: ShoppingBag },
  { href: "/vendor/bookings", label: "ჯავშნები", icon: CalendarClock },
  { href: "/vendor/reviews", label: "შეფასებები", icon: Star },
  { href: "/vendor/finance", label: "ფინანსები", icon: Wallet },
  { href: "/vendor/profile", label: "პროფილი", icon: Store },
];

/* შეჩერებული მაღაზიის პანელი.

   შეჩერება ახალ გაყიდვას აჩერებს და არა უკვე აღებულ ვალდებულებას. ადრე
   ის მთელ პანელს კეტავდა: მყიდველის გადახდილი შეკვეთა გზაში იყო, ვენდორი
   კი ვერც მას ხედავდა, ვერც ბალანსს და ვერც შეჩერების მიზეზს (j6-flows F4).
   ახლა რჩება ყველაფერი, რაც არსებულ შეკვეთებს, ჯავშნებსა და ფულს ეხება,
   და იმალება ის, რაც საიტზე რამეს აქვეყნებს. ბარიერი ამ უკანასკნელზე
   სერვერზეცაა (`approvedVendor`, მარაგი `firestore.rules`-ში), აქ მხოლოდ
   ეკრანია. */
const LISTING_ROUTES = ["/vendor/products", "/vendor/services"];

function isListingRoute(pathname: string): boolean {
  return LISTING_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
}

const suspendedNavItems = navItems.filter((item) => !isListingRoute(item.href));

/* მაღაზია უკვე წაკითხულია აქ და ცოცხლადაც ახლდება, ამიტომ ქვემოთ მდგარი
   გვერდები მას კონტექსტიდან იღებენ. ცალკე წაკითხვა თითო გვერდზე იმავე
   დოკუმენტს კიდევ ერთხელ იხდიდა. */
const VendorContext = createContext<Vendor | null>(null);

/** მიმდინარე მაღაზია. მხოლოდ `/vendor`-ის ქვეშ, სადაც ის ნამდვილად არსებობს. */
export function useVendor(): Vendor {
  const vendor = useContext(VendorContext);
  if (!vendor) {
    throw new Error("useVendor მხოლოდ ვენდორის პანელის შიგნით მუშაობს");
  }
  return vendor;
}

export default function VendorLayout({ children }: { children: ReactNode }) {
  const { firebaseUser, loading } = useAuth();
  const pathname = usePathname();
  const uid = firebaseUser?.uid ?? null;

  /* პასუხი იმ uid-თან ერთად ინახება, რომელსაც ის ეკუთვნის.
     ადრე `vendor` და `checking` ცალ-ცალკე იდგა და „ვამოწმებთ" ეფექტიდან
     ითიშებოდა, ანუ იქ, სადაც სინქრონული `setState` ზედმეტ რენდერს იწვევდა.
     ახლა ლოდინიც და მაღაზიაც რენდერისას გამოითვლება. ერთი ხარვეზიც ამით
     დაიხურა: ანგარიშის შეცვლისას წინა მფლობელის მაღაზია ერთი რენდერით
     კიდევ ჩანდა, რადგან `vendor` ძველ მნიშვნელობას ინახავდა. */
  const [answer, setAnswer] = useState<{
    uid: string;
    vendor: Vendor | null;
    error?: boolean;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (loading || !firebaseUser) return;
    const current = firebaseUser.uid;
    // live: ადმინის მიერ დამტკიცება პანელს მაშინვე ხსნის
    const timeout = setTimeout(() => setAnswer((previous) => ({ uid: current, vendor: previous?.uid === current ? previous.vendor : null, error: true })), 12_000);
    const unsubscribe = onSnapshot(
      doc(db, COLLECTIONS.vendors, current),
      { includeMetadataChanges: true },
      (snap) => {
        if (snap.metadata.fromCache) return;
        clearTimeout(timeout);
        setAnswer({
          uid: current,
          vendor: snap.exists()
            ? ({ ...snap.data(), id: snap.id } as Vendor)
            : null,
        });
      },
      () => setAnswer((previous) => ({ uid: current, vendor: previous?.uid === current ? previous.vendor : null, error: true }))
    );
    return () => { clearTimeout(timeout); unsubscribe(); };
  }, [firebaseUser, loading, attempt]);

  /* პასუხი მხოლოდ მაშინ ითვლება, როცა ის მიმდინარე ანგარიშისაა.
     უავტორიზაციოდ საკითხავი არაფერია, ანუ ლოდინიც არ არსებობს. */
  const vendor = answer && answer.uid === uid ? answer.vendor : null;
  const checking =
    uid !== null && (answer === null || answer.uid !== uid);

  if (loading || checking) {
    return (
      <Container className="py-10">
        <Skeleton className="h-72" />
      </Container>
    );
  }

  const suspended = vendor?.status === "suspended";
  if (answer?.uid === uid && answer.error) return <Container className="py-10"><LoadError message="მაღაზიის მონაცემები ვერ ჩაიტვირთა. შეამოწმეთ კავშირი და სცადეთ ხელახლა." onRetry={() => setAttempt((value) => value + 1)} /></Container>;

  if (!firebaseUser || !vendor || (vendor.status !== "approved" && !suspended)) {
    const state = !firebaseUser
      ? {
          title: "ვენდორის პანელი",
          text: "პანელზე წვდომისთვის გაიარეთ ავტორიზაცია.",
          href: "/login",
          cta: "შესვლა",
        }
      : !vendor
        ? {
            title: "ვენდორის პანელი",
            text: "პანელი პარტნიორებისთვისაა. გამოგზავნეთ განაცხადი და დაელოდეთ დადასტურებას.",
            href: "/become-partner",
            cta: "გახდით პარტნიორი",
          }
        : vendor.status === "pending"
          ? {
              title: "განაცხადი განიხილება",
              text: "დადასტურებისთანავე პანელი ავტომატურად გაიხსნება. გვერდის განახლება საჭირო არ არის.",
              href: "/products",
              cta: "პროდუქტების ნახვა",
            }
          : {
              title: "წვდომა შეზღუდულია",
              text: `თქვენს ანგარიშს პანელზე წვდომა ამჟამად არ აქვს.${
                vendor.statusReason ? ` მიზეზი: ${vendor.statusReason}.` : ""
              } დაგვიკავშირდით დეტალებისთვის: ${COMPANY.phone}.`,
              href: "/",
              cta: "მთავარ გვერდზე",
            };

    return (
      <Container size="form" className="py-16">
        <EmptyState
          title={state.title}
          description={state.text}
          action={<ButtonLink href={state.href}>{state.cta}</ButtonLink>}
        />
      </Container>
    );
  }

  return (
    <VendorContext.Provider value={vendor}>
      <PanelShell
        eyebrow="ვენდორის პანელი"
        title={vendor.businessName}
        items={suspended ? suspendedNavItems : navItems}
        accent="primary"
      >
        {suspended && (
          <div className="mb-6">
            <Notice tone="pending">
              <strong>მაღაზია შეჩერებულია.</strong>{" "}
              {vendor.statusReason ? `მიზეზი: ${vendor.statusReason}. ` : ""}
              თქვენი პროდუქტები და სერვისები საიტზე დროებით არ ჩანს და ახალს
              ვერ დაამატებთ. უკვე გადახდილი შეკვეთები გააგზავნეთ ჩვეულებრივ,
              ჯავშნებს უპასუხეთ, და თანხა ჩვეულებრივ გადაირიცხება. აღდგენის
              თაობაზე დაგვიკავშირდით: {COMPANY.phone}.
            </Notice>
          </div>
        )}
        {suspended && isListingRoute(pathname) ? (
          <EmptyState
            title="შეჩერების დროს დამალულია"
            description="პროდუქტები და სერვისები წაშლილი არ არის. მაღაზიის აღდგენისას ისინი საიტზე ავტომატურად დაბრუნდება."
            action={<ButtonLink href="/vendor/orders">შეკვეთების ნახვა</ButtonLink>}
          />
        ) : (
          <div key={uid}>{children}</div>
        )}
      </PanelShell>
    </VendorContext.Provider>
  );
}
