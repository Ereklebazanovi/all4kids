/**
 * ელფოსტის შემოწმება.
 *
 * განზრახ მარტივია. სრული RFC ვალიდაცია ჩვენს ამოცანას არ ხსნის: ერთადერთი
 * კითხვაა, მისწვდება თუ არა შეკვეთის დადასტურება ადამიანს. ბრაუზერის
 * `type="email"` საკმარისი არ არის, რადგან ის „ვინმე@მეილს" გაატარებს,
 * წერტილის გარეშე კი დომენი არ არსებობს.
 *
 * ბრაუზერისა და სერვერის ერთი და იგივე წესი: ველი თავაზიანობაა, Route
 * Handler კი ბარიერი.
 */
export function isValidEmail(value: string): boolean {
  const trimmed = String(value ?? "").trim();
  if (trimmed.length < 5 || trimmed.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export const EMAIL_ERROR =
  "ელფოსტა არასწორია. შეამოწმეთ, მაგალითად ana@gmail.com.";
