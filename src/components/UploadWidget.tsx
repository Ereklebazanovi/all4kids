"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Notice } from "@/components/ui/Surface";
import { auth } from "@/lib/firebase/clientApp";

export interface UploadedAsset {
  publicId: string;
  url: string;
}

/** შეცდომა, რომლის ტექსტი მომხმარებელს პირდაპირ ეჩვენება */
class ShownError extends Error {}

/** სერვერის ხელმოწერა ერთ ფაილზე, იხ. `signUpload` */
interface UploadTicket {
  cloudName: string;
  apiKey: string;
  uploadPreset: string;
  publicId: string;
  timestamp: number;
  signature: string;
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
 * ქართული ატვირთვა Cloudinary-ზე. ყოველ ფაილს ჯერ სერვერი აწერს ხელს
 * (`/api/uploads/sign`), რადგან ღია პარამეტრით ნებისმიერს შეეძლო ჩვენს
 * ანგარიშზე ატვირთვა.
 *
 * @param purpose `thread` მიმოწერის ფოტოა და `evidence/`-ში ჯდება
 * @param orderLink შეკვეთის ბმულის კოდი: მყიდველი ანგარიშის გარეშე ამით ტვირთავს
 */
export default function UploadWidget({ onUploaded, maxFiles = 1, purpose = "general", orderLink, children }: {
  onUploaded: (asset: UploadedAsset) => void;
  maxFiles?: number;
  purpose?: "general" | "thread";
  orderLink?: string;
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
    inFlight.current = true;
    try {
      for (const [index, file] of files.entries()) {
        setProgress(`იტვირთება ფოტო ${index + 1} / ${files.length}`);
        const ticket = await requestTicket(purpose, orderLink);
        const body = new FormData();
        body.append("file", file);
        body.append("api_key", ticket.apiKey);
        body.append("timestamp", String(ticket.timestamp));
        body.append("signature", ticket.signature);
        body.append("public_id", ticket.publicId);
        body.append("upload_preset", ticket.uploadPreset);
        body.append("overwrite", "false");
        const response = await fetch(`https://api.cloudinary.com/v1_1/${ticket.cloudName}/image/upload`, {
          method: "POST", body, signal: AbortSignal.timeout(120_000),
        });
        const data = await response.json();
        if (!response.ok || typeof data.public_id !== "string" || typeof data.secure_url !== "string") {
          throw new ShownError(`„${file.name}" ვერ აიტვირთა. შეამოწმეთ ფოტო და კავშირი, შემდეგ სცადეთ ხელახლა.`);
        }
        onUploaded({ publicId: data.public_id, url: data.secure_url });
      }
    } catch (caught) {
      setError(caught instanceof ShownError ? caught.message : "ფოტო ვერ აიტვირთა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.");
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
