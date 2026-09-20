import { NextResponse } from "next/server";
import { getUidFromRequest, hasAccount } from "@/lib/server/auth";
import { ContactLimitError, getContactPhone } from "@/lib/server/community";

/* ==========================================================================
   საკონტაქტო ნომერი, მხოლოდ ავტორიზებულს.

   რატომ ცალკე მარშრუტი და არა გვერდის ველი. თუ ნომერი სერვერზე დახატულ
   HTML-ში წავიდოდა და ბრაუზერი მას მხოლოდ დაწკაპუნებაზე აჩვენებდა, ეს
   დამალვა იქნებოდა და არა დაცვა: გვერდის კოდის დათვალიერება ან ერთი
   `curl` მას ისედაც წაიკითხავდა, სპამ-ბოტი კი სწორედ ასე კითხულობს.

   ავტორიზაცია აქ ორ საქმეს აკეთებს ერთდროულად. ბოტს ის ბარიერია, ხოლო
   მშობელს, რომელმაც უკვე იპოვა საჭირო ნივთი, ერთი ნაბიჯი: სწორედ ამიტომ
   ღილაკი გვერდიდან არსად არ გადაჰყავს და შესვლის შემდეგ ადამიანი იმავე
   განცხადებაზე რჩება.
   ========================================================================== */

export async function GET(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json(
      { error: "ნომრის სანახავად შედით სისტემაში" },
      { status: 401 }
    );
  }

  /* ნამდვილი ანგარიში და არა სტუმარი. ანონიმური ტოკენი ბოტისთვის ისეთივე
     იაფია, როგორც არაფერი: მისი დაშვება ბარიერს აზრს დაუკარგავდა.

     შემოწმება `hasAccount`-ში გადავიდა: ეს კოდი აქ პირველად დაიწერა და
     შემდეგ აღმოჩნდა, რომ ვენდორის განაცხადსა და დაფაზე ჩაწერას ზუსტად
     იგივე სჭირდებოდა, მაგრამ არ ჰქონდა. */
  if (!(await hasAccount(uid))) {
    return NextResponse.json(
      { error: "ნომრის სანახავად შექმენით ანგარიში" },
      { status: 403 }
    );
  }

  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id) {
    return NextResponse.json(
      { error: "განცხადება მითითებული არ არის" },
      { status: 400 }
    );
  }

  try {
    const phone = await getContactPhone(uid, id);
    if (!phone) {
      return NextResponse.json(
        { error: "განცხადება აღარ არის აქტიური" },
        { status: 404 }
      );
    }
    return NextResponse.json({ phone });
  } catch (error) {
    /* 429 და არა 400: ეს მოთხოვნა სწორია, უბრალოდ ძალიან ბევრჯერ მოვიდა.
       ტექსტი პირდაპირ ეკრანზე გამოსატანია და ამბობს, როდის განახლდება. */
    if (error instanceof ContactLimitError) {
      return NextResponse.json({ error: error.message }, { status: 429 });
    }
    console.error("getContactPhone failed", error);
    return NextResponse.json({ error: "ნომერი ვერ ჩაიტვირთა" }, { status: 500 });
  }
}
