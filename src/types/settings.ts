/**
 * Firestore: settings/platform (ერთი დოკუმენტი)
 * მონეტიზაციის პარამეტრები იცვლება კოდის გადაწერის გარეშე (PDF 1)
 */
export interface PlatformSettings {
  /** default საკომისიო პროდუქტების გაყიდვაზე (%) */
  defaultCommissionPercent: number;
  /** default მიტანის ფიქსირებული ტარიფი (ლარებში) */
  defaultDeliveryFee: number;
  /** სერვისების თვიური სააბონენტო ფასი (ლარებში) */
  serviceSubscriptionPrice: number;
  /** დროებით გაჩერება (მაგ. ტექნიკური სამუშაოები) */
  checkoutEnabled: boolean;
  updatedAt: number;
}
