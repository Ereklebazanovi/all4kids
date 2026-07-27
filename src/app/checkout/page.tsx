"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { itemsSubtotal, useCart } from "@/lib/cartStore";
import { getDeliveryTotal } from "@/services/delivery";
import { useAuth } from "@/context/AuthContext";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import {
  Card,
  Container,
  EmptyState,
  Notice,
  Skeleton,
} from "@/components/ui/Surface";
import { gel } from "@/lib/format";

export default function CheckoutPage() {
  const router = useRouter();
  const { firebaseUser, profile, loading } = useAuth();
  const { items } = useCart();

  const [mounted, setMounted] = useState(false);
  const [delivery, setDelivery] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  /* მიტანა იმავე წესით ითვლება, რითიც სერვერზე: თითო ვენდორზე მისი
     ინდივიდუალური ტარიფი, ან პლატფორმის ნაგულისხმევი. აქ ეს განსაკუთრებით
     მნიშვნელოვანია, რადგან ეს ის ბოლო ეკრანია, სადაც მყიდველი თანხას ხედავს
     დაჭერამდე. ნაჩვენები ჯამი ჩამოჭრილს უნდა ემთხვეოდეს. */
  useEffect(() => {
    if (!mounted) return;
    getDeliveryTotal(useCart.getState().items)
      .then(setDelivery)
      .catch(() => {});
  }, [mounted]);

  useEffect(() => {
    if (profile?.displayName) setName(profile.displayName);
    if (profile?.phone) setPhone(profile.phone);
  }, [profile]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!firebaseUser) return;
    setError("");
    setSubmitting(true);

    try {
      const token = await firebaseUser.getIdToken();
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          items: items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
          customerName: name.trim(),
          customerPhone: phone.trim(),
          deliveryAddress: address.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "შეკვეთის გაფორმება ვერ მოხერხდა");
        setSubmitting(false);
        return;
      }
      router.push(`/checkout/pay/${data.orderId}`);
    } catch {
      setError("ქსელის შეცდომა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.");
      setSubmitting(false);
    }
  }

  if (!mounted || loading) {
    return (
      <Container size="narrow" className="py-10">
        <Skeleton className="h-64" />
      </Container>
    );
  }

  if (!firebaseUser) {
    return (
      <Container size="narrow" className="py-16">
        <EmptyState
          title="შესვლა საჭიროა"
          description="შეკვეთის დასასრულებლად გაიარეთ ავტორიზაცია. კალათა შენარჩუნდება."
          action={<ButtonLink href="/login">შესვლა</ButtonLink>}
        />
      </Container>
    );
  }

  if (items.length === 0) {
    return (
      <Container size="narrow" className="py-16">
        <EmptyState
          title="კალათა ცარიელია"
          action={<ButtonLink href="/products">პროდუქტების ნახვა</ButtonLink>}
        />
      </Container>
    );
  }

  const subtotal = itemsSubtotal(items);

  return (
    <Container size="narrow" className="py-10">
      <h1 className="font-display text-3xl font-bold text-gray-900">
        შეკვეთის გაფორმება
      </h1>

      <div className="mt-8 grid gap-8 md:grid-cols-[1fr_20rem]">
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <h2 className="font-display text-lg font-semibold text-gray-900">
            მიტანის მონაცემები
          </h2>

          <Field label="სახელი, გვარი" required>
            <Input
              type="text"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>

          <Field label="ტელეფონი" required hint="გამყიდველი ამ ნომერზე დაგიკავშირდებათ">
            <Input
              type="tel"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </Field>

          <Field label="მისამართი" required>
            <Textarea
              required
              rows={3}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="ქალაქი, ქუჩა, კორპუსი, ბინა"
            />
          </Field>

          {error && <Notice>{error}</Notice>}

          <Button type="submit" size="lg" disabled={submitting}>
            {submitting ? "მუშავდება" : "გადახდაზე გადასვლა"}
          </Button>
        </form>

        <Card as="section" className="flex h-fit flex-col gap-3 p-5">
          <h2 className="font-display text-base font-semibold text-gray-900">
            თქვენი შეკვეთა
          </h2>

          <ul className="flex flex-col gap-2 border-b border-gray-200 pb-3">
            {items.map((item) => (
              <li
                key={item.productId}
                className="tnum flex justify-between gap-3 text-sm text-gray-700"
              >
                <span className="truncate">
                  {item.name}
                  <span className="text-gray-400"> × {item.quantity}</span>
                </span>
                <span className="shrink-0">{gel(item.price * item.quantity)}</span>
              </li>
            ))}
          </ul>

          <div className="tnum flex justify-between text-sm text-gray-600">
            <span>მიტანა</span>
            <span>{delivery != null ? gel(delivery) : "..."}</span>
          </div>
          <div className="tnum flex justify-between text-lg font-bold text-gray-900">
            <span>სულ</span>
            <span>{delivery != null ? gel(subtotal + delivery) : "..."}</span>
          </div>
        </Card>
      </div>
    </Container>
  );
}
