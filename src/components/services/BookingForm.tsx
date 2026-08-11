"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarCheck, Check } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { requestBooking } from "@/services/bookings";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Surface";

/**
 * ჯავშნის მოთხოვნა.
 *
 * გადახდა არ არის და ეს ტექსტში ღიად წერია: მშობელმა ღილაკზე დაჭერამდე უნდა
 * იცოდეს, რომ ფულს ახლა არავინ ართმევს. თანხის მოლოდინი იქ, სადაც ის არ
 * ხდება, ყველაზე სწრაფი გზაა ნდობის დასაკარგად.
 */
export default function BookingForm({
  serviceId,
  serviceName,
}: {
  serviceId: string;
  serviceName: string;
}) {
  const { firebaseUser, profile, loading } = useAuth();
  const pathname = usePathname();
  /* `null` ნიშნავს „მშობელს ეს ველი ჯერ არ შეუხია", ცარიელი სტრიქონი კი
     „განზრახ გაასუფთავა". სწორედ ეს განსხვავება იძლევა საშუალებას, რომ
     პროფილის მნიშვნელობა რენდერზე გამოვითვალოთ და ეფექტით სინქრონიზაცია
     საერთოდ არ დაგვჭირდეს: ეფექტი აქ კასკადურ რენდერს ნიშნავდა, თანაც
     პროფილი `onSnapshot`-ით მოდის, ანუ დაგვიანებით. */
  const [nameInput, setNameInput] = useState<string | null>(null);
  const [phoneInput, setPhoneInput] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);

  // პროფილის მონაცემები ნაგულისხმევია: მშობელს ორივე უკვე შეყვანილი აქვს
  const name = nameInput ?? profile?.displayName ?? "";
  const phone = phoneInput ?? profile?.phone ?? "";

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");

    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    if (cleanName.length < 2) {
      setError("მიუთითეთ სახელი, რომ ვენდორმა იცოდეს, ვის დაუკავშირდეს.");
      return;
    }
    if (cleanPhone.length < 9) {
      setError("მიუთითეთ ტელეფონის ნომერი. ვენდორი სწორედ მასზე დაგირეკავთ.");
      return;
    }

    setSending(true);
    try {
      await requestBooking({
        serviceId,
        customerName: cleanName,
        customerPhone: cleanPhone,
        note: note.trim() || undefined,
      });
      setSent(true);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "მოთხოვნის გაგზავნა ვერ მოხერხდა. სცადეთ ხელახლა."
      );
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-mint-200 bg-mint-50 p-5">
        <p className="flex items-center gap-2 font-medium text-mint-700">
          <Check size={18} />
          მოთხოვნა გაიგზავნა
        </p>
        <p className="text-sm leading-relaxed text-gray-700">
          ვენდორმა თქვენი კონტაქტი მიიღო და დაგიკავშირდებათ. თანხას მასთან
          შეთანხმებით, ადგილზე გადაიხდით.
        </p>
      </div>
    );
  }

  if (loading) {
    return <div className="h-40 animate-pulse rounded-lg bg-gray-100" />;
  }

  if (!firebaseUser) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-5">
        <p className="font-medium text-gray-900">ჯავშნის მოთხოვნა</p>
        <p className="text-sm leading-relaxed text-gray-600">
          მოთხოვნის დასატოვებლად შედით ანგარიშზე. ასე თქვენც ხედავთ პასუხს და
          ვენდორიც იცის, ვის უკავშირდება.
        </p>
        {/* შესვლის შემდეგ ზუსტად ამ სერვისზე ბრუნდება და არა სიაში: სხვა
            შემთხვევაში მშობელს ხელახლა უწევს პოვნა. */}
        <Link
          href={`/login?next=${encodeURIComponent(pathname)}`}
          className="w-fit rounded-md bg-primary-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700"
        >
          შესვლა
        </Link>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-5"
    >
      <div className="flex flex-col gap-1">
        <p className="flex items-center gap-2 font-medium text-gray-900">
          <CalendarCheck size={18} className="text-primary-600" />
          ჯავშნის მოთხოვნა
        </p>
        <p className="text-sm text-gray-600">
          საიტზე გადახდა არ ხდება. დატოვეთ კონტაქტი, ვენდორი დაგიკავშირდებათ და
          დეტალებს შეათანხმებთ.
        </p>
      </div>

      <Field label="სახელი" required>
        <Input
          type="text"
          required
          value={name}
          onChange={(event) => setNameInput(event.target.value)}
        />
      </Field>

      <Field label="ტელეფონი" required hint="ვენდორი ამ ნომერზე დაგირეკავთ">
        <Input
          type="tel"
          required
          value={phone}
          onChange={(event) => setPhoneInput(event.target.value)}
          placeholder="5XX XX XX XX"
        />
      </Field>

      <Field label="კომენტარი" hint="სასურველი დღე, ბავშვის ასაკი, კითხვები">
        <Textarea
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={`რა გაინტერესებთ „${serviceName}"-ზე`}
        />
      </Field>

      {error && <Notice>{error}</Notice>}

      <Button type="submit" size="lg" disabled={sending}>
        {sending ? "იგზავნება" : "მოთხოვნის გაგზავნა"}
      </Button>
    </form>
  );
}
