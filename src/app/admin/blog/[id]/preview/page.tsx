"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Eye } from "lucide-react";
import ArticleView from "@/components/blog/ArticleView";
import { ButtonLink } from "@/components/ui/Button";
import { Container, EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import { getBlogPostForAdmin } from "@/services/blog";
import type { BlogPost } from "@/types";

/* ==========================================================================
   ჩანახატის წინასწარი ნახვა.

   გამოუქვეყნებელი სტატიის საჯარო მისამართი 404-ია და ასეც უნდა დარჩეს:
   ჩანახატი არავის უნდა ხედავდეს, ხოლო „ჯერ არ გამოქვეყნებულა" მისი არსებობის
   დადასტურებაა. ამიტომ ნახვა ადმინის პანელშია და არა საჯარო მისამართზე.

   რატომ ასე და არა Next-ის draft mode. ის უფრო სწორი იქნებოდა თეორიულად:
   ნამდვილი მისამართი, ნამდვილი გვერდი. მაგრამ მას ქუქი სჭირდება, ქუქის
   დასაყენებლად კი ცალკე მარშრუტი და ავტორიზაცია, ხოლო ჩვენი ავტორიზაცია
   ტოკენია ჰედერში და არა სესია. სამი ახალი ნაწილი ერთი ღილაკისთვის, პლუს
   ქეშის ცალკე ქცევა. აქ კი ტექსტი ისედაც იკითხება ბრაუზერიდან (ადმინს
   `firestore.rules` ჩანახატების კითხვას რთავს), ხოლო სტატიის სხეული იმავე
   კომპონენტს ხატავს, რასაც საჯარო გვერდი, ანუ ნახვა ნამდვილს ვერ დაშორდება.

   რას **არ** აჩვენებს: ზედა ზოლს, ფუტერს და მომდევნო სტატიებს. ისინი გვერდის
   ხარაჩოა და ყოველ სტატიაზე ერთი და იგივე. აქ კითხვა ერთია: „ჩემი ტექსტი
   როგორ გამოიყურება".
   ========================================================================== */

export default function BlogPreviewPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [post, setPost] = useState<BlogPost | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    (async () => {
      setPost(await getBlogPostForAdmin(id));
      setLoading(false);
    })();
  }, [id]);

  if (loading) return <Skeleton className="h-96" />;

  if (!post) {
    return (
      <EmptyState
        title="სტატია ვერ მოიძებნა"
        description="შესაძლოა ის წაშლილია, ან ბმული არასწორია."
        action={<ButtonLink href="/admin/blog">სტატიების სიაში</ButtonLink>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ButtonLink href={`/admin/blog/${post.id}`} variant="ghost" size="sm">
          <ArrowLeft size={16} />
          რედაქტირებაში დაბრუნება
        </ButtonLink>

        {post.published && (
          <ButtonLink href={`/blog/${post.slug}`} variant="outline" size="sm">
            <Eye size={16} />
            ნამდვილი გვერდი
          </ButtonLink>
        )}
      </div>

      {/* ღიად წერია, რომ ეს ნახვაა და არა საიტი: სხვაგვარად ადმინს შეიძლება
          ეგონოს, რომ სტატია უკვე გამოქვეყნებულია. */}
      <Notice tone={post.published ? "success" : "pending"}>
        {post.published
          ? "სტატია გამოქვეყნებულია. ასე გამოიყურება ის მკითხველისთვის."
          : "ეს არის წინასწარი ნახვა. სტატია ჯერ გამოქვეყნებული არ არის და საიტზე მას ვერავინ ხედავს."}
      </Notice>

      {/* ფონი თეთრია და სიგანე ისეთი, როგორიც საჯარო გვერდზე (`narrow`):
          ტექსტის სტრიქონის სიგრძე კითხვადობის ნაწილია და ვიწრო პანელში
          ის სხვანაირად წაიკითხებოდა. */}
      <div className="rounded-lg border border-gray-200 bg-white py-8">
        <Container size="narrow">
          <ArticleView post={post} />
        </Container>
      </div>
    </div>
  );
}
