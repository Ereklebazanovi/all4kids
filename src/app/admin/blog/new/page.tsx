"use client";

import BlogPostForm from "@/components/admin/BlogPostForm";
import { PanelHeading } from "@/components/panel/PanelShell";

export default function NewBlogPostPage() {
  return (
    <>
      <PanelHeading
        title="ახალი სტატია"
        description="შენახვა ჩანახატად ნებისმიერ მომენტში შეიძლება: სანამ არ გამოაქვეყნებთ, სტატიას მხოლოდ თქვენ ხედავთ."
      />
      <BlogPostForm post={null} />
    </>
  );
}
