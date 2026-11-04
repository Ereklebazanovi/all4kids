"use client";

import { useEffect, useState, type FormEvent } from "react";
import { type ServiceInput } from "@/services/services";
import { getCategories } from "@/services/categories";
import { AGE_GROUPS } from "@/lib/taxonomy";
import { CITIES, OTHER_CITY } from "@/lib/regions";
import { MIN_PHOTO_SIDE } from "@/lib/listing-input";
import ImageUploader from "@/components/ImageUploader";
import CategoryPicker from "@/components/vendor/CategoryPicker";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Card, Notice, Skeleton } from "@/components/ui/Surface";
import { cn } from "@/lib/cn";
import type { AgeGroup, Category } from "@/types";

/* სერვისი კონკრეტულ ადგილას სრულდება, ამიტომ „სხვა დასახლება" აქ არ ჩანს:
   ის მიტანის მისამართისთვის არსებობს, სადაც ტექსტი აზუსტებს სოფელს. სერვისს
   ასეთი დაზუსტება არ აქვს და ფილტრში ეს მნიშვნელობა უბრალოდ ცარიელ სიას
   დააბრუნებდა. */
const SERVICE_CITIES = CITIES.filter((city) => city !== OTHER_CITY);

interface Props {
  initial?: ServiceInput;
  submitLabel: string;
  vendorId: string;
  vendorName: string;
  onSubmit: (input: ServiceInput) => Promise<void>;
}

export default function ServiceForm({
  initial,
  submitLabel,
  vendorId,
  vendorName,
  onSubmit,
}: Props) {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [priceInfo, setPriceInfo] = useState(initial?.priceInfo ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [images, setImages] = useState<string[]>(initial?.images ?? []);
  const [cities, setCities] = useState<string[]>(initial?.cities ?? []);
  const [ageGroups, setAgeGroups] = useState<AgeGroup[]>(initial?.ageGroups ?? []);
  const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(", "));
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    getCategories("service").then(setCategories);
  }, []);

  function toggleAge(value: AgeGroup) {
    setAgeGroups((previous) =>
      previous.includes(value)
        ? previous.filter((item) => item !== value)
        : [...previous, value]
    );
  }

  function toggleCity(value: string) {
    setCities((previous) =>
      previous.includes(value)
        ? previous.filter((item) => item !== value)
        : [...previous, value]
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");

    if (!categoryId) {
      setError("აირჩიეთ კატეგორია.");
      return;
    }
    if (cities.length === 0) {
      setError(
        "მიუთითეთ მინიმუმ ერთი ქალაქი. მშობელი სერვისს თავის ქალაქში ეძებს, ქალაქის გარეშე თქვენი სერვისი ფილტრში არ მოხვდება."
      );
      return;
    }
    if (ageGroups.length === 0) {
      setError(
        "მიუთითეთ მინიმუმ ერთი ასაკობრივი ჯგუფი. მშობლები ასაკით ეძებენ, ამიტომ ეს ველი პირდაპირ მოქმედებს იმაზე, ვინ გნახავთ."
      );
      return;
    }
    if (images.length === 0) {
      setError("დაამატეთ მინიმუმ ერთი ფოტო. ფოტოს გარეშე სერვისს არავინ ჯავშნის.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        priceInfo: priceInfo.trim(),
        categoryId,
        images,
        // ერთიან თანმიმდევრობაში ინახება, არა არჩევის რიგით
        cities: SERVICE_CITIES.filter((city) => cities.includes(city)),
        ageGroups: AGE_GROUPS.filter((item) => ageGroups.includes(item.value)).map(
          (item) => item.value
        ),
        tags: tagsText
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 12),
      });
    } catch (caught) {
      // სერვერის ტექსტი პირდაპირ ჩანს, იმავე მიზეზით რაც პროდუქტის ფორმაში
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : "შენახვა ვერ მოხერხდა. სცადეთ ხელახლა."
      );
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-w-2xl flex-col gap-6">
      <Card className="flex flex-col gap-5 p-5">
        <Field label="დასახელება" required>
          <Input
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>

        {categories === null ? (
          <Skeleton className="h-20" />
        ) : categories.length === 0 ? (
          /* სერვისების ხე ცალკეა და შეიძლება ჯერ ცარიელი იყოს. ვენდორმა
             უნდა იცოდეს, რომ ეს მისი შეცდომა არ არის და ვის დაელოდოს. */
          <Notice tone="pending">
            სერვისების კატეგორიები ჯერ არ არის შექმნილი. მიმართეთ
            ადმინისტრატორს, სერვისის შენახვა კატეგორიის გარეშე შეუძლებელია.
          </Notice>
        ) : (
          <CategoryPicker
            categories={categories}
            value={categoryId}
            onChange={setCategoryId}
            vendorId={vendorId}
            vendorName={vendorName}
            kind="service"
          />
        )}

        <Field
          label="აღწერა"
          required
          hint="რას მოიცავს, რამდენ ხანს გრძელდება, რა სჭირდება მშობელს თან"
        >
          <Textarea
            required
            rows={5}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
      </Card>

      <Card className="flex flex-col gap-5 p-5">
        {/* ქალაქი სერვისის მთავარი ფილტრია: მშობელი ჯერ თავის ქალაქს ირჩევს
            და მხოლოდ მერე უყურებს დანარჩენს. */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-gray-800">
              სად ემსახურებით <span className="text-primary-500">*</span>
            </p>
            {cities.length > 0 && (
              <button
                type="button"
                onClick={() => setCities([])}
                className="text-xs text-secondary-700 transition-colors hover:text-secondary-800"
              >
                მონიშვნის გასუფთავება
              </button>
            )}
          </div>
          <p className="text-xs text-gray-500">
            აირჩიეთ ყველა ქალაქი, სადაც ამ სერვისს ასრულებთ.
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            {SERVICE_CITIES.map((city) => {
              const active = cities.includes(city);
              return (
                <button
                  key={city}
                  type="button"
                  onClick={() => toggleCity(city)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                    active
                      ? "border-secondary-600 bg-secondary-600 font-medium text-white"
                      : "border-gray-300 bg-white text-gray-700 hover:border-gray-500"
                  )}
                >
                  {city}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-gray-800">
            ასაკი <span className="text-primary-500">*</span>
          </p>
          <p className="text-xs text-gray-500">
            აირჩიეთ ყველა ჯგუფი, რომელსაც სერვისი შეესაბამება.
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            {AGE_GROUPS.map((group) => {
              const active = ageGroups.includes(group.value);
              return (
                <button
                  key={group.value}
                  type="button"
                  onClick={() => toggleAge(group.value)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                    active
                      ? "border-primary-600 bg-primary-600 font-medium text-white"
                      : "border-gray-300 bg-white text-gray-700 hover:border-gray-500"
                  )}
                >
                  {group.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ფასი ტექსტია და არა რიცხვი: სერვისზე თანხა ადგილზე იხდება და
            ხშირად დიაპაზონია. რიცხვად ჩაწერა აქ ცრუ სიზუსტეს შექმნიდა. */}
        <Field
          label="ფასი"
          required
          hint="ისე დაწერეთ, როგორც კლიენტს ეუბნებით. თანხას ადგილზე იღებთ, საიტზე გადახდა არ ხდება"
        >
          <Input
            type="text"
            required
            value={priceInfo}
            onChange={(event) => setPriceInfo(event.target.value)}
            placeholder="50₾ საათში"
          />
        </Field>

        <Field
          label="საძიებო სიტყვები"
          hint="მძიმით გამოყოფილი. ეხმარება მშობელს, რომ თქვენი სერვისი იპოვოს"
        >
          <Input
            type="text"
            value={tagsText}
            onChange={(event) => setTagsText(event.target.value)}
            placeholder="ონლაინ, შაბათ-კვირას, ჯგუფური"
          />
        </Field>
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-gray-800">
            ფოტოები <span className="text-primary-500">*</span>
          </p>
          <p className="text-xs text-gray-500">
            მაქსიმუმ 5 ფოტო, თითოეულის მოკლე მხარე მინიმუმ {MIN_PHOTO_SIDE} პიქსელი.
            პირველი გამოჩნდება სიაში.
          </p>
        </div>
        <ImageUploader
          images={images}
          minSide={MIN_PHOTO_SIDE}
          frame
          onAdd={(id) =>
            setImages((previous) =>
              previous.includes(id) ? previous : [...previous, id]
            )
          }
          onRemove={(id) =>
            setImages((previous) => previous.filter((item) => item !== id))
          }
        />
      </Card>

      {error && <Notice>{error}</Notice>}

      <div>
        <Button
          type="submit"
          size="lg"
          disabled={submitting || categories?.length === 0}
        >
          {submitting ? "ინახება" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
