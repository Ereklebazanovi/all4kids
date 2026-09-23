"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/Field";
import { cn } from "@/lib/cn";

/**
 * პაროლის ველი თვალის ხატულით: მომხმარებელს შეუძლია დაწერილი პაროლის
 * ჩვენება, რომ დაბეჭდილი ან არასწორად აკრეფილი სიმბოლო თვალით შეამოწმოს
 * და არა მხოლოდ „შესვლა არ გამოვიდა"-ს შემდეგ გამოიცნოს.
 */
export function PasswordInput({
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        type={visible ? "text" : "password"}
        className={cn("pr-10", className)}
        {...rest}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "პაროლის დამალვა" : "პაროლის ჩვენება"}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
      >
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}
