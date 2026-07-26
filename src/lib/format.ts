/** ფასი ერთიანი ფორმატით მთელ საიტზე */
export function gel(amount: number): string {
  return `${amount.toFixed(2)} ₾`;
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString("ka-GE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString("ka-GE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
