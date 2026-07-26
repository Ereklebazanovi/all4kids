/** ვენდორის განაცხადის/ანგარიშის სტატუსი */
export type VendorStatus = "pending" | "approved" | "rejected" | "suspended";

/** სწრაფი საკონტაქტო არხები სერვისებისთვის (PDF 2.2) */
export interface VendorContacts {
  phone?: string;
  whatsapp?: string;
  viber?: string;
  facebook?: string;
  instagram?: string;
  website?: string;
}

/** Firestore: vendors/{vendorId}, vendorId იგივეა, რაც მფლობელი user-ის uid */
export interface Vendor {
  id: string;
  /** მფლობელი მომხმარებლის uid */
  ownerUid: string;
  businessName: string;
  description?: string;
  logoUrl?: string;
  contacts: VendorContacts;
  status: VendorStatus;
  /** მიტანის ფიქსირებული ტარიფი ამ ვენდორისთვის (ლარებში). null → პლატფორმის default */
  deliveryFee: number | null;
  /** საკომისიოს პროცენტი ამ ვენდორისთვის. null → პლატფორმის default */
  commissionPercent: number | null;
  /** სერვისების სააბონენტო მოდელი (PDF 2.4) */
  subscription?: {
    active: boolean;
    /** უფასო საპრომოციო პერიოდი */
    isPromo: boolean;
    expiresAt: number | null;
  };
  /** დაგროვილი, ჯერ გადაურიცხავი თანხა (ლარებში), იცვლება მხოლოდ სერვერიდან */
  pendingBalance: number;
  createdAt: number;
  updatedAt: number;
}

/** Firestore: vendors/{vendorId}/payouts/{payoutId}, გადარიცხვების ისტორია (PDF 2.3) */
export interface PayoutRecord {
  id: string;
  vendorId: string;
  /** გადარიცხული თანხა (ლარებში) */
  amount: number;
  /** პერიოდის გაყიდვები საკომისიოს გამოკლებამდე */
  grossSales: number;
  /** დაკავებული საკომისიო */
  commissionAmount: number;
  /** ადმინის კომენტარი/გადარიცხვის დანიშნულება */
  note?: string;
  /** ვინ დააფიქსირა (ადმინის uid) */
  recordedBy: string;
  createdAt: number;
}
