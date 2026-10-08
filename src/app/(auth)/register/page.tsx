"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import {
  authErrorMessage,
  loginWithGoogle,
  registerWithEmail,
} from "@/services/auth";
import { safeNext } from "@/lib/next-path";
import GoogleMark from "@/components/GoogleMark";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Card, Container, Notice, Skeleton } from "@/components/ui/Surface";

export default function RegisterPage() {
  return (
    <Suspense fallback={
      <Container size="narrow" className="py-12 sm:py-16">
        <Skeleton className="h-96" />
      </Container>
    }>
      <RegisterForm />
    </Suspense>
  );
}

function RegisterForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams());
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function run(action: () => Promise<void>) {
    setError("");
    setSubmitting(true);
    try {
      await action();
      // იქ ვბრუნდებით, საიდანაც მოვედით, და არა მთავარ გვერდზე
      router.push(next);
    } catch (caught) {
      setError(authErrorMessage(caught));
      setSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    run(() => registerWithEmail(name.trim(), email, password));
  }

  return (
    /* ორი სვეტი: ილუსტრაცია და ფორმა.
       რეგისტრაცია ერთადერთი გვერდია, სადაც ადამიანი „შემოდის" და არა
       „ყიდულობს", ამიტომ ილუსტრაცია სწორედ აქ ჯდება: ბავშვის თავიდან
       ამოსული სამყარო იმას ჰპირდება, რასაც საიტი ჰყიდის.

       ვიწრო ეკრანზე ილუსტრაცია ჩანს, მაგრამ დაბალი: სიმაღლე შემოსაზღვრულია,
       რომ ფორმის სათაური ხედვის ქვემოთ არ ჩავარდეს. */
    <Container size="narrow" className="py-12 sm:py-16">
      <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
        <div className="flex flex-col items-center gap-4 lg:items-start">
          {/* ვიწროზე სიმაღლე 176 პიქსელია და სიგანე მას მიჰყვება, დიდ
              ეკრანზე კი შეზღუდვა ეხსნება და სვეტს ავსებს. */}
          <Image
            src="/illustrations/kids/imagination.jpg"
            alt=""
            aria-hidden
            width={1200}
            height={1382}
            priority
            className="h-44 w-auto select-none lg:h-auto lg:w-full lg:max-w-sm"
          />
          {/* ტექსტი მხოლოდ დიდ ეკრანზე: ვიწროზე ბარათის ქვესათაური იმავეს
              ამბობს და გამეორება ფორმას ქვემოთ ისროდა. */}
          <p className="hidden max-w-sm leading-relaxed text-gray-600 lg:block">
            ერთი ანგარიში, ბევრი ქართული მაღაზია.
          </p>
        </div>

        <Card className="flex flex-col gap-6 p-7">
          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-2xl font-bold text-gray-900">
              რეგისტრაცია
            </h1>
            {/* ადრე ეწერა „ანგარიში საჭიროა მხოლოდ შეკვეთის გასაფორმებლად".
                ეს სიმართლეს არ შეესაბამებოდა: ყიდვა სტუმრადაც შეიძლება
                (ანონიმური სესია), ანუ ტექსტი ბარიერს ჰპირდებოდა იქ, სადაც
                ბარიერი არ დგას. ახლა ის ამბობს, რას იძლევა ანგარიში. */}
            <p className="text-sm text-gray-600">
              ანგარიშით შეკვეთების ისტორია გრჩებათ და შეფასების დატოვებას
              შეძლებთ. ყიდვა მის გარეშეც შეიძლება.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Field label="სახელი" required>
              <Input
                type="text"
                required
                minLength={2}
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>

            <Field label="ელფოსტა" required>
              <Input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>

            <Field label="პაროლი" required hint="მინიმუმ 6 სიმბოლო">
              <PasswordInput
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>

            {error && <Notice>{error}</Notice>}

            <Button type="submit" size="lg" full disabled={submitting}>
              {submitting ? "მუშავდება" : "ანგარიშის შექმნა"}
            </Button>
          </form>

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-gray-200" />
            <span className="text-xs text-gray-400">ან</span>
            <span className="h-px flex-1 bg-gray-200" />
          </div>

          <Button
            variant="outline"
            size="lg"
            full
            disabled={submitting}
            onClick={() => run(loginWithGoogle)}
          >
            <GoogleMark />
            Google-ით რეგისტრაცია
          </Button>

          <p className="text-center text-sm text-gray-600">
            უკვე გაქვთ ანგარიში?{" "}
            <Link
              href={`/login?${new URLSearchParams({ next })}`}
              className="font-medium text-secondary-700 hover:underline"
            >
              შესვლა
            </Link>
          </p>
        </Card>
      </div>
    </Container>
  );
}
