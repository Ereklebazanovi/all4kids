"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import PhotoFramer, { type FramerJob } from "@/components/PhotoFramer";
import { Notice } from "@/components/ui/Surface";
import { auth } from "@/lib/firebase/clientApp";

export interface UploadedAsset {
  publicId: string;
  url: string;
}

/** შეცდომა, რომლის ტექსტი მომხმარებელს პირდაპირ ეჩვენება */
class ShownError extends Error {}

/** ერთი ფაილის პრობლემა (ზომა, ფორმატი): ის გამოიტოვება, დანარჩენი კი იტვირთება */
class FileProblem extends ShownError {}

/** სერვერის ხელმოწერა ერთ ფაილზე, იხ. `signUpload` */
interface UploadTicket {
  cloudName: string;
  apiKey: string;
  uploadPreset: string;
  publicId: string;
  timestamp: number;
  signature: string;
}

/* Cloudinary-ის უფასო გეგმა უარყოფს 10 MB-ზე ან 25 მეგაპიქსელზე დიდ ფოტოს
   (გაზომილი, 03.11.2026), ბევრი ტელეფონი კი 48-დან 200 მეგაპიქსელამდე იღებს.
   ასეთი ფოტო ადრე უბრალოდ „ვერ აიტვირთა“-ს წერდა, ამიტომ დიდი ფოტო ჯერ
   ბრაუზერშივე პატარავდება. საიტზე ფოტო 2560 პიქსელზე დიდი არსად ჩანს,
   ხოლო პატარა ფაილი მობილურ ინტერნეტზეც სწრაფად ადის. */
const MAX_SIDE = 2560;
const MAX_PIXELS = 24_000_000;
const MAX_BYTES = 9 * 1024 * 1024;

/** რასაც Cloudinary უცვლელად იღებს; სხვა ფორმატი ჯერ სურათად გადაიხატება */
const DIRECT_TYPE = /^image\/(jpeg|png|webp|heic|heif|avif)$/;

/* Windows-ზე iPhone-ის HEIC ფაილს ხშირად ტიპი საერთოდ არ აქვს, ანუ ფოტოს
   გაფართოებითაც ვცნობთ, თორემ ნამდვილი ფოტო „არა ფოტოდ“ უარდებოდა */
const PHOTO_EXTENSION = /\.(jpe?g|png|webp|heic|heif|avif|gif|bmp)$/i;

function isPhoto(file: File): boolean {
  return file.type ? file.type.startsWith("image/") : PHOTO_EXTENSION.test(file.name);
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * ფოტო ატვირთვისთვის: პატარა და ჩვეულებრივი ფაილი უცვლელად მიდის, დიდი
 * ან უცნაური ფორმატი კი გადაიხატება. `<img>` ტელეფონის მობრუნებას (EXIF)
 * თავად ითვალისწინებს, ამიტომ გადახატული ფოტო გვერდზე არ წვება.
 */
async function prepare(file: File, minSide: number): Promise<Blob> {
  const direct = DIRECT_TYPE.test(file.type) || !file.type;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    const decoded = await image.decode().then(() => image.naturalWidth > 0, () => false);
    if (!decoded) {
      /* მაგალითად HEIC Chrome-ში: ბრაუზერი ვერ კითხულობს, Cloudinary კი კითხულობს */
      if (direct) return file;
      throw new FileProblem(`„${file.name}“ ამ ფორმატში ვერ მივიღეთ. აირჩიეთ JPG ან PNG ფოტო.`);
    }
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (Math.min(width, height) < minSide) {
      throw new FileProblem(
        `„${file.name}“ ძალიან პატარაა (${width}×${height} პიქსელი) და საიტზე ბუნდოვნად გამოჩნდება. ატვირთეთ ფოტო, რომლის მოკლე მხარე მინიმუმ ${minSide} პიქსელია.`
      );
    }
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)));
    if (direct && scale === 1 && file.size <= MAX_BYTES) return file;

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    /* გამჭვირვალე ფონი (ლოგო, PNG) WebP-ში რჩება. ბრაუზერი, რომელიც WebP-ს
       ვერ წერს, სხვა ტიპს აბრუნებს, და მაშინ JPEG-ზე გადავდივართ */
    if (!/jpe?g/.test(file.type)) {
      const webp = await canvasBlob(canvas, "image/webp", 0.9);
      if (webp?.type === "image/webp" && webp.size <= MAX_BYTES) return webp;
    }
    /* JPEG-ს გამჭვირვალობა არ აქვს: ცარიელი ადგილი თეთრდება და არა შავდება.
       ეს სურათის შიგთავსია და არა ინტერფეისის ფერი, ამიტომ ტოკენი არ სჭირდება. */
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    const jpeg = await canvasBlob(canvas, "image/jpeg", 0.88);
    if (!jpeg) return file;
    return jpeg;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function requestTicket(purpose: "general" | "thread", orderLink?: string): Promise<UploadTicket> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/uploads/sign", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ purpose, ...(orderLink ? { code: orderLink } : {}) }),
    signal: AbortSignal.timeout(30_000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ShownError(data.error ?? "ფოტო ვერ აიტვირთა. სცადეთ ხელახლა.");
  }
  return data as UploadTicket;
}

/**
 * ატვირთვა Cloudinary-ზე, ერთი განმეორებით ქსელის ან Cloudinary-ის დროებით
 * შეცდომაზე. იმავე ბილეთით განმეორება უსაფრთხოა: `overwrite: false`
 * ნიშნავს, რომ თუ პირველი ცდა სინამდვილეში გავიდა და მხოლოდ პასუხი დაიკარგა,
 * მეორე იმავე ფაილს დააბრუნებს და ახალს არ დაწერს.
 */
async function deliver(ticket: UploadTicket, photo: Blob, name: string): Promise<UploadedAsset> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const body = new FormData();
      body.append("file", photo, name);
      body.append("api_key", ticket.apiKey);
      body.append("timestamp", String(ticket.timestamp));
      body.append("signature", ticket.signature);
      body.append("public_id", ticket.publicId);
      body.append("upload_preset", ticket.uploadPreset);
      body.append("overwrite", "false");
      const response = await fetch(`https://api.cloudinary.com/v1_1/${ticket.cloudName}/image/upload`, {
        method: "POST", body, signal: AbortSignal.timeout(120_000),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && typeof data.public_id === "string" && typeof data.secure_url === "string") {
        return { publicId: data.public_id, url: data.secure_url };
      }
      /* უარი ფაილზე (მაგალითად ფორმატი) მეორედაც უარი იქნება */
      if (response.status < 500) break;
    } catch {
      /* ქსელი ან ვადა: კიდევ ერთი ცდა */
    }
  }
  throw new ShownError(`„${name}“ ვერ აიტვირთა. შეამოწმეთ ფოტო და კავშირი, შემდეგ სცადეთ ხელახლა.`);
}

/**
 * ქართული ატვირთვა Cloudinary-ზე. ყოველ ფაილს ჯერ სერვერი აწერს ხელს
 * (`/api/uploads/sign`), რადგან ღია პარამეტრით ნებისმიერს შეეძლო ჩვენს
 * ანგარიშზე ატვირთვა.
 *
 * @param purpose `thread` მიმოწერის ფოტოა და `evidence/`-ში ჯდება
 * @param orderLink შეკვეთის ბმულის კოდი: მყიდველი ანგარიშის გარეშე ამით ტვირთავს
 * @param minSide ფოტოს მოკლე მხარის მინიმუმი; ბრაუზერისთვის წაუკითხავი
 *   ფორმატი (HEIC Chrome-ში) ვერ გაიზომება და გადის
 * @param frame ატვირთვამდე კვადრატული ჩარჩო (`PhotoFramer`): იქ, სადაც საიტი
 *   ფოტოს კვადრატად ხატავს. მიმოწერის მტკიცებულებას ჩარჩო არ აქვს, განზრახ:
 *   მოჭრილი ფოტო დავაში სუსტია
 */
export default function UploadWidget({ onUploaded, maxFiles = 1, purpose = "general", orderLink, minSide = 0, frame = false, children }: {
  onUploaded: (asset: UploadedAsset) => void;
  maxFiles?: number;
  purpose?: "general" | "thread";
  orderLink?: string;
  minSide?: number;
  frame?: boolean;
  children: (open: () => void) => ReactNode;
}) {
  const inputId = useId();
  const inFlight = useRef(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  /* ჩარჩოს ფანჯარა ატვირთვის ციკლის შუაშია: ციკლი ელოდება, ფანჯარა კი
     პასუხს `framed`-ით აბრუნებს */
  const [framing, setFraming] = useState<FramerJob | null>(null);
  const framed = useRef<((photo: Blob | null) => void) | null>(null);

  /** ფოტო ჩარჩოში; `null`, თუ მაღაზიამ ის გამოტოვა */
  async function frameOf(photo: Blob, name: string, index: number, total: number): Promise<Blob | null> {
    const url = URL.createObjectURL(photo);
    try {
      const size = await new Promise<{ width: number; height: number } | null>((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image.naturalWidth > 0 ? { width: image.naturalWidth, height: image.naturalHeight } : null);
        image.onerror = () => resolve(null);
        image.src = url;
      });
      /* ბრაუზერი ფოტოს ვერ კითხულობს (HEIC Chrome-ში): ჩარჩო ვერ დაიხატება,
         ფოტო ისე მიდის და საიტზე Cloudinary-ის ავტომატური ჭრით ჩანს */
      if (!size) return photo;
      return await new Promise<Blob | null>((resolve) => {
        framed.current = resolve;
        setFraming({ url, ...size, name, index, total });
      });
    } finally {
      framed.current = null;
      setFraming(null);
      URL.revokeObjectURL(url);
    }
  }

  async function upload(files: File[]) {
    if (inFlight.current || files.length === 0) return;
    setError("");
    if (files.length > maxFiles) {
      setError(`ერთ ჯერზე მაქსიმუმ ${maxFiles} ფოტო აირჩიეთ.`);
      return;
    }
    if (!files.every(isPhoto)) {
      setError("აირჩიეთ მხოლოდ ფოტოები და სცადეთ ხელახლა.");
      return;
    }
    inFlight.current = true;
    /* ერთი ცუდი ფაილი დანარჩენს არ აჩერებს: ხუთიდან ერთი პატარა ფოტო
       ოთხ კარგს არ უნდა დაუკარგავდეს */
    const skipped: string[] = [];
    try {
      for (const [index, file] of files.entries()) {
        setProgress(`იტვირთება ფოტო ${index + 1} / ${files.length}`);
        /* ჯერ მომზადება და მერე ხელმოწერა: მიუღებელმა ფაილმა დღიური ლიმიტი არ უნდა დახარჯოს */
        let photo: Blob;
        try {
          photo = await prepare(file, minSide);
        } catch (caught) {
          if (!(caught instanceof FileProblem)) throw caught;
          skipped.push(caught.message);
          continue;
        }
        if (frame) {
          const chosen = await frameOf(photo, file.name, index + 1, files.length);
          // გამოტოვებული ფოტო შეცდომა არ არის: მაღაზიამ ასე გადაწყვიტა
          if (!chosen) continue;
          photo = chosen;
        }
        const ticket = await requestTicket(purpose, orderLink);
        onUploaded(await deliver(ticket, photo, file.name));
      }
      if (skipped.length) setError(skipped.join(" "));
    } catch (caught) {
      setError(
        [...skipped, caught instanceof ShownError ? caught.message : "ფოტო ვერ აიტვირთა. შეამოწმეთ კავშირი და სცადეთ ხელახლა."].join(" ")
      );
    } finally {
      inFlight.current = false;
      setProgress("");
    }
  }

  return <>
    <input id={inputId} type="file" accept="image/*,.heic,.heif" multiple={maxFiles > 1} hidden aria-label="ფოტოების არჩევა"
      onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ""; void upload(files); }} />
    {children(() => { if (!progress) document.getElementById(inputId)?.click(); })}
    {framing && <PhotoFramer key={framing.url} job={framing} minSide={minSide} onDone={(photo) => framed.current?.(photo)} />}
    {progress && <p role="status" className="tnum text-sm text-gray-600">{progress}</p>}
    {error && <div role="alert"><Notice>{error}</Notice></div>}
  </>;
}
