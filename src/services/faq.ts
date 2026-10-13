import { doc, getDocFromServer as getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { DEFAULT_FAQ } from "@/lib/faq-defaults";
import type { FaqSettings } from "@/types";

const FAQ_DOC_ID = "faq";

/**
 * ადმინის ფორმა ბაზაში რეალურად შენახულ ტექსტს აჩვენებს. ცარიელი ველი
 * ნაგულისხმევი ტექსტის გამოყენებას ნიშნავს და placeholder-ით ჩანს.
 */
export async function getFaqForAdmin(): Promise<FaqSettings> {
  const snap = await getDoc(doc(db, COLLECTIONS.settings, FAQ_DOC_ID));
  const data = snap.exists() ? (snap.data() as Partial<FaqSettings>) : undefined;
  const topics = Array.isArray(data?.topics) ? data.topics : [];

  return {
    greeting: typeof data?.greeting === "string" ? data.greeting : "",
    topics: DEFAULT_FAQ.topics.map((fallbackTopic) => {
      const storedTopic = topics.find((topic) => topic?.id === fallbackTopic.id);
      const items = Array.isArray(storedTopic?.items) ? storedTopic.items : [];
      return {
        id: fallbackTopic.id,
        title: typeof storedTopic?.title === "string" ? storedTopic.title : "",
        items: fallbackTopic.items.map((fallbackItem) => {
          const storedItem = items.find((item) => item?.id === fallbackItem.id);
          return {
            id: fallbackItem.id,
            question: typeof storedItem?.question === "string" ? storedItem.question : "",
            answer: typeof storedItem?.answer === "string" ? storedItem.answer : "",
          };
        }),
      };
    }),
    updatedAt: typeof data?.updatedAt === "number" ? data.updatedAt : 0,
  };
}

export async function saveFaq(values: FaqSettings): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch("/api/admin/faq", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(values),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.error ?? "FAQ ვერ შეინახა");
  }
}
