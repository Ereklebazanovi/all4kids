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

/** მთლიანი შეკვეთის გადახდის სტატუსი (TBC აგრეგატორის მოდელი) */
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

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
  deliveryAddress: string;
  /** პროდუქტების ჯამი + ყველა ვენდორის მიტანის ტარიფი */
  totalAmount: number;
  paymentStatus: PaymentStatus;
  /** TBC ტრანზაქციის ID */
  paymentId?: string;
  /** მონაწილე ვენდორების ID-ები query-სთვის */
  vendorIds: string[];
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
