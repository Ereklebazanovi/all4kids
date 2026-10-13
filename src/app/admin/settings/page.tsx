"use client";

import { useEffect, useState, type FormEvent } from "react";
import { getSettings, saveSettings } from "@/services/settings";
import { PanelHeading } from "@/components/panel/PanelShell";
import LoadError from "@/components/ui/LoadError";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Card, Notice, Skeleton } from "@/components/ui/Surface";

export default function AdminSettingsPage() {
  const [commission, setCommission] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("");
  const [maxDelivery, setMaxDelivery] = useState("");
  const [subscription, setSubscription] = useState("");
  const [checkoutEnabled, setCheckoutEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    getSettings()
      .then((settings) => {
        setCommission(String(settings.defaultCommissionPercent));
        setDeliveryFee(String(settings.defaultDeliveryFee));
        setMaxDelivery(String(settings.maxDeliveryFee));
        setSubscription(String(settings.serviceSubscriptionPrice));
        setCheckoutEnabled(settings.checkoutEnabled);
        setReady(true);
        setError("");
      })
      .catch(() => setError("პარამეტრები ვერ ჩაიტვირთა. შეამოწმეთ კავშირი და სცადეთ ხელახლა."))
      .finally(() => setLoading(false));
  }, [attempt]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setError("");
    setSaved(false);

    const commissionValue = Number(commission);
    const deliveryValue = Number(deliveryFee);
    const maxDeliveryValue = Number(maxDelivery);
    const subscriptionValue = Number(subscription);

    if (
      !Number.isFinite(commissionValue) ||
      commissionValue < 0 ||
      commissionValue > 100
    ) {
      setError("საკომისიო 0-დან 100-მდე უნდა იყოს.");
      return;
    }
    if (
      !Number.isFinite(deliveryValue) ||
      deliveryValue < 0 ||
      !Number.isFinite(subscriptionValue) ||
      subscriptionValue < 0
    ) {
      setError("ტარიფები უარყოფითი ვერ იქნება.");
      return;
    }
    if (!Number.isFinite(maxDeliveryValue) || maxDeliveryValue < deliveryValue) {
      setError("მიტანის ჭერი ნაგულისხმევ ტარიფზე ნაკლები ვერ იქნება.");
      return;
    }

    setSaving(true);
    try {
      await saveSettings({
        defaultCommissionPercent: commissionValue,
        defaultDeliveryFee: deliveryValue,
        maxDeliveryFee: maxDeliveryValue,
        serviceSubscriptionPrice: subscriptionValue,
        checkoutEnabled,
      });
      setSaved(true);
    } catch {
      setError("შენახვა ვერ მოხერხდა. სცადეთ ხელახლა.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <>
        <PanelHeading title="პარამეტრები" />
        <Skeleton className="h-64" />
      </>
    );
  }

  if (!ready) return <><PanelHeading title="პარამეტრები" /><LoadError message={error} onRetry={() => { setLoading(true); setAttempt((value) => value + 1); }} /></>;

  return (
    <>
      <PanelHeading
        title="პარამეტრები"
        description="ეს მნიშვნელობები ახალი შეკვეთების გაანგარიშებაში გამოიყენება. უკვე გაფორმებულ შეკვეთებს არ შეეხება: თითოეულს საკომისიო შეკვეთის მომენტისთვის აქვს შენახული."
      />

      <form onSubmit={handleSubmit} className="flex max-w-lg flex-col gap-5">
        <Card className="flex flex-col gap-5 p-5">
          <Field
            label="პლატფორმის საკომისიო (%)"
            hint="ვენდორზე ინდივიდუალური საკომისიოს დაყენება ცალკე შეიძლება"
          >
            <Input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={commission}
              onChange={(event) => setCommission(event.target.value)}
            />
          </Field>

          <Field
            label="მიტანის ფიქსირებული ტარიფი (₾)"
            hint="ემატება თითოეული ვენდორის შეკვეთას ცალ-ცალკე"
          >
            <Input
              type="number"
              min="0"
              step="0.5"
              value={deliveryFee}
              onChange={(event) => setDeliveryFee(event.target.value)}
            />
          </Field>

          {/* ჭერი საკომისიოს იცავს: მიტანა საკომისიოთი არ იბეგრება, ანუ
              ფასის მიტანაში გადატანა მისი გვერდის ავლის მარტივი გზაა. */}
          <Field
            label="მიტანის მაქსიმალური ტარიფი (₾)"
            hint="ვენდორი ამაზე მეტს ვერ მიუთითებს"
          >
            <Input
              type="number"
              min="0"
              step="1"
              value={maxDelivery}
              onChange={(event) => setMaxDelivery(event.target.value)}
            />
          </Field>

          <Field
            label="სერვისების თვიური სააბონენტო (₾)"
            hint="სერვისების მოდულის გაშვების შემდეგ ამოქმედდება"
          >
            <Input
              type="number"
              min="0"
              step="1"
              value={subscription}
              onChange={(event) => setSubscription(event.target.value)}
            />
          </Field>
        </Card>

        <Card className="p-5">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={checkoutEnabled}
              onChange={(event) => setCheckoutEnabled(event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-primary-500"
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-gray-800">
                გადახდები ჩართულია
              </span>
              <span className="text-xs text-gray-500">
                გამორთვისას მომხმარებელი ვერ გააფორმებს ახალ შეკვეთას. კატალოგი
                ხელმისაწვდომი რჩება.
              </span>
            </span>
          </label>
        </Card>

        {error && <Notice>{error}</Notice>}
        {saved && <Notice tone="success">პარამეტრები შენახულია.</Notice>}

        <div>
          <Button type="submit" size="lg" disabled={saving}>
            {saving ? "ინახება" : "შენახვა"}
          </Button>
        </div>
      </form>
    </>
  );
}
