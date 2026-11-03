/** Firestore კოლექციების სახელები, ერთ ადგილას, typo-ების თავიდან ასაცილებლად */
export const COLLECTIONS = {
  users: "users",
  notifications: "notifications", // subcollection: users/{uid}/notifications
  pushSubscriptions: "pushSubscriptions", // subcollection: users/{uid}/pushSubscriptions
  vendors: "vendors",
  payouts: "payouts", // subcollection: vendors/{id}/payouts
  categories: "categories",
  categoryRequests: "categoryRequests",
  products: "products",
  services: "services",
  reviews: "reviews",
  orders: "orders",
  subOrders: "subOrders", // subcollection: orders/{id}/subOrders
  orderLinks: "orderLinks", // შეკვეთის პირადი ბმულის კოდი → შეკვეთა, იხ. server/order-links.ts
  requestThreads: "requestThreads", // მოთხოვნის მიმოწერა, იხ. server/request-threads.ts
  bookingRequests: "bookingRequests",
  communityPosts: "communityPosts",
  contactViews: "contactViews", // ვინ რამდენი ნომერი ნახა დღეს
  passwordResets: "passwordResets", // პაროლის აღდგენის ჭერი, იხ. server/password-reset.ts
  uploadQuota: "uploadQuota", // ფოტოს ატვირთვის დღიური ჭერი, იხ. server/uploads.ts
  listingRevisions: "listingRevisions", // დამტკიცებული ნივთის შემოწმების მომლოდინე ცვლილება, იხ. server/listing-revisions.ts
  searchMisses: "searchMisses", // რა ეძებეს კატალოგში და ვერ იპოვეს
  blogPosts: "blogPosts",
  settings: "settings",
} as const;

/**
 * `settings/{id}`, საიდანაც კატალოგი ფასეტებს კითხულობს.
 *
 * აქ წერია და არა `services/catalog-facets.ts`-ში, სადაც თავიდან იყო: ამ
 * მუდმივს სერვერული მოდერაციაც კითხულობს, ხოლო კლიენტის სერვისის იმპორტი
 * სერვერზე თან წაიყოლებდა ბრაუზერის Firebase-ს.
 */
export const CATALOG_FACETS_DOC = "catalogFacets";
