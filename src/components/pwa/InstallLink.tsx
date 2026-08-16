"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Smartphone } from "lucide-react";
import {
  readStandalone,
  subscribeToDisplayMode,
} from "@/components/pwa/install-state";

/**
 * მუდმივი შესასვლელი აპლიკაციის გვერდზე.
 *
 * ბრაუზერის მისამართის ზოლში მდგარი დაყენების ხატულა პრაქტიკულად
 * უხილავია: მას მხოლოდ ის პოულობს, ვინც წინასწარ იცის, რომ არსებობს.
 * ამიტომ საიტს საკუთარი შესასვლელი სჭირდება, ჩვეულებრივ ნავიგაციაში.
 *
 * დაინსტალირებულ აპლიკაციაში თავად ქრება: იქ ეს ბმული უკვე შესრულებულ
 * მოქმედებას სთავაზობს მომხმარებელს.
 *
 * სერვერზე `false`-ს აბრუნებს და არა `true`-ს: ბმული HTML-ში უნდა
 * იწერებოდეს, თორემ ის, ვისაც JavaScript ჯერ არ ჩაუტვირთავს, მას ვერ
 * ნახავს.
 */
export default function InstallLink({
  className,
  withIcon = false,
  /* ხატულა ტექსტს უნდა მოერგოს: ზედა ზოლი `text-xs`-ია, მენიუ `text-sm`,
     და ერთი ზომა ორივეგან ერთ-ერთში აუცილებლად პატარა ჩანს. */
  iconSize = 13,
  children = "აპლიკაცია",
}: {
  className?: string;
  withIcon?: boolean;
  iconSize?: number;
  children?: React.ReactNode;
}) {
  const standalone = useSyncExternalStore(
    subscribeToDisplayMode,
    readStandalone,
    () => false
  );
  if (standalone) return null;

  return (
    <Link href="/app" className={className}>
      {withIcon && <Smartphone size={iconSize} className="shrink-0" />}
      {children}
    </Link>
  );
}
