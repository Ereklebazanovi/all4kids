import { auth } from "@/lib/firebase/clientApp";
import type { Vendor } from "@/types";

/**
 * მაღაზიის საბანკო ანგარიში სერვერზე იწერება (`setPayoutAccount`).
 *
 * ბრაუზერს ამ ველის პირდაპირ ჩაწერა აღარ შეუძლია (`firestore.rules`):
 * ცვლილებაზე ადმინმაც და მფლობელმაც უნდა გაიგონ, შეტყობინების ჩაწერა კი
 * მხოლოდ სერვერს შეუძლია.
 */
export async function savePayoutAccount(
  iban: string,
  accountHolder: string
): Promise<{ changed: boolean; payout: Vendor["payout"] }> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/vendor/payout", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ iban, accountHolder }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "საბანკო ანგარიში ვერ შეინახა. სცადეთ ხელახლა.");
  }
  return data;
}
