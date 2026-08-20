"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Surface";
import { useAuth } from "@/context/AuthContext";
import { getContactPhone } from "@/services/community";

/**
 * საკონტაქტო ნომერი, დაწკაპუნებით და მხოლოდ ავტორიზებულს.
 *
 * ნომერი გვერდთან ერთად არ მოდის: სერვერი მას HTML-ში საერთოდ არ წერს და
 * ცალკე, ავტორიზებულ მოთხოვნაზე გასცემს. ღიად დაწერილი ნომერი ერთ კვირაში
 * სპამ-ბოტების ბაზაშია, ხოლო პირველი მშობელი, რომელსაც სარეკლამო ზარები
 * დაეწყება, დაფაზე მეორედ აღარაფერს დადებს.
 *
 * შესვლა იმავე გვერდზე ბრუნდება და ეს წვრილმანი აქ არსებითია: ნომერი
 * ზუსტად განზრახვის მომენტში იკეტება, ანუ ადამიანმა უკვე იპოვა ის, რაც
 * უნდოდა. თუ შესვლა სხვაგან გადაისვრის და მთავარზე დააბრუნებს, ეს
 * განცხადება დაიკარგა და მასთან ერთად ის რეგისტრაციაც, რომლისთვისაც
 * ბარიერი დაიდგა.
 */
export default function ContactReveal({
  postId,
  authorName,
}: {
  postId: string;
  authorName: string;
}) {
  const { isSignedIn, loading } = useAuth();
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function reveal() {
    setBusy(true);
    setError("");
    try {
      setPhone(await getContactPhone(postId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "ნომერი ვერ ჩაიტვირთა");
    } finally {
      setBusy(false);
    }
  }

  if (phone) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-gray-600">{authorName}</p>
        <a
          href={`tel:+995${phone}`}
          className="tnum inline-flex items-center gap-2 font-display text-xl font-bold text-gray-900 hover:text-primary-700"
        >
          <Phone size={18} />
          {phone}
        </a>
        <p className="text-xs text-gray-500">
          დარეკეთ ან მოწერეთ Viber-ზე. შეთანხმება პირდაპირ თქვენ შორისაა.
        </p>
      </div>
    );
  }

  if (!isSignedIn && !loading) {
    return (
      <div className="flex flex-col gap-2">
        <Button
          variant="primary"
          onClick={() =>
            /* `next` პარამეტრით ბრუნდება ზუსტად ამ განცხადებაზე */
            router.push(`/login?next=${encodeURIComponent(`/community/${postId}`)}`)
          }
        >
          <Phone size={16} />
          ნომრის ნახვა
        </Button>
        <p className="text-xs text-gray-500">
          ნომერი ავტორიზებულ მომხმარებელს ჩანს. ასე ის სარეკლამო ბოტებამდე
          არ აღწევს.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="primary" onClick={reveal} disabled={busy || loading}>
        <Phone size={16} />
        {busy ? "იხსნება..." : "ნომრის ნახვა"}
      </Button>
      {error && <Notice>{error}</Notice>}
    </div>
  );
}
