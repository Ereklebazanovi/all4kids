import type { Metadata } from "next";
import Link from "next/link";
import { Clock } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import JsonLd from "@/components/JsonLd";
import Pagination from "@/components/catalog/Pagination";
import { getBlogPage } from "@/lib/server/blog-catalog";
import { Card, Container, EmptyState } from "@/components/ui/Surface";
import { breadcrumbJsonLd } from "@/lib/jsonld";
import { formatDate } from "@/lib/format";

/* ==========================================================================
   ბლოგი (დანართი 2.1).

   ეს გვერდი ერთადერთი მიზნით არსებობს და ის SEO-ა. მშობელი „ბავშვის
   ველოსიპედის ზომას" Google-ში ეძებს და არა მაღაზიაში: სტატია სწორედ ის კარია,
   რომლითაც ის კატალოგამდე მოდის. ამიტომ სია სერვერზე იხატება, ბმულები
   ნამდვილი `<a>`-ებია და ტექსტი ისე მოდის, რომ კრაულერს JavaScript არ სჭირდება.
   ========================================================================== */

/** გვერდზე რამდენი. ცხრა სამ სვეტში ზუსტად სამ რიგში ჯდება */
const PAGE_SIZE = 9;

/**
 * ISR. სია ყველასთვის ერთია და ბაზას თითო ვიზიტორზე არ უნდა ვეკითხოთ.
 *
 * იგივე ვადა, რაც კატალოგის სიას (`LIST_SECONDS`): ორივე ერთნაირად ძველდება.
 * სტატიის გამოქვეყნება `refreshBlog()`-ს ისედაც იძახებს, ანუ ვადა მხოლოდ ბოლო
 * ბადეა.
 *
 * რიცხვი ხელით წერია და არა იმპორტით. Next-ი ამ ველს **ბილდის დროს**
 * კითხულობს, კოდის გაშვების გარეშე, ანუ იმპორტირებული მუდმივა მისთვის
 * უცნობია და ბილდი ჩავარდება („Invalid segment configuration export").
 * იგივე მიზეზით არის მთავარ გვერდზეც 300 პირდაპირ ჩაწერილი.
 */
export const revalidate = 300;

export const metadata: Metadata = {
  title: "ბლოგი",
  description:
    "სტატიები მშობლებისთვის: როგორ შევარჩიოთ ბავშვის ნივთები და რას მივაქციოთ ყურადღება ყიდვისას.",
};

interface Props {
  searchParams: Promise<{ page?: string }>;
}

export default async function BlogPage({ searchParams }: Props) {
  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);

  const { posts, total } = await getBlogPage(page, PAGE_SIZE);
  const pageCount = Math.ceil(total / PAGE_SIZE);

  return (
    <Container size="narrow" className="py-8">
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "მთავარი", path: "/" },
          { name: "ბლოგი", path: "/blog" },
        ])}
      />

      <header className="mb-8 flex flex-col gap-2">
        <p className="label-caps text-gray-500">ბლოგი</p>
        <h1 className="font-display text-3xl leading-tight font-bold text-gray-900">
          სტატიები მშობლებისთვის
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-gray-600">
          რჩევები არჩევანზე, ზომებზე და უსაფრთხოებაზე. თითოეული სტატია ერთ
          კონკრეტულ კითხვას პასუხობს.
        </p>
      </header>

      {posts.length === 0 ? (
        <EmptyState
          title="სტატია ჯერ არ არის"
          description="პირველი სტატიები მალე გამოქვეყნდება. მანამდე შეგიძლიათ კატალოგი დაათვალიეროთ."
        />
      ) : (
        <div className="flex flex-col gap-8">
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => (
              <Card
                as="li"
                key={post.id}
                className="group flex flex-col overflow-hidden transition-shadow hover:shadow-md"
              >
                <Link href={`/blog/${post.slug}`} className="flex flex-1 flex-col">
                  {post.coverImage ? (
                    <CloudImage
                      src={post.coverImage}
                      width={640}
                      height={360}
                      crop="fill"
                      alt=""
                      className="aspect-video w-full object-cover"
                    />
                  ) : (
                    /* ფოტოს გარეშე ბარათს მაინც სჭირდება ერთი ტონი, თორემ
                       ბადეში ის ნახევრად ცარიელ ადგილად ჩანს. */
                    <span className="flex aspect-video w-full items-center justify-center bg-primary-50" />
                  )}

                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <h2 className="font-display text-base leading-snug font-semibold text-gray-900 transition-colors group-hover:text-primary-700">
                      {post.title}
                    </h2>
                    <p className="line-clamp-3 flex-1 text-sm leading-relaxed text-gray-600">
                      {post.excerpt}
                    </p>
                    <p className="tnum flex items-center gap-2 text-xs text-gray-500">
                      <span>
                        {formatDate(post.publishedAt ?? post.createdAt)}
                      </span>
                      <span aria-hidden>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} />
                        {post.readMinutes} წთ
                      </span>
                    </p>
                  </div>
                </Link>
              </Card>
            ))}
          </ul>

          <Pagination
            current={page}
            total={pageCount}
            hrefFor={(next) => (next === 1 ? "/blog" : `/blog?page=${next}`)}
          />
        </div>
      )}
    </Container>
  );
}
