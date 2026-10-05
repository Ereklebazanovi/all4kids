import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { startBogPayment } from "@/lib/server/bog";
import {
  applyPaymentResult,
  CheckoutError,
  createOrder,
  type CheckoutInput,
} from "@/lib/server/orders";
import { PHONE_ERROR, isValidPhone, phoneDigits } from "@/lib/phone";
import { EMAIL_ERROR, isValidEmail } from "@/lib/email";

export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid) {
    return NextResponse.json({ error: "ავტორიზაცია საჭიროა" }, { status: 401 });
  }

  let body: CheckoutInput;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "მოთხოვნა არასწორია" }, { status: 400 });
  }

  const name = body.customerName?.trim();
  /* შემოწმება ნედლ ტექსტზე ხდება და შენახვა ციფრებზე. პირიქით რომ იყოს,
     ათციფრიანი ნომერი ჯერ ცხრამდე ჩამოიჭრებოდა და მერე გაივლიდა. */
  const rawPhone = body.customerPhone ?? "";
  const phone = phoneDigits(rawPhone);
  const email = body.customerEmail?.trim() ?? "";
  const city = body.city?.trim();
  const address = body.deliveryAddress?.trim();
  if (!name || !phone || !city || !address || !Array.isArray(body.items)) {
    return NextResponse.json(
      { error: "შეავსეთ ყველა სავალდებულო ველი" },
      { status: 400 }
    );
  }

  /* კონტაქტი ბარიერია და არა ფორმალობა: სწორედ ამ ორი ველით მისწვდება
     ვენდორი მყიდველს მიტანის დასაზუსტებლად. ველიც ამოწმებს, მაგრამ ველი
     თავაზიანობაა, ეს კი ბარიერი: მოთხოვნა პირდაპირაც იგზავნება. */
  if (!isValidPhone(rawPhone)) {
    return NextResponse.json({ error: PHONE_ERROR }, { status: 400 });
  }
  /* ელფოსტა არჩევითია: ქვითარი და შეკვეთის ბმული SMS-ით მიდის. ჩაწერილი
     კი სწორი უნდა იყოს, თორემ ქვითარი არარსებულ მისამართზე წავა. */
  if (email && !isValidEmail(email)) {
    return NextResponse.json({ error: EMAIL_ERROR }, { status: 400 });
  }

  try {
    const result = await createOrder(uid, {
      items: body.items.map((i) => ({
        productId: String(i.productId),
        quantity: Number(i.quantity),
      })),
      customerName: name,
      customerPhone: phone,
      customerEmail: email,
      city,
      deliveryAddress: address,
      deliveryNote: body.deliveryNote?.trim(),
      termsAccepted: body.termsAccepted === true,
    });

    /* სატესტო რეჟიმში მყიდველი ჩვენს იმიტაციის გვერდზე მიდის
       (`/checkout/pay/[id]`), ბანკთან კი არაფერი იგზავნება. e2e
       შემოწმებები სწორედ ამ რეჟიმზე დგას: ისინი ნამდვილ შეკვეთებს
       ქმნიან და ბარათი არ აქვთ. */
    if (process.env.PAYMENT_TEST_MODE === "true") {
      return NextResponse.json(result);
    }

    try {
      const { redirectUrl } = await startBogPayment(
        result.orderId,
        new URL(request.url).origin
      );
      return NextResponse.json({ ...result, redirectUrl });
    } catch (error) {
      /* ბანკმა გადახდა ვერ გახსნა, შეკვეთა კი უკვე შექმნილია და მარაგი
         დაკავებულია. ჩავარდნილად ვნიშნავთ, რომ მარაგი ახლავე დაბრუნდეს
         და არა 30 წუთის შემდეგ: სხვა მყიდველს ბოლო ერთეული ამ დროს
         „ამოწურულად" დახვდებოდა. შეტყობინება არავის მიდის, რადგან
         `applyPaymentResult` მათ მხოლოდ წარმატებაზე აგზავნის. */
      console.error("startBogPayment failed", result.orderId, error);
      await applyPaymentResult(result.orderId, false).catch((releaseError) =>
        console.error("release after BOG failure failed", result.orderId, releaseError)
      );
      return NextResponse.json(
        {
          error:
            "ბანკის გადახდის გვერდი ვერ გაიხსნა. შეკვეთა გაუქმდა და ნივთები კალათაშია, სცადეთ ხელახლა რამდენიმე წუთში.",
        },
        { status: 502 }
      );
    }
  } catch (error) {
    if (error instanceof CheckoutError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("createOrder failed", error);
    return NextResponse.json(
      { error: "შეკვეთის გაფორმება ვერ მოხერხდა" },
      { status: 500 }
    );
  }
}
