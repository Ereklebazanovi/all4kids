"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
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
import { Container, EmptyState, Skeleton } from "@/components/ui/Surface";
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
  } | null>(null);

  useEffect(() => {
    if (loading || !firebaseUser) return;
    const current = firebaseUser.uid;
    // live: ადმინის მიერ დამტკიცება პანელს მაშინვე ხსნის
    const unsubscribe = onSnapshot(
      doc(db, COLLECTIONS.vendors, current),
      (snap) => {
        setAnswer({
          uid: current,
          vendor: snap.exists()
            ? ({ ...snap.data(), id: snap.id } as Vendor)
            : null,
        });
      },
      () => setAnswer({ uid: current, vendor: null })
    );
    return unsubscribe;
  }, [firebaseUser, loading]);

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

  if (!firebaseUser || !vendor || vendor.status !== "approved") {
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
              text: "თქვენს ანგარიშს პანელზე წვდომა ამჟამად არ აქვს. დაგვიკავშირდით დეტალებისთვის.",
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
        items={navItems}
        accent="primary"
      >
        {children}
      </PanelShell>
    </VendorContext.Provider>
  );
}
