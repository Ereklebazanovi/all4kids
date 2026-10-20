"use client";

import type { ComponentType, ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge, Container } from "@/components/ui/Surface";
import { cn } from "@/lib/cn";

export interface PanelNavItem {
  href: string;
  label: string;
  attentionCount?: number | string;
  icon: ComponentType<{ size?: number | string; className?: string }>;
}

/** ვენდორისა და ადმინის პანელების საერთო ჩარჩო */
export default function PanelShell({
  eyebrow,
  title,
  items,
  accent,
  children,
}: {
  eyebrow: string;
  title: string;
  items: PanelNavItem[];
  accent: "primary" | "secondary";
  children: ReactNode;
}) {
  const pathname = usePathname();
  const rootHref = items[0]?.href ?? "/";

  const activeCls =
    accent === "primary"
      ? "bg-primary-50 font-semibold text-primary-700"
      : "bg-secondary-50 font-semibold text-secondary-800";

  return (
    <Container className="py-8">
      <div className="flex flex-col gap-6 lg:flex-row lg:gap-10">
        <aside className="lg:w-56 lg:shrink-0">
          <div className="mb-4 hidden lg:block">
            <p className="label-caps text-gray-400">{eyebrow}</p>
            <p className="mt-1 truncate font-display text-base font-semibold text-gray-900">
              {title}
            </p>
          </div>

          <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:px-0">
            {items.map(({ href, label, icon: Icon, attentionCount }) => {
              const active =
                href === rootHref ? pathname === href : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm transition-colors",
                    active
                      ? activeCls
                      : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                  )}
                >
                  <Icon size={16} className="shrink-0" />
                  {label}
                  {!!attentionCount && (
                    <span className="tnum" aria-label={`${attentionCount} მოთხოვნა, ყურადღება საჭიროა`}>
                      <Badge tone="pending">{attentionCount}</Badge>
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </aside>

        <section className="min-w-0 flex-1">{children}</section>
      </div>
    </Container>
  );
}

/** პანელის გვერდის სათაური აღწერით */
export function PanelHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold text-gray-900">{title}</h1>
        {description && (
          <p className="max-w-2xl text-sm leading-relaxed text-gray-600">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

/** ციფრული მაჩვენებელი პანელის თავში */
export function StatTile({
  label,
  value,
  hint,
  tone = "neutral",
  href,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "neutral" | "success" | "info" | "warning";
  href?: string;
}) {
  const tones = {
    neutral: "border-gray-200 bg-white",
    success: "border-mint-200 bg-mint-50",
    info: "border-secondary-200 bg-secondary-50",
    warning: "border-accent-200 bg-accent-50",
  }[tone];

  const valueTone = {
    neutral: "text-gray-900",
    success: "text-mint-700",
    info: "text-secondary-800",
    warning: "text-accent-800",
  }[tone];

  const content = (
    <>
      <p className="label-caps text-gray-500">{label}</p>
      <p className={cn("tnum mt-1.5 text-2xl font-bold", valueTone)}>{value}</p>
      {hint && <p className="mt-1 text-xs text-gray-600">{hint}</p>}
    </>
  );

  const className = cn(
    "block rounded-lg border p-4 transition-colors",
    tones,
    href && "hover:border-gray-400"
  );

  return href ? (
    <Link href={href} className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}
