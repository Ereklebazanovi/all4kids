"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { CldImage } from "next-cloudinary";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

/* ==========================================================================
   პროდუქტისა და მომსახურების ფოტოები.

   ადრე მთავარი ფოტო არასდროს იცვლებოდა, დანარჩენი კი ქვემოთ 80 პიქსელიან
   სურათებად იდგა, რომლებზეც ვერაფერს დააჭერდი (დამკვეთის მხრიდან
   შემჩნეული, 03.11.2026). მშობელი ნივთს ფოტოთი არჩევს, ანუ მეორე და მესამე
   კუთხე ისევე მნიშვნელოვანია, როგორც პირველი.

   გადასვლა ჰორიზონტალური `scroll-snap` ზოლია და არა ხელით დაწერილი
   შეხების დამუშავება: ტელეფონზე თითის გასმას ბრაუზერი თავად ამუშავებს,
   ინერციითა და ზუსტი გაჩერებით, ჩვენ კი მხოლოდ ვკითხულობთ, რომელ
   ფოტოზე გაჩერდა. მინიატურა, ისარი და კლავიატურა იმავე ზოლს ახვევს.
   ========================================================================== */

/** ზოლი, რომელიც ერთ ფოტოზე ჩერდება და ამბობს, რომელზე გაჩერდა */
function useSnapStrip(onIndex: (index: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const go = useCallback((target: number, instant = false) => {
    const node = ref.current;
    if (!node) return;
    node.scrollTo({ left: target * node.clientWidth, behavior: instant ? "instant" : "smooth" });
  }, []);
  const onScroll = useCallback(() => {
    const node = ref.current;
    if (!node || node.clientWidth === 0) return;
    onIndex(Math.round(node.scrollLeft / node.clientWidth));
  }, [onIndex]);
  return { ref, go, onScroll };
}

const STRIP =
  "flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

const ARROW =
  "absolute top-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white/90 p-2 text-gray-800 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-primary-600";

export default function PhotoGallery({ images, alt }: { images: string[]; alt: string }) {
  const count = images.length;
  const [index, setIndex] = useState(0);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const main = useSnapStrip(setIndex);
  const zoom = useSnapStrip(setZoomIndex);

  const step = (current: number, delta: number) => Math.min(count - 1, Math.max(0, current + delta));

  function keys(event: KeyboardEvent, current: number, go: (target: number) => void) {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      go(step(current, event.key === "ArrowRight" ? 1 : -1));
    }
  }

  function openZoom(at: number) {
    setZoomIndex(at);
    setZoomed(true);
  }

  /* სრული ეკრანის ფოტოები მხოლოდ გახსნისას იხატება, ანუ გვერდი 1600
     პიქსელიან ასლებს წინასწარ არ ტვირთავს. გახსნის შემდეგ ზოლი პირდაპირ
     არჩეულ ფოტოზე დგება, დახურვისას კი მთავარი ფოტო იქ ბრუნდება, სადაც
     მყიდველი გაჩერდა. */
  useEffect(() => {
    const node = dialog.current;
    if (!node || !zoomed) return;
    if (!node.open) node.showModal();
    zoom.go(zoomIndex, true);
    /* მოდალი ფონს თიშავს, მაგრამ ბორბლით გადახვევა მაინც გვერდზე გადიოდა */
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
    // გახსნისას ერთხელ: zoomIndex-ის ყოველ ცვლილებაზე გადახვევა არ გვინდა
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomed]);

  function closeZoom() {
    setZoomed(false);
    setIndex(zoomIndex);
    main.go(zoomIndex, true);
  }

  if (count === 0) return null;

  return (
    /* `min-w-0`: ბადის სვეტში ჰორიზონტალური ზოლი სვეტს ვერ გააგანიერებს */
    <div className="flex min-w-0 flex-col gap-3">
      <div className="relative overflow-hidden rounded-lg border border-gray-200 bg-white">
        <div
          ref={main.ref}
          onScroll={main.onScroll}
          onKeyDown={(event) => keys(event, index, main.go)}
          tabIndex={count > 1 ? 0 : undefined}
          role="region"
          aria-roledescription="ფოტოების გალერეა"
          aria-label={`${alt}: ფოტოები`}
          className={STRIP}
        >
          {images.map((image, position) => (
            <button
              key={`${position}-${image}`}
              type="button"
              onClick={() => openZoom(position)}
              aria-label={`${alt}: ფოტო ${position + 1}, სრულ ეკრანზე ნახვა`}
              className="w-full shrink-0 cursor-zoom-in snap-center"
            >
              {/* მთავარი ფოტო მთლიანად ჩანს, თეთრ ფონზე, და არ იჭრება: ბარათზე
                  კვადრატი ერთნაირი ბადისთვისაა, აქ კი მშობელი ნივთს სწავლობს.
                  ჩარჩოში ატვირთული ფოტო ისედაც კვადრატია და ზუსტად ისე ჩანს,
                  როგორც მაღაზიამ ჩასვა (`PhotoFramer`). */}
              <CldImage
                src={image}
                width={900}
                height={900}
                crop="limit"
                /* ღილაკის სახელი ეკრანის მკითხველისთვისაა, alt კი Google-ის
                   სურათებისთვის, ამიტომ ორივე წერია */
                alt={position === 0 ? alt : `${alt}: ფოტო ${position + 1}`}
                priority={position === 0}
                className="aspect-square w-full object-contain"
              />
            </button>
          ))}
        </div>

        {count > 1 && (
          <>
            {index > 0 && (
              <button
                type="button"
                onClick={() => main.go(index - 1)}
                aria-label="წინა ფოტო"
                className={`${ARROW} left-3 hidden md:flex`}
              >
                <ChevronLeft size={20} />
              </button>
            )}
            {index < count - 1 && (
              <button
                type="button"
                onClick={() => main.go(index + 1)}
                aria-label="შემდეგი ფოტო"
                className={`${ARROW} right-3 hidden md:flex`}
              >
                <ChevronRight size={20} />
              </button>
            )}
            <span
              aria-live="polite"
              className="tnum pointer-events-none absolute right-3 bottom-3 rounded-full bg-gray-900/70 px-2.5 py-1 text-xs font-medium text-white"
            >
              {index + 1} / {count}
            </span>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="flex gap-2 overflow-x-auto p-0.5">
          {images.map((image, position) => (
            <button
              key={`${position}-${image}`}
              type="button"
              onClick={() => main.go(position)}
              aria-label={`ფოტო ${position + 1}`}
              aria-current={position === index ? "true" : undefined}
              className={`h-16 w-16 shrink-0 overflow-hidden rounded-md border-2 transition-colors sm:h-20 sm:w-20 ${
                position === index
                  ? "border-primary-600"
                  : "border-gray-200 hover:border-gray-400"
              }`}
            >
              <CldImage
                src={image}
                width={160}
                height={160}
                crop="fill"
                alt=""
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {/* `<dialog>` იმავე მიზეზით, რაც `ConfirmDialog`-ში: ზედა შრე, Escape
          და ფოკუსის დაკავება ბრაუზერისაა. სრული ზომა `crop: limit`-ით,
          ანუ ფოტო მთლიანად ჩანს და არა კვადრატად მოჭრილი. */}
      <dialog
        ref={dialog}
        onClose={closeZoom}
        onKeyDown={(event) => keys(event, zoomIndex, zoom.go)}
        aria-label={`${alt}: ფოტოები სრულ ეკრანზე`}
        className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none border-0 bg-gray-900 p-0 text-white backdrop:bg-gray-900"
      >
        {zoomed && (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="tnum text-sm text-white/80">
                {zoomIndex + 1} / {count}
              </span>
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                aria-label="დახურვა"
                className="rounded-full p-2 text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
              >
                <X size={24} />
              </button>
            </div>
            <div className="relative min-h-0 flex-1">
              <div ref={zoom.ref} onScroll={zoom.onScroll} className={`${STRIP} h-full`}>
                {images.map((image, position) => (
                  <div
                    key={`${position}-${image}`}
                    className="flex h-full w-full shrink-0 snap-center items-center justify-center px-2 pb-4"
                  >
                    <CldImage
                      src={image}
                      width={1600}
                      height={1600}
                      crop="limit"
                      alt={`${alt}: ფოტო ${position + 1}`}
                      className="h-full w-full object-contain"
                    />
                  </div>
                ))}
              </div>
              {zoomIndex > 0 && (
                <button
                  type="button"
                  onClick={() => zoom.go(zoomIndex - 1)}
                  aria-label="წინა ფოტო"
                  className={`${ARROW} left-3 hidden sm:flex`}
                >
                  <ChevronLeft size={22} />
                </button>
              )}
              {zoomIndex < count - 1 && (
                <button
                  type="button"
                  onClick={() => zoom.go(zoomIndex + 1)}
                  aria-label="შემდეგი ფოტო"
                  className={`${ARROW} right-3 hidden sm:flex`}
                >
                  <ChevronRight size={22} />
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
