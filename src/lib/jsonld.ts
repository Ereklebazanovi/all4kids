import { absoluteUrl, SITE_URL } from "@/lib/site";
import type { BlogPost, Product, Service, VendorPublic } from "@/types";

/* ==========================================================================
   სტრუქტურირებული მონაცემები (schema.org, JSON-LD).

   იგივე ფაქტები, რაც გვერდზე ისედაც წერია, მხოლოდ მანქანისთვის წაკითხვად
   ფორმაში. ეს არ არის „SEO ხრიკი": ფასის, მარაგისა და შეფასების გარეშე
   Google-ის შედეგში ბმული უბრალო ლურჯი ხაზია, მათთან ერთად კი ფასიანი და
   ვარსკვლავიანი ბარათი. საბავშვო ნივთის ძებნისას სწორედ ეს განსხვავება
   წყვეტს, ვის დააჭერს მშობელი.

   ორი წესი, რომელსაც ეს ფაილი იცავს:

   პირველი, აქ მხოლოდ ის იწერება, რაც გვერდზე ადამიანსაც უწერია.
   განსხვავებული მონაცემი სტრუქტურაში და ეკრანზე spam-ად ითვლება და
   სანქციას იწვევს.

   მეორე, არასრული ველი საერთოდ არ იწერება. ცარიელი `aggregateRating` ან
   ნულოვანი ფასი გამდიდრებულ შედეგს ტეხს, ანუ უარესია, ვიდრე მისი
   არარსებობა.

   `IS_INDEXABLE` აქ არ მოწმდება განზრახ: სანამ ის ცარიელია, გვერდი
   `noindex`-ით მიდის და `robots.txt` კითხვასაც კრძალავს, ანუ ამ ტექსტს
   ვერავინ წაიკითხავს. ორი ბარიერი საკმარისია და მესამე მხოლოდ იმას
   ნიშნავდა, რომ დომენის ჩართვის დღეს სტრუქტურა შემთხვევით არ ჩაირთვება.
   ========================================================================== */

/** ორგანიზაციის ერთი და იგივე იდენტიფიკატორი ყველა გვერდზე */
const ORG_ID = `${SITE_URL}/#organization`;

export interface JsonLdNode {
  "@context"?: string;
  "@type": string;
  [key: string]: unknown;
}

/** Cloudinary-ის აბსოლუტური მისამართი. schema.org ფარდობითს არ იღებს */
function imageUrl(publicId: string, width = 1200): string {
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  return `https://res.cloudinary.com/${cloud}/image/upload/w_${width},c_limit/${publicId}`;
}

function images(publicIds: string[]): string[] {
  // სამი საკმარისია: Google პირველს იღებს, დანარჩენი ალტერნატივაა
  return publicIds.slice(0, 3).map((id) => imageUrl(id));
}

/**
 * ვინ არის პლატფორმა და როგორ ეძებენ მასში.
 *
 * ერთხელ, ძირეულ განლაგებაში. `SearchAction` ის ერთადერთი ნაწილია,
 * რომელსაც პრაქტიკული შედეგი აქვს: Google-ს შედეგებში საიტის შიდა ძებნის
 * ველი გამოაქვს, და ის სწორედ კატალოგის მისამართზე მიდის.
 */
export function siteJsonLd(): JsonLdNode[] {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": ORG_ID,
      name: "all4kids.ge",
      url: SITE_URL,
      logo: absoluteUrl("/opengraph-image"),
      areaServed: { "@type": "Country", name: "საქართველო" },
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      url: SITE_URL,
      name: "all4kids.ge",
      inLanguage: "ka-GE",
      publisher: { "@id": ORG_ID },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${SITE_URL}/products?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
  ];
}

/** ნავიგაციის გზა. ზუსტად ის რგოლები, რაც გვერდზე ჩანს */
export function breadcrumbJsonLd(
  trail: { name: string; path: string }[]
): JsonLdNode {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((step, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: step.name,
      item: absoluteUrl(step.path),
    })),
  };
}

/**
 * პროდუქტი: ფასი, მარაგი, გამყიდველი და შეფასება.
 *
 * `effectivePrice` და არა `price`: ფასდაკლებულ ნივთზე ძველი ფასის ჩვენება
 * შედეგში პირდაპირი ტყუილია. მარაგი ლოგიკური ველია იმავე მიზეზით, რითაც
 * ბაზაშია დენორმალიზებული, ანუ აქ არაფერი ითვლება ხელახლა.
 */
export function productJsonLd(
  product: Product,
  vendor: VendorPublic | null,
  categoryName?: string
): JsonLdNode {
  const node: JsonLdNode = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    url: absoluteUrl(`/products/${product.slug}`),
    sku: product.id,
    inLanguage: "ka-GE",
    offers: {
      "@type": "Offer",
      url: absoluteUrl(`/products/${product.slug}`),
      priceCurrency: "GEL",
      price: (product.salePrice ?? product.price).toFixed(2),
      availability:
        product.stock > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
      ...(vendor
        ? { seller: { "@type": "Organization", name: vendor.businessName } }
        : {}),
    },
  };

  if (product.images.length > 0) node.image = images(product.images);
  if (product.brand) node.brand = { "@type": "Brand", name: product.brand };
  if (categoryName) node.category = categoryName;
  /* შეფასება მხოლოდ მაშინ, თუ ნამდვილად არსებობს. ნულოვანი `reviewCount`
     Google-ისთვის შეცდომაა და მთელ ბლოკს აუქმებს. */
  if (product.ratingCount > 0) {
    node.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: product.ratingAvg,
      reviewCount: product.ratingCount,
      bestRating: 5,
      worstRating: 1,
    };
  }
  return node;
}

/**
 * სერვისი.
 *
 * `offers` აქ განზრახ არ არის: ფასი თავისუფალი ტექსტია („50₾-დან"), ხოლო
 * `Offer` რიცხვს ითხოვს. ტექსტიდან ციფრის ამოღება ნიშნავს, რომ Google-ს
 * ისეთ ფასს ვეუბნებით, რომელსაც ვენდორი არ დაპირებია.
 *
 * `areaServed` კი სწორედ ის ველია, რომელსაც აქ აზრი აქვს: სერვისი
 * ადგილობრივია და მშობელი მას ქალაქით ეძებს.
 */
export function serviceJsonLd(
  service: Service,
  vendor: VendorPublic | null
): JsonLdNode {
  const node: JsonLdNode = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: service.name,
    description: service.description,
    url: absoluteUrl(`/services/${service.slug}`),
    inLanguage: "ka-GE",
    provider: vendor
      ? {
          "@type": "LocalBusiness",
          name: vendor.businessName,
          ...(vendor.contacts.phone
            ? { telephone: `+995${vendor.contacts.phone}` }
            : {}),
          ...(vendor.address ? { address: vendor.address } : {}),
        }
      : { "@id": ORG_ID },
  };

  if (service.images.length > 0) node.image = images(service.images);
  if (service.cities.length > 0) {
    node.areaServed = service.cities.map((city) => ({
      "@type": "City",
      name: city,
    }));
  }
  if (service.ratingCount > 0) {
    node.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: service.ratingAvg,
      reviewCount: service.ratingCount,
      bestRating: 5,
      worstRating: 1,
    };
  }
  return node;
}

/**
 * ბლოგის სტატია.
 *
 * `BlogPosting` და არა `Article`: ორივე მოქმედია, მაგრამ პირველი უფრო ზუსტია
 * და Google-ს ეუბნება, რომ ეს სიახლე არ არის და თარიღი მისი ღირებულებას არ
 * ჭამს (`NewsArticle` სწორედ პირიქითაა).
 *
 * `dateModified` მაშინაც იწერება, როცა ცვლილება არ ყოფილა: მისი გამოტოვება
 * ნიშნავს, რომ Google-ს ბოლო რედაქტირების თარიღი აღარ აქვს და ის სტატიას
 * უფრო ძველად კითხულობს, ვიდრე არის. ეს ერთადერთი ველია, რომელიც ორივე
 * თარიღის ერთნაირობის შემთხვევაშიც ღირს.
 *
 * ავტორი `Person`-ია და არა `Organization`: სტატიას ადამიანი წერს და Google
 * ავტორის სახელს შედეგში აჩვენებს. ხელმოწერის გარეშე ის საერთოდ არ იწერება
 * და არა „all4kids.ge"-თი ივსება: ამ ფაილის პირველი წესი ისაა, რომ აქ მხოლოდ
 * ის წერია, რაც გვერდზე ადამიანსაც უწერია, ხოლო გამომცემელს `publisher`
 * ისედაც აცხადებს.
 */
export function articleJsonLd(post: BlogPost): JsonLdNode {
  const url = absoluteUrl(`/blog/${post.slug}`);
  const published = post.publishedAt ?? post.createdAt;

  const node: JsonLdNode = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.metaDescription ?? post.excerpt,
    url,
    /* `mainEntityOfPage` ცხადად ამბობს, რომელი მისამართია სტატიის სახლი.
       ამის გარეშე იმავე ტექსტის ორ მისამართზე მოხვედრა (მაგალითად
       პარამეტრით) დუბლიკატად იკითხება. */
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    inLanguage: "ka-GE",
    datePublished: new Date(published).toISOString(),
    dateModified: new Date(post.updatedAt).toISOString(),
    publisher: { "@id": ORG_ID },
  };

  if (post.authorName) {
    node.author = { "@type": "Person", name: post.authorName };
  }
  if (post.coverImage) node.image = images([post.coverImage]);
  return node;
}
