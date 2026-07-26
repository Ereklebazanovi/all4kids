/** Firestore: communityPosts/{postId}, ბარტერი/გაჩუქება (PDF 2.2) */
export interface CommunityPost {
  id: string;
  authorUid: string;
  authorName: string;
  kind: "barter" | "giveaway";
  title: string;
  description: string;
  images: string[];
  contactPhone: string;
  /** მოდერაციისთვის */
  isHidden: boolean;
  createdAt: number;
}

/** Firestore: blogPosts/{postId}, SEO ბლოგი, ადმინის რედაქტორით (PDF 2.1) */
export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  /** rich-text HTML რედაქტორიდან */
  contentHtml: string;
  excerpt: string;
  coverImage?: string;
  authorName: string;
  published: boolean;
  /** SEO */
  metaTitle?: string;
  metaDescription?: string;
  createdAt: number;
  updatedAt: number;
}
