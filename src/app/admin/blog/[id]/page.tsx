"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import BlogPostForm from "@/components/admin/BlogPostForm";
import { PanelHeading } from "@/components/panel/PanelShell";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState, Skeleton } from "@/components/ui/Surface";
import { getBlogPostForAdmin } from "@/services/blog";
import { formatDateTime } from "@/lib/format";
import type { BlogPost } from "@/types";

export default function EditBlogPostPage() {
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

  if (loading) {
    return (
      <>
        <PanelHeading title="სტატიის რედაქტირება" />
        <Skeleton className="h-96" />
      </>
    );
  }

  if (!post) {
    return (
      <>
        <PanelHeading title="სტატიის რედაქტირება" />
        <EmptyState
          title="სტატია ვერ მოიძებნა"
          description="შესაძლოა ის წაშლილია, ან ბმული არასწორია."
          action={<ButtonLink href="/admin/blog">სტატიების სიაში</ButtonLink>}
        />
      </>
    );
  }

  return (
    <>
      <PanelHeading
        title="სტატიის რედაქტირება"
        description={`ბოლო ცვლილება: ${formatDateTime(post.updatedAt)}`}
      />
      <BlogPostForm post={post} />
    </>
  );
}
