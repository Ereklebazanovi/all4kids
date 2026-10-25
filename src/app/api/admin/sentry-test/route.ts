import { NextResponse } from "next/server";
import { getUidFromRequest } from "@/lib/server/auth";
import { isSuperAdmin } from "@/lib/server/roles";

/**
 * შეცდომების თვალყურის შემოწმება: განზრახ შეცდომა, მხოლოდ ადმინისთვის.
 *
 * Sentry-ს გამართულობას სხვაგვარად მხოლოდ ნამდვილი ხარვეზი დაამტკიცებდა.
 * ეს მისამართი შეცდომას აგდებს და არ იჭერს, ანუ ის `onRequestError`-ით
 * Sentry-ში მიდის და ადმინის ელფოსტაზე გაფრთხილებას იწვევს. POST და არა
 * GET, რომ ბმულის გამხსნელმა ბოტმა ან წინასწარმა ჩატვირთვამ შემთხვევით არ
 * გაუშვას. ბაზას და ფულს არ ეხება.
 */
export async function POST(request: Request) {
  const uid = await getUidFromRequest(request);
  if (!uid || !(await isSuperAdmin(uid))) {
    return NextResponse.json({ error: "წვდომა აკრძალულია" }, { status: 403 });
  }
  throw new Error(`Sentry test: განზრახ შეცდომა ${new Date().toISOString()}`);
}
