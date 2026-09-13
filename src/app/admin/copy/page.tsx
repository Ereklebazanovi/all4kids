"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { getSiteCopyForAdmin, saveSiteCopy } from "@/services/copy";
import {
  MAX_MARQUEE_BADGE,
  MAX_MARQUEE_HREF,
  MAX_MARQUEE_ITEMS,
  MAX_MARQUEE_TEXT,
} from "@/lib/marquee-input";
import { DEFAULT_SITE_COPY } from "@/lib/site-copy-defaults";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Card, Notice, Skeleton } from "@/components/ui/Surface";
import type { MarqueeItem, SiteCopy } from "@/types";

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

  /* ცარიელი რიგი ემატება და არა მზა ჩანაწერი: ადმინი ჯერ ხედავს, სად წერს,
     და მერე წერს. შენახვისას ცარიელტექსტიანი რიგი ჩუმად ქრება. */
  function addMarqueeItem() {
    if (!values || values.marqueeItems.length >= MAX_MARQUEE_ITEMS) return;
    updateField("marqueeItems", [...values.marqueeItems, { text: "" }]);
  }

  function updateMarqueeItem(index: number, patch: Partial<MarqueeItem>) {
    if (!values) return;
    updateField(
      "marqueeItems",
      values.marqueeItems.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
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
          {/* ბრჭყალიანი ტექსტი JSX-ის გამოსახულებაშია და არა პირდაპირ
              მარკირებაში: `react/no-unescaped-entities` ბრჭყალს ტექსტურ
              კვანძში არ უშვებს, სტრიქონის შიგნით კი ის ჩვეულებრივი სიმბოლოა. */}
          <p className="label-caps text-primary-600">{'„გაჩუქება და ძებნა" დაფის სექცია'}</p>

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
            <ul className="flex flex-col gap-3">
              {values.marqueeItems.map((item, index) => (
                <li
                  key={index}
                  className="flex flex-col gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3"
                >
                  <div className="flex items-start gap-2">
                    {/* ველებს ხილული წარწერა არ აქვთ და `aria-label` აქვთ:
                        სამი წარწერა ხუთჯერ გამეორებული ფორმას წაუკითხავს
                        ხდის, ხოლო ეკრანის წამკითხველს სახელი მაინც სჭირდება. */}
                    <Input
                      aria-label={`ჩანაწერი ${index + 1}, ტექსტი`}
                      maxLength={MAX_MARQUEE_TEXT}
                      placeholder="ტექსტი, მაგ: უფასო მიტანა 100₾-დან"
                      value={item.text}
                      onChange={(event) =>
                        updateMarqueeItem(index, { text: event.target.value })
                      }
                    />
                    <button
                      type="button"
                      onClick={() => removeMarqueeItem(index)}
                      className="mt-2 shrink-0 text-gray-400 transition-colors hover:text-sale-600"
                      aria-label={`ჩანაწერი ${index + 1}, წაშლა`}
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="flex flex-col gap-2 pr-6 sm:flex-row">
                    <Input
                      className="sm:w-44"
                      aria-label={`ჩანაწერი ${index + 1}, ბეიჯი`}
                      maxLength={MAX_MARQUEE_BADGE}
                      placeholder="ბეიჯი: მიტანა"
                      value={item.badge ?? ""}
                      onChange={(event) =>
                        updateMarqueeItem(index, { badge: event.target.value })
                      }
                    />
                    <Input
                      aria-label={`ჩანაწერი ${index + 1}, ბმული`}
                      maxLength={MAX_MARQUEE_HREF}
                      placeholder="ბმული: /products"
                      value={item.href ?? ""}
                      onChange={(event) =>
                        updateMarqueeItem(index, { href: event.target.value })
                      }
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}

          <p className="text-xs text-gray-500">
            ტექსტი სავალდებულოა, ბეიჯი და ბმული არა. ბეიჯი ერთი სიტყვაა
            (მიტანა, აქცია, ახალი) და ჩიპის თავში დგას. ბმული საიტის შიგნით
            უნდა მიდიოდეს და დახრილი ხაზით იწყებოდეს: /products, /community,
            /shops/nanukas-toys. ბმულის გარეშე ჩანაწერი უბრალოდ ტექსტია და
            არა დასაწკაპუნებელი.
          </p>

          {values.marqueeItems.length < MAX_MARQUEE_ITEMS && (
            <div>
              <Button type="button" variant="outline" onClick={addMarqueeItem}>
                <Plus size={16} />
                ჩანაწერის დამატება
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
