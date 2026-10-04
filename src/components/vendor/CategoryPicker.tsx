"use client";

import { useMemo, useState, type FormEvent } from "react";
import { MessageSquarePlus } from "lucide-react";
import { requestCategory } from "@/services/categories";
import { buildCategoryTree } from "@/lib/taxonomy";
import { actionError, withTimeout } from "@/lib/action";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Surface";
import type { Category } from "@/types";

/**
 * ორსაფეხურიანი არჩევანი: მთავარი კატეგორია, შემდეგ ქვე-კატეგორია.
 * ვენდორი კატეგორიას ვერ ქმნის, მაგრამ შეუძლია ახლის მოთხოვნა გაგზავნოს.
 */
export default function CategoryPicker({
  categories,
  value,
  onChange,
  vendorId,
  vendorName,
  kind = "product",
}: {
  categories: Category[];
  value: string;
  onChange: (categoryId: string) => void;
  vendorId: string;
  vendorName: string;
  /** მხოლოდ ტექსტს ცვლის: ვენდორი „პროდუქტს" დებს თუ „სერვისს" */
  kind?: "product" | "service";
}) {
  const noun = kind === "service" ? "სერვისს" : "პროდუქტს";
  const tree = useMemo(() => buildCategoryTree(categories), [categories]);

  // არსებული მნიშვნელობიდან მშობელს ვიანგარიშებთ, რომ რედაქტირებისას სწორად აღდგეს
  const selected = categories.find((item) => item.id === value);
  const initialParent = selected
    ? (selected.parentId ?? selected.id)
    : "";
  const [parentId, setParentId] = useState(initialParent);

  const [requestOpen, setRequestOpen] = useState(false);
  const [requestName, setRequestName] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const [requestSent, setRequestSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [requestError, setRequestError] = useState("");

  const children = tree.find((node) => node.category.id === parentId)?.children ?? [];

  function handleParentChange(nextParentId: string) {
    setParentId(nextParentId);
    // მშობლის შეცვლისას ძველი ქვე-კატეგორია აღარ ჯდება
    onChange("");
  }

  async function handleRequest(event: FormEvent) {
    event.preventDefault();
    const name = requestName.trim();
    if (name.length < 2) return;

    setSending(true);
    setRequestError("");
    try {
      await withTimeout(
        requestCategory({
          vendorId,
          vendorName,
          kind,
          suggestedName: name,
          parentCategoryId: parentId || null,
          note: requestNote.trim() || undefined,
        })
      );
      setRequestSent(true);
      setRequestOpen(false);
      setRequestName("");
      setRequestNote("");
    } catch (caught) {
      setRequestError(actionError(caught));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="განყოფილება" required>
          <Select
            required
            value={parentId}
            onChange={(event) => handleParentChange(event.target.value)}
          >
            <option value="" disabled>
              აირჩიეთ
            </option>
            {tree.map((node) => (
              <option key={node.category.id} value={node.category.id}>
                {node.category.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="კატეგორია" required>
          <Select
            required
            value={value}
            disabled={!parentId}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="" disabled>
              {parentId ? "აირჩიეთ" : "ჯერ განყოფილება აირჩიეთ"}
            </option>
            {children.map((child) => (
              <option key={child.id} value={child.id}>
                {child.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {requestSent && (
        <Notice tone="success">
          მოთხოვნა გაიგზავნა. ადმინისტრატორი განიხილავს და კატეგორია მალე
          გამოჩნდება სიაში.
        </Notice>
      )}

      {!requestOpen ? (
        <button
          type="button"
          onClick={() => setRequestOpen(true)}
          className="flex w-fit items-center gap-1.5 text-sm text-secondary-700 transition-colors hover:text-secondary-800"
        >
          <MessageSquarePlus size={15} />
          ვერ იპოვეთ შესაბამისი კატეგორია? მოითხოვეთ ახალი
        </button>
      ) : (
        <div className="flex flex-col gap-3 rounded-lg border border-secondary-200 bg-secondary-50 p-4">
          <p className="text-sm font-medium text-gray-800">
            ახალი კატეგორიის მოთხოვნა
          </p>
          <Field label="სასურველი სახელი" required>
            <Input
              type="text"
              value={requestName}
              onChange={(event) => setRequestName(event.target.value)}
              placeholder={
                kind === "service"
                  ? "როგორ დაარქმევდით ამ მიმართულებას"
                  : "მაგალითად, ხის განმავითარებელი სათამაშოები"
              }
            />
          </Field>
          <Field label="კომენტარი" hint={`რა ტიპის ${noun} განათავსებთ აქ`}>
            <Textarea
              rows={2}
              value={requestNote}
              onChange={(event) => setRequestNote(event.target.value)}
            />
          </Field>
          {requestError && <Notice>{requestError}</Notice>}
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={sending}
              onClick={handleRequest}
            >
              {sending ? "იგზავნება" : "გაგზავნა"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setRequestOpen(false)}
            >
              გაუქმება
            </Button>
          </div>
          <p className="text-xs text-gray-600">
            {kind === "service" ? "სერვისის" : "პროდუქტის"} შენახვა ახლაც
            შეგიძლიათ ყველაზე ახლო კატეგორიაში. ახლის დამტკიცების შემდეგ
            გადაიტანთ.
          </p>
        </div>
      )}
    </div>
  );
}
