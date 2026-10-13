"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/Button";
import LoadError from "@/components/ui/LoadError";
import {
  Badge,
  Card,
  Container,
  EmptyState,
  Skeleton,
} from "@/components/ui/Surface";
import { useAuth } from "@/context/AuthContext";
import {
  deleteCommunityPost,
  getMyCommunityPosts,
  renewCommunityPost,
  setCommunityStatus,
  type CommunityListItem,
} from "@/services/community";
import { formatDate } from "@/lib/format";
import { MAX_ACTIVE_POSTS, closeAction, closedLabel } from "@/lib/community-input";

/**
 * ჩემი განცხადებები.
 *
 * ეს გვერდი ვადის მექანიზმის მეორე ნახევარია. შეხსენება ავტორს სწორედ აქ
 * აგზავნის და აქედან ერთი ღილაკით ხანგრძლივდება ვადა: თუ განახლება ახალი
 * განცხადების დაწერას მოითხოვდა, არავინ განაახლებდა და დაფა მკვდარი
 * განცხადებებით აივსებოდა, ანუ ზუსტად ის მოხდებოდა, რისგანაც ვადა იცავს.
 */
export default function MyCommunityPostsPage() {
  /* ანგარიშზე მიბმული (`key`): ადრე სია მხოლოდ ერთხელ იტვირთებოდა და
     ანგარიშის შეცვლის შემდეგ წინა ადამიანის განცხადებებს აჩვენებდა
     (j6-account A1). ახალი `key` სიას თავიდან კითხულობს, ძველი პასუხი კი
     მოხსნილ კომპონენტს ვეღარ შეეხება. */
  const { firebaseUser } = useAuth();
  return <MyPosts key={firebaseUser?.uid ?? ""} />;
}

function MyPosts() {
  const router = useRouter();
  const { isSignedIn, loading } = useAuth();

  const [posts, setPosts] = useState<CommunityListItem[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    try {
      setPosts(await getMyCommunityPosts());
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "სია ვერ ჩაიტვირთა");
    } finally {
      setReady(true);
    }
  }, []);

  /* ჩატვირთვა async ფუნქციაშია გახვეული და არა პირდაპირ გამოძახებული:
     `load` შიგნით `setState`-ს იძახებს, ეფექტის სხეულში მისი პირდაპირი
     გამოძახება კი კასკადურ რენდერს ნიშნავს (`react-hooks/set-state-in-effect`).
     იგივე ფორმა აქვს პანელის დანარჩენ გვერდებს. */
  useEffect(() => {
    (async () => {
      if (loading) return;
      if (!isSignedIn) {
        router.replace(`/login?next=${encodeURIComponent("/community/mine")}`);
        return;
      }
      await load();
    })();
  }, [loading, isSignedIn, router, load]);

  /** ერთი გამტარი ყველა მოქმედებაზე: სია ყოველთვის ხელახლა იკითხება */
  async function run(id: string, action: () => Promise<unknown>) {
    setBusy(id);
    setError("");
    try {
      await action();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "ოპერაცია ვერ შესრულდა");
    } finally {
      setBusy("");
    }
  }

  if (loading || !isSignedIn) return null;

  const activeCount = posts.filter((post) => post.status === "active").length;

  return (
    <Container size="narrow" className="py-8">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <p className="label-caps text-gray-500">გაზიარების სივრცე</p>
          <h1 className="font-display text-2xl leading-tight font-bold text-gray-900">
            ჩემი განცხადებები
          </h1>
          <p className="tnum text-sm text-gray-600">
            აქტიური: {activeCount} / {MAX_ACTIVE_POSTS}
          </p>
        </div>

        <ButtonLink href="/community/new" variant="primary">
          <Plus size={16} />
          ახალი
        </ButtonLink>
      </header>

      {error && (
        <div className="mb-4">
          <LoadError message={error} onRetry={load} busy={busy !== ""} reconnect={false} />
        </div>
      )}

      {!ready ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : posts.length === 0 && error ? null : posts.length === 0 ? (
        <EmptyState
          title="განცხადება ჯერ არ დაგიდიათ"
          description="გააჩუქეთ ნივთები, რომლებიც აღარ გჭირდებათ, ან იპოვეთ საჭირო ნივთი სხვა მშობლებისგან. განცხადების დადება სრულიად უფასოა."
          action={
            <ButtonLink href="/community/new" variant="primary">
              განცხადების დადება
            </ButtonLink>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {posts.map((post) => (
            <Card as="li" key={post.id} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <Link
                    href={`/community/${post.id}`}
                    className="font-display text-base font-semibold text-gray-900 hover:text-primary-700"
                  >
                    {post.title}
                  </Link>
                  <p className="tnum text-xs text-gray-500">
                    {post.status === "active"
                      ? `ვადა: ${formatDate(post.expiresAt)}`
                      : `დაიდო: ${formatDate(post.createdAt)}`}
                  </p>
                </div>

                {post.isHidden ? (
                  <Badge tone="danger">დამალულია</Badge>
                ) : post.status === "active" ? (
                  <Badge tone="success">აქტიური</Badge>
                ) : post.status === "taken" ? (
                  <Badge tone="neutral">{closedLabel(post.kind)}</Badge>
                ) : (
                  <Badge tone="pending">ვადა გავიდა</Badge>
                )}
              </div>

              {/* დამალულს ღილაკები არ აქვს: ის ადმინის გადაწყვეტილებაა და
                  ავტორის მიერ დაბრუნებადი მდგომარეობა არ არის. */}
              {post.isHidden ? (
                <p className="text-xs text-gray-600">
                  განცხადება ადმინისტრატორმა დამალა. თუ ეს შეცდომაა,
                  დაგვიკავშირდით.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {post.status === "active" && (
                    <>
                      <Button
                        variant="outline"
                        onClick={() =>
                          run(post.id, () => setCommunityStatus(post.id, "taken"))
                        }
                        disabled={busy === post.id}
                      >
                        <Check size={14} />
                        {closeAction(post.kind)}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => run(post.id, () => renewCommunityPost(post.id))}
                        disabled={busy === post.id}
                      >
                        <RefreshCw size={14} />
                        ვადის გაგრძელება
                      </Button>
                    </>
                  )}

                  {post.status !== "active" && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        run(post.id, () => setCommunityStatus(post.id, "active"))
                      }
                      disabled={busy === post.id}
                    >
                      <RefreshCw size={14} />
                      ისევ გამოქვეყნება
                    </Button>
                  )}

                  <Button
                    variant="danger"
                    onClick={() => run(post.id, () => deleteCommunityPost(post.id))}
                    disabled={busy === post.id}
                  >
                    <Trash2 size={14} />
                    წაშლა
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </ul>
      )}
    </Container>
  );
}
