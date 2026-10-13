"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  DEFAULT_FAQ,
  MAX_FAQ_ANSWER,
  MAX_FAQ_GREETING,
  MAX_FAQ_QUESTION,
  MAX_FAQ_TOPIC_TITLE,
} from "@/lib/faq-defaults";
import { getFaqForAdmin, saveFaq } from "@/services/faq";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import LoadError from "@/components/ui/LoadError";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Card, Notice, Skeleton } from "@/components/ui/Surface";
import type { FaqSettings } from "@/types";

export default function AdminFaqPage() {
  const [values, setValues] = useState<FaqSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getFaqForAdmin()
      .then(setValues)
      .catch(() => setError("FAQ ვერ ჩაიტვირთა. განაახლეთ გვერდი და სცადეთ ხელახლა."));
  }, []);

  function updateGreeting(greeting: string) {
    setValues((current) => (current ? { ...current, greeting } : current));
  }

  function updateTopic(topicIndex: number, title: string) {
    setValues((current) => {
      if (!current) return current;
      return {
        ...current,
        topics: current.topics.map((topic, index) =>
          index === topicIndex ? { ...topic, title } : topic
        ),
      };
    });
  }

  function updateItem(
    topicIndex: number,
    itemIndex: number,
    field: "question" | "answer",
    value: string
  ) {
    setValues((current) => {
      if (!current) return current;
      return {
        ...current,
        topics: current.topics.map((topic, currentTopicIndex) =>
          currentTopicIndex === topicIndex
            ? {
                ...topic,
                items: topic.items.map((item, currentItemIndex) =>
                  currentItemIndex === itemIndex ? { ...item, [field]: value } : item
                ),
              }
            : topic
        ),
      };
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!values) return;
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      await saveFaq(values);
      setSaved(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "FAQ ვერ შეინახა. გადაამოწმეთ კავშირი და სცადეთ ხელახლა."
      );
    } finally {
      setSaving(false);
    }
  }

  if (!values) {
    return (
      <>
        <PanelHeading title="FAQ მეგზური" />
        {error ? <LoadError message={error} onRetry={() => window.location.reload()} /> : <Skeleton className="h-72" />}
      </>
    );
  }

  return (
    <>
      <PanelHeading
        title="FAQ მეგზური"
        description="შეცვალეთ მისალმება, თემები, კითხვები და პასუხები. ცარიელი ველი საიტზე ნაგულისხმევ ტექსტს აჩვენებს."
      />

      <form onSubmit={handleSubmit} className="flex max-w-3xl flex-col gap-5">
        <Card className="p-5">
          <Field label="მეგზურის მისალმება">
            <Textarea
              rows={3}
              maxLength={MAX_FAQ_GREETING}
              placeholder={DEFAULT_FAQ.greeting}
              value={values.greeting}
              onChange={(event) => updateGreeting(event.target.value)}
            />
          </Field>
        </Card>

        {values.topics.map((topic, topicIndex) => (
          <Card key={topic.id} className="flex flex-col gap-5 p-5">
            <Field label={`თემა ${topicIndex + 1}`}>
              <Input
                maxLength={MAX_FAQ_TOPIC_TITLE}
                placeholder={DEFAULT_FAQ.topics[topicIndex]?.title}
                value={topic.title}
                onChange={(event) => updateTopic(topicIndex, event.target.value)}
              />
            </Field>

            <div className="flex flex-col gap-4 border-t border-gray-200 pt-5">
              {topic.items.map((item, itemIndex) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4"
                >
                  <Field label={`კითხვა ${itemIndex + 1}`}>
                    <Input
                      maxLength={MAX_FAQ_QUESTION}
                      placeholder={
                        DEFAULT_FAQ.topics[topicIndex]?.items[itemIndex]?.question
                      }
                      value={item.question}
                      onChange={(event) =>
                        updateItem(topicIndex, itemIndex, "question", event.target.value)
                      }
                    />
                  </Field>
                  <Field label="პასუხი">
                    <Textarea
                      rows={4}
                      maxLength={MAX_FAQ_ANSWER}
                      placeholder={DEFAULT_FAQ.topics[topicIndex]?.items[itemIndex]?.answer}
                      value={item.answer}
                      onChange={(event) =>
                        updateItem(topicIndex, itemIndex, "answer", event.target.value)
                      }
                    />
                  </Field>
                </div>
              ))}
            </div>
          </Card>
        ))}

        {error && <Notice>{error}</Notice>}
        {saved && <Notice tone="success">FAQ შენახულია და საჯარო მეგზურში განახლდა.</Notice>}

        <div>
          <Button type="submit" size="lg" disabled={saving}>
            {saving ? "ინახება" : "შენახვა"}
          </Button>
        </div>
      </form>
    </>
  );
}
