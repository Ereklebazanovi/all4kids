"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CldImage } from "next-cloudinary";
import {
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Pencil,
  Plus,
  ScanEye,
  Trash2,
} from "lucide-react";
import {
  deleteBlogPost,
  getBlogPostsForAdmin,
  setBlogPostPublished,
} from "@/services/blog";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Badge, Card, EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import { formatDate } from "@/lib/format";
import type { BlogPost } from "@/types";

export default function AdminBlogPage() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  /* რომელი სტატია ელოდება წაშლის დადასტურებას */
  const [deleting, setDeleting] = useState<BlogPost | null>(null);

  const load = useCallback(async () => {
    try {
      setPosts(await getBlogPostsForAdmin());
    } catch {
      setError("სტატიების სია ვერ ჩაიტვირთა. განაახლეთ გვერდი.");
    } finally {
      setLoading(false);
    }
  }, []);

  /* ჩატვირთვა async ფუნქციაშია გახვეული და არა პირდაპირ გამოძახებული:
     `load` შიგნით `setState`-ს იძახებს, ეფექტის სხეულში მისი პირდაპირი
     გამოძახება კი კასკადურ რენდერს ნიშნავს (`react-hooks/set-state-in-effect`).
     იგივე ფორმა აქვს პანელის დანარჩენ გვერდებს. */
  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  async function togglePublished(post: BlogPost) {
    setError("");
    setBusyId(post.id);
    try {
      await setBlogPostPublished(post.id, !post.published);
      await load();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "ოპერაცია ვერ შესრულდა."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function remove(post: BlogPost) {
    setError("");
    setBusyId(post.id);
    try {
      await deleteBlogPost(post.id);
      setDeleting(null);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "სტატია ვერ წაიშალა.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <>
        <PanelHeading title="ბლოგი" />
        <Skeleton className="h-64" />
      </>
    );
  }

  const published = posts.filter((post) => post.published);
  const drafts = posts.length - published.length;

  return (
    <>
      <PanelHeading
        title="ბლოგი"
        description="სტატიებს ორგანული ტრაფიკი მოაქვს, მაგრამ არა მაშინვე: Google-ს ინდექსაციისა და შედეგისთვის კვირები და თვეები სჭირდება. სწორედ ამიტომ ღირს წერის დაწყება გაშვებამდე."
        action={
          <ButtonLink href="/admin/blog/new">
            <Plus size={16} />
            ახალი სტატია
          </ButtonLink>
        }
      />

      <div className="flex flex-col gap-6">
        {error && <Notice>{error}</Notice>}

        <div className="grid gap-3 sm:grid-cols-2">
          <StatTile label="გამოქვეყნებული" value={String(published.length)} />
          <StatTile
            label="გამოუქვეყნებელი"
            value={String(drafts)}
            tone={drafts > 0 ? "warning" : "neutral"}
            hint={drafts > 0 ? "მხოლოდ თქვენ ხედავთ" : undefined}
          />
        </div>

        {posts.length === 0 ? (
          <EmptyState
            title="სტატია ჯერ არ არის"
            description="დაიწყეთ ერთით: მშობლის ნამდვილ კითხვაზე პასუხი მეტ მკითხველს მოიყვანს, ვიდრე ზოგადი ტექსტი პლატფორმის შესახებ."
            action={
              <ButtonLink href="/admin/blog/new">
                <Plus size={16} />
                ახალი სტატია
              </ButtonLink>
            }
          />
        ) : (
          <ul className="flex flex-col gap-2.5">
            {posts.map((post) => (
              <Card
                as="li"
                key={post.id}
                className="flex flex-wrap items-center gap-4 p-4"
              >
                {post.coverImage ? (
                  <CldImage
                    src={post.coverImage}
                    width={160}
                    height={112}
                    crop="fill"
                    alt=""
                    className="h-14 w-20 shrink-0 rounded-md border border-gray-200 object-cover"
                  />
                ) : (
                  <span className="flex h-14 w-20 shrink-0 items-center justify-center rounded-md border border-dashed border-gray-300 text-gray-300">
                    <FileText size={20} />
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/blog/${post.id}`}
                      className="font-medium text-gray-900 hover:text-secondary-700"
                    >
                      {post.title}
                    </Link>
                    {post.published ? (
                      <Badge tone="success">გამოქვეყნებული</Badge>
                    ) : (
                      <Badge tone="pending">ჩანახატი</Badge>
                    )}
                  </div>
                  <p className="tnum mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-gray-500">
                    {/* ავტორი არჩევითია, ანუ გამყოფიც მასთან ერთად ქრება */}
                    {post.authorName && (
                      <>
                        <span>{post.authorName}</span>
                        <span aria-hidden>·</span>
                      </>
                    )}
                    {/* გამოქვეყნების თარიღი ჩანს, თუ არსებობს: ჩანახატზე
                        შექმნის თარიღი ერთადერთი, რაც ვიცით. */}
                    <span>
                      {post.publishedAt
                        ? formatDate(post.publishedAt)
                        : `შეიქმნა ${formatDate(post.createdAt)}`}
                    </span>
                    <span aria-hidden>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock size={12} />
                      {post.readMinutes} წთ
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {/* ჩანახატს საჯარო მისამართი არ აქვს, ანუ ერთადერთი გზა
                      მისი დანახვისა წინასწარი ნახვაა. */}
                  <Link
                    href={`/admin/blog/${post.id}/preview`}
                    className="rounded-md p-2 text-gray-500 transition-colors hover:bg-secondary-50 hover:text-secondary-700"
                    aria-label={`${post.title} წინასწარი ნახვა`}
                  >
                    <ScanEye size={15} />
                  </Link>

                  {post.published && (
                    <a
                      href={`/blog/${post.slug}`}
                      target="_blank"
                      rel="noopener"
                      className="rounded-md p-2 text-gray-500 transition-colors hover:bg-secondary-50 hover:text-secondary-700"
                      aria-label={`${post.title} საიტზე`}
                    >
                      <ExternalLink size={15} />
                    </a>
                  )}

                  <Button
                    size="sm"
                    variant={post.published ? "outline" : "primary"}
                    onClick={() => togglePublished(post)}
                    disabled={busyId === post.id}
                  >
                    {post.published ? <EyeOff size={14} /> : <Eye size={14} />}
                    {post.published ? "დამალვა" : "გამოქვეყნება"}
                  </Button>

                  <Link
                    href={`/admin/blog/${post.id}`}
                    className="rounded-md p-2 text-gray-500 transition-colors hover:bg-secondary-50 hover:text-secondary-700"
                    aria-label={`${post.title} რედაქტირება`}
                  >
                    <Pencil size={15} />
                  </Link>

                  <button
                    type="button"
                    onClick={() => setDeleting(post)}
                    disabled={busyId === post.id}
                    className="rounded-md p-2 text-gray-500 transition-colors hover:bg-primary-50 hover:text-primary-600 disabled:opacity-50"
                    aria-label={`${post.title} წაშლა`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </Card>
            ))}
          </ul>
        )}
      </div>

      {/* გამოქვეყნებულის წაშლა ცალკე ფრთხილდება: სტატია Google-ის
          ინდექსშია და წაშლის შემდეგ ბმული 404-ზე მიდის. დამალვა თითქმის
          ყოველთვის სწორი პასუხია, ამიტომ ტექსტი მას ცხადად ახსენებს. */}
      <ConfirmDialog
        open={deleting !== null}
        title="სტატიის წაშლა"
        description={
          deleting?.published
            ? `„${deleting.title}" გამოქვეყნებულია. წაშლის შემდეგ მისი ბმული აღარ იმუშავებს და საძიებო სისტემებში 404 დარჩება. ხშირად დამალვა უფრო სწორია: ბმული ცოცხლდება, როცა დააბრუნებთ.`
            : deleting
              ? `„${deleting.title}" სამუდამოდ ქრება. მონახაზი ჯერ არავის უნახავს, ამიტომ მისი ბმული არსად არ არის გაზიარებული.`
              : undefined
        }
        confirmLabel="წაშლა"
        cancelLabel="დახურვა"
        tone="danger"
        busy={busyId === deleting?.id}
        error={deleting ? error : undefined}
        onConfirm={() => deleting && remove(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}
