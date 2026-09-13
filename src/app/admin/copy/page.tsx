"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { getSiteCopyForAdmin, saveSiteCopy } from "@/services/copy";
import { DEFAULT_SITE_COPY } from "@/lib/site-copy-defaults";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Card, Notice, Skeleton } from "@/components/ui/Surface";
import type { SiteCopy } from "@/types";

/* ==========================================================================
   დინამიური ქოფირაითინგი (ROADMAP C3).

   სლოტების სია დათვლადია და კოდში ჩაწერილი: ეს ფორმა ახალ ველს ვერ
   „გამოიგონებს", მხოლოდ იმას ცვლის, რაც `SiteCopy`-შია აღწერილი.

   placeholder ყოველთვის ნაგულისხმევი ტექსტია და არა ცარიელი მინიშნება:
   ველი ცარიელი ჩანს, სანამ ადმინი არაფერს დებს, და ეს განზრახაა. ცარიელი
   ველი საიტზე ნაგულისხმევს აჩენს (`getSiteCopy()`), ანუ ცარიელი ფორმა
   ნიშნავს „ჯერ არავის შეხებია" და არა „ეკრანი გატეხილია".
   ========================================================================== */

type FormValues = Omit<SiteCopy, "updatedAt">;

export default function AdminCopyPage() {
  const [values, setValues] = useState<FormValues | null>(null);
  const [newMarqueeItem, setNewMarqueeItem] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getSiteCopyForAdmin()
      .then(setValues)
      .catch(() => setError("ტექსტები ვერ ჩაიტვირთა. სცადეთ გვერდის განახლება."));
  }, []);

  function updateField<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((current) => (current ? { ...current, [key]: value } : current));
  }

  function addMarqueeItem() {
    if (!values) return;
    const text = newMarqueeItem.trim();
    if (!text || values.marqueeItems.length >= 5) return;
    updateField("marqueeItems", [...values.marqueeItems, text]);
    setNewMarqueeItem("");
  }

  function removeMarqueeItem(index: number) {
    if (!values) return;
    updateField(
      "marqueeItems",
      values.marqueeItems.filter((_, i) => i !== index)
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!values) return;
    setError("");
    setSaved(false);
    setSaving(true);
    try {
      await saveSiteCopy(values);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "შენახვა ვერ მოხერხდა. სცადეთ ხელახლა.");
    } finally {
      setSaving(false);
    }
  }

  if (!values) {
    return (
      <>
        <PanelHeading title="ტექსტები" />
        <Skeleton className="h-64" />
      </>
    );
  }

  return (
    <>
      <PanelHeading
        title="ტექსტები"
        description="მთავარი გვერდის სათაურები და აღწერები. ცარიელი ველი საიტზე ნაგულისხმევ ტექსტს აჩენს და არა ცარიელ ეკრანს."
      />

      <form onSubmit={handleSubmit} className="flex max-w-2xl flex-col gap-5">
        <Card className="flex flex-col gap-5 p-5">
          <p className="label-caps text-primary-600">ვიტრინა, მთავარი გვერდი</p>

          <Field label="სათაურის პირველი სტრიქონი">
            <Input
              placeholder={DEFAULT_SITE_COPY.heroTitleLine1}
              value={values.heroTitleLine1}
              onChange={(event) => updateField("heroTitleLine1", event.target.value)}
            />
          </Field>

          <Field
            label="სათაურის მეორე, ფერადი სტრიქონი"
            hint="ეს ხაზი პირველის ქვემოთ ჩაისვამს, გამორჩეული ფერით"
          >
            <Input
              placeholder={DEFAULT_SITE_COPY.heroTitleLine2}
              value={values.heroTitleLine2}
              onChange={(event) => updateField("heroTitleLine2", event.target.value)}
            />
          </Field>

          <Field label="ქვესათაური">
            <Textarea
              rows={2}
              placeholder={DEFAULT_SITE_COPY.heroSubtitle}
              value={values.heroSubtitle}
              onChange={(event) => updateField("heroSubtitle", event.target.value)}
            />
          </Field>
        </Card>

        <Card className="flex flex-col gap-5 p-5">
          <p className="label-caps text-primary-600">„გაჩუქება და ძებნა" დაფის სექცია</p>

          <Field label="სექციის სათაური">
            <Input
              placeholder={DEFAULT_SITE_COPY.communityTitle}
              value={values.communityTitle}
              onChange={(event) => updateField("communityTitle", event.target.value)}
            />
          </Field>

          <Field label="მოკლე აღწერა">
            <Textarea
              rows={2}
              placeholder={DEFAULT_SITE_COPY.communityDescription}
              value={values.communityDescription}
              onChange={(event) => updateField("communityDescription", event.target.value)}
            />
          </Field>
        </Card>

        <Card className="flex flex-col gap-5 p-5">
          <p className="label-caps text-primary-600">სექციებისა და კატალოგის სათაურები</p>

          <Field label={`მთავარი გვერდის „განყოფილებები" სექცია`}>
            <Input
              placeholder={DEFAULT_SITE_COPY.categoriesSectionTitle}
              value={values.categoriesSectionTitle}
              onChange={(event) => updateField("categoriesSectionTitle", event.target.value)}
            />
          </Field>

          <Field label={`მთავარი გვერდის „ბოლოს დამატებული" სექცია`}>
            <Input
              placeholder={DEFAULT_SITE_COPY.latestProductsSectionTitle}
              value={values.latestProductsSectionTitle}
              onChange={(event) =>
                updateField("latestProductsSectionTitle", event.target.value)
              }
            />
          </Field>

          <Field
            label="კატალოგის სათაური კატეგორიის გარეშე"
            hint="/products, კონკრეტული კატეგორიის გარეშე. კატეგორიის სახელს ეს არ ეხება, ის ბაზიდან მოდის"
          >
            <Input
              placeholder={DEFAULT_SITE_COPY.catalogDefaultTitle}
              value={values.catalogDefaultTitle}
              onChange={(event) => updateField("catalogDefaultTitle", event.target.value)}
            />
          </Field>
        </Card>

        <Card className="flex flex-col gap-4 p-5">
          <div>
            <p className="label-caps text-primary-600">მორბენალი სტრიქონი</p>
            <p className="mt-1 text-xs text-gray-500">
              ჩანს მხოლოდ მთავარ გვერდზე, ვიტრინის ქვემოთ. მაქსიმუმ 5 ჩანაწერი,
              ცარიელი სია კი ნიშნავს, რომ სტრიქონი საერთოდ არ გამოჩნდება.
            </p>
            <p className="mt-1 text-xs text-gray-500">
              ეწერება მხოლოდ ის, რასაც ვადა აქვს: უფასო მიტანის ზღვარი, ახალი
              მაღაზია, აქცია. მუდმივი ლოზუნგი ორ კვირაში უხილავი ხდება და მერე
              მხოლოდ ადგილს იკავებს.
            </p>
          </div>

          {values.marqueeItems.length > 0 && (
            <ul className="flex flex-col gap-2">
              {values.marqueeItems.map((item, index) => (
                <li
                  key={`${item}-${index}`}
                  className="flex items-center justify-between gap-3 rounded-md border border-gray-200 bg-gray-50 px-3 py-2"
                >
                  <span className="text-sm text-gray-800">{item}</span>
                  <button
                    type="button"
                    onClick={() => removeMarqueeItem(index)}
                    className="shrink-0 text-gray-400 hover:text-sale-600"
                    aria-label="ჩანაწერის წაშლა"
                  >
                    <X size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {values.marqueeItems.length < 5 && (
            <div className="flex gap-2">
              <Input
                placeholder="მაგ: უფასო მიტანა 100₾-დან"
                value={newMarqueeItem}
                onChange={(event) => setNewMarqueeItem(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addMarqueeItem();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={addMarqueeItem}>
                <Plus size={16} />
                დამატება
              </Button>
            </div>
          )}
        </Card>

        {error && <Notice>{error}</Notice>}
        {saved && <Notice tone="success">ტექსტები შენახულია.</Notice>}

        <div>
          <Button type="submit" size="lg" disabled={saving}>
            {saving ? "ინახება" : "შენახვა"}
          </Button>
        </div>
      </form>
    </>
  );
}
