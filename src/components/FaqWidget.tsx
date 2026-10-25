"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronRight,
  MessageCircleQuestion,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import type { FaqItem, FaqSettings } from "@/types";
import { lockPageScroll } from "@/lib/page-scroll-lock";

const MESSENGER_URL = process.env.NEXT_PUBLIC_MESSENGER_URL?.trim() ?? "";
const HIDDEN_PATHS = ["/admin", "/vendor"];

interface FaqAction {
  label: string;
  href: string;
}

/**
 * პასუხიდან მომდევნო რეალურ ნაბიჯამდე მისასვლელი შიდა ბმულები.
 *
 * კითხვა ადმინისტრატორმა შეიძლება გადაარქვას, id კი სტაბილურია, ამიტომ
 * მიმართულება ტექსტზე არ არის დამოკიდებული. აქ მხოლოდ არსებული გვერდები
 * იწერება, რომ მეგზურმა მომხმარებელი ცარიელ პროცესში არ გადაიყვანოს.
 */
const FAQ_ACTIONS: Partial<Record<string, FaqAction>> = {
  "delivery-time": {
    label: "მიტანის წესების ნახვა",
    href: "/terms#muxli-8",
  },
  "delivery-fee": {
    label: "კალათის ნახვა",
    href: "/cart",
  },
  "guest-checkout": {
    label: "კალათაზე გადასვლა",
    href: "/cart",
  },
  "return-item": {
    label: "დაბრუნების წესების ნახვა",
    href: "/terms#muxli-10",
  },
  "cancel-order": {
    label: "გაუქმების წესების ნახვა",
    href: "/terms#muxli-9",
  },
  "start-selling": {
    label: "განაცხადის შევსება",
    href: "/become-partner",
  },
  commission: {
    label: "საკომისიოს პირობების ნახვა",
    href: "/vendor-terms#muxli-9",
  },
  "community-purpose": {
    label: "გაზიარების სივრცის ნახვა",
    href: "/community",
  },
  "community-price": {
    label: "განცხადების განთავსება",
    href: "/community/new",
  },
};

export default function FaqWidget({ faq, onOpen }: {
  faq: FaqSettings;
  onOpen: () => void;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [topicId, setTopicId] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<FaqItem | null>(null);
  const [typing, setTyping] = useState(false);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const topic = faq.topics.find((item) => item.id === topicId) ?? null;
  const answerAction = selectedItem ? FAQ_ACTIONS[selectedItem.id] : undefined;
  const hasMessenger = MESSENGER_URL.length > 0;
  const hidden = HIDDEN_PATHS.some(
    (path) => pathname === path || pathname.startsWith(path + "/")
  );

  useEffect(() => {
    if (!open) return;
    const unlockScroll = lockPageScroll();
    closeRef.current?.focus({ preventScroll: true });

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      launcherRef.current?.focus({ preventScroll: true });
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => {
      unlockScroll();
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [topicId, selectedItem, typing]);

  function closeWidget() {
    setOpen(false);
    launcherRef.current?.focus({ preventScroll: true });
  }

  function resetConversation() {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = null;
    setTopicId(null);
    setSelectedItem(null);
    setTyping(false);
  }

  function chooseTopic(id: string) {
    setTopicId(id);
    setSelectedItem(null);
    setTyping(false);
  }

  function chooseQuestion(item: FaqItem) {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    setSelectedItem(item);
    setTyping(true);
    typingTimer.current = setTimeout(() => {
      setTyping(false);
      typingTimer.current = null;
    }, 300);
  }

  if (hidden) return null;

  return (
    <>
      {open && createPortal(
        <section
          id="faq-guide"
          role="dialog"
          aria-modal="false"
          aria-labelledby="faq-guide-title"
          className="rise-in fixed right-4 top-40 z-40 flex max-h-[min(420px,calc(100dvh-11rem))] w-[calc(100vw-2rem)] max-w-[320px] flex-col overflow-hidden rounded-3xl border border-leaf-200 bg-white shadow-xl sm:top-auto sm:bottom-20 sm:max-h-[min(420px,calc(100dvh-6rem))] sm:max-w-[360px]"
        >
          <header className="flex shrink-0 items-start gap-3 border-b border-leaf-200 bg-leaf-100 px-4 py-3.5">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-primary-600 shadow-xs">
              <Sparkles size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2
                id="faq-guide-title"
                className="font-display text-base font-semibold text-gray-900"
              >
                all4kids-ის მეგზური
              </h2>
              <p className="mt-0.5 text-xs text-gray-500">
                დაგეხმარებით კითხვებზე პასუხის პოვნაში
              </p>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={closeWidget}
              aria-label="მეგზურის დახურვა"
              className="-mr-1 rounded-full p-2 text-gray-500 transition-colors hover:bg-white hover:text-gray-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </header>

          <div
            ref={scrollRef}
            className="no-scrollbar flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain bg-leaf-50 p-4"
            aria-live="polite"
          >
            <div className="max-w-[88%] self-start rounded-2xl border border-leaf-100 bg-white p-3 text-xs leading-relaxed text-gray-800 shadow-xs">
              {faq.greeting}
            </div>

            {!topic && (
              <div className="flex flex-wrap gap-2" aria-label="FAQ თემები">
                {faq.topics.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => chooseTopic(item.id)}
                    className="rounded-full border border-leaf-300 bg-leaf-50 px-3 py-1.5 text-left text-xs font-medium text-leaf-900 transition-all hover:border-primary-400 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
                  >
                    {item.title}
                  </button>
                ))}
              </div>
            )}

            {topic && !selectedItem && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-leaf-900">{topic.title}</p>
                  <button
                    type="button"
                    onClick={resetConversation}
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary-700 transition-colors hover:text-primary-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    თემები
                  </button>
                </div>
                {topic.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => chooseQuestion(item)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-leaf-200 bg-white px-3 py-2.5 text-left text-xs font-medium text-gray-800 transition-all hover:border-primary-300 hover:text-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
                  >
                    <span>{item.question}</span>
                    <ChevronRight size={15} className="shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}

            {selectedItem && (
              <>
                <div className="max-w-[86%] self-end rounded-2xl bg-primary-600 p-2.5 text-xs leading-relaxed text-white">
                  {selectedItem.question}
                </div>

                {typing ? (
                  <div
                    className="flex w-fit items-center gap-1 rounded-2xl border border-leaf-200 bg-white px-3 py-3"
                    role="status"
                    aria-label="მეგზური პასუხს ამზადებს"
                  >
                    <span className="faq-typing-dot size-1.5 rounded-full bg-leaf-600" />
                    <span className="faq-typing-dot size-1.5 rounded-full bg-leaf-600" />
                    <span className="faq-typing-dot size-1.5 rounded-full bg-leaf-600" />
                  </div>
                ) : (
                  <>
                    <div className="max-w-[92%] self-start rounded-2xl border border-leaf-200 bg-leaf-50/50 p-3 text-xs leading-relaxed text-gray-800">
                      {selectedItem.answer}
                    </div>
                    {answerAction && (
                      <Link
                        href={answerAction.href}
                        onClick={() => setOpen(false)}
                        className="inline-flex w-fit items-center justify-center gap-1.5 rounded-full bg-primary-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
                      >
                        {answerAction.label}
                        <ChevronRight size={14} aria-hidden="true" />
                      </Link>
                    )}
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={resetConversation}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full border border-leaf-300 bg-white px-3 py-2 text-xs font-medium text-leaf-900 transition-colors hover:border-primary-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
                      >
                        <RotateCcw size={14} aria-hidden="true" />
                        სხვა კითხვა
                      </button>
                      {hasMessenger && (
                        <a
                          href={MESSENGER_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-primary-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
                        >
                          <MessageCircleQuestion size={14} aria-hidden="true" />
                          მოგვწერეთ Messenger-ში
                        </a>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </div>

          {hasMessenger && (
            <footer className="shrink-0 border-t border-leaf-200 bg-white px-4 py-3">
              <p className="text-xs font-semibold text-gray-800">გჭირდებათ ოპერატორი?</p>
              <p className="mt-1 text-xs leading-relaxed text-gray-500">
                თუ პასუხი ვერ იპოვეთ, მოგვწერეთ{" "}
                <a
                  href={MESSENGER_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary-700 underline underline-offset-2 hover:text-primary-900"
                >
                  Messenger-ში
                </a>
              </p>
            </footer>
          )}
        </section>,
        document.body
      )}

      {/* მობილურზე ღილაკი sticky ჰედერში დგას: მუდმივად ჩანს და გვერდის
          ფორმებსა და ფასებს ადგილს არ ართმევს. */}
        <button
          id="faq-help"
          ref={launcherRef}
          type="button"
          onClick={() => {
            if (!open) onOpen();
            setOpen((current) => !current);
          }}
          aria-expanded={open}
          aria-controls="faq-guide"
          aria-haspopup="dialog"
          aria-label={open ? "all4kids-ის მეგზურის დახურვა" : "all4kids-ის მეგზურის გახსნა"}
          title="დახმარება"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-600 text-white transition-colors hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 sm:fixed sm:right-4 sm:bottom-4 sm:z-40 sm:size-12 sm:shadow-lg"
        >
          {open ? (
            <X size={20} aria-hidden="true" />
          ) : (
            <MessageCircleQuestion size={20} aria-hidden="true" />
          )}
        </button>
    </>
  );
}
