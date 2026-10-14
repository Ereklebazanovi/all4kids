"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "./Button";
import { Field, Textarea } from "./Field";
import { Notice } from "./Surface";

/**
 * დადასტურების ფანჯარა.
 *
 * ჩნდება ბრაუზერის `confirm()`-ისა და `prompt()`-ის ნაცვლად, რომლებიც
 * პროექტში თერთმეტ ადგილას იდგა. სამი მიზეზი, და პირველი ყველაზე მძიმეა.
 *
 * **ისინი სერიოზულობას არ გამოხატავენ.** ვენდორს შეკვეთის გაუქმებას
 * სთხოვდა იგივე ნაცრისფერი ყუთი, რომელსაც ბრაუზერი რეკლამის დასახურად
 * იყენებს. ფაუნდერმა ცოცხალ ტესტზე ზუსტად ეს შენიშნა: გაუქმება ისეთი
 * ამბავია, რომ საიტის ნაწილად უნდა გამოიყურებოდეს და არა შემთხვევით
 * ამომხტარ ფანჯრად.
 *
 * **ისინი ქართულს არ იცავენ.** ღილაკებზე ბრაუზერის ენა წერია, ანუ
 * ქართულ საიტზე „OK" და „Cancel" ჩნდებოდა.
 *
 * **ისინი გვერდს აჩერებენ.** `prompt()` სინქრონულია: მისი გახსნისას
 * ჩანაწერი აღარაფერი იხატება და ვერც შეცდომას აჩვენებ.
 *
 * **`<dialog>` და არა ხელით აწყობილი ფენა.** ბრაუზერი მას ზედა შრეში
 * ხატავს (z-index-ის ბრძოლა არ არის), Escape თავისით ხურავს, ფოკუსს
 * შიგნით აკავებს და ფონს `inert`-ად აქცევს. ხელით ამ ოთხის გაკეთება
 * ასეულ ხაზს და ერთ დავიწყებულ შემთხვევას ნიშნავდა.
 */
export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  /** ახსნა სათაურის ქვეშ. აქ წერია, რა მოხდება დადასტურების შემდეგ. */
  description?: string;
  /** თუ მითითებულია, ფანჯარა ტექსტსაც კითხულობს (ძველი `prompt()`) */
  prompt?: {
    label: string;
    hint?: string;
    placeholder?: string;
    /** ცარიელი ტექსტით დადასტურება აკრძალულია */
    required?: boolean;
  };
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` წითელ ღილაკს აჩენს: წაშლა, გაუქმება, უარყოფა */
  tone?: "primary" | "danger";
  busy?: boolean;
  /**
   * რა ეწეროს ღილაკზე მუშაობისას. ნაგულისხმევია „მუშავდება", მაგრამ ბანკთან
   * საუბარი რამდენიმე წამს გრძელდება, და ზოგადი სიტყვა ადამიანს ტოვებდა
   * კითხვაში, რა ხდება და რატომ ჩაქრა „დახურვა".
   */
  busyLabel?: string;
  /**
   * მოქმედების შეცდომა, ფანჯრის შიგნით.
   *
   * ფანჯარა მოდალურია და ზედა შრეში დგას, ანუ გვერდზე ნაჩვენები შეცდომა
   * მის უკან იმალება. ადრე ჩავარდნილი უარყოფა ან წაშლა ფანჯარას ღიად
   * ტოვებდა და ღილაკს უბრუნებდა, მიზეზს კი არავინ ხედავდა.
   */
  error?: string;
  /**
   * დამატებითი შიგთავსი ახსნის ქვეშ: მაგალითად, ჩექბოქსი, რომლის გარეშეც
   * დადასტურება არ უნდა მოხდეს. მისი მდგომარეობა მშობელს ეკუთვნის.
   */
  children?: ReactNode;
  /** დადასტურების ღილაკი გამორთულია, სანამ მშობლის პირობა არ შესრულდება */
  confirmDisabled?: boolean;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

export default function ConfirmDialog({
  open,
  title,
  description,
  prompt,
  confirmLabel,
  cancelLabel = "გაუქმება",
  tone = "primary",
  busy = false,
  busyLabel = "მუშავდება",
  error,
  children,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pendingCloses = useRef(0);
  const [value, setValue] = useState("");

  /* `showModal()` და არა `open` ატრიბუტი: მხოლოდ პირველი აქცევს მას
     ნამდვილ მოდალად ფოკუსის დაკავებითა და ფონის გათიშვით. */
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) {
      setValue("");
      node.showModal();
    }
    if (!open && node.open) {
      pendingCloses.current++;
      node.close();
    }
  }, [open]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (confirmDisabled) return;
    if (prompt?.required && !value.trim()) return;
    onConfirm(value.trim());
  }

  return (
    <dialog
      ref={ref}
      /* Escape-ს ბრაუზერი თავად ამუშავებს, ჩვენ მხოლოდ მშობელს ვატყობინებთ,
         თორემ მდგომარეობა `open: true`-ზე დარჩებოდა და ფანჯარა აღარ
         გაიხსნებოდა. */
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      onClose={() => {
        /* პროგრამული close-ის მოვლენა გვიან მოდის. მას უკვე გახსნილი
           შემდეგი ფანჯრის გაუქმების უფლება აღარ აქვს. */
        if (pendingCloses.current > 0) {
          pendingCloses.current--;
          return;
        }
        onCancel();
      }}
      /* `m-auto` აუცილებელია: ბრაუზერი მოდალს `margin: auto`-თი აცენტრებს,
         Tailwind-ის reset კი ყველა ელემენტს `margin: 0`-ს უწერს, და ფანჯარა
         ზედა მარცხენა კუთხეში ჯდებოდა. */
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-gray-200 bg-white p-0 text-gray-900 shadow-lg backdrop:bg-gray-900/40"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-6">
        <div className="flex flex-col gap-1.5">
          <h2 className="font-display text-lg font-bold text-gray-900">{title}</h2>
          {description && (
            <p className="text-sm leading-relaxed text-gray-600">{description}</p>
          )}
        </div>

        {prompt && (
          <Field label={prompt.label} hint={prompt.hint} required={prompt.required}>
            <Textarea
              rows={3}
              autoFocus
              placeholder={prompt.placeholder}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </Field>
        )}

        {children}

        {error && <Notice>{error}</Notice>}

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            variant={tone === "danger" ? "danger" : "primary"}
            disabled={busy || confirmDisabled || (prompt?.required && !value.trim())}
          >
            {busy ? busyLabel : confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
