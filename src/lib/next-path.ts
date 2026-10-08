/**
 * `?next=` პარამეტრის უსაფრთხო წაკითხვა.
 *
 * მხოლოდ საიტის შიგნით მისამართს ვიღებთ. გარე ბმული აქ ღია გადამისამართებაა:
 * თავდამსხმელს შეეძლო `?next=https://...` გაეგზავნა და მომხმარებელი ჩვენი
 * შესვლის შემდეგ სხვის გვერდზე აღმოჩენილიყო.
 */
export function safeNext(
  params: Pick<URLSearchParams, "get"> | null,
  fallback = "/"
): string {
  const value = params?.get("next");
  if (!value) return fallback;
  // ერთი დახრილი ხაზი და არა ორი: `//example.com` ბრაუზერისთვის გარე ბმულია
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\u0000-\u001f\u007f]/.test(value)
  ) return fallback;
  return value;
}
