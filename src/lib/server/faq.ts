import "server-only";

import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import {
  DEFAULT_FAQ,
  MAX_FAQ_ANSWER,
  MAX_FAQ_GREETING,
  MAX_FAQ_QUESTION,
  MAX_FAQ_TOPIC_TITLE,
} from "@/lib/faq-defaults";
import { cached, COPY_SECONDS, FAQ_TAG, refreshFaq } from "@/lib/server/cache";
import type { FaqItem, FaqSettings, FaqTopic } from "@/types";

export const FAQ_DOC_ID = "faq";

export class FaqError extends Error {}

function resolveText(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

/**
 * ბაზიდან მხოლოდ ცნობილ გასაღებებს ვიღებთ. ამ გზით ნახევრად შენახული ან
 * ძველი დოკუმენტი ყოველთვის სრულ ოთხთემიან მეგზურად იკვრება.
 */
function resolveFaq(data: Partial<FaqSettings> | undefined): FaqSettings {
  const storedTopics = Array.isArray(data?.topics) ? data.topics : [];

  return {
    greeting: resolveText(data?.greeting, DEFAULT_FAQ.greeting),
    topics: DEFAULT_FAQ.topics.map((fallbackTopic) => {
      const storedTopic = storedTopics.find((topic) => topic?.id === fallbackTopic.id);
      const storedItems = Array.isArray(storedTopic?.items) ? storedTopic.items : [];

      return {
        id: fallbackTopic.id,
        title: resolveText(storedTopic?.title, fallbackTopic.title),
        items: fallbackTopic.items.map((fallbackItem) => {
          const storedItem = storedItems.find((item) => item?.id === fallbackItem.id);
          return {
            id: fallbackItem.id,
            question: resolveText(storedItem?.question, fallbackItem.question),
            answer: resolveText(storedItem?.answer, fallbackItem.answer),
          };
        }),
      };
    }),
    updatedAt: typeof data?.updatedAt === "number" ? data.updatedAt : 0,
  };
}

async function loadFaq(): Promise<FaqSettings> {
  const snap = await adminDb.collection(COLLECTIONS.settings).doc(FAQ_DOC_ID).get();
  if (!snap.exists) return DEFAULT_FAQ;
  return resolveFaq(snap.data() as Partial<FaqSettings>);
}

/** ყველა საჯარო გვერდისთვის გაზიარებული, ქეშირებული FAQ */
export function getFaq(): Promise<FaqSettings> {
  return cached("faq-settings", COPY_SECONDS, loadFaq, FAQ_TAG);
}

function checkText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") {
    throw new FaqError(`${field} ტექსტი უნდა იყოს`);
  }
  if (value.length > max) {
    throw new FaqError(`${field} ${max} სიმბოლოზე მეტი ვერ იქნება`);
  }
  return value.trim();
}

function readItem(raw: unknown, fallback: FaqItem): FaqItem {
  if (!raw || typeof raw !== "object") {
    throw new FaqError(`კითხვა „${fallback.question}“ არასრულად არის შევსებული`);
  }
  const item = raw as Partial<FaqItem>;
  if (item.id !== fallback.id) {
    throw new FaqError("FAQ კითხვების სტრუქტურა შეიცვალა. განაახლეთ გვერდი და სცადეთ ხელახლა.");
  }
  return {
    id: fallback.id,
    question: checkText(item.question, `კითხვა „${fallback.question}“`, MAX_FAQ_QUESTION),
    answer: checkText(item.answer, `პასუხი „${fallback.question}“`, MAX_FAQ_ANSWER),
  };
}

function readTopic(raw: unknown, fallback: FaqTopic): FaqTopic {
  if (!raw || typeof raw !== "object") {
    throw new FaqError(`თემა „${fallback.title}“ არასრულად არის შევსებული`);
  }
  const topic = raw as Partial<FaqTopic>;
  if (topic.id !== fallback.id || !Array.isArray(topic.items)) {
    throw new FaqError("FAQ თემების სტრუქტურა შეიცვალა. განაახლეთ გვერდი და სცადეთ ხელახლა.");
  }
  if (topic.items.length !== fallback.items.length) {
    throw new FaqError(`თემაში „${fallback.title}“ კითხვების რაოდენობა არასწორია`);
  }

  return {
    id: fallback.id,
    title: checkText(topic.title, `თემა „${fallback.title}“`, MAX_FAQ_TOPIC_TITLE),
    items: fallback.items.map((item, index) => readItem(topic.items?.[index], item)),
  };
}

/** ადმინისტრატორის მიერ გამოგზავნილი FAQ-ს სახელობითი ვალიდაცია და შენახვა */
export async function saveFaq(input: unknown): Promise<void> {
  if (!input || typeof input !== "object") {
    throw new FaqError("მოთხოვნა არასრულია");
  }
  const raw = input as Partial<FaqSettings>;
  if (!Array.isArray(raw.topics) || raw.topics.length !== DEFAULT_FAQ.topics.length) {
    throw new FaqError("FAQ თემების რაოდენობა არასწორია");
  }

  const value = {
    greeting: checkText(raw.greeting, "მისალმება", MAX_FAQ_GREETING),
    topics: DEFAULT_FAQ.topics.map((topic, index) => readTopic(raw.topics?.[index], topic)),
    updatedAt: Date.now(),
  } satisfies FaqSettings;

  await adminDb.collection(COLLECTIONS.settings).doc(FAQ_DOC_ID).set(value);
  refreshFaq();
}
