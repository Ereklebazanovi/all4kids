"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ContactLink } from "@/lib/contact-links";

/** რამდენ ხანს ველოდებით, რომ აპლიკაციამ ფოკუსი წაიღოს */
const APP_WAIT_MS = 1500;

/**
 * საკონტაქტო ბმული, Viber-ის გამოსავლით.
 *
 * `viber://` მხოლოდ აპლიკაციას ხსნის, ვებ-ვერსია Viber-ს არ აქვს. ლეპტოპზე,
 * სადაც Viber Desktop არ არის, ბრაუზერი დაჭერას ჩუმად უგულებელყოფს: ადმინმა
 * ცოცხალ ტესტზე დააჭირა და არაფერი მოხდა. ბრაუზერი არ გვეუბნება, გაიხსნა
 * თუ არა აპლიკაცია, ერთადერთი ნიშანი ისაა, რომ გვერდი ფოკუსს კარგავს.
 * ამიტომ ცოტას ველოდებით: თუ ფოკუსი ადგილზეა, აპლიკაცია არ გახსნილა, და
 * ნომერი კოპირდება, რომ ადამიანმა ის ტელეფონის Viber-ში ჩაწეროს.
 *
 * დანარჩენი არხები ჩვეულებრივი ბმულია: `tel:` ტელეფონზე რეკავს, WhatsApp-ს
 * და სოციალურ ქსელებს ვებ-ვერსია აქვთ.
 */
export default function ContactLinkAnchor({
  link,
  className,
  children,
}: {
  link: ContactLink;
  className?: string;
  children: ReactNode;
}) {
  const [note, setNote] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function onClick() {
    if (link.channel !== "viber" || !link.number) return;
    const number = link.number;
    setNote("");

    let left = false;
    const onLeave = () => {
      left = true;
    };
    window.addEventListener("blur", onLeave, { once: true });
    document.addEventListener("visibilitychange", onLeave, { once: true });

    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("visibilitychange", onLeave);
      if (left) return;
      const plain = `Viber ამ კომპიუტერზე არ გაიხსნა. ნომერი: ${number}`;
      if (!navigator.clipboard) {
        setNote(plain);
        return;
      }
      navigator.clipboard
        .writeText(number)
        .then(() => setNote(`Viber ამ კომპიუტერზე არ გაიხსნა. ნომერი ${number} დაკოპირდა: ჩაწერეთ ის ტელეფონის Viber-ში.`))
        .catch(() => setNote(plain));
    }, APP_WAIT_MS);
  }

  return (
    <>
      <a
        href={link.href}
        onClick={onClick}
        {...(link.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        className={className}
      >
        {children}
      </a>
      {note && (
        <span role="status" className="tnum basis-full text-xs text-gray-600">
          {note}
        </span>
      )}
    </>
  );
}
