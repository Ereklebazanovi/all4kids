import type { MetadataRoute } from "next";
import {
  getProductCategories,
  getSitemapProducts,
  getSitemapShops,
  SITEMAP_PRODUCT_CAP,
} from "@/lib/server/catalog";
import {
  getServiceCategories,
  getSitemapServices,
} from "@/lib/server/services-catalog";
import { getSitemapBlogPosts } from "@/lib/server/blog-catalog";
import { absoluteUrl } from "@/lib/site";

/**
 * საიტის რუკა.
 *
 * Google-ს ის ეუბნება, რომელი გვერდები არსებობს და როდის შეიცვალნენ. ამის
 * გარეშე ის მხოლოდ იმას იპოვის, რაზეც ბმულით მიაღწევს, ანუ ღრმად მდებარე
 * პროდუქტები დიდხანს დარჩება უხილავი.
 *
 * დღეში ერთხელ იწყობა. კრაულერი უფრო ხშირად არ მოდის, ხოლო ბაზიდან წაკითხვა
 * ფულია: ერთი აწყობა პროდუქტების რაოდენობის ტოლი წაკითხვაა.
 *
 * `priority` შედარებითია და არა აბსოლუტური: ის მხოლოდ იმას ამბობს, ჩვენთვის
 * რომელი გვერდია უფრო მნიშვნელოვანი. კატალოგი მთავარზე ოდნავ დაბლა დგას,
 * პროდუქტები კიდევ უფრო დაბლა, სამართლებრივი დოკუმენტები კი ბოლოში:
 * ისინი უნდა არსებობდნენ ინდექსში, მაგრამ ტრაფიკს არ ელოდებიან.
 */
export const revalidate = 86400;

/** გვერდები, რომლებიც ბაზას არ ეკითხებიან */
const STATIC_PAGES: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" | "yearly" }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/products", priority: 0.9, changeFrequency: "daily" },
  { path: "/services", priority: 0.8, changeFrequency: "weekly" },
  /* ბლოგის სია სერვისებზე ოდნავ დაბლა: ორგანულ ტრაფიკს თითოეული სტატია
     მოაქვს და არა სია, ანუ სიის ღირებულება ბმულების გადაცემაშია. */
  { path: "/blog", priority: 0.7, changeFrequency: "weekly" },
  /* მხოლოდ დაფის სია, ცალკეული განცხადება არა: ის თხელი და ვადიანი ტექსტია
     და ასეთი გვერდების მასა დომენს ასუსტებს. სწორედ ამიტომ აქვს განცხადების
     გვერდს `noindex`, სიას კი არა. */
  { path: "/community", priority: 0.5, changeFrequency: "daily" },
  { path: "/become-partner", priority: 0.6, changeFrequency: "monthly" },
  { path: "/about", priority: 0.5, changeFrequency: "yearly" },
  { path: "/terms", priority: 0.2, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.2, changeFrequency: "yearly" },
  { path: "/vendor-terms", priority: 0.2, changeFrequency: "yearly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, products, serviceCategories, services, posts, shops] =
    await Promise.all([
      getProductCategories(),
      getSitemapProducts(),
      getServiceCategories(),
      getSitemapServices(),
      getSitemapBlogPosts(),
      getSitemapShops(),
    ]);

  const now = new Date();

  const staticEntries = STATIC_PAGES.map((page) => ({
    url: absoluteUrl(page.path),
    lastModified: now,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));

  /* კატეგორიის გვერდი ცალკე მისამართია (`/products?category=slug`) და
     საკუთარი სათაურითა და აღწერით მოდის, ანუ ინდექსში ცალკე ღირს.
     მთავარი განყოფილება ქვე-კატეგორიაზე მაღლა დგას: ის უფრო ფართოა და
     უფრო დიდხანს იცოცხლებს. */
  const categoryEntries = categories.map((category) => ({
    url: absoluteUrl(`/products?category=${category.slug}`),
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: category.parentId === null ? 0.8 : 0.7,
  }));

  const productEntries = products.map((product) => ({
    url: absoluteUrl(`/products/${product.slug}`),
    lastModified: new Date(product.updatedAt),
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  /* სერვისები ცალკე ხეა, ცალკე მისამართებით. პრიორიტეტი პროდუქტების
     ტოლია: ორივე ბოლო რგოლია, სადაც მშობელი წყვეტს. */
  const serviceCategoryEntries = serviceCategories.map((category) => ({
    url: absoluteUrl(`/services?category=${category.slug}`),
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: category.parentId === null ? 0.7 : 0.6,
  }));

  const serviceEntries = services.map((service) => ({
    url: absoluteUrl(`/services/${service.slug}`),
    lastModified: new Date(service.updatedAt),
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  /* სტატია პროდუქტზე მაღლა დგას და ეს განზრახაა: ბლოგი სწორედ ის კარია,
     რომლითაც მშობელი ძიებიდან შემოდის, ხოლო ტექსტი პროდუქტის ბარათზე მეტ
     საკვანძო სიტყვას ატარებს. `lastModified` რედაქტირების თარიღია: სტატია
     ჩვეულებრივ ცოცხალი დოკუმენტია და მისი განახლება Google-სთვის სიგნალია. */
  const blogEntries = posts.map((post) => ({
    url: absoluteUrl(`/blog/${post.slug}`),
    lastModified: new Date(post.updatedAt),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  /* მაღაზიის ვიტრინა კატეგორიის დონეზე დგას: ის ერთი ბრენდის სრული
     ასორტიმენტია და გარე ბმულებსაც სწორედ ის აგროვებს, რადგან ვენდორი მას
     საკუთარ სოციალურ ქსელში დებს. */
  const shopEntries = shops.map((shop) => ({
    url: absoluteUrl(`/shops/${shop.slug}`),
    lastModified: new Date(shop.updatedAt),
    changeFrequency: "daily" as const,
    priority: 0.8,
  }));

  /* ჭერს რომ მივაღწიეთ, ეს ჩუმად არ უნდა გავიდეს: რუკა არასრულია და
     ძველი პროდუქტები ინდექსში ვეღარ ხვდება. ერთადერთი ადგილი, სადაც ამის
     დანახვა შეიძლება, ბილდის ჟურნალია. */
  if (products.length === SITEMAP_PRODUCT_CAP) {
    console.warn(
      `sitemap: პროდუქტების ჭერი ამოიწურა (${SITEMAP_PRODUCT_CAP}). ` +
        "რუკა არასრულია, დროა დაიშალოს ნაწილებად (generateSitemaps)."
    );
  }

  return [
    ...staticEntries,
    ...categoryEntries,
    ...productEntries,
    ...serviceCategoryEntries,
    ...serviceEntries,
    ...blogEntries,
    ...shopEntries,
  ];
}
