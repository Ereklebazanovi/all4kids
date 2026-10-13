"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CldImage } from "next-cloudinary";
import {
  Eye,
  EyeOff,
  ExternalLink,
  Gift,
  MapPin,
  Repeat2,
  Search,
  Trash2,
} from "lucide-react";
import { PanelHeading, StatTile } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { Badge, Card, EmptyState, Notice, Skeleton } from "@/components/ui/Surface";
import {
  getCommunityPostsForAdmin,
  removeCommunityPost,
  setCommunityHidden,
  type CommunityListItem,
} from "@/services/community";
import { closedLabel, isLooking, kindBadge } from "@/lib/community-input";
import { formatDate } from "@/lib/format";

/* ==========================================================================
   დაფის მოდერაცია.

   დაფა პოსტმოდერაციულია: განცხადება დამტკიცების გარეშე ჩნდება. გაჩუქებაზე
   დამტკიცების ლოდინი მოდულს კლავს, რადგან მშობელი ნივთს დღეს აჩუქებს და
   არა ხვალ. სამაგიეროდ ყოველი ახალი განცხადება ადმინს
   შეტყობინებით მისდის, ანუ რიგი არსებობს, უბრალოდ ის ატყობინებს და არ
   ბლოკავს.

   დამალვა ჩვეულებრივი მოქმედებაა, წაშლა კი მხოლოდ სპამისთვის: დამალული
   განცხადება ავტორს თავის სიაში მიზეზთან ერთად უჩანს, წაშლილი კი უკვალოდ
   ქრება და ავტორი ფიქრობს, რომ სისტემა გატყდა.
   ========================================================================== */

export default function AdminCommunityPage() {
  const [posts, setPosts] = useState<CommunityListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CommunityListItem | null>(null);

  async function confirmDelete() {
    if (!deleting) return;
    setBusyId(deleting.id);
    setError("");
    try {
      await removeCommunityPost(deleting.id);
      setPosts((current) => current.filter((post) => post.id !== deleting.id));
      setDeleting(null);
    } catch { setError("განცხადება ვერ წაიშალა. სცადეთ ხელახლა."); }
    finally { setBusyId(null); }
  }

  const load = useCallback(async () => {
    try {
      setPosts(await getCommunityPostsForAdmin());
      setError("");
    } catch {
      setError("განცხადებების სია ვერ ჩაიტვირთა. განაახლეთ გვერდი.");
    } finally {
      setLoading(false);
    }
  }, []);

  /* იგივე ფორმა, რაც პანელის დანარჩენ გვერდებს: `load` შიგნით `setState`-ს
     იძახებს და ეფექტის სხეულში მისი პირდაპირი გამოძახება კასკადურ რენდერს
     ნიშნავს (`react-hooks/set-state-in-effect`). */
  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  async function run(id: string, action: () => Promise<unknown>) {
    setBusyId(id);
    try {
      await action();
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "ოპერაცია ვერ შესრულდა");
    } finally {
      setBusyId(null);
    }
  }

  const active = posts.filter((post) => post.status === "active" && !post.isHidden);
  const hidden = posts.filter((post) => post.isHidden);
  const taken = posts.filter((post) => post.status === "taken");

  return (
    <>
      <PanelHeading
        title="გაზიარების სივრცე"
        description="გაჩუქება და ძებნა მშობლებს შორის. განცხადება დამტკიცების გარეშე ჩნდება, ამიტომ აქ მხოლოდ მოდერაციაა."
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatTile label="აქტიური" value={String(active.length)} />
        <StatTile label="გატანილი" value={String(taken.length)} />
        <StatTile label="დამალული" value={String(hidden.length)} />
      </div>

      {error && (
        <div className="mb-4">
          <Notice>{error}</Notice>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : posts.length === 0 ? (
        <EmptyState
          title="განცხადება ჯერ არ არის"
          description="როგორც კი მშობელი პირველს დადებს, ის აქ გამოჩნდება და შეტყობინებაც მოვა."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {posts.map((post) => (
            <Card as="li" key={post.id} className="flex gap-4 p-4">
              {post.images[0] ? (
                <CldImage
                  src={post.images[0]}
                  width={128}
                  height={128}
                  crop="fill"
                  alt=""
                  className="h-16 w-16 shrink-0 rounded-md object-cover"
                />
              ) : (
                <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md bg-primary-50">
                  {isLooking(post.kind) ? (
                    <Search size={20} className="text-accent-600" />
                  ) : post.kind === "giveaway" ? (
                    <Gift size={20} className="text-primary-300" />
                  ) : (
                    <Repeat2 size={20} className="text-primary-300" />
                  )}
                </span>
              )}

              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      isLooking(post.kind)
                        ? "pending"
                        : post.kind === "giveaway"
                          ? "leaf"
                          : "info"
                    }
                  >
                    {kindBadge(post.kind)}
                  </Badge>
                  {post.isHidden && <Badge tone="danger">დამალული</Badge>}
                  {post.status === "taken" && (
                    <Badge tone="neutral">{closedLabel(post.kind)}</Badge>
                  )}
                  {post.status === "expired" && (
                    <Badge tone="pending">ვადა გავიდა</Badge>
                  )}
                </div>

                <p className="truncate font-display text-base font-semibold text-gray-900">
                  {post.title}
                </p>

                <p className="line-clamp-2 text-sm text-gray-600">
                  {post.description}
                </p>

                <p className="tnum flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
                  <span>{post.authorName}</span>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={12} />
                    {post.city}
                  </span>
                  <span aria-hidden>·</span>
                  <span>{formatDate(post.createdAt)}</span>
                </p>

                <div className="flex flex-wrap gap-2">
                  <Link
                    href={`/community/${post.id}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-sm text-secondary-700 hover:text-secondary-800"
                  >
                    <ExternalLink size={14} />
                    ნახვა
                  </Link>

                  <Button
                    variant="outline"
                    onClick={() =>
                      run(post.id, () => setCommunityHidden(post.id, !post.isHidden))
                    }
                    disabled={busyId === post.id}
                  >
                    {post.isHidden ? <Eye size={14} /> : <EyeOff size={14} />}
                    {post.isHidden ? "დაბრუნება" : "დამალვა"}
                  </Button>

                  <Button
                    variant="danger"
                    onClick={() => { setError(""); setDeleting(post); }}
                    disabled={busyId === post.id}
                  >
                    <Trash2 size={14} />
                    წაშლა
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </ul>
      )}
      <ConfirmDialog open={deleting !== null} title="განცხადების წაშლა" description={deleting ? `„${deleting.title}" სამუდამოდ წაიშლება. აღდგენა შეუძლებელია.` : undefined} confirmLabel="წაშლა" tone="danger" busy={busyId === deleting?.id} error={deleting ? error : undefined} onConfirm={confirmDelete} onCancel={() => setDeleting(null)} />
    </>
  );
}
