import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Clock } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import JsonLd from "@/components/JsonLd";
import {
  getBlogPostBySlug,
  getMoreBlogPosts,
} from "@/lib/server/blog-catalog";
import { ButtonLink } from "@/components/ui/Button";
import { Card, Container } from "@/components/ui/Surface";
import { articleJsonLd, breadcrumbJsonLd } from "@/lib/jsonld";
import { formatDate } from "@/lib/format";

/* ==========================================================================
   ბლოგის სტატია.

   ერთადერთი გვერდი პროექტში, სადაც ბაზიდან წაკითხული სტრიქონი მარკირებად
   იქცევა. ტექსტი უკვე გაფილტრულია: `sanitizeHtml` მას ჩაწერისას ატარებს
   (`src/lib/server/blog.ts`), ანუ ბაზაში მხოლოდ ნებადართული ტეგები წერია.

   რატომ ჩაწერისას და არა აქ. გაფილტვრა წაკითხვაზე იმას ნიშნავს, რომ ერთი
   დავიწყებული გვერდი, ერთი ახალი კომპონენტი ან ერთი API, რომელიც იმავე ველს
   დააბრუნებს, ბარიერს გვერდს უვლის. ჩაწერის გზა ერთია და ის დაცულია.
   ========================================================================== */

/* იგივე ვადა, რაც სიას (`LIST_SECONDS`). რიცხვი ხელით წერია: Next-ი ამ ველს
   ბილდის დროს კითხულობს და იმპორტირებულ მუდმივას ვერ ხედავს. */
export const revalidate = 300;

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getBlogPostBySlug(slug);
  if (!post) return { title: "სტატია ვერ მოიძებნა" };

  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const description = post.metaDescription ?? post.excerpt;

  return {
    /* `metaTitle` მაშინ არსებობს, როცა ადმინმა Google-ისთვის ცალკე, უფრო
       მოკლე სათაური დაწერა. გვერდზე ყოველთვის ნამდვილი სათაური ჩანს. */
    title: post.metaTitle ?? post.title,
    description,
    openGraph: {
      type: "article",
      title: post.metaTitle ?? post.title,
      description,
      publishedTime: new Date(post.publishedAt ?? post.createdAt).toISOString(),
      modifiedTime: new Date(post.updatedAt).toISOString(),
      images: post.coverImage
        ? [
            `https://res.cloudinary.com/${cloud}/image/upload/w_1200,h_630,c_fill/${post.coverImage}`,
          ]
        : [],
    },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getBlogPostBySlug(slug);
  if (!post) notFound();

  const more = await getMoreBlogPosts(post.id);

  return (
    <Container size="narrow" className="py-8">
      <JsonLd
        data={[
          articleJsonLd(post),
          breadcrumbJsonLd([
            { name: "მთავარი", path: "/" },
            { name: "ბლოგი", path: "/blog" },
            { name: post.title, path: `/blog/${post.slug}` },
          ]),
        ]}
      />

      <nav className="mb-6 flex items-center gap-1.5 text-sm text-gray-500">
        <Link href="/blog" className="hover:text-gray-800">
          ბლოგი
        </Link>
        <ChevronRight size={14} className="text-gray-300" />
        <span className="truncate text-gray-800">{post.title}</span>
      </nav>

      {/* `<article>` და არა `<div>`: სტატია დამოუკიდებელი ერთეულია და
          წამკითხველი პროგრამა მას სწორედ ამ ტეგით პოულობს. */}
      <article className="flex flex-col gap-6">
        <header className="flex flex-col gap-3">
          <h1 className="font-display text-3xl leading-tight font-bold text-gray-900 sm:text-4xl">
            {post.title}
          </h1>
          {/* ავტორი მხოლოდ მაშინ ჩანს, როცა ის ნამდვილად შეიყვანეს.

              გამყოფი წერტილიც მასთან ერთად ქრება: ცარიელი ხელმოწერა ადრე
              „· 18.08.2026"-ს ტოვებდა, ანუ სტრიქონი გატეხილად გამოიყურებოდა.
              სწორედ ამიტომ ეწყობა ის სიად და არა ხელით. */}
          <p className="tnum flex flex-wrap items-center gap-2 text-sm text-gray-500">
            {[
              post.authorName ? <span key="author">{post.authorName}</span> : null,
              /* `<time>` მანქანისთვისაც იკითხება, ადამიანისთვისაც */
              <time
                key="date"
                dateTime={new Date(post.publishedAt ?? post.createdAt).toISOString()}
              >
                {formatDate(post.publishedAt ?? post.createdAt)}
              </time>,
              <span key="read" className="inline-flex items-center gap-1">
                <Clock size={14} />
                {post.readMinutes} წუთი
              </span>,
            ]
              .filter((item) => item !== null)
              .map((item, index) => (
                <Fragment key={item.key}>
                  {index > 0 && <span aria-hidden>·</span>}
                  {item}
                </Fragment>
              ))}
          </p>
        </header>

        {post.coverImage && (
          <CloudImage
            src={post.coverImage}
            width={1280}
            height={720}
            crop="fill"
            alt=""
            priority
            className="aspect-video w-full rounded-lg border border-gray-200 object-cover"
          />
        )}

        {/* გაფილტრული HTML. `article-body` იგივე უტილიტაა, რომლითაც რედაქტორი
            ხატავს ტექსტს ადმინის პანელში: ერთი სტილი ორივეგან, თორემ ადმინი
            ერთს ხედავს და მეორეს აქვეყნებს. */}
        <div
          className="article-body"
          dangerouslySetInnerHTML={{ __html: post.contentHtml }}
        />
      </article>

      {/* შემდეგი სტატიები. ეს არა მხოლოდ მოხერხებულობაა: შიდა ბმული სწორედ ის
          სიგნალია, რომლითაც Google ახალ სტატიას პოულობს, ხოლო ჩიხში დარჩენილი
          მკითხველი საიტიდან გადის. */}
      {more.length > 0 && (
        <section className="mt-12 flex flex-col gap-4 border-t border-gray-200 pt-8">
          <h2 className="font-display text-xl font-semibold text-gray-900">
            სხვა სტატიები
          </h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {more.map((item) => (
              <Card
                as="li"
                key={item.id}
                className="group overflow-hidden transition-shadow hover:shadow-md"
              >
                <Link href={`/blog/${item.slug}`} className="flex flex-col">
                  {item.coverImage ? (
                    <CloudImage
                      src={item.coverImage}
                      width={480}
                      height={270}
                      crop="fill"
                      alt=""
                      className="aspect-video w-full object-cover"
                    />
                  ) : (
                    <span className="flex aspect-video w-full items-center justify-center bg-primary-50" />
                  )}
                  <span className="flex flex-col gap-1 p-3">
                    <span className="font-display text-sm leading-snug font-semibold text-gray-900 transition-colors group-hover:text-primary-700">
                      {item.title}
                    </span>
                    <span className="tnum text-xs text-gray-500">
                      {item.readMinutes} წთ
                    </span>
                  </span>
                </Link>
              </Card>
            ))}
          </ul>
        </section>
      )}

      {/* ბლოგი კატალოგისკენ უნდა მიდიოდეს, თორემ ორგანული ტრაფიკი მხოლოდ
          წაკითხვით მთავრდება. კონკრეტული კატეგორია აქ განზრახ არ წერია:
          სტატია ნებისმიერ თემაზე შეიძლება იყოს. */}
      <aside className="mt-10 flex flex-col items-start gap-3 rounded-lg border border-primary-100 bg-primary-50 p-6">
        <p className="font-display text-lg font-semibold text-gray-900">
          ეძებთ კონკრეტულ ნივთს?
        </p>
        <p className="text-sm leading-relaxed text-gray-700">
          კატალოგში ქართული მაღაზიები ერთადაა: მოძებნეთ ბავშვის ასაკით, შეკვეთა
          კი ერთი გადახდით გააფორმეთ.
        </p>
        <ButtonLink href="/products">კატალოგში გადასვლა</ButtonLink>
      </aside>
    </Container>
  );
}
