"use client";

import type { ReactNode } from "react";
import {
  Banknote,
  ConciergeBell,
  FolderTree,
  LayoutDashboard,
  MessageCircleQuestion,
  Newspaper,
  PackageCheck,
  SearchX,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Type,
  Users,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import PanelShell, { type PanelNavItem } from "@/components/panel/PanelShell";
import { ButtonLink } from "@/components/ui/Button";
import { Container, EmptyState, Skeleton } from "@/components/ui/Surface";
import { AdminOrderRequestsProvider, useAdminOrderRequests } from "@/context/AdminOrderRequestsContext";

const navItems: PanelNavItem[] = [
  { href: "/admin", label: "მიმოხილვა", icon: LayoutDashboard },
  { href: "/admin/vendors", label: "ვენდორები", icon: Store },
  /* ორივე მოდერაციაა, ამიტომ საერთო სახელი „მოდერაცია" აღარ გამოდგება:
     ადმინმა უნდა იცოდეს, რომელი რიგი გახსნა. */
  { href: "/admin/products", label: "პროდუქტები", icon: PackageCheck },
  { href: "/admin/services", label: "სერვისები", icon: ConciergeBell },
  { href: "/admin/categories", label: "კატეგორიები", icon: FolderTree },
  /* კატეგორიების გვერდით დგას განზრახ: ეს ორივე კატალოგის შიგთავსზეა.
     ჩიხების სია იმას პასუხობს, რა აკლია, კატეგორიები კი იმას, სად ჩადგება. */
  { href: "/admin/search", label: "ძებნის ჩიხები", icon: SearchX },
  { href: "/admin/reviews", label: "შეფასებები", icon: Star },
  /* ბლოგი მოდერაციისა და შეკვეთების ზღვარზე დგას განზრახ: ის არც რიგია და
     არც ფინანსი, არამედ ერთადერთი განყოფილება, სადაც ადმინი თავად წერს. */
  { href: "/admin/blog", label: "ბლოგი", icon: Newspaper },
  /* დაფა ბლოგის გვერდით დგას და არა მოდერაციის რიგებთან: აქ არაფერი ელოდება
     დამტკიცებას, განცხადება ისედაც გამოქვეყნებულია და ადმინის საქმე მხოლოდ
     იმის დამალვაა, რაც არ უნდა იდგეს. */
  { href: "/admin/community", label: "განცხადებები", icon: Users },
  { href: "/admin/orders", label: "შეკვეთები", icon: ShoppingBag },
  { href: "/admin/payouts", label: "ანგარიშსწორება", icon: Banknote },
  { href: "/admin/settings", label: "პარამეტრები", icon: Settings },
  { href: "/admin/admins", label: "ადმინისტრატორები", icon: ShieldCheck },
  /* ფინანსური პარამეტრებისგან ცალკე დგას: ის ახალი შეკვეთის გაანგარიშებას
     ცვლის, ეს კი მთავარი გვერდის ტექსტებს. ერთ ფორმაში ეს ორი ერეოდა
     ერთმანეთს. */
  { href: "/admin/copy", label: "ტექსტები", icon: Type },
  { href: "/admin/faq", label: "FAQ მეგზური", icon: MessageCircleQuestion },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { profile, loading, firebaseUser } = useAuth();

  if (loading) {
    return (
      <Container className="py-10">
        <Skeleton className="h-72" />
      </Container>
    );
  }

  if (profile?.role !== "superadmin" || !firebaseUser) {
    return (
      <Container size="form" className="py-16">
        <EmptyState
          title="წვდომა შეზღუდულია"
          /* ბმული შეტყობინების წერილიდანაც მოდის, ანუ აქ ადვილად ხვდება ის,
             ვინც სხვა ანგარიშითაა შესული. ტექსტმა უნდა თქვას, რა ქნას. */
          description="ეს განყოფილება მხოლოდ ადმინისტრატორისთვისაა. თუ ადმინისტრატორი ხართ, შედით შესაბამისი ანგარიშით."
          action={<ButtonLink href="/">მთავარ გვერდზე</ButtonLink>}
        />
      </Container>
    );
  }

  return (
    <AdminOrderRequestsProvider key={firebaseUser.uid} user={firebaseUser}>
      <AdminPanel>{children}</AdminPanel>
    </AdminOrderRequestsProvider>
  );
}

function AdminPanel({ children }: { children: ReactNode }) {
  const { rows, limited } = useAdminOrderRequests();
  return (
    <PanelShell
      eyebrow="ადმინისტრირება"
      title="all4kids.ge"
      items={navItems.map((item) => item.href === "/admin/orders" ? { ...item, attentionCount: rows.length > 0 ? `${rows.length}${limited ? "+" : ""}` : 0 } : item)}
      accent="secondary"
    >
      {children}
    </PanelShell>
  );
}
