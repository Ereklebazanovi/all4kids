import type { PublicVendor } from "@/types";

/**
 * მაღაზიების საჯარო ნაწილი სერვერიდან.
 *
 * ბრაუზერი `vendors/{id}`-ს პირდაპირ ვეღარ კითხულობს: იმ დოკუმენტში
 * საბანკო ანგარიში და პირადი ნომერიც ინახება (j6-vendor V1).
 */
export async function getPublicVendors(
  ids: string[]
): Promise<Map<string, PublicVendor>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return new Map();

  const response = await fetch(
    `/api/vendors/public?${new URLSearchParams({ ids: unique.join(",") })}`
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "მაღაზიის მონაცემები ვერ ჩაიტვირთა. განაახლეთ გვერდი.");
  }
  return new Map(Object.entries((data.vendors ?? {}) as Record<string, PublicVendor>));
}
