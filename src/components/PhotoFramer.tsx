"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Button } from "@/components/ui/Button";

/* ==========================================================================
   ფოტოს ჩარჩო ატვირთვამდე, ფეისბუქის პროფილის ფოტოსავით.

   საიტი პროდუქტის, სერვისისა და ლოგოს ფოტოს კვადრატად ხატავს. ჩვეულებრივ
   ვერტიკალურ ფოტოს ასე ზემოდან და ქვემოდან ეჭრებოდა, ძალიან მაღალს ან
   განიერს კი ნახევარი (დამკვეთის მხრიდან შემჩნეული, 04.11.2026), და
   Cloudinary-ის ავტომატური ჭრა (`g_auto`, ისედაც ჩართული) ამას ვერ შველის:
   მან არ იცის, რა უნდა ჩანდეს. ეს მაღაზიამ იცის.

   ამიტომ ფოტო ჯერ ჩარჩოში ჩანს: გადაადგილება თითით ან მაუსით, მასშტაბი
   სლაიდერით, ორი თითით ან ბორბლით, და „მთლიანად ჩატევა“, რომელიც მთელ
   ფოტოს თეთრ ფონზე სვამს. რაც ჩარჩოშია, ზუსტად ის იხატება კვადრატად და
   ის იტვირთება, ანუ საიტზე ყველგან ერთი და იგივე ჩანს: ბარათზე, პროდუქტის
   გვერდზე, კალათაში. ორიგინალი არ ინახება: სხვა ჭრა ხელახალი ატვირთვაა.

   ყველაფერი ჩარჩოს გვერდით იზომება საწყისი ფოტოს პიქსელებში (`side`) და
   მისი ცენტრით (`cx`, `cy`). `side` ფოტოს მოკლე მხარეზე მეტი რომ გახდეს,
   ფოტოს გვერდებზე თეთრი ფონი ჩნდება.
   ========================================================================== */

export interface FramerJob {
  /** მომზადებული ფოტოს object URL */
  url: string;
  width: number;
  height: number;
  name: string;
  /** რამდენიმე ფოტოს არჩევისას: მერამდენეა */
  index: number;
  total: number;
}

/** გამომავალი კვადრატის ზედა ზღვარი: საიტზე უფრო დიდი არსად ჩანს */
const MAX_OUT = 2000;
/** მაქსიმალური გადიდება მოკლე მხარის მიმართ */
const MAX_ZOOM = 4;

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export default function PhotoFramer({ job, minSide = 0, onDone }: {
  job: FramerJob;
  /** ჩარჩოს გვერდი პიქსელებში ამაზე ნაკლები არ ხდება, თორემ ფოტო ბუნდოვანი იქნება */
  minSide?: number;
  onDone: (photo: Blob | null) => void;
}) {
  const { width: W, height: H } = job;
  const short = Math.min(W, H);
  const long = Math.max(W, H);
  const minFrame = Math.min(short, Math.max(minSide, short / MAX_ZOOM, 1));

  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const [view, setView] = useState(0);
  /* ნაგულისხმევად ჩარჩო ავსებს, ცენტრიდან: ზუსტად ისე, როგორც საიტი
     აქამდე ჭრიდა, ანუ მაღაზია ხედავს, რას მოჭრიდა, და ასწორებს */
  const [frame, setFrame] = useState({ side: short, cx: W / 2, cy: H / 2 });
  const [busy, setBusy] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; side: number } | null>(null);

  const clamp = (side: number, cx: number, cy: number) => {
    const s = Math.min(long, Math.max(minFrame, side));
    const fit = (c: number, dim: number) => (s >= dim ? dim / 2 : Math.min(dim - s / 2, Math.max(s / 2, c)));
    return { side: s, cx: fit(cx, W), cy: fit(cy, H) };
  };

  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    const measure = () => setView(viewport.current?.clientWidth ?? 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  /* ბორბალი გვერდს არ უნდა ახვევდეს: React-ის wheel მოსმენა პასიურია და
     `preventDefault` იქ არ მუშაობს, ამიტომ მოსმენა ხელითაა */
  useEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setFrame((current) => clamp(current.side * (1 + event.deltaY * 0.0015), current.cx, current.cy));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scale = view > 0 ? view / frame.side : 0;

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), side: frame.side };
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous || scale === 0) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const start = pinch.current;
      if (distance > 0) setFrame((current) => clamp(start.side * (start.distance / distance), current.cx, current.cy));
      return;
    }
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    setFrame((current) => clamp(current.side, current.cx - dx / scale, current.cy - dy / scale));
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = frame.side * 0.04;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    };
    if (moves[event.key]) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      setFrame((current) => clamp(current.side, current.cx + dx, current.cy + dy));
    } else if (event.key === "+" || event.key === "=" || event.key === "-") {
      event.preventDefault();
      const factor = event.key === "-" ? 1.08 : 1 / 1.08;
      setFrame((current) => clamp(current.side * factor, current.cx, current.cy));
    }
  }

  /* სლაიდერი გადიდებას აჩვენებს და არა ჩარჩოს გვერდს: მარჯვნივ = დიდი.
     მარცხენა ბოლო მთლიანად ჩატევაა, 1 კი ზუსტი შევსება. */
  const zoom = short / frame.side;
  const minZoom = short / long;
  const maxZoom = short / minFrame;
  /* მთელი ფოტო ჩანს: ღილაკი ახლა უკან, შევსებაზე აბრუნებს */
  const fitted = W !== H && frame.side >= long - 0.5;

  async function confirm() {
    const source = image.current;
    if (!source) return;
    /* კვადრატული ფოტო, რომელსაც არ შეხებიან, ხელახლა არ იხატება:
       ყოველი დახატვა ხარისხს ცოტას აკლებს */
    if (W === H && frame.side === short) {
      onDone(await (await fetch(job.url)).blob());
      return;
    }
    setBusy(true);
    try {
      const out = Math.max(1, Math.round(Math.min(frame.side, MAX_OUT)));
      const canvas = document.createElement("canvas");
      canvas.width = out;
      canvas.height = out;
      const context = canvas.getContext("2d");
      if (!context) {
        onDone(await (await fetch(job.url)).blob());
        return;
      }
      /* თეთრი ფონი: სურათის შიგთავსია და არა ინტერფეისის ფერი, ამიტომ
         ტოკენი არ სჭირდება. საიტის ბარათებიც თეთრია, და ჩატეული ფოტო
         მათზე ჩარჩოს გარეშე ზის. */
      context.fillStyle = "white";
      context.fillRect(0, 0, out, out);
      const k = out / frame.side;
      context.drawImage(source, (frame.side / 2 - frame.cx) * k, (frame.side / 2 - frame.cy) * k, W * k, H * k);
      const webp = await canvasBlob(canvas, "image/webp", 0.92);
      onDone(webp?.type === "image/webp" ? webp : await canvasBlob(canvas, "image/jpeg", 0.9));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onDone(null);
      }}
      aria-label="ფოტოს ჩარჩო"
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl border border-gray-200 bg-white p-0 text-gray-900 shadow-lg backdrop:bg-gray-900/40"
    >
      <div className="flex flex-col gap-3 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-lg font-bold text-gray-900">
            ფოტოს ჩარჩო{job.total > 1 ? ` (${job.index} / ${job.total})` : ""}
          </h2>
          <p className="text-sm leading-relaxed text-gray-600">
            საიტზე ზუსტად ის გამოჩნდება, რაც ჩარჩოშია. ფოტო გადააადგილეთ თითით
            ან მაუსით.
          </p>
        </div>

        <div
          ref={viewport}
          role="img"
          aria-label={`${job.name}, ჩარჩოში. გადასაადგილებლად ისრები, მასშტაბისთვის + და -`}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onKeyDown={onKeyDown}
          /* ჩარჩო ეკრანის სიმაღლესაც ითვალისწინებს: დაბალ ტელეფონზე
             ღილაკები ფანჯრის ქვემოთ, გადახვევის მიღმა რჩებოდა */
          className="relative mx-auto aspect-square w-full max-w-[min(26rem,calc(100dvh-22rem))] cursor-grab touch-none select-none overflow-hidden rounded-lg border border-gray-300 bg-white active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-primary-600"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- ადგილობრივი ფაილია, Cloudinary-ზე ჯერ არ არის */}
          <img
            ref={image}
            src={job.url}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none"
            style={{
              width: W * scale,
              height: H * scale,
              left: view / 2 - frame.cx * scale,
              top: view / 2 - frame.cy * scale,
            }}
          />
        </div>

        <label className="flex items-center gap-3 text-sm text-gray-700">
          <span className="shrink-0">მასშტაბი</span>
          <input
            type="range"
            min={minZoom}
            max={maxZoom}
            step={(maxZoom - minZoom) / 200 || 0.01}
            value={zoom}
            onChange={(event) => {
              const next = Number(event.target.value);
              setFrame((current) => clamp(short / next, current.cx, current.cy));
            }}
            className="w-full accent-primary-600"
          />
        </label>

        {/* ერთი ღილაკი ორი მდგომარეობით და არა ორი ღილაკი: ორი დაბალ
            ტელეფონზე ორ რიგად იშლებოდა და „დადასტურებას“ ეკრანიდან აგდებდა */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => setFrame(fitted ? clamp(short, W / 2, H / 2) : clamp(long, W / 2, H / 2))}
        >
          {fitted ? "ჩარჩოს შევსება" : "მთლიანად ჩატევა"}
        </Button>

        <div className="flex flex-wrap justify-end gap-2 border-t border-gray-200 pt-4">
          <Button type="button" variant="ghost" disabled={busy} onClick={() => onDone(null)}>
            ამ ფოტოს გამოტოვება
          </Button>
          <Button type="button" disabled={busy || scale === 0} onClick={confirm}>
            {busy ? "მზადდება" : "დადასტურება"}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
