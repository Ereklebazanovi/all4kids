/** კალათის ერთეული (client state, Zustand) */
export interface CartItem {
  productId: string;
  vendorId: string;
  name: string;
  /** ფასი დამატების მომენტში (ლარებში) */
  price: number;
  image: string;
  quantity: number;
}

/**
 * მთლიანი შეკვეთის გადახდის სტატუსი (საბანკო აგრეგატორის მოდელი).
 *
 * `failed` და `expired` განზრახ განსხვავდება: პირველი ნიშნავს, რომ ბანკმა
 * უარი თქვა, მეორე კი იმას, რომ მყიდველი გადახდამდე წავიდა. ადმინისთვის ეს
 * ორი სხვადასხვა ამბავია და ერთ სიტყვაში მათი შერევა ანალიტიკას ტყუილს ურევს.
 */
export type PaymentStatus =
  | "pending"
  | "paid"
  | "failed"
  | "expired"
  | "refunded";

/** ვენდორის ქვე-შეკვეთის შესრულების სტატუსი */
export type FulfillmentStatus =
  | "new"
  | "confirmed"
  | "shipped"
  | "delivered"
  | "cancelled";

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  image: string;
}

/**
 * Firestore: orders/{orderId}
 * მომხმარებელი იხდის ერთხელ; სისტემა ყოფს ვენდორების ქვე-შეკვეთებად (Split Cart, PDF 2.2)
 */
export interface Order {
  id: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  /**
   * ქალაქი სიიდან. მიტანის ზონა და ფასი მასზეა დამოკიდებული.
   *
   * არჩევითია, რადგან ამ ველის დამატებამდე შექმნილ შეკვეთებს არ აქვს:
   * იქ ქალაქი მისამართის ტექსტში ერია.
   */
  city?: string;
  deliveryAddress: string;
  /** კურიერისთვის: სადარბაზოს კოდი, დარეკვის თხოვნა და მისთანები */
  deliveryNote?: string;
  /** პროდუქტების ჯამი + ყველა ვენდორის მიტანის ტარიფი */
  totalAmount: number;
  paymentStatus: PaymentStatus;
  /** ბანკის ტრანზაქციის ID */
  paymentId?: string;
  /** მონაწილე ვენდორების ID-ები query-სთვის */
  vendorIds: string[];
  /**
   * როდის იწურება გადახდის ვადა. მარაგი შეკვეთის შექმნისთანავე იჭრება, რომ
   * ორმა მყიდველმა ერთი ბოლო ერთეული ვერ იყიდოს. ვადის გარეშე მიტოვებული
   * გადახდა ამ ერთეულს სამუდამოდ იჭერდა.
   *
   * არჩევითია, რადგან ამ ველის დამატებამდე შექმნილ შეკვეთებს არ აქვს. ისინი
   * გასუფთავებაში არ ხვდებიან, რაც უსაფრთხო ქცევაა.
   */
  expiresAt?: number;
  /**
   * რომელ რედაქციას დაეთანხმა მყიდველი და როდის.
   *
   * პირობები გვპირდება, რომ შეკვეთაზე შეკვეთის მომენტის რედაქცია მოქმედებს.
   * ამის თქმა მხოლოდ მაშინ შეგვიძლია, თუ ვერსია თავად შეკვეთაზე წერია:
   * გამოქვეყნებული ტექსტი ხვალ შეიცვლება, შეკვეთა კი უცვლელი რჩება.
   *
   * არჩევითია ამ ველის დამატებამდე შექმნილი შეკვეთების გამო.
   */
  acceptedTerms?: {
    version: string;
    at: number;
  };
  createdAt: number;
  updatedAt: number;
}

/**
 * Firestore: orders/{orderId}/subOrders/{vendorId}
 * ვენდორი ხედავს მხოლოდ საკუთარ ქვე-შეკვეთას (PDF 2.2)
 */
export interface SubOrder {
  id: string;
  orderId: string;
  vendorId: string;
  items: OrderItem[];
  /** ამ ვენდორის პროდუქტების ჯამი */
  itemsTotal: number;
  deliveryFee: number;
  /** დაფიქსირებული საკომისიო პროცენტი შეკვეთის მომენტში */
  commissionPercent: number;
  /** გამოთვლილი საკომისიო თანხა */
  commissionAmount: number;
  /** ვენდორის კუთვნილი წილი (itemsTotal - commissionAmount + deliveryFee) */
  vendorEarnings: number;
  status: FulfillmentStatus;
  /** payout-ში გატარებულია თუ არა */
  paidOutAt: number | null;

  /**
   * ელოდება თუ არა ეს თანხა ვენდორზე გადარიცხვას.
   *
   * დუბლირებული ველი, ზუსტად იმავე მიზეზით, რის გამოც `inStock` არსებობს:
   * Firestore მხოლოდ იმ ველზე ფილტრავს, რომელიც დოკუმენტში ფიზიკურად წერია.
   * „გადასარიცხი" სამი ფაქტისგან იკრიბება: მშობელი შეკვეთა გადახდილია,
   * ქვე-შეკვეთა გაუქმებული არაა და გადარიცხვა ჯერ არ გატარებულა. პირველი
   * მათგანი სხვა დოკუმენტშია, ანუ collection group მოთხოვნა მას ვერ ხედავს.
   *
   * ამის გარეშე გადარიცხვების გვერდი ყოველ ვენდორზე მის ყველა შეკვეთას
   * კითხულობდა, `recordPayout` კი იმავე შეუზღუდავ მოთხოვნას ტრანზაქციის
   * შიგნით უშვებდა. ახლა ორივე პირდაპირ გადასარიცხებს ეკითხება.
   *
   * არჩევითია, რადგან ამ ველის დამატებამდე შექმნილ ქვე-შეკვეთებს არ აქვს.
   * ძველი ჩანაწერების შესავსებად: `node backfill-payouts.mjs`.
   */
  awaitingPayout?: boolean;

  /**
   * როდის ჩაბარდა ნივთი მყიდველს.
   *
   * `status: "delivered"` მხოლოდ იმას ამბობს, რომ ჩაბარდა, და არა როდის.
   * ორივე დაპირება, რომელიც ტექსტებში დავწერეთ, თარიღს ეყრდნობა: მყიდველის
   * 14 დღიანი დაბრუნება ჩაბარებიდან ითვლება და ვენდორის თანხაც მისგან
   * მწიფდება. ამიტომ თარიღი სტატუსთან ერთად იწერება და ხელით არ იცვლება.
   */
  deliveredAt?: number | null;

  /**
   * როდიდან ხდება ეს თანხა გადარიცხვადი.
   *
   * ვენდორის წესების 10.1: ჩაბარებიდან 14 დღე ან გადახდიდან 30 დღე,
   * რომელიც უფრო ადრე დადგება. მეორე ვადა სარეზერვოა: ვენდორი, რომელიც
   * ჩაბარებას არ ნიშნავს, თანხას სამუდამოდ ვერ დაკარგავს.
   *
   * ველი დენორმალიზებულია იმავე მიზეზით, რის გამოც `awaitingPayout`
   * არსებობს: Firestore-ს არ შეუძლია გამოთვლილ თარიღზე ფილტრაცია, ხოლო
   * გადასარიცხების სია სწორედ „მომწიფებულებს" ეკითხება.
   */
  payoutEligibleAt?: number | null;

  /* --- გაუქმების მოთხოვნა ---
     ვენდორი გაუქმებას თავად ვერ ატარებს: გადახდილ შეკვეთაზე გაუქმება ფულს
     ეხება (მყიდველს თანხა უნდა დაუბრუნდეს, ვენდორის ბალანსი შემცირდეს) და
     ეს ორივე ხელით სამუშაოა. ამიტომ ვენდორი მოთხოვნას ტოვებს, ადმინი კი
     ატარებს ერთი ტრანზაქციით. */

  /** ვენდორმა გაუქმება ითხოვა და ადმინის რიგში დგას */
  cancelRequested?: boolean;
  /** მიზეზი, რომელსაც ვენდორი წერს და ადმინი კითხულობს */
  cancelReason?: string;
  /** როდის გატარდა გაუქმება */
  cancelledAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export type BookingStatus = "new" | "contacted" | "completed" | "cancelled";

/**
 * Firestore: bookingRequests/{requestId}
 * სერვისის ჯავშნის მოთხოვნა, lead generation, ვენდორი თავად უკავშირდება კლიენტს (PDF 2.2)
 */
export interface BookingRequest {
  id: string;
  serviceId: string;
  serviceName: string;
  vendorId: string;
  customerUid: string;
  customerName: string;
  customerPhone: string;
  /** სასურველი დრო/კომენტარი */
  note?: string;
  status: BookingStatus;
  createdAt: number;
  updatedAt: number;
}
