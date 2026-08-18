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
  /**
   * rich-text HTML რედაქტორიდან, **სერვერზე გაფილტრული**.
   *
   * ეს ველი გვერდზე `dangerouslySetInnerHTML`-ით ჩაისმება, ანუ ის ერთადერთი
   * ადგილია მთელ პროექტში, სადაც ბაზიდან წაკითხული ტექსტი მარკირებად იქცევა.
   * ამიტომ მას `sanitizeHtml` ჩაწერამდე ატარებს და ბაზაში მხოლოდ ნებადართული
   * ტეგები ხვდება: გაფილტვრა წაკითხვაზე იმას ნიშნავდა, რომ ერთი დავიწყებული
   * გვერდი საკმარისი იყო.
   */
  contentHtml: string;
  /** სიაში და გაზიარებისას ჩანს. აღწერის ველიც ესაა, თუ `metaDescription` ცარიელია */
  excerpt: string;
  coverImage?: string;
  /**
   * ვისი ხელმოწერით გამოდის სტატია. **არჩევითი და ხელით შესავსები.**
   *
   * ადრე აქ ავტომატურად ადმინის ანგარიშის სახელი იწერებოდა, რაც არასწორი
   * აღმოჩნდა: ანგარიშს ის ადამიანი ხსნის, ვინც სისტემას მართავს, და არა ის,
   * ვინც ტექსტს წერს. სტატიას შეიძლება ხელს აწერდეს რედაქცია, მოწვეული
   * ექიმი, ან პარტნიორი კომპანია, რომელსაც ბლოგის განთავსება მიეცემა.
   *
   * ცარიელი ნიშნავს „ხელმოწერის გარეშე" და გვერდზე არაფერი ჩანს. სწორედ
   * ამიტომ არჩევითია ტიპშიც: არასწორი სახელის ჩვენება უარესია, ვიდრე
   * მისი არჩვენებლობა.
   */
  authorName?: string;
  published: boolean;
  /**
   * როდის გამოქვეყნდა პირველად. სია სწორედ ამით ეწყობა და არა `createdAt`-ით:
   * იანვარში დაწყებული და მარტში გამოქვეყნებული სტატია სიის თავში უნდა იყოს
   * და არა იანვრის ადგილას. სანამ სტატია დამალულია, `null`-ია.
   */
  publishedAt: number | null;
  /** კითხვის დრო წუთებში. ტექსტიდან ჩაწერისას ითვლება, გვერდზე არა */
  readMinutes: number;
  /** SEO */
  metaTitle?: string;
  metaDescription?: string;
  createdAt: number;
  updatedAt: number;
}
