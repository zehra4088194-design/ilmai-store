/**
 * Domain-level types — the shapes services and UI actually work with.
 * Mapped from `src/types/db.ts` Row types inside services, not used
 * interchangeably with them. Keeping these separate means a schema/column
 * rename doesn't ripple through every component.
 */

import type { ProductType } from "@/constants/product";
import type {
  OrderStatus,
  PaymentStatus,
  FulfillmentStatus,
} from "@/constants/order";
import type { PromotionPlacement } from "@/constants/promotion";

export interface Money {
  amountMinor: number;
  currency: string;
}

export interface ProductMedia {
  id: string;
  url: string; // resolved public/signed URL, never a raw storage key
  mediaType: "image" | "video" | "digital_file";
  altText?: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  name: string;
  price: Money;
  isDefault: boolean;
  requiresShipping: boolean;
  weightGrams?: number;
  inStock?: boolean; // derived, not raw quantity, for public display
  // Units currently on hand; only meaningful when requiresShipping is
  // true (digital variants never run out, so this stays undefined for them).
  stockQuantity?: number;
  // Stock level at/below which this variant is flagged as running low;
  // only meaningful alongside stockQuantity.
  lowStockThreshold?: number;
  providerPriceId?: string;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description?: string;
  parentId?: string;
  sortOrder: number;
}

export interface Product {
  fulfillmentMode?: "apna" | "hhc" | "markaz" | "local" | "third_party";
  id: string;
  slug: string;
  title: string;
  description?: string;
  productType: ProductType;
  status: "draft" | "published" | "archived";
  basePrice: Money;
  // "Was" price shown struck through next to basePrice/variant price when
  // set — a real discount the seller/admin chose at listing time, not a
  // computed markup.
  compareAtPrice?: Money;
  // Flat delivery fee for this product; 0 = free delivery. Only relevant
  // for physical/book product types — digital listings never charge it.
  deliveryFee: Money;
  isFeatured: boolean;
  media: ProductMedia[];
  variants: ProductVariant[];
  categories: Category[];
  sellerId?: string;
  // Who on ilmai.study sees this product as an ad — see validators/product.ts's adAudience
  // comment. Undefined/all-undefined-fields means "everyone".
  adCollectionId?: string;
  adTargeting?: { filters?: import("@/lib/ad-filters").AdFilters; audience?: "student" | "parent" | "teacher" | "principal"; category?: string; gradeLevel?: string };
  // Direct download URL for app-type products (Google Drive or other)
  downloadLink?: string;
}

export interface Address {
  id?: string;
  label?: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode?: string;
  country: string;
  isDefault?: boolean;
}

export interface Customer {
  id: string;
  fullName?: string;
  phone?: string;
  email: string;
}

export interface CartItem {
  apnaDispatch?: boolean;
  hhcDispatch?: boolean;
  localDispatch?: boolean;
  id: string;
  variantId: string;
  productId: string;
  productTitle: string;
  productType: ProductType;
  productSlug: string;
  variantName: string;
  quantity: number;
  unitPrice: Money;
  providerPriceId?: string;
  // Product's flat delivery fee, snapshotted onto the cart line so
  // OrderService can compute the order's shipping total without a second
  // product lookup. 0 for digital items (never contributes to shipping).
  deliveryFeeMinor: number;
}

export interface Cart {
  id: string;
  userId?: string;
  items: CartItem[];
  subtotal: Money;
}

export interface OrderItem {
  id: string;
  productId?: string;
  variantId?: string;
  productName: string;
  variantName?: string;
  productType: ProductType;
  sku?: string;
  unitPrice: Money;
  quantity: number;
  lineTotal: Money;
  providerPriceId?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId?: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  items: OrderItem[];
  subtotal: Money;
  discount: Money;
  shipping: Money;
  tax: Money;
  total: Money;
  couponCode?: string;
  customerEmail: string;
  customerPhone?: string;
  shippingAddress?: Address;
  billingAddress?: Address;
  createdAt: string;
  guestAccessToken?: string;
  checkoutProviderId?: string;
  checkoutUrl?: string;
  shippingCarrier?: string;
  trackingNumber?: string;
  shippedAt?: string;
  deliveredAt?: string;
  // Latest payment row's provider, if any — 'jazzcash' is the manual wallet
  // method (see ManualPaymentService); lets admin UI show a "Mark paid"
  // action only where it's actually meaningful (never for a 'safepay' order,
  // which resolves via its webhook).
  paymentProvider?: "safepay" | "jazzcash" | "cod";
  sellerLines?: Record<string,string>;
  markazSkus?: string[];
  apnaVariants?: string[];
  apna?: import("@/lib/apna-orders").ApnaStatus;
  hhcVariants?: string[];
  hhc?: import("@/lib/hhc").HhcStatus;
  localVariants?: string[];
  bookingPending?: boolean;
  parcels?: Partial<Record<"apna" | "hhc" | "markaz" | "local" | "third_party" | `seller_${string}`, {carrier:string;tracking:string;deliveredAt?:string}>>;
  // Fixed $0.50 card processing fee, stored in PKR minor units on card orders.
  cardProcessingFeeMinor?: number;
}

export interface Payment {
  id: string;
  orderId: string;
  provider: "safepay" | "jazzcash";
  providerTransactionId: string;
  status: PaymentStatus;
  amount: Money;
  paidAt?: string;
}

export interface DigitalEntitlement {
  id: string;
  userId: string;
  orderId: string;
  productId: string;
  downloadCount: number;
  maxDownloads?: number;
  expiresAt?: string;
}

export interface Promotion {
  id: string;
  name: string;
  discountType: "percentage" | "fixed_amount";
  discountValue: number;
  startsAt: string;
  endsAt?: string;
  isActive: boolean;
}

export interface Coupon {
  code: string;
  discountType: "percentage" | "fixed_amount";
  discountValue: number;
  minOrder: Money;
  // The currency this coupon is denominated/scoped to — a "fixed_amount"
  // coupon's discountValue is in this currency's minor units, and it can
  // only ever be applied to a cart in the same currency (see
  // PromotionService.validateCoupon).
  currency: string;
  isActive: boolean;
}

export interface Banner {
  id: string;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  linkUrl?: string;
  placement: PromotionPlacement;
  priority: number;
  isActive: boolean;
  endsAt?: string;
}

export interface Review {
  id: string;
  productId: string;
  userId: string;
  rating: number;
  title?: string;
  body?: string;
  isVerifiedPurchase: boolean;
  moderationStatus: "pending" | "approved" | "rejected";
  createdAt: string;
}

export interface AdminUser {
  userId: string;
  role: "admin";
}
