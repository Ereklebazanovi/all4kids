"use client";

import { useEffect, useState, type FormEvent } from "react";
import { type ProductInput } from "@/services/products";
import { getCategories } from "@/services/categories";
import { getKnownBrands } from "@/services/catalog-facets";
import { MIN_PHOTO_SIDE, SAFETY_LIMIT, type ProductUpdateResult } from "@/lib/listing-input";
import { safeStock } from "@/lib/stock";
import { AGE_GROUPS, GENDERS } from "@/lib/taxonomy";
import ImageUploader from "@/components/ImageUploader";
import CategoryPicker from "@/components/vendor/CategoryPicker";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Card, Notice, Skeleton } from "@/components/ui/Surface";
import { cn } from "@/lib/cn";
import type { AgeGroup, Category, Gender } from "@/types";

interface Props {
  /** ძველ პროდუქტებს ასაკი და სქესი შეიძლება არ ჰქონდეს, ამიტომ არჩევითია */
  initial?: Omit<ProductInput, "gender"> & { gender?: Gender };
  submitLabel: string;
  vendorId: string;
  vendorName: string;
  onSubmit: (input: ProductInput) => Promise<ProductUpdateResult | void>;
}

export default function ProductForm({
  initial,
  submitLabel,
  vendorId,
  vendorName,
  onSubmit,
}: Props) {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [price, setPrice] = useState(initial ? String(initial.price) : "");
  const [salePrice, setSalePrice] = useState(
    initial?.salePrice != null ? String(initial.salePrice) : ""
  );
  const [stock, setStock] = useState(initial ? String(safeStock(initial.stock)) : "");
  const [stockSeen, setStockSeen] = useState(initial ? safeStock(initial.stock) : undefined);
  const [saved, setSaved] = useState("");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [images, setImages] = useState<string[]>(initial?.images ?? []);
  const [ageGroups, setAgeGroups] = useState<AgeGroup[]>(initial?.ageGroups ?? []);
  const [gender, setGender] = useState<Gender | "">(initial?.gender ?? "");
  const [brand, setBrand] = useState(initial?.brand ?? "");
  const [knownBrands, setKnownBrands] = useState<string[]>([]);
  const [warranty, setWarranty] = useState(
    initial?.warrantyMonths != null ? String(initial.warrantyMonths) : ""
  );
  const [safety, setSafety] = useState(initial?.safetyWarning ?? "");
  const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(", "));
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    getCategories("product").then(setCategories);
    /* ბრენდები ცალკე დოკუმენტიდან, ერთი წაკითხვით. ჩავარდნა ფორმას არ
       აჩერებს: შემოთავაზებების გარეშე ველი ჩვეულებრივ ტექსტად რჩება. */
    getKnownBrands().then(setKnownBrands).catch(() => setKnownBrands([]));
  }, []);

  function toggleAge(value: AgeGroup) {
    setAgeGroups((previous) =>
      previous.includes(value)
        ? previous.filter((item) => item !== value)
        : [...previous, value]
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSaved("");

    if (!categoryId) {
      setError("აირჩიეთ კატეგორია.");
      return;
    }
    if (ageGroups.length === 0) {
      setError(
        "მიუთითეთ მინიმუმ ერთი ასაკობრივი ჯგუფი. მშობლები ასაკით ეძებენ, ამიტომ ეს ველი გაყიდვებზე პირდაპირ მოქმედებს."
      );
      return;
    }
    if (!gender) {
      setError("აირჩიეთ ვისთვისაა პროდუქტი.");
      return;
    }
    if (images.length === 0) {
      setError("დაამატეთ მინიმუმ ერთი ფოტო. ფოტოს გარეშე პროდუქტი არ იყიდება.");
      return;
    }

    const priceNumber = Number(price);
    const stockNumber = Number(stock);
    const saleNumber = salePrice.trim() === "" ? null : Number(salePrice);
    const warrantyNumber = warranty.trim() === "" ? null : Number(warranty);

    if (!Number.isFinite(priceNumber) || priceNumber <= 0) {
      setError("მიუთითეთ ფასი ნულზე მეტი.");
      return;
    }
    if (!Number.isInteger(stockNumber) || stockNumber < 0) {
      setError("მარაგი მთელი რიცხვი უნდა იყოს.");
      return;
    }
    if (
      saleNumber !== null &&
      (!Number.isFinite(saleNumber) || saleNumber <= 0 || saleNumber >= priceNumber)
    ) {
      setError("ფასდაკლებული ფასი ძირითად ფასზე ნაკლები უნდა იყოს.");
      return;
    }
    /* გარანტიის ვადა პროდუქტის გვერდზე დაპირებად იქცევა, ამიტომ ის ან
       სუფთა მთელი რიცხვია, ან საერთოდ არ არსებობს. */
    if (
      warrantyNumber !== null &&
      (!Number.isInteger(warrantyNumber) ||
        warrantyNumber < 1 ||
        warrantyNumber > 120)
    ) {
      setError("გარანტია მთელი რიცხვი უნდა იყოს, 1-დან 120 თვემდე.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await onSubmit({
        name: name.trim(),
        description: description.trim(),
        price: priceNumber,
        salePrice: saleNumber,
        stock: stockNumber,
        ...(stockSeen !== undefined ? { stockSeen } : {}),
        categoryId,
        images,
        // ასაკები ერთიან თანმიმდევრობაში ინახება, არა არჩევის რიგით
        ageGroups: AGE_GROUPS.filter((item) => ageGroups.includes(item.value)).map(
          (item) => item.value
        ),
        gender,
        warrantyMonths: warrantyNumber,
        safetyWarning: safety.trim(),
        brand: brand.trim() || undefined,
        tags: tagsText
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 12),
      });
      if (result) {
        setStock(String(result.stock));
        setStockSeen(result.stock);
        setSaved([
          result.backToModeration
            ? "ცვლილებები შენახულია და პროდუქტი მოდერაციაზეა."
            : result.changesPending
              ? "ცვლილებები შენახულია. ახალი სახელი, აღწერა და ფოტოები შემოწმების შემდეგ გამოჩნდება, მანამდე საიტზე წინა ვერსია ჩანს."
              : "ცვლილებები შენახულია.",
          ...(result.stock !== stockNumber
            ? [`ფორმის გახსნის შემდეგ მარაგი შეიცვალა და ახლა ${result.stock} ცალია.`]
            : []),
        ].join(" "));
        if (result.stock !== stockNumber) setSubmitting(false);
      }
    } catch (caught) {
      /* სერვერის ტექსტი პირდაპირ ჩანს: შენახვა ახლა მოთხოვნაა და უარის
         მიზეზი კონკრეტულია („ჯერ შეავსეთ პროფილში: საბანკო ანგარიში"),
         ხოლო ერთი საერთო „სცადეთ ხელახლა" ვენდორს იმის გასწორებას ვერ
         ათქმევინებს, რაც მართლა აკლია. */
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
        ) : (
          <CategoryPicker
            categories={categories}
            value={categoryId}
            onChange={setCategoryId}
            vendorId={vendorId}
            vendorName={vendorName}
          />
        )}

        <Field label="აღწერა" required hint="რაც უფრო დეტალურია, მით მეტი ნდობა">
          <Textarea
            required
            rows={5}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
      </Card>

      {/* ატრიბუტები: კატეგორიებს გადაკვეთენ და ფილტრაციის ძირითად ძალას იძლევიან */}
      <Card className="flex flex-col gap-5 p-5">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-gray-800">
            ასაკი <span className="text-primary-500">*</span>
          </p>
          <p className="text-xs text-gray-500">
            აირჩიეთ ყველა ჯგუფი, რომელსაც პროდუქტი შეესაბამება. მშობლების
            უმეტესობა ასაკით ეძებს.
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

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-gray-800">
            ვისთვისაა <span className="text-primary-500">*</span>
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            {GENDERS.map((option) => {
              const active = gender === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setGender(option.value)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                    active
                      ? "border-secondary-600 bg-secondary-600 font-medium text-white"
                      : "border-gray-300 bg-white text-gray-700 hover:border-gray-500"
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* უსაფრთხოების გაფრთხილება ასაკისა და „ვისთვისაას" შემდეგ დგას და
            არა ბრენდის გვერდით: ის იმავე კითხვის ნაწილია, რომელსაც ვენდორი
            ახლა პასუხობს, ანუ ვისთვის ვარგა ეს ნივთი.

            ველი არჩევითია და `hint` სწორედ ამას ამბობს მაგალითით. მაგალითი
            კონკრეტულია და არა „დაწერეთ უსაფრთხოების შესახებ": ვენდორმა
            ზუსტად უნდა ნახოს, რა სიგრძის და რა ტონის წინადადება ელოდება,
            თორემ ველი ან ცარიელი რჩება, ან რეკლამით ივსება.

            `maxLength` ველს ღრმულში არ ტოვებს, მთვლელი კი აჩვენებს, სად
            მთავრდება ადგილი. იგივე ზღვარს სერვერიც იცავს
            (`listingSafetyWarning`), რადგან ფორმის ატრიბუტი მხოლოდ
            ბრაუზერში არსებობს. */}
        <Field
          label="უსაფრთხოების გაფრთხილება (არასავალდებულო)"
          hint="მაგ: შეიცავს წვრილ დეტალებს, არ არის რეკომენდებული 3 წლამდე ბავშვებისთვის."
        >
          <Input
            type="text"
            maxLength={SAFETY_LIMIT}
            value={safety}
            onChange={(event) => setSafety(event.target.value)}
          />
          {safety.length > 0 && (
            <p className="tnum mt-1 text-xs text-gray-500">
              {safety.length} / {SAFETY_LIMIT}
            </p>
          )}
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          {/* შემოთავაზებები უკვე არსებული ბრენდებიდან.
              ბრენდი თავისუფალი ტექსტია და სწორედ ეს არღვევს ფილტრს: ერთი
              და იგივე Nike სამი დაწერილობით სამი ცალკე ვარიანტია, თითოეული
              პროდუქტების ნაწილით, ანუ მშობელი, რომელიც ერთს აირჩევს,
              დანარჩენებს ვეღარ ხედავს.

              `datalist` მშობლიური საშუალებაა: მობილურზეც მუშაობს,
              ბიბლიოთეკას არ ითხოვს და ვენდორს არ აჩერებს. ახალი ბრენდის
              აკრეფა ისევე თავისუფალია, უბრალოდ არსებული ერთი შეხებით
              ირჩევა. თუ ვენდორმა მაინც სხვანაირად აკრიფა, სერვერი
              შენახვისას ცნობილ დაწერილობას დააბრუნებს. */}
          <Field
            label="ბრენდი"
            hint={
              knownBrands.length > 0
                ? "არჩევითი."
                : "არჩევითი"
            }
          >
            <Input
              type="text"
              list="known-brands"
              value={brand}
              onChange={(event) => setBrand(event.target.value)}
            />
            <datalist id="known-brands">
              {knownBrands.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </Field>
          {/* გარანტია აქ დგას და არა ფასის ბარათში: ის ნივთის თვისებაა და
              არა ფული. ველი მხოლოდ იმ ნივთებს ეხება, სადაც მართლა არსებობს
              (ეტლი, ავტოსავარძელი, ტექნიკა), ამიტომ ცარიელი ნორმაა. */}
          <Field
            label="გარანტია (თვე)"
            hint="არჩევითი. შეავსეთ მხოლოდ მაშინ, თუ გარანტიას მართლა იძლევით"
          >
            <Input
              type="number"
              min="1"
              max="120"
              step="1"
              value={warranty}
              onChange={(event) => setWarranty(event.target.value)}
              placeholder="12"
            />
          </Field>
        </div>

        {/* „თეგები" ჩვენი სიტყვაა და არა მაღაზიის: ველი ვენდორს ეკრანზე
            ხვდება და ის ვერ ხვდება, რას სთხოვენ. საქმე კი მარტივია, ესენი
            საძიებო სიტყვებია. */}
        <Field
          label="საძიებო სიტყვები"
          hint="მძიმით გამოყოფილი. ეხმარება მშობელს, რომ თქვენი ნივთი იპოვოს"
        >
          <Input
            type="text"
            value={tagsText}
            onChange={(event) => setTagsText(event.target.value)}
            placeholder="ხის, მონტესორი, ეკო"
          />
        </Field>
      </Card>

      <Card className="grid gap-5 p-5 sm:grid-cols-3">
        <Field label="ფასი (₾)" required>
          <Input
            type="number"
            required
            min="0.01"
            step="0.01"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
        </Field>
        <Field label="ფასდაკლებით (₾)">
          <Input
            type="number"
            min="0.01"
            step="0.01"
            value={salePrice}
            onChange={(event) => setSalePrice(event.target.value)}
          />
        </Field>
        <Field label="მარაგი (ცალი)" required>
          <Input
            type="number"
            required
            min="0"
            step="1"
            value={stock}
            onChange={(event) => setStock(event.target.value)}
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
            პირველი გამოჩნდება კატალოგში.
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
      {saved && <Notice tone="info">{saved}</Notice>}

      <div>
        <Button type="submit" size="lg" disabled={submitting}>
          {submitting ? "ინახება" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
