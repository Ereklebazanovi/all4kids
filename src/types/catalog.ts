/**
 * Firestore: categories/{categoryId}
 * ტაქსონომია ორდონიანია და მხოლოდ ადმინი მართავს. ვენდორი მხოლოდ ირჩევს
 * ქვე-კატეგორიას, რაც კატალოგს სუფთად ინახავს.
 */
export interface Category {
  id: string;
  name: string;
  slug: string;
  /** null → მთავარი კატეგორია. სხვა შემთხვევაში მშობლის id */
  parentId: string | null;
  imageUrl?: string;
  /** SEO ტექსტი კატეგორიის გვერდისთვის */
  description?: string;
  sortOrder: number;
  /** პროდუქტების თუ სერვისების კატეგორიაა */
  kind: "product" | "service";
}

/**
 * Firestore: categoryRequests/{requestId}
 * ვენდორი კატეგორიას ვერ ქმნის, მაგრამ შეუძლია მოთხოვნა გაგზავნოს.
 * ასე ვენდორი ჩიხში არ რჩება და ტაქსონომია მაინც კონტროლირებადია.
 */
export interface CategoryRequest {
  id: string;
  vendorId: string;
  vendorName: string;
  /** სასურველი კატეგორიის სახელი */
  suggestedName: string;
  /** რომელ მთავარ კატეგორიაში ჯდება ვენდორის აზრით */
  parentCategoryId: string | null;
  note?: string;
  status: "pending" | "approved" | "rejected";
  createdAt: number;
}

/**
 * ასაკობრივი ჯგუფი. საბავშვო მარკეტპლეისში ეს კატეგორიაზე ძლიერი ფილტრია:
 * მშობელი „სათამაშოს" არ ეძებს, ეძებს „რა ვაჩუქო 4 წლის ბავშვს".
 */
export type AgeGroup = "0-1" | "1-3" | "3-6" | "6-9" | "9-12" | "12+";

export type Gender = "girl" | "boy" | "unisex";

/**
 * მოდერაციის სტატუსი, ახალ პროდუქტს ადმინი ადასტურებს (PDF 2.3).
 *
 * `suspended` ვენდორის შეჩერებისას ეყრება ავტომატურად. ცალკე მნიშვნელობაა და
 * არა `rejected`, ორი მიზეზით: პროდუქტს არაფერი სჭირს, დროებით შეჩერებულია
 * მაღაზია, და აღდგენისას ზუსტად უნდა ვიცოდეთ, რომელი პროდუქტი იყო
 * გამოქვეყნებული შეჩერებამდე. კატალოგი მხოლოდ `approved`-ს კითხულობს,
 * ამიტომ ეს ველი დამატებით ინდექსს არ საჭიროებს.
 */
export type ModerationStatus =
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "suspended";

/** Firestore: products/{productId} */
export interface Product {
  id: string;
  vendorId: string;
  name: string;
  slug: string;
  description: string;
  /** ფასი ლარებში */
  price: number;
  /** ფასდაკლებული ფასი (null → ფასდაკლება არაა) */
  salePrice: number | null;
  /** Cloudinary public ID-ები */
  images: string[];
  /** ქვე-კატეგორიის id */
  categoryId: string;
  /** მარაგი, გაყიდვისას ავტომატურად ჩამოიჭრება (PDF 2.3) */
  stock: number;
  /**
   * როდის შეეხო ვენდორი ბოლოს მარაგს ხელით.
   *
   * ეს არ არის იგივე, რაც `updatedAt`: გაყიდვაც ცვლის მარაგს, მაგრამ ის
   * არაფერს ამბობს იმაზე, ვენდორმა თუ დაადასტურა, რომ ნივთი მართლა აქვს.
   *
   * ეს ველი იმიტომ არსებობს, რომ all4kids ვენდორისთვის დამატებითი არხია:
   * ის იმავე ნივთს ყიდის Facebook-ზეც და მაღაზიაშიც, და აქაურ რიცხვს
   * ავიწყდება. ვინც მარაგს არ უვლის, ჯერ თავად უნდა დაინახოს ეს, შემდეგ
   * კი ეს რიცხვი კატალოგში დალაგებაშიც ჩაითვლება.
   *
   * არჩევითია, რადგან ამ ველის დამატებამდე შექმნილ პროდუქტებს არ აქვს.
   */
  stockUpdatedAt?: number;

  /* --- დუბლირებული ველები, მხოლოდ ფილტრაციისთვის ---
     Firestore მხოლოდ იმ ველზე ფილტრავს, რომელიც დოკუმენტში ფიზიკურად წერია.
     გამოთვლილი მნიშვნელობა („ფასი ფასდაკლებით", „მარაგშია თუ არა", „რომელ
     განყოფილებას ეკუთვნის") მას არ ესმის, ამიტომ ისინი ჩაწერისას ივსება.
     ერთადერთი წყარო რჩება ზემოთა ველები, ესენი მათგან გამომდინარეობს და
     `src/services/products.ts`-ში ერთ ადგილას ითვლება.

     არჩევითია, რადგან ამ ველების დამატებამდე შექმნილ პროდუქტებს არ აქვს.
     ძველი ჩანაწერების შესავსებად: `node backfill-products.mjs`. */

  /** მთავარი კატეგორიის id. მშობელზე ფილტრაცია ერთი ტოლობით ხდება */
  parentCategoryId?: string | null;
  /** ფასი, რომლითაც პროდუქტი რეალურად იყიდება: salePrice ?? price */
  effectivePrice?: number;
  /** stock > 0. ლოგიკური ველი, რომ დიაპაზონის ფილტრს არ შეეჯახოს */
  inStock?: boolean;
  /**
   * განივი ატრიბუტები: კატეგორიებს გადაკვეთენ, ამიტომ „3-6 წლის გოგონასთვის"
   * ერთდროულად გამოიტანს ტანსაცმელს, სათამაშოს და წიგნს.
   * არჩევითია, რადგან ამ ველების დამატებამდე შექმნილ პროდუქტებს არ აქვს.
   */
  ageGroups?: AgeGroup[];
  gender?: Gender;
  brand?: string;
  /** ვენდორის თავისუფალი თეგები: ძებნისა და SEO-ს გრძელი კუდისთვის */
  tags?: string[];
  /**
   * საძიებო პრეფიქსები: სახელის, ბრენდის, კატეგორიისა და თეგების სიტყვები.
   *
   * კიდევ ერთი დუბლირებული ველი, იმავე მიზეზით, რის გამოც `inStock`
   * არსებობს: Firestore ტექსტს ვერ ეძებს და გამოთვლილ მნიშვნელობაზე ვერ
   * ფილტრავს. ამის გარეშე ძებნა ბოლო 400 პროდუქტს კითხულობდა და კოდში
   * ადარებდა, რაც ერთ მოთხოვნაზე ასობით წაკითხვა იყო და ძველ ნივთს
   * საერთოდ ვერ პოულობდა.
   *
   * ივსება მხოლოდ `src/lib/search-tokens.mjs`-ის წესით. არჩევითია, რადგან
   * ამ ველის დამატებამდე შექმნილ პროდუქტებს არ აქვს:
   * `node backfill-search.mjs`.
   */
  searchTokens?: string[];
  /**
   * მწარმოებლის ან ვენდორის კომერციული გარანტია თვეებში. null → არ აქვს.
   *
   * ეს არ არის კანონისმიერი გარანტია: ნაკლის მქონე ნივთზე მყიდველს
   * უფლებები ისედაც აქვს და ისინი ამ ველზე არ არის დამოკიდებული.
   * კომერციული გარანტია მხოლოდ ემატება მათ და ვერასდროს ზღუდავს.
   *
   * არჩევითია, რადგან ამ ველის დამატებამდე შექმნილ პროდუქტებს არ აქვს.
   */
  warrantyMonths?: number | null;
  status: ModerationStatus;
  /** უარყოფის მიზეზი მოდერაციისას */
  rejectionReason?: string;
  /** აგრეგირებული შეფასება */
  ratingAvg: number;
  ratingCount: number;
  createdAt: number;
  updatedAt: number;
}

/** Firestore: services/{serviceId}, ჯავშნის მოთხოვნის მოდელი, ონლაინ გადახდის გარეშე (PDF 2.2) */
export interface Service {
  id: string;
  vendorId: string;
  name: string;
  slug: string;
  description: string;
  /** საორიენტაციო ფასი ან ფასების დიაპაზონი ტექსტად (თანხა ადგილზე იხდება) */
  priceInfo: string;
  images: string[];
  categoryId: string;
  status: ModerationStatus;
  rejectionReason?: string;
  ratingAvg: number;
  ratingCount: number;
  createdAt: number;
  updatedAt: number;
}

/** Firestore: reviews/{reviewId}, 5-ვარსკვლავიანი შეფასებები (PDF 2.2) */
export interface Review {
  id: string;
  /** რას აფასებს */
  targetType: "product" | "service";
  targetId: string;
  authorUid: string;
  authorName: string;
  /** 1–5 */
  rating: number;
  comment: string;
  createdAt: number;
}
