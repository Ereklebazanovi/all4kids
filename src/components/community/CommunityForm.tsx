"use client";

import { useEffect, useState } from "react";
import { Gift, Repeat2, Search } from "lucide-react";
import CityPicker from "@/components/CityPicker";
import ImageUploader from "@/components/ImageUploader";
import PhoneInput from "@/components/ui/PhoneInput";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Surface";
import { cn } from "@/lib/cn";
import { getAllCategories } from "@/services/categories";
import { AGE_GROUPS } from "@/lib/taxonomy";
import { TBILISI } from "@/lib/regions";
import {
  DESCRIPTION_MAX,
  KINDS,
  MAX_IMAGES,
  TITLE_MAX,
  WANTS_MAX,
  isLooking,
  validateCommunityPost,
  type CommunityPostInput,
} from "@/lib/community-input";
import type { AgeGroup, Category, CommunityKind } from "@/types";

/** ხატულა ტიპზე. წარწერები `community-input.ts`-შია, ეს კი მხოლოდ ფორმისაა */
const KIND_ICON: Record<CommunityKind, typeof Gift> = {
  giveaway: Gift,
  barter: Repeat2,
  looking: Search,
};

/**
 * განცხადების ფორმა, საერთო დადებისა და რედაქტირებისთვის.
 *
 * შემოწმება `validateCommunityPost`-ს გადის, იმავეს, რასაც სერვერი: ორი ასლი
 * ყოველთვის ერთნაირად შორდება, ფორმა ამბობს „გაიგზავნა", სერვერი კი უარს.
 */
export default function CommunityForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Partial<CommunityPostInput>;
  submitLabel: string;
  onSubmit: (input: CommunityPostInput) => Promise<void>;
}) {
  const [kind, setKind] = useState<CommunityKind>(initial?.kind ?? "giveaway");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [wants, setWants] = useState(initial?.wants ?? "");
  const [images, setImages] = useState<string[]>(initial?.images ?? []);
  const [city, setCity] = useState(initial?.city ?? TBILISI);
  const [ageGroups, setAgeGroups] = useState<AgeGroup[]>(
    initial?.ageGroups ?? []
  );
  const [parentCategoryId, setParentCategoryId] = useState(
    initial?.parentCategoryId ?? ""
  );
  const [contactPhone, setContactPhone] = useState(initial?.contactPhone ?? "");

  const [parents, setParents] = useState<Category[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const looking = isLooking(kind);

  useEffect(() => {
    /* მხოლოდ მთავარი კატეგორიები და მხოლოდ პროდუქტების ხიდან: დერეფანში
       მდგარი ნივთისთვის ქვე-კატეგორია ზედმეტად წვრილია, სერვისების ხე კი
       საერთოდ სხვა საქმეა. */
    getAllCategories()
      .then((all) =>
        setParents(
          all.filter((item) => item.parentId === null && item.kind === "product")
        )
      )
      .catch(() => setParents([]));
  }, []);

  function toggleAge(value: AgeGroup) {
    setAgeGroups((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value]
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    const input: CommunityPostInput = {
      kind,
      title,
      description,
      ...(kind === "barter" ? { wants } : {}),
      /* „ვეძებ"-ზე ფოტოები არ იგზავნება: ტიპის შეცვლამდე ატვირთული ფოტო
         ეკრანიდან ქრება და მოთხოვნაშიც არ უნდა წავიდეს. სერვერი მას
         ისედაც აცლის, მაგრამ ორივე მხარეს ერთსა და იმავეს უნდა ხედავდეს. */
      images: looking ? [] : images,
      city,
      ageGroups,
      parentCategoryId: parentCategoryId || null,
      contactPhone,
    };

    const problem = validateCommunityPost(input);
    if (problem) {
      setError(problem);
      return;
    }

    setBusy(true);
    setError("");
    try {
      await onSubmit(input);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "განცხადება ვერ შეინახა"
      );
      setBusy(false);
    }
  }

  const kindButton =
    "flex flex-1 flex-col items-center gap-1.5 rounded-lg border px-3 py-3 text-sm transition-colors";

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      {/* ტიპი პირველია და ღილაკებია და არა ჩამონათვალი: ის მთელ ფორმას
          ცვლის („სანაცვლოდ" ველი ჩნდება), ანუ პასუხი წინასწარ უნდა იყოს
          გაცემული და არა ბოლოს. */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-gray-800">
          რას აკეთებთ?
        </legend>
        <div className="flex gap-3">
          {KINDS.map((item) => {
            const Icon = KIND_ICON[item.value];
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setKind(item.value)}
                className={cn(
                  kindButton,
                  kind === item.value
                    ? "border-primary-500 bg-primary-50 text-primary-800"
                    : "border-gray-200 bg-white text-gray-700 hover:border-gray-300"
                )}
              >
                <Icon size={20} />
                {item.label}
              </button>
            );
          })}
        </div>
        {looking && (
          <p className="text-xs text-gray-500">
            თხოვნა ნივთზეა და არა თანხაზე. ფოტო არ სჭირდება.
          </p>
        )}
      </fieldset>

      <Field
        label={looking ? "რას ეძებთ" : "რა ნივთია"}
        required
        hint={`მაქსიმუმ ${TITLE_MAX} სიმბოლო`}
      >
        <Input
          type="text"
          value={title}
          maxLength={TITLE_MAX}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={
            looking
              ? "მაგალითად: სასეირნო ეტლი 0-1 წლის ბავშვისთვის"
              : "მაგალითად: სასეირნო ეტლი, კარგ მდგომარეობაში"
          }
        />
      </Field>

      {kind === "barter" && (
        <Field
          label="რის სანაცვლოდ"
          required
          hint="რას ეძებთ ამის ნაცვლად. ეს ველი ძებნაშიც მონაწილეობს."
        >
          <Input
            type="text"
            value={wants}
            maxLength={WANTS_MAX}
            onChange={(event) => setWants(event.target.value)}
            placeholder="მაგალითად: 2-3 წლის ველოსიპედი"
          />
        </Field>
      )}

      <Field
        label="აღწერა"
        required
        hint={
          looking
            ? "რა ზომა, რა ასაკი, რამდენად სასწრაფოა. რაც უფრო კონკრეტულია, მით უფრო ადვილია პასუხის გაცემა."
            : "რა მდგომარეობაშია, რამდენი ხანი გამოიყენეთ, აქვს თუ არა დეფექტი."
        }
      >
        <Textarea
          rows={5}
          value={description}
          maxLength={DESCRIPTION_MAX}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>

      {/* ატვირთვის ველი „ვეძებ"-ზე საერთოდ არ იხატება და არა გამორთულია:
          ნივთი ჯერ არ არსებობს, ანუ გადასაღები არაფერია, ხოლო გამორთული
          ველი მომხმარებელს აფიქრებინებს, რომ რაღაც აკლია. */}
      {!looking && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-gray-800">
            ფოტო
            <span className="ml-2 text-xs font-normal text-gray-500">
              მაქსიმუმ {MAX_IMAGES}. პირველი ბარათზე ჩანს.
            </span>
          </span>
          <ImageUploader
            images={images}
            max={MAX_IMAGES}
            onAdd={(id) => setImages((current) => [...current, id])}
            onRemove={(id) =>
              setImages((current) => current.filter((item) => item !== id))
            }
          />
        </div>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-gray-800">
          {looking ? "რა ასაკისთვის" : "რა ასაკს შეეფერება"}{" "}
          <span className="text-primary-500">*</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {AGE_GROUPS.map((group) => (
            <button
              key={group.value}
              type="button"
              onClick={() => toggleAge(group.value)}
              className={cn(
                "tnum rounded-full px-3 py-1.5 text-sm transition-colors",
                ageGroups.includes(group.value)
                  ? "bg-primary-600 text-white"
                  : "bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-primary-50"
              )}
            >
              {group.value}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-500">
          რამდენიმეს არჩევა შეიძლება. ასაკი დაფაზე მთავარი ფილტრია.
        </p>
      </fieldset>

      <Field label="კატეგორია" hint="არჩევითია, ძებნაში ეხმარება.">
        <Select
          value={parentCategoryId}
          onChange={(event) => setParentCategoryId(event.target.value)}
        >
          <option value="">კატეგორიის გარეშე</option>
          {parents.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </Select>
      </Field>

      <CityPicker
        value={city}
        onChange={setCity}
        hint={
          looking
            ? "სად შეგიძლიათ ნივთის წაღება."
            : "ნივთი ხელით გადაეცემა, ამიტომ ქალაქი მთავარი ფილტრია."
        }
      />

      <Field
        label="საკონტაქტო ნომერი"
        required
        hint="ნომერი მხოლოდ ავტორიზებულ მომხმარებელს ჩანს და დაწკაპუნების შემდეგ."
      >
        <PhoneInput value={contactPhone} onChange={setContactPhone} required />
      </Field>

      {error && <Notice>{error}</Notice>}

      <Button type="submit" variant="primary" disabled={busy}>
        {busy ? "იგზავნება..." : submitLabel}
      </Button>
    </form>
  );
}
