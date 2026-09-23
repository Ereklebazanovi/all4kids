"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { applyNewPassword, authErrorMessage, verifyResetCode } from "@/services/auth";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Card, Container, Notice, Skeleton } from "@/components/ui/Surface";

/* ==========================================================================
   ახალი პაროლის დაყენება.

   ეს გვერდი Firebase-ის `__/auth/action`-ს ანაცვლებს. კოდი ბმულიდან მოდის,
   შემოწმებასა და ჩაწერას კი ისევ Firebase აკეთებს: ჩვენ მხოლოდ ქართული
   ეკრანი და ჩვენი დომენი დავამატეთ.
   ========================================================================== */

export default function ResetPasswordPage() {
  /* `useSearchParams` Suspense-ს ითხოვს, თორემ გვერდი სტატიკურად ვერ
     აიგება. `window.location`-ის კითხვა ეფექტში ამას გვერდს აუვლიდა, სამაგიეროდ
     ეფექტში სინქრონულ `setState`-ს ნიშნავდა, ანუ ერთი წესის დარღვევას
     მეორეთი შევცვლიდით. */
  return (
    <Suspense
      fallback={
        <Container size="form" className="py-16">
          <Card className="flex flex-col gap-4 p-7">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-12 w-full" />
          </Card>
        </Container>
      }
    >
      <ResetForm />
    </Suspense>
  );
}

function ResetForm() {
  const router = useRouter();
  const code = useSearchParams().get("code") ?? "";

  /* ვისთვის არის ეს ბმული. `null` სანამ მოწმდება, `""` თუ არ გამოდგა.

     ცარიელი კოდი პირდაპირ საწყის მნიშვნელობაშია და არა ეფექტში: ის უკვე
     ცნობილია პირველივე დახატვისას, ანუ ეფექტში მისი დაყენება ზედმეტ
     გადახატვას ნიშნავდა. ეფექტს მხოლოდ ის რჩება, რაც ნამდვილად ელოდება
     პასუხს. */
  const [owner, setOwner] = useState<string | null>(code ? null : "");
  const [codeError, setCodeError] = useState(
    code ? "" : "ბმული არასრულია. გახსენით ის პირდაპირ წერილიდან."
  );

  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  /* კოდი ფორმის ჩვენებამდე მოწმდება. ვადაგასულ ბმულზე ადამიანმა პაროლი
     ორჯერ რომ აკრიფოს და მხოლოდ მერე გაიგოს, რომ ამაოდ, ეს ზედმეტი ნაბიჯია
     იქ, სადაც ის ისედაც გაღიზიანებულია. */
  useEffect(() => {
    if (!code) return;
    verifyResetCode(code)
      .then((email) => setOwner(email))
      .catch((caught) => {
        setCodeError(authErrorMessage(caught));
        setOwner("");
      });
  }, [code]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (password !== repeat) {
      setError("პაროლები არ ემთხვევა");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      await applyNewPassword(code, password);
      /* `replace` და არა `push`: ბრაუზერის „უკან" ღილაკი გამოყენებულ კოდს
         აღარ უნდა აბრუნებდეს ეკრანზე. */
      router.replace("/");
    } catch (caught) {
      setError(authErrorMessage(caught));
      setSubmitting(false);
    }
  }

  if (owner === null) {
    return (
      <Container size="form" className="py-16">
        <Card className="flex flex-col gap-4 p-7">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-12 w-full" />
        </Card>
      </Container>
    );
  }

  if (!owner) {
    return (
      <Container size="form" className="py-16">
        <Card className="flex flex-col gap-5 p-7">
          <h1 className="font-display text-2xl font-bold text-gray-900">
            ბმული აღარ მოქმედებს
          </h1>
          <Notice>{codeError}</Notice>
          <ButtonLink href="/forgot-password" size="lg" full>
            ახალი ბმულის მოთხოვნა
          </ButtonLink>
        </Card>
      </Container>
    );
  }

  return (
    <Container size="form" className="py-16">
      <Card className="flex flex-col gap-6 p-7">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-bold text-gray-900">
            ახალი პაროლი
          </h1>
          {/* ელფოსტა ეკრანზე იმიტომ, რომ ერთ ოჯახში ერთი ყუთი ხშირად ორ
              ანგარიშს ემსახურება და ადამიანმა უნდა დაინახოს, რომელს ცვლის. */}
          <p className="text-sm text-gray-600">
            ანგარიში: <span className="font-medium text-gray-900">{owner}</span>
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Field label="ახალი პაროლი" required hint="მინიმუმ 6 სიმბოლო">
            <PasswordInput
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>

          <Field label="გაიმეორეთ პაროლი" required>
            <PasswordInput
              required
              minLength={6}
              autoComplete="new-password"
              value={repeat}
              onChange={(event) => setRepeat(event.target.value)}
            />
          </Field>

          {error && <Notice>{error}</Notice>}

          <Button type="submit" size="lg" full disabled={submitting}>
            {submitting ? "ინახება" : "პაროლის შენახვა და შესვლა"}
          </Button>
        </form>

        <p className="text-center text-sm text-gray-600">
          <Link href="/login" className="font-medium text-secondary-700 hover:underline">
            შესვლის გვერდზე დაბრუნება
          </Link>
        </p>
      </Card>
    </Container>
  );
}
