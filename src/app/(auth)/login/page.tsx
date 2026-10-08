"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authErrorMessage, loginWithEmail, loginWithGoogle, startGuestSession } from "@/services/auth";
import { useAuth } from "@/context/AuthContext";
import { safeNext } from "@/lib/next-path";
import GoogleMark from "@/components/GoogleMark";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Card, Container, Notice, Skeleton } from "@/components/ui/Surface";

export default function LoginPage() {
  return (
    <Suspense fallback={
      <Container size="form" className="py-16">
        <Skeleton className="h-96" />
      </Container>
    }>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const { firebaseUser, loading } = useAuth();
  const params = useSearchParams();
  const next = safeNext(params);
  const nextPath = next.split(/[?#]/)[0];
  const guestTarget = nextPath === "/checkout" || nextPath.startsWith("/services/")
    ? next
    : null;
  const intro = nextPath === "/community/new"
    ? "განცხადების გამოსაქვეყნებლად შედით ანგარიშში."
    : nextPath === "/community/mine"
      ? "თქვენი განცხადებების სანახავად შედით ანგარიშში."
      : nextPath.startsWith("/community/")
        ? "განცხადების ავტორის ნომრის სანახავად შედით ანგარიშში."
        : nextPath === "/become-partner"
          ? "პარტნიორობის განაცხადის გასაგზავნად შედით ანგარიშში."
          : nextPath === "/checkout"
            ? "შედით ანგარიშში ან გააგრძელეთ ყიდვა სტუმრად."
            : nextPath.startsWith("/services/")
              ? "შედით ანგარიშში ან ჯავშნის მოთხოვნა სტუმრად გაგზავნეთ."
              : "შედით თქვენს ანგარიშში. ყიდვა რეგისტრაციის გარეშეც შეგიძლიათ.";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function run(action: () => Promise<void>) {
    setError("");
    setSubmitting(true);
    try {
      await action();
      // შესვლის შემდეგ იქ ვბრუნდებით, საიდანაც მოვედით. ადრე ყველა
      // მთავარ გვერდზე ხვდებოდა და checkout-ის შუაში დაკარგული რჩებოდა.
      router.push(next);
    } catch (caught) {
      setError(authErrorMessage(caught));
      setSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    run(() => loginWithEmail(email, password));
  }

  return (
    <Container size="form" className="py-16">
      <Card className="flex flex-col gap-6 p-7">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl font-bold text-gray-900">შესვლა</h1>
          <p className="text-sm text-gray-600">
            {intro}
          </p>
          {guestTarget && (nextPath.startsWith("/services/") ? (
            <Button
              variant="outline"
              className="w-fit"
              disabled={loading || submitting}
              onClick={() => run(async () => {
                if (!firebaseUser) await startGuestSession();
              })}
            >
              გაგრძელება სტუმრად
            </Button>
          ) : (
            <Link href={guestTarget} className="text-sm font-medium text-secondary-700 hover:underline">
              გაგრძელება სტუმრად
            </Link>
          ))}
        </div>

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

          <Field label="პაროლი" required>
            <PasswordInput
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>

          {/* ბმული ველის ქვეშ და არა ბარათის ბოლოში: ადამიანი მას მაშინ
              ეძებს, როცა პაროლის ველს უყურებს და ვერ ახსენდება. */}
          <Link
            href="/forgot-password"
            className="-mt-2 self-end text-sm text-secondary-700 hover:underline"
          >
            დაგავიწყდათ პაროლი?
          </Link>

          {error && <Notice>{error}</Notice>}

          <Button type="submit" size="lg" full disabled={submitting}>
            {submitting ? "მუშავდება" : "შესვლა"}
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
          Google-ით შესვლა
        </Button>

        <p className="text-center text-sm text-gray-600">
          არ გაქვთ ანგარიში?{" "}
          <Link
            href={`/register?${new URLSearchParams({ next })}`}
            className="font-medium text-secondary-700 hover:underline"
          >
            რეგისტრაცია
          </Link>
        </p>
      </Card>
    </Container>
  );
}
