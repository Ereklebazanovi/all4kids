"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Notice } from "@/components/ui/Surface";

export interface UploadedAsset {
  publicId: string;
  url: string;
}

/** ქართული ატვირთვა იმავე unsigned preset-ით, რომელსაც ვიჯეტი იყენებდა. */
export default function UploadWidget({ onUploaded, maxFiles = 1, children }: {
  onUploaded: (asset: UploadedAsset) => void;
  maxFiles?: number;
  children: (open: () => void) => ReactNode;
}) {
  const inputId = useId();
  const inFlight = useRef(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  async function upload(files: File[]) {
    if (inFlight.current || files.length === 0) return;
    setError("");
    if (files.length > maxFiles) {
      setError(`ერთ ჯერზე მაქსიმუმ ${maxFiles} ფოტო აირჩიეთ.`);
      return;
    }
    if (files.some((file) => !file.type.startsWith("image/"))) {
      setError("აირჩიეთ მხოლოდ ფოტოები და სცადეთ ხელახლა.");
      return;
    }
    const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    const preset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
    if (!cloud || !preset) {
      setError("ფოტოების ატვირთვა არ არის გამართული. დაუკავშირდით ადმინისტრაციას.");
      return;
    }
    inFlight.current = true;
    try {
      for (const [index, file] of files.entries()) {
        setProgress(`იტვირთება ფოტო ${index + 1} / ${files.length}`);
        const body = new FormData();
        body.append("file", file);
        body.append("upload_preset", preset);
        const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, {
          method: "POST", body, signal: AbortSignal.timeout(120_000),
        });
        const data = await response.json();
        if (!response.ok || typeof data.public_id !== "string" || typeof data.secure_url !== "string") {
          throw new Error(`„${file.name}" ვერ აიტვირთა. შეამოწმეთ ფოტო და კავშირი, შემდეგ სცადეთ ხელახლა.`);
        }
        onUploaded({ publicId: data.public_id, url: data.secure_url });
      }
    } catch (caught) {
      setError(caught instanceof Error && caught.message.startsWith("„") ? caught.message : "ფოტო ვერ აიტვირთა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.");
    } finally {
      inFlight.current = false;
      setProgress("");
    }
  }

  return <>
    <input id={inputId} type="file" accept="image/*" multiple={maxFiles > 1} hidden aria-label="ფოტოების არჩევა"
      onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ""; void upload(files); }} />
    {children(() => { if (!progress) document.getElementById(inputId)?.click(); })}
    {progress && <p role="status" className="tnum text-sm text-gray-600">{progress}</p>}
    {error && <div role="alert"><Notice>{error}</Notice></div>}
  </>;
}
