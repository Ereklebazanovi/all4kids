"use client";

import { Input } from "@/components/ui/Field";
import { PHONE_LENGTH, phoneDigits } from "@/lib/phone";

/**
 * ტელეფონის ველი, რომელიც არასწორ ნომერს უბრალოდ არ იღებს.
 *
 * მშობელი ნომერს ერთხელ წერს და ვენდორი სწორედ მასზე რეკავს. თუ ციფრი
 * აკლია ან ზედმეტია, შეკვეთა უკვე გადახდილია, პროდუქტი დაჯავშნილია, და
 * ვენდორს ხელში რჩება მისამართი, რომლის დაზუსტებაც არავისთან შეუძლია.
 * ამიტომ ველი ფილტრავს და არა მხოლოდ ჩივის: ასოს, ჰარას და ზედმეტ ციფრს
 * აკრეფის მომენტშივე აჩერებს.
 *
 * ჰარები აკრეფისას განზრახ არ ჩაისმება (იხ. `formatPhone`-ის კომენტარი).
 * `+995` ცალკე დგას და ველში არ იწერება: ის მუდმივია და მისი აკრეფა
 * მომხმარებელს არ უნდა სჭირდებოდეს, არც წაშლა უნდა შეეძლოს.
 */
export default function PhoneInput({
  value,
  onChange,
  required,
  autoComplete = "tel",
}: {
  /** მხოლოდ ციფრები, ქვეყნის კოდის გარეშე */
  value: string;
  onChange: (digits: string) => void;
  required?: boolean;
  autoComplete?: string;
}) {
  return (
    <div className="relative">
      <span className="tnum pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">
        +995
      </span>
      <Input
        type="tel"
        inputMode="numeric"
        required={required}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(phoneDigits(event.target.value))}
        maxLength={PHONE_LENGTH}
        placeholder="555123456"
        className="tnum pl-14"
      />
    </div>
  );
}
