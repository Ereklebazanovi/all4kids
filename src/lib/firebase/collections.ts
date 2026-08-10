/** Firestore კოლექციების სახელები, ერთ ადგილას, typo-ების თავიდან ასაცილებლად */
export const COLLECTIONS = {
  users: "users",
  notifications: "notifications", // subcollection: users/{uid}/notifications
  vendors: "vendors",
  payouts: "payouts", // subcollection: vendors/{id}/payouts
  categories: "categories",
  categoryRequests: "categoryRequests",
  products: "products",
  services: "services",
  reviews: "reviews",
  orders: "orders",
  subOrders: "subOrders", // subcollection: orders/{id}/subOrders
  bookingRequests: "bookingRequests",
  communityPosts: "communityPosts",
  blogPosts: "blogPosts",
  settings: "settings",
} as const;
