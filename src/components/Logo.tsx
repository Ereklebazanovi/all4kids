import Link from "next/link";

export default function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={className}
      aria-label="all4kids.ge, მთავარი გვერდი"
    >
      <span className="font-display text-xl font-bold tracking-tight text-gray-900">
        all4kids
      </span>
      <span className="font-display text-xl font-bold text-primary-500">.ge</span>
    </Link>
  );
}
