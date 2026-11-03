"use client";

import { useState } from "react";
import { CldImage, getCldImageUrl } from "next-cloudinary";
import { ImagePlus, MessageSquare, X } from "lucide-react";
import UploadWidget from "@/components/UploadWidget";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import { Notice, Skeleton } from "@/components/ui/Surface";
import { formatDateTime } from "@/lib/format";
import { actionError, withTimeout } from "@/lib/action";
import { cn } from "@/lib/cn";
import type { ThreadState } from "@/services/orders";
import type { ThreadAuthor } from "@/types";

/** ერთი წერილის სიგრძე, იგივე, რაც სერვერზე (`MAX_MESSAGE`) */
const MAX_MESSAGE = 1000;
/** ფოტოები ერთ წერილზე, იგივე, რაც სერვერზე (`MAX_PHOTOS`) */
const MAX_PHOTOS = 3;

/** ვის ეგზავნება წერილი, მკითხველის მიხედვით */
const AUDIENCE: Record<ThreadAuthor, string> = {
  buyer: "წერილს მაღაზია და all4kids ნახავენ.",
  vendor: "წერილს მყიდველი და all4kids ნახავენ.",
  admin: "წერილს მყიდველი და მაღაზია ნახავენ.",
};

const PLACEHOLDER: Record<ThreadAuthor, string> = {
  buyer: "მაგალითად: ნივთს ხვალ ფოსტით გამოვაგზავნი",
  vendor: "მაგალითად: ნივთი მივიღე, ყუთი დაზიანებულია",
  admin: "მაგალითად: კურიერი ნივთს ხვალ წაიღებს",
};

/**
 * გაუქმების ან დაბრუნების მოთხოვნის მიმოწერა.
 *
 * ერთი კომპონენტი სამ ადგილას: მყიდველის პირადი გვერდი, მაღაზიის პანელი და
 * ადმინის რიგი. განსხვავდება მხოლოდ ის, ვინ კითხულობს (`viewer`) და
 * საიდან მოდის მონაცემი: მყიდველს გვერდი სერვერიდან მზად აწვდის
 * (`initial`), პანელები კი გახსნისას კითხულობენ (`load`), რომ სია
 * ყოველ ბარათზე წინასწარ არ წაიკითხოს.
 *
 * წერილის შეცვლა და წაშლა არ არსებობს, განზრახ: დავის დროს მიმოწერა
 * მტკიცებულებაა (დამკვეთის შენიშვნა, 30.10.2026).
 */
export default function RequestThread({
  viewer,
  names,
  initial,
  count = 0,
  load,
  send,
  orderLink,
  defaultExpanded = false,
}: {
  viewer: ThreadAuthor;
  /** როგორ ჩანს მყიდველი და მაღაზია ამ მკითხველისთვის */
  names: { buyer: string; vendor: string };
  initial?: ThreadState;
  /** რამდენი წერილია, დახურულ მდგომარეობაში ღილაკზე საჩვენებლად */
  count?: number;
  load?: () => Promise<ThreadState>;
  send: (text: string, photos: string[]) => Promise<ThreadState>;
  /** შეკვეთის ბმულის კოდი: მყიდველი ანგარიშის გარეშე ფოტოს ამით ტვირთავს */
  orderLink?: string;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [state, setState] = useState<ThreadState | null>(initial ?? null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [text, setText] = useState("");
  /* ატვირთული, მაგრამ ჯერ გაუგზავნელი ფოტოები. გაგზავნამდე მოხსნა შეიძლება,
     გაგზავნის შემდეგ კი ისიც ტექსტივით უცვლელია. */
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function expand() {
    setExpanded(true);
    if (state || !load) return;
    setLoading(true);
    setLoadError("");
    try {
      setState(await withTimeout(load()));
    } catch (caught) {
      setLoadError(actionError(caught));
    } finally {
      setLoading(false);
    }
  }

  async function submit() {
    const value = text.trim();
    if ((!value && photos.length === 0) || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await withTimeout(send(value, photos));
      setState((previous) => ({ ...previous, ...next }));
      setText("");
      setPhotos([]);
    } catch (caught) {
      setError(actionError(caught));
    } finally {
      setBusy(false);
    }
  }

  const label = (from: ThreadAuthor) =>
    from === viewer
      ? viewer === "admin"
        ? "all4kids (თქვენ)"
        : "თქვენ"
      : from === "buyer"
        ? names.buyer
        : from === "vendor"
          ? names.vendor
          : "all4kids";

  const shown = state?.messages.length ?? count;

  if (!expanded) {
    return (
      <Button variant="outline" size="sm" className="w-fit" onClick={expand}>
        <MessageSquare size={16} />
        მიმოწერა{shown > 0 ? ` (${shown})` : ""}
      </Button>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-md border border-gray-200 p-3" aria-label="მიმოწერა">
      <div>
        <p className="text-sm font-semibold text-gray-900">მიმოწერა</p>
        <p className="text-xs leading-relaxed text-gray-500">
          {AUDIENCE[viewer]} წერილი ინახება და აღარ იცვლება, ანუ დავის
          შემთხვევაში ის წერილობითი მტკიცებულებაა.
        </p>
      </div>

      {loading && <Skeleton className="h-16" />}
      {loadError && <Notice tone="danger">{loadError}</Notice>}

      {state && state.messages.length === 0 && (
        <p className="text-sm text-gray-500">
          {state.open ? "წერილი ჯერ არ არის." : "მიმოწერა არ შემდგარა."}
        </p>
      )}

      {state && state.messages.length > 0 && (
        <ol className="flex flex-col gap-2" role="log">
          {state.messages.map((message) => (
            <li
              key={message.id}
              className={cn(
                "flex flex-col gap-0.5 rounded-md px-3 py-2",
                message.from === viewer
                  ? "bg-primary-100"
                  : message.from === "admin"
                    ? "bg-secondary-100"
                    : "bg-gray-100"
              )}
            >
              <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
                <span className="font-semibold text-gray-900">{label(message.from)}</span>
                <span className="tnum text-gray-500">{formatDateTime(message.at)}</span>
              </p>
              {message.text && (
                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-800">
                  {message.text}
                </p>
              )}
              {/* დაჭერით სრული ზომა ახალ ჩანართში: დაზიანების დეტალი
                  პატარა სურათზე არ ჩანს */}
              {message.photos && message.photos.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-2">
                  {message.photos.map((photo, index) => (
                    <a
                      key={photo}
                      href={getCldImageUrl({ src: photo, width: 1600, crop: "limit" })}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`ფოტო ${index + 1}, სრული ზომით`}
                    >
                      <CldImage
                        src={photo}
                        width={160}
                        height={160}
                        crop="fill"
                        alt=""
                        className="h-20 w-20 rounded-md border border-gray-200 object-cover"
                      />
                    </a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {state && !state.open && (
        <p className="text-sm text-gray-500">
          მოთხოვნა დახურულია, ამიტომ ახალი წერილი აღარ იგზავნება. მიმოწერა
          შენახულია.
        </p>
      )}

      {state?.open && (
        <div className="flex flex-col gap-2">
          {viewer !== "buyer" && state.buyerHasEmail === false && (
            <p className="text-xs leading-relaxed text-accent-800">
              მყიდველს ელფოსტა არ მიუთითებია: წერილს მაშინ ნახავს, როცა
              შეკვეთის ბმულს გახსნის. სასწრაფო საქმეზე, დაურეკეთ.
            </p>
          )}

          <Textarea
            aria-label="წერილის ტექსტი"
            rows={3}
            maxLength={MAX_MESSAGE}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={PLACEHOLDER[viewer]}
          />
          {photos.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {photos.map((photo) => (
                <div key={photo} className="relative">
                  <CldImage
                    src={photo}
                    width={160}
                    height={160}
                    crop="fill"
                    alt=""
                    className="h-16 w-16 rounded-md border border-gray-200 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotos((current) => current.filter((item) => item !== photo))}
                    className="absolute -right-2 -top-2 rounded-full bg-gray-900 p-1 text-white transition-colors hover:bg-primary-600"
                    aria-label="ფოტოს მოხსნა"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {/* მისამართი ფოტოზე: ბმული ძნელად მისაგნებია, მაგრამ ტექნიკურად
              საჯარო, ხოლო ამანათის ეტიკეტზე მისამართი და ტელეფონი წერია */}
          <p className="text-xs leading-relaxed text-gray-500">
            ფოტო მტკიცებულებაა, მაგალითად დაზიანებისა. ფოტოზე მისამართი და
            ტელეფონი არ უნდა ჩანდეს.
          </p>
          {error && <Notice tone="danger">{error}</Notice>}
          <div className="flex flex-wrap items-start gap-2">
            <Button
              size="sm"
              className="w-fit"
              disabled={busy || (!text.trim() && photos.length === 0)}
              onClick={submit}
            >
              {busy ? "იგზავნება" : "გაგზავნა"}
            </Button>
            {photos.length < MAX_PHOTOS && (
              <UploadWidget
                purpose="thread"
                orderLink={orderLink}
                maxFiles={MAX_PHOTOS - photos.length}
                onUploaded={(asset) =>
                  setPhotos((current) =>
                    current.length < MAX_PHOTOS && !current.includes(asset.publicId)
                      ? [...current, asset.publicId]
                      : current
                  )
                }
              >
                {(open) => (
                  <Button type="button" variant="outline" size="sm" className="w-fit" disabled={busy} onClick={open}>
                    <ImagePlus size={16} />
                    ფოტოს დართვა
                  </Button>
                )}
              </UploadWidget>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
