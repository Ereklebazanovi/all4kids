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

/** ვენდორი ფიზიკური პირია (მაგალითად ინსტაგრამის გვერდი) თუ კომპანია */
export type LegalType = "individual" | "company";

/**
 * სად გადაირიცხოს ვენდორის კუთვნილი თანხა.
 *
 * განაცხადში არ იკითხება: უცნობ ადამიანს ანგარიშის ნომერს არ სთხოვ მანამ,
 * სანამ მიიღებ. ვენდორი მას დამტკიცების შემდეგ ავსებს პანელში, და სანამ
 * არ შეავსებს, ადმინის მხარეს გადარიცხვა არ ტარდება.
 */
export interface PayoutDetails {
  /** ქართული IBAN, 22 სიმბოლო */
  iban: string;
  /** ანგარიშის მფლობელი ისე, როგორც ბანკშია */
  accountHolder: string;
  updatedAt: number;
}

/**
 * მიტანის პირობები ზონების მიხედვით.
 *
 * ერთი ტარიფი ქართულ რეალობას არ შეესაბამებოდა: თბილისში მიტანა და
 * ქუთაისში მიტანა ერთი ფასი არ არის. ორი ზონა კი საკმარისია და ვენდორს
 * მისი შევსება ერთ წუთში შეუძლია.
 */
export interface DeliveryTerms {
  /** თბილისში. null → პლატფორმის ნაგულისხმევი ტარიფი */
  tbilisi: number | null;
  /** დანარჩენ საქართველოში. null → ამ ვენდორს რეგიონებში არ მიაქვს */
  regions: number | null;
  /** უფასო მიტანა ამ თანხიდან. null → ასეთი პირობა არ აქვს */
  freeOver: number | null;
}

/**
 * ვენდორის საჯარო იდენტობა, ისე როგორც ის პროდუქტის გვერდზე ჩანს.
 *
 * ცალკე ტიპი იმიტომ, რომ `Vendor` საბანკო რეკვიზიტებსაც შეიცავს და
 * ბალანსსაც. სერვერული გვერდი დღეს მხოლოდ სახელს ხატავს, ხვალ კი იგივე
 * ობიექტი კლიენტის კომპონენტს გადაეცემა და IBAN ბრაუზერში აღმოჩნდება.
 * აქ ზუსტად ის ველებია ჩამოთვლილი, რომელთა ჩვენებაც გვინდა.
 */
export interface VendorPublic {
  id: string;
  businessName: string;
  logoUrl?: string;
  contacts: VendorContacts;
  legalType?: LegalType;
  /** ვისთან დებს მყიდველი ნასყიდობის ხელშეკრულებას */
  legalName?: string;
  /**
   * საიდენტიფიკაციო კოდი მხოლოდ იურიდიულ პირსა და ინდმეწარმეზე.
   *
   * ფიზიკური პირისთვის ეს ველი პირად ნომერს ინახავს, პირადი ნომრის
   * გამოქვეყნება კი პერსონალურ მონაცემთა დარღვევაა. კანონი მოვაჭრის
   * იდენტიფიცირებას ითხოვს და არა მისი პირადი ნომრის გასაჯაროებას.
   */
  taxId?: string;
  address?: string;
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

  /* --- იურიდიული იდენტობა ---
     პლატფორმაზე ფული მოძრაობს, ანუ უნდა ვიცოდეთ, ვისთან გვაქვს საქმე.
     ხელშეკრულება, ინვოისი და საგადასახადო ანგარიშგება ამის გარეშე
     შეუძლებელია. ვენდორი, რომელიც ამის დაფიქსირებას გაურბის,
     პლატფორმაზე არ უნდა იყოს.

     არჩევითია მხოლოდ იმიტომ, რომ ამ ველების დამატებამდე შექმნილ
     ვენდორებს არ აქვს. ახალ განაცხადში სამივე სავალდებულოა. */

  legalType?: LegalType;
  /** იურიდიული დასახელება ან ფიზიკური პირის სახელი და გვარი */
  legalName?: string;
  /** საიდენტიფიკაციო კოდი (9 ციფრი) ან პირადი ნომერი (11 ციფრი) */
  taxId?: string;
  website?: string;
  /** ფიზიკური მაღაზიის მისამართი, თუ აქვს */
  address?: string;

  /** საბანკო რეკვიზიტები, ივსება დამტკიცების შემდეგ */
  payout?: PayoutDetails;

  status: VendorStatus;
  /**
   * ძველი, ერთზონიანი ტარიფი. null → პლატფორმის ნაგულისხმევი.
   *
   * `delivery`-ის დამატების შემდეგ ის მხოლოდ იმ ვენდორებზე მოქმედებს,
   * რომლებსაც ზონები ჯერ არ შეუვსიათ. ახალი კოდი `delivery`-ს კითხულობს
   * და მხოლოდ მის არარსებობისას ეცემა აქ.
   */
  deliveryFee: number | null;
  /** მიტანა ზონების მიხედვით. არჩევითია ძველი ჩანაწერების გამო. */
  delivery?: DeliveryTerms;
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
