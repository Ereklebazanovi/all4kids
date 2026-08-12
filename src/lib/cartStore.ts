"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { TBILISI } from "@/lib/regions";
import type { CartItem } from "@/types";

interface CartState {
  items: CartItem[];
  /**
   * არჩეული ქალაქი. მიტანის ფასი მასზეა დამოკიდებული, ამიტომ ის კალათაშივე
   * ინახება და არა მხოლოდ checkout-ზე: სხვა შემთხვევაში კალათა ჯამს
   * ვერ აჩვენებდა და მყიდველი ბოლო ეკრანამდე ბრმად მიდიოდა.
   */
  city: string;
  setCity: (city: string) => void;
  add: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  /**
   * ერთი მაღაზიის ყველა ნივთი ერთად.
   *
   * კალათა ვენდორებადაა დაჯგუფებული და ჩიხიც ვენდორზე დგება: „ეს მაღაზია
   * გორში არ ზიდავს". ასეთ დროს მყიდველს სამი ნივთის სათითაოდ პოვნა და
   * წაშლა არ უნდა სჭირდებოდეს.
   */
  removeVendor: (vendorId: string) => void;
  clear: () => void;
}

/**
 * კალათა ბრაუზერში ინახება (localStorage). ფასები აქ მხოლოდ საჩვენებლადაა, * შეკვეთის გაფორმებისას სერვერი ფასებს თავიდან კითხულობს ბაზიდან.
 */
export const useCart = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      // ნაგულისხმევად თბილისი: მყიდველების უმეტესობა იქაა და ჯამი
      // მაშინვე სრულია. შეცვლა ერთი დაჭერაა.
      city: TBILISI,

      setCity: (city) => set({ city }),

      add: (item, quantity = 1) =>
        set((state) => {
          const existing = state.items.find((i) => i.productId === item.productId);
          if (existing) {
            return {
              items: state.items.map((i) =>
                i.productId === item.productId
                  ? { ...i, quantity: i.quantity + quantity }
                  : i
              ),
            };
          }
          return { items: [...state.items, { ...item, quantity }] };
        }),

      setQuantity: (productId, quantity) =>
        set((state) => ({
          items:
            quantity <= 0
              ? state.items.filter((i) => i.productId !== productId)
              : state.items.map((i) =>
                  i.productId === productId ? { ...i, quantity } : i
                ),
        })),

      remove: (productId) =>
        set((state) => ({
          items: state.items.filter((i) => i.productId !== productId),
        })),

      removeVendor: (vendorId) =>
        set((state) => ({
          items: state.items.filter((i) => i.vendorId !== vendorId),
        })),

      clear: () => set({ items: [] }),
    }),
    { name: "all4kids-cart" }
  )
);

/** ვენდორების რაოდენობა კალათაში, მიტანის ტარიფი თითოეულს ცალკე ემატება */
export function countVendors(items: CartItem[]): number {
  return new Set(items.map((i) => i.vendorId)).size;
}

export function itemsSubtotal(items: CartItem[]): number {
  return items.reduce((sum, i) => sum + i.price * i.quantity, 0);
}
