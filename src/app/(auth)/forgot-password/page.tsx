"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { Card, Container, Notice } from "@/components/ui/Surface";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  /* გაგზავნა ჩვენს მარშრუტზე და არა Firebase-ის SDK-ზე: წერილს Resend
     აგზავნის ქართულად და ბმული ჩვენს დომენზე რჩება. იხ.
     `src/lib/server/password-reset.ts`. */
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "წერილის გაგზავნა ვერ მოხერხდა. სცადეთ ცოტა ხანში.");
        return;
      }
      setSent(true);
    } catch {
      setError("ქსელის შეცდომა, შეამოწმეთ ინტერნეტ-კავშირი");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Container size="form" className="py-16">
      <Card className="flex flex-col gap-6 p-7">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-bold text-gray-900">
            პაროლის აღდგენა
          </h1>
          <p className="text-sm text-gray-600">
            მიუთითეთ ელფოსტა, რომლითაც ანგარიში შექმენით. გამოგიგზავნით
            ბმულს, რომლითაც ახალ პაროლს დააყენებთ.
          </p>
        </div>

        {/* გაგზავნის შემდეგ ფორმა ქრება.
            თუ ველი და ღილაკი ადგილზე დარჩებოდა, ადამიანი იმავე წამში
            კიდევ ერთხელ დააჭერდა და მეორე წერილი პირველის ბმულს
            გააუქმებდა: Firebase ბოლო ბმულს ტოვებს ცოცხლად, ანუ ფოსტაში
            პირველად ნანახი ბმული უკვე მკვდარი იქნებოდა. */}
        {sent ? (
          <>
            <Notice tone="success">
              პაროლის აღდგენის ბმული გამოგზავნილია თქვენს ელფოსტაზე.
            </Notice>
            <p className="text-sm leading-relaxed text-gray-600">
              წერილი {email}-ზე უნდა მივიდეს რამდენიმე წუთში. თუ არ ჩანს,
              შეამოწმეთ სპამის საქაღალდე.
            </p>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Field label="ელფოსტა" required>
              <Input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>

            {error && <Notice>{error}</Notice>}

            <Button type="submit" size="lg" full disabled={submitting}>
              {submitting ? "იგზავნება" : "ბმულის გაგზავნა"}
            </Button>
          </form>
        )}

        <p className="text-center text-sm text-gray-600">
          <Link href="/login" className="font-medium text-secondary-700 hover:underline">
            შესვლის გვერდზე დაბრუნება
          </Link>
        </p>
      </Card>
    </Container>
  );
}
