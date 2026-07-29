import type { LegalType } from "@/types";

/* ==========================================================================
   საიდენტიფიკაციო ნომრებისა და საბანკო ანგარიშის შემოწმება.

   ეს ვალიდაცია ერთ ფაილშია, რომ ერთი და იგივე წესი ვენდორის ფორმაშიც
   მოქმედებდეს და სერვერზეც. ერთი ციფრით შეცდომილი ანგარიშის ნომერი
   ნიშნავს, რომ ფული სხვის ანგარიშზე მიდის და უკან აღარ ბრუნდება.
   ========================================================================== */

/** ციფრების გარდა ყველაფრის მოცილება */
function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * პირადი ნომერი 11 ციფრია, საიდენტიფიკაციო კოდი 9.
 * აბრუნებს გასუფთავებულ მნიშვნელობას ან შეცდომის ტექსტს.
 */
export function checkTaxId(
  raw: string,
  legalType: LegalType
): { value: string } | { error: string } {
  const value = digitsOnly(raw);
  const expected = legalType === "individual" ? 11 : 9;

  if (value.length === 0) {
    return {
      error:
        legalType === "individual"
          ? "შეიყვანეთ პირადი ნომერი"
          : "შეიყვანეთ საიდენტიფიკაციო კოდი",
    };
  }
  if (value.length !== expected) {
    return {
      error:
        legalType === "individual"
          ? `პირადი ნომერი 11 ციფრია, თქვენ ${value.length} შეიყვანეთ`
          : `საიდენტიფიკაციო კოდი 9 ციფრია, თქვენ ${value.length} შეიყვანეთ`,
    };
  }
  return { value };
}

/**
 * IBAN-ის ჩეკსუმა (ISO 13616, mod-97).
 *
 * ალგორითმი: პირველი ოთხი სიმბოლო ბოლოში გადადის, ასოები ციფრებად იქცევა
 * (A=10 ... Z=35), და მიღებული დიდი რიცხვი 97-ზე უნაშთოდ უნდა იყოფოდეს.
 * რიცხვი JavaScript-ის რიცხვში არ ეტევა, ამიტომ ნაშთი ნაწილ-ნაწილ ითვლება.
 */
function ibanChecksumValid(value: string): boolean {
  const rearranged = value.slice(4) + value.slice(0, 4);

  let remainder = 0;
  for (const character of rearranged) {
    const code = character.charCodeAt(0);
    // ასო თავის რიგით ნომრად, ციფრი თავის თავად
    const part =
      code >= 65 && code <= 90 ? String(code - 55) : character;
    for (const digit of part) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

/**
 * ქართული IBAN: GE, ორი საკონტროლო ციფრი, ორი ასო ბანკის კოდად და
 * 16 ციფრი. სულ 22 სიმბოლო.
 *
 * აბრუნებს ნორმალიზებულ მნიშვნელობას (ჰარების გარეშე, დიდი ასოებით)
 * ან შეცდომის ტექსტს.
 */
export function checkIban(raw: string): { value: string } | { error: string } {
  const value = raw.replace(/\s/g, "").toUpperCase();

  if (value.length === 0) return { error: "შეიყვანეთ ანგარიშის ნომერი" };
  if (!value.startsWith("GE")) {
    return { error: "ქართული ანგარიში GE-ით იწყება" };
  }
  if (value.length !== 22) {
    return {
      error: `ქართული ანგარიში 22 სიმბოლოა, თქვენ ${value.length} შეიყვანეთ`,
    };
  }
  if (!/^GE\d{2}[A-Z]{2}\d{16}$/.test(value)) {
    return { error: "ანგარიშის ფორმატი არასწორია. შეამოწმეთ ამონაწერში" };
  }
  if (!ibanChecksumValid(value)) {
    // ჩეკსუმა ზუსტად იმ შეცდომას იჭერს, რომელიც ყველაზე ხშირია:
    // ერთი ციფრი შეცვლილი ან ორი ადგილგადანაცვლებული
    return { error: "ანგარიშის ნომერში შეცდომაა. შეამოწმეთ ციფრები" };
  }
  return { value };
}

/** IBAN ოთხ-ოთხ სიმბოლოდ, რომ თვალით შედარება ადვილი იყოს */
export function formatIban(value: string): string {
  return value.replace(/(.{4})/g, "$1 ").trim();
}
