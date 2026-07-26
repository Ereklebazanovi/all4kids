"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { SlidersHorizontal, X } from "lucide-react";

/**
 * მობილურზე ფილტრები ქვედა შტორად იხსნება.
 * პანელი სერვერზეა დახატული და აქ children-ად შემოდის, ამიტომ კლიენტზე
 * მხოლოდ გახსნა-დახურვის ლოგიკა მიდის.
 */
export default function FilterDrawer({
  count,
  children,
}: {
  count: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  // ფილტრის არჩევა ნავიგაციაა, არჩევის შემდეგ შტორა თავად იკეტება
  function closeOnLink(event: MouseEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("a")) setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex h-9 items-center gap-2 rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800 transition-colors hover:border-gray-500 lg:hidden"
        aria-expanded={open}
      >
        <SlidersHorizontal size={15} />
        ფილტრი
        {count > 0 && (
          <span className="tnum flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-600 px-1.5 text-xs font-semibold text-white">
            {count}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="ფილტრის დახურვა"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-gray-900/40"
          />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-2xl bg-white shadow-lg">
            <div className="flex shrink-0 items-center justify-between border-b border-gray-200 px-4 py-3">
              <p className="font-display text-base font-semibold text-gray-900">
                ფილტრი
              </p>
              <button
                onClick={() => setOpen(false)}
                className="rounded-md p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900"
                aria-label="დახურვა"
              >
                <X size={18} />
              </button>
            </div>

            <div onClick={closeOnLink} className="overflow-y-auto px-4 py-4">
              {children}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
