/**
 * ვენდორის განცხადებების დათვლა ტექსტად.
 *
 * ვენდორი „განცხადებას" არ მართავს, ის პროდუქტებს და სერვისებს მართავს,
 * ამიტომ საერთო სიტყვა აქ არ ვარგა: „5 განცხადება დაიმალა" არ ეუბნება, რა
 * გაქრა საიტიდან. სამაგიეროდ ნული ხმას არ იღებს: „0 სერვისი" იმ ვენდორს
 * ეუბნება სერვისებზე, რომელსაც ისინი არასდროს ჰქონია.
 *
 * ერთ ადგილას წერია, რადგან ერთსა და იმავე რიცხვს ორი მხარე კითხულობს:
 * ვენდორი შეტყობინებაში და ადმინი პანელში.
 */
export interface ListingCounts {
  products: number;
  services: number;
}

export function listingTotal(counts: ListingCounts): number {
  return counts.products + counts.services;
}

/** „3 პროდუქტი და 1 სერვისი". ცარიელი სტრიქონი, თუ არაფერი შეცვლილა. */
export function listingSummary(counts: ListingCounts): string {
  const parts: string[] = [];
  if (counts.products > 0) parts.push(`${counts.products} პროდუქტი`);
  if (counts.services > 0) parts.push(`${counts.services} სერვისი`);
  return parts.join(" და ");
}
