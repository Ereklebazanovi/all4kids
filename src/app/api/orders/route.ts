import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { CheckoutError, createOrder, type CheckoutInput } from "@/lib/server/orders";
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
  if (!isValidEmail(email)) {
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
    return NextResponse.json(result);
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
