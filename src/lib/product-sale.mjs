/**
 * ნამდვილი ფასდაკლება: დადებითი ფასი, რომელიც ძირითად ფასზე ნაკლებია.
 * სერვერი და ძველი ჩანაწერების შევსება ერთსა და იმავე წესს იყენებს.
 * @param {{ price?: number, salePrice?: number | null }} product
 */
export function isProductOnSale({ price, salePrice }) {
  return Number.isFinite(price) && Number.isFinite(salePrice) &&
    salePrice > 0 && salePrice < price;
}
