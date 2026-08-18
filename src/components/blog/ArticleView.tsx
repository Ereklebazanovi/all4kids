import { Fragment } from "react";
import { Clock } from "lucide-react";
import CloudImage from "@/components/CloudImage";
import { formatDate } from "@/lib/format";
import type { BlogPost } from "@/types";

/* ==========================================================================
   სტატიის სხეული: სათაური, ხელმოწერა, ფოტო და ტექსტი.

   ცალკე კომპონენტია ზუსტად ერთი მიზეზით: მას **ორი** ადგილი ხატავს, საჯარო
   გვერდი და ადმინის წინასწარი ნახვა. თუ თითოეულს თავისი მარკირება ჰქონდა,
   წინასწარი ნახვა ერთ დღეს დაშორდებოდა ნამდვილ გვერდს და სწორედ იმას აჩვენებდა,
   რაც სინამდვილეში არ გამოქვეყნდება. ასეთი „ნახვა" უარესია, ვიდრე მისი
   არარსებობა: ის ტყუილს ამბობს დამაჯერებლად.

   რაც აქ განზრახ არ არის: მეტამონაცემები, JSON-LD, ნავიგაციის გზა, მომდევნო
   სტატიები და კატალოგის ბანერი. ისინი გვერდის საქმეა და არა სტატიისა, ხოლო
   წინასწარ ნახვას ისინი არ სჭირდება.
   ========================================================================== */

export default function ArticleView({ post }: { post: BlogPost }) {
  /* თარიღი: გამოქვეყნებული სტატიისთვის გამოქვეყნების, ჩანახატისთვის შექმნის.
     წინასწარი ნახვისას მეორე ვარიანტია და ეს სწორია: სხვა თარიღი ჯერ არ
     არსებობს, ხოლო ცარიელი ადგილი განლაგებას შეცვლიდა. */
  const date = post.publishedAt ?? post.createdAt;

  return (
    /* `<article>` და არა `<div>`: სტატია დამოუკიდებელი ერთეულია და
       წამკითხველი პროგრამა მას სწორედ ამ ტეგით პოულობს. */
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
            <time key="date" dateTime={new Date(date).toISOString()}>
              {formatDate(date)}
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

      {/* გაფილტრული HTML. ტექსტი `sanitizeHtml`-ს ჩაწერისას გადის, ანუ ბაზაში
          მხოლოდ ნებადართული ტეგები წერია. `article-body` იგივე უტილიტაა,
          რომლითაც რედაქტორი ხატავს ტექსტს ადმინის პანელში: ერთი სტილი
          ორივეგან, თორემ ადმინი ერთს ხედავს და მეორეს აქვეყნებს. */}
      <div
        className="article-body"
        dangerouslySetInnerHTML={{ __html: post.contentHtml }}
      />
    </article>
  );
}
