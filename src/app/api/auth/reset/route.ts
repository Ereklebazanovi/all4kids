import { NextResponse } from "next/server";
import { ResetLimitError, sendResetEmail } from "@/lib/server/password-reset";

/* ==========================================================================
   პაროლის აღდგენის მოთხოვნა.

   ერთადერთი მარშრუტი პროექტში, რომელიც ავტორიზაციის გარეშე აგზავნის
   წერილს, და სწორედ ამიტომ არის ჭერი `password-reset.ts`-ში სავალდებულო
   და არა სასურველი.

   პასუხი განზრახ ყოველთვის ერთია: „თუ ასეთი ანგარიში არსებობს, წერილი
   გაგზავნილია". არსებულ და არარსებულ მისამართზე ერთნაირი პასუხი ერთადერთი
   რამაა, რაც ამ ფორმას ანგარიშების სიის შესამოწმებელ იარაღად ქცევისგან
   იცავს.
   ========================================================================== */

/** უხეში ფორმატის შემოწმება. ნამდვილ ვალიდაციას Firebase აკეთებს */
function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

export async function POST(request: Request) {
  let email = "";
  try {
    const body = (await request.json()) as { email?: unknown };
    email = typeof body.email === "string" ? body.email.trim() : "";
  } catch {
    return NextResponse.json({ error: "მოთხოვნა არასწორია" }, { status: 400 });
  }

  /* ფორმატის შეცდომა ღიად ითქმება: ეს ბეჭდვითი შეცდომაა, რომელსაც ადამიანი
     თავად ასწორებს, და ანგარიშის არსებობაზე ის არაფერს ამბობს. */
  if (!looksLikeEmail(email)) {
    return NextResponse.json({ error: "ელფოსტის ფორმატი არასწორია" }, { status: 400 });
  }

  try {
    await sendResetEmail(email);
  } catch (caught) {
    /* დღიური ჭერი სისტემის მდგომარეობაა და არა ამ მისამართის თვისება, ანუ
       მისი ხმამაღლა თქმა არაფერს ამხელს. მისამართობრივი ჭერი პირიქით,
       `sendResetEmail`-შივე ჩუმად გადის. */
    if (caught instanceof ResetLimitError) {
      return NextResponse.json({ error: caught.message }, { status: 429 });
    }
    console.error("password reset failed", caught);
    return NextResponse.json(
      { error: "წერილის გაგზავნა ვერ მოხერხდა. სცადეთ ცოტა ხანში." },
      { status: 502 }
    );
  }

  return NextResponse.json({ ok: true });
}
