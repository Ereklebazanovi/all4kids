const locks = new Set<symbol>();
let previousOverflowY = "";
let previousScrollbarGutter = "";

/** html-ზე ვკეტავთ სქროლს, რათა body-ის clip და sticky ჰედერი არ შეიცვალოს.
 * ერთდროულად ღია ფანჯრები ერთმანეთის ჩაკეტვას არ აუქმებენ. */
export function lockPageScroll(): () => void {
  const root = document.documentElement;
  const token = Symbol();

  if (locks.size === 0) {
    previousOverflowY = root.style.overflowY;
    previousScrollbarGutter = root.style.scrollbarGutter;
    root.style.scrollbarGutter = "stable";
    root.style.overflowY = "hidden";
  }
  locks.add(token);

  return () => {
    if (!locks.delete(token) || locks.size > 0) return;
    root.style.overflowY = previousOverflowY;
    root.style.scrollbarGutter = previousScrollbarGutter;
  };
}
