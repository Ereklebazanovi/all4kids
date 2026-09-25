"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import CommunityForm from "@/components/community/CommunityForm";
import { Container } from "@/components/ui/Surface";
import { useAuth } from "@/context/AuthContext";
import { createCommunityPost } from "@/services/community";
import { COMMUNITY_DAYS, MAX_ACTIVE_POSTS } from "@/lib/community-input";
import type { CommunityPostInput } from "@/lib/community-input";

export default function NewCommunityPostPage() {
  const router = useRouter();
  const { isSignedIn, loading } = useAuth();

  useEffect(() => {
    /* შესვლის შემდეგ იმავე ფორმაზე ბრუნდება და არა მთავარზე: აქამდე
       მისული ადამიანი უკვე გადაწყვეტილია და მისი მთავარ გვერდზე
       გადაგდება იმ განზრახვას კლავს. */
    if (!loading && !isSignedIn) {
      router.replace(`/login?next=${encodeURIComponent("/community/new")}`);
    }
  }, [loading, isSignedIn, router]);

  async function handleSubmit(input: CommunityPostInput) {
    const { id } = await createCommunityPost(input);
    router.push(`/community/${id}`);
  }

  if (loading || !isSignedIn) return null;

  return (
    <Container size="form" className="py-8">
      <header className="mb-6 flex flex-col gap-2">
        <p className="label-caps text-gray-500">გაზიარების სივრცე</p>
        <h1 className="font-display text-2xl leading-tight font-bold text-gray-900">
          ახალი განცხადება
        </h1>
        <p className="text-sm leading-relaxed text-gray-600">
          აჩუქეთ ნივთი ან დაწერეთ, რას ეძებთ. განცხადება მაშინვე გამოჩნდება სიაში და
          {" "}{COMMUNITY_DAYS} დღე იქნება აქტიური. ვადის გასვლამდე სამი დღით ადრე
          შეგახსენებთ, რომ ერთი ღილაკით გაახანგრძლივოთ. ერთდროულად{" "}
          {MAX_ACTIVE_POSTS} აქტიური განცხადება შეიძლება გქონდეთ.
        </p>
        {/* ეს სივრცე ფიზიკური პირებისთვისაა და ეს ღიად წერია. წესი, რომელიც
            მხოლოდ მოდერატორის თავშია, ვერავის ეხმარება. */}
        <p className="text-sm leading-relaxed text-gray-600">
          ეს სივრცე მშობლებისთვისაა. მაღაზიის პროდუქცია აქ არ იდება: მისთვის
          პარტნიორის პანელია.
        </p>
      </header>

      <CommunityForm submitLabel="განცხადების დადება" onSubmit={handleSubmit} />
    </Container>
  );
}
