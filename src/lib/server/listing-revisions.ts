import "server-only";

import type { QueryDocumentSnapshot, Transaction } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/adminApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { adminUids, notify } from "@/lib/server/notify";
import type { ListingContent, ListingKind, RevisionRow } from "@/lib/listing-input";
import type { Vendor } from "@/types";

/* ==========================================================================
   დამტკიცებული ნივთის ცვლილება, რომელიც შემოწმებას ელოდება.

   ადრე სახელის, აღწერის, ფოტოს ან უსაფრთხოების გაფრთხილების შეცვლა
   დამტკიცებულ ნივთს მოდერაციაზე აბრუნებდა და დადასტურებამდე საიტიდან
   აქრობდა (28.07.2026). დაცვის მიზანი სწორი იყო: მაღაზიას შეეძლო სუფთა ნივთი
   დაემტკიცებინა და შემდეგ სხვა რამედ ექცია. ფასი კი ზედმეტი გამოდგა:
   ფოტოს დამატება გაყიდვად ნივთს აქრობდა, შაბათ-კვირას დღეებით, და მაღაზია
   ამას დასჯად აღიქვამდა (დამკვეთის მხრიდან შემჩნეული, 03.11.2026).

   ახლა საიტზე დამტკიცებული ვერსია რჩება და იყიდება, ახალი კი აქ ელოდება,
   ცალკე დოკუმენტში. ცალკე იმიტომ, რომ პროდუქტის დოკუმენტი ყველასთვის
   იკითხება (`allow read: if true`): იქ ჩაწერილი დაუმოწმებელი ტექსტი და
   ფოტო ნებისმიერს შეეძლო წაეკითხა, სანამ ადმინი ნახავდა. ეს კოლექცია
   ბრაუზერისთვის დახურულია, ვენდორიც და ადმინიც მას API-ით კითხულობენ.

   ნივთზე მხოლოდ `changesPendingAt` წერია, რომ მაღაზიის სიამ ბეჯი აჩვენოს
   ამ კოლექციის წაკითხვის გარეშე, ისევე როგორც `messageCount` მიმოწერაზე.
   ========================================================================== */

export type { ListingContent, ListingKind, RevisionRow };

export interface ListingRevision {
  kind: ListingKind;
  listingId: string;
  vendorId: string;
  content: ListingContent;
  /** პირველი გაგზავნა: დილის შეხსენება ყველაზე ძველ დაუმოწმებელს ითვლის */
  submittedAt: number;
  updatedAt: number;
}

/** რიგის ჭერი: ცვლილებები ერთეულებია და არა ათასები */
const REVISION_CAP = 100;

export class RevisionError extends Error {}

export function contentOf(
  kind: ListingKind,
  source: { name: string; description: string; images?: string[]; safetyWarning?: string }
): ListingContent {
  return {
    name: source.name,
    description: source.description,
    images: [...(source.images ?? [])],
    /* ძველ პროდუქტს ეს ველი საერთოდ არ აქვს: `?? ""`-ის გარეშე ყოველი
       ასეთი ნივთი პირველივე შენახვაზე უმიზეზოდ დადგებოდა რიგში */
    ...(kind === "products" ? { safetyWarning: source.safetyWarning ?? "" } : {}),
  };
}

export function sameContent(a: ListingContent, b: ListingContent): boolean {
  return (
    a.name === b.name &&
    a.description === b.description &&
    (a.safetyWarning ?? "") === (b.safetyWarning ?? "") &&
    a.images.length === b.images.length &&
    a.images.every((image, index) => image === b.images[index])
  );
}

export function revisionRef(kind: ListingKind, listingId: string) {
  return adminDb.collection(COLLECTIONS.listingRevisions).doc(`${kind}__${listingId}`);
}

/**
 * ცვლილების ჩაწერა ან მოხსნა, შენახვის ტრანზაქციის შიგნით.
 *
 * გამომძახებელს ცვლილება უკვე წაკითხული აქვს (`previous`), რადგან
 * ტრანზაქციაში ყველა წაკითხვა ჩაწერამდეა. თუ ვენდორმა შიგთავსი საიტის
 * ვერსიას დაუბრუნა, მომლოდინე ცვლილება იშლება: ფორმა მას ცვლილებით
 * იხსნება, ანუ ეს მისი გადაწყვეტილებაა და არა შემთხვევა.
 *
 * @returns `pending`: ელოდება თუ არა; `fresh`: ადმინს ეცნობოს თუ არა
 *   (ახალი ცვლილება, ან წინასგან განსხვავებული; იგივეს ხელახლა შენახვა
 *   მას არ აწუხებს); `submittedAt`: ნივთზე ჩასაწერი ნიშანი
 */
export function stageRevision(
  tx: Transaction,
  input: {
    kind: ListingKind;
    listingId: string;
    vendorId: string;
    live: ListingContent;
    proposed: ListingContent;
    previous: ListingRevision | null;
    now: number;
  }
): { pending: boolean; fresh: boolean; submittedAt: number | null } {
  const ref = revisionRef(input.kind, input.listingId);
  if (sameContent(input.live, input.proposed)) {
    if (input.previous) tx.delete(ref);
    return { pending: false, fresh: false, submittedAt: null };
  }
  const submittedAt = input.previous?.submittedAt ?? input.now;
  const revision: ListingRevision = {
    kind: input.kind,
    listingId: input.listingId,
    vendorId: input.vendorId,
    content: input.proposed,
    submittedAt,
    updatedAt: input.now,
  };
  tx.set(ref, revision);
  return {
    pending: true,
    fresh: !input.previous || !sameContent(input.previous.content, input.proposed),
    submittedAt,
  };
}

/** მომლოდინე ცვლილება ერთი ნივთისთვის, მხოლოდ მისი მაღაზიისთვის */
export async function readOwnRevision(
  kind: ListingKind,
  listingId: string,
  uid: string
): Promise<ListingContent | null> {
  const snap = await revisionRef(kind, listingId).get();
  if (!snap.exists) return null;
  const revision = snap.data() as ListingRevision;
  /* სხვისი ცვლილება არ არსებობს: ეს არ არის „აკრძალულია", რომელიც
     იმას გასცემდა, რომ ასეთი ნივთი და ცვლილება საერთოდ არის */
  return revision.vendorId === uid ? revision.content : null;
}

/**
 * ადმინის რიგი: ყველაზე ძველი წინ.
 *
 * წაშლილი ნივთის ცვლილება აქვე იშლება. ვენდორს ნივთის წაშლა ბრაუზერიდან
 * შეუძლია (`firestore.rules`), ანუ ამ მომენტს სერვერი ვერ ხედავს, და
 * ობოლი ჩანაწერი მრიცხველს სამუდამოდ გაზრდიდა.
 */
export async function listRevisions(kind: ListingKind, vendorId?: string): Promise<RevisionRow[]> {
  let query = adminDb.collection(COLLECTIONS.listingRevisions).where("kind", "==", kind);
  if (vendorId) query = query.where("vendorId", "==", vendorId);
  const snap = await query.limit(REVISION_CAP).get();
  if (snap.empty) return [];

  const revisions = snap.docs.map((doc) => doc.data() as ListingRevision);
  const listings = await adminDb.getAll(
    ...revisions.map((item) => adminDb.collection(kind).doc(item.listingId))
  );
  const vendorIds = [...new Set(revisions.map((item) => item.vendorId))];
  const vendors = await adminDb.getAll(
    ...vendorIds.map((id) => adminDb.collection(COLLECTIONS.vendors).doc(id))
  );
  const vendorName = new Map(
    vendors.map((doc) => [doc.id, (doc.exists ? (doc.data() as Vendor).businessName : "") || "მაღაზია"])
  );

  const rows: RevisionRow[] = [];
  const orphans: string[] = [];
  revisions.forEach((revision, index) => {
    const listing = listings[index];
    if (!listing.exists) {
      orphans.push(snap.docs[index].id);
      return;
    }
    const data = listing.data() as { name: string; description: string; images?: string[]; safetyWarning?: string; slug: string };
    rows.push({
      kind,
      listingId: revision.listingId,
      vendorId: revision.vendorId,
      vendorName: vendorName.get(revision.vendorId) ?? "მაღაზია",
      slug: data.slug,
      live: contentOf(kind, data),
      proposed: revision.content,
      submittedAt: revision.submittedAt,
    });
  });
  if (orphans.length > 0) {
    const batch = adminDb.batch();
    for (const id of orphans) batch.delete(adminDb.collection(COLLECTIONS.listingRevisions).doc(id));
    await batch.commit().catch((error) => console.error("orphan revisions cleanup failed", error));
  }
  return rows.sort((a, b) => a.submittedAt - b.submittedAt);
}

/** რამდენ ხანს ელოდება რიგში რამე, სანამ ადმინის დილის სიაში მოხვდება */
export const MODERATION_NUDGE_MS = 24 * 60 * 60 * 1000;
/** დილის სიის ტექსტში ამდენი მაგალითი, სრული ჩამონათვალი წერილშია */
const NUDGE_EXAMPLES = 3;

/**
 * ადმინის დილის სია მოდერაციაზე: ახალი ნივთები და ცვლილებები, რომლებიც
 * ერთ დღეზე მეტხანს ელოდება.
 *
 * ადმინი, რომელიც რიგს არ ხსნის, ზუსტად ის უმოქმედობაა, რომელიც სისტემამ
 * უნდა შეამჩნიოს (AGENTS.md): ახალი ნივთი საიტზე საერთოდ ვერ გამოდის,
 * ცვლილება კი მაღაზიას უსასრულოდ ელოდება. სია ყოველ დილით მეორდება,
 * სანამ რამე ელოდება, ისევე როგორც გაჭედილი შეკვეთების სია: ეს ადმინის
 * სამუშაო სიაა. ჭერიანი წაკითხვებია, ასაკი მეხსიერებაში ითვლება, რომ ახალი
 * ინდექსი არ დასჭირდეს.
 *
 * @param scope მხოლოდ ამ მაღაზიები და შეტყობინების გარეშე. ტესტისთვისაა:
 *   ნამდვილი ადმინი სატესტო ნივთზე დილის სიას არ უნდა იღებდეს.
 */
export async function nudgeModeration(
  scope?: { vendorIds: string[] }
): Promise<{ listings: number; changes: number }> {
  const olderThan = Date.now() - MODERATION_NUDGE_MS;
  const inScope = (vendorId: string) => !scope || scope.vendorIds.includes(vendorId);
  const [products, services, revisions] = await Promise.all([
    adminDb.collection(COLLECTIONS.products).where("status", "==", "pending").limit(REVISION_CAP).get(),
    adminDb.collection(COLLECTIONS.services).where("status", "==", "pending").limit(REVISION_CAP).get(),
    adminDb.collection(COLLECTIONS.listingRevisions).limit(REVISION_CAP).get(),
  ]);

  type Waiting = { kind: ListingKind; vendorId: string; listingId: string; name?: string; since: number; change: boolean };
  const waiting: Waiting[] = [];
  const pending = (kind: ListingKind) => (doc: QueryDocumentSnapshot) => {
    const data = doc.data() as { vendorId: string; name: string; updatedAt?: number; createdAt?: number };
    const since = data.updatedAt ?? data.createdAt ?? 0;
    if (inScope(data.vendorId) && since < olderThan) {
      waiting.push({ kind, vendorId: data.vendorId, listingId: doc.id, name: data.name, since, change: false });
    }
  };
  products.docs.forEach(pending("products"));
  services.docs.forEach(pending("services"));
  /* წაშლილი ნივთის ცვლილება სიაში არ უნდა მოხვდეს: ვენდორი ნივთს
     ბრაუზერიდან შლის და ცვლილება ობლად რჩება (იხ. `listRevisions`) */
  const staleRevisions = revisions.docs.filter((doc) => {
    const revision = doc.data() as ListingRevision;
    return inScope(revision.vendorId) && revision.submittedAt < olderThan;
  });
  const listings = staleRevisions.length
    ? await adminDb.getAll(
        ...staleRevisions.map((doc) => {
          const revision = doc.data() as ListingRevision;
          return adminDb.collection(revision.kind).doc(revision.listingId);
        })
      )
    : [];
  /* წაშლა ბოლომდე ელოდება: სერვერული ფუნქცია პასუხის შემდეგ შეიძლება
     გაჩერდეს, და დაუსრულებელი წაშლა ობოლს ხვალაც დატოვებდა */
  const orphans: Promise<unknown>[] = [];
  staleRevisions.forEach((doc, index) => {
    const revision = doc.data() as ListingRevision;
    if (listings[index].exists) {
      waiting.push({ ...revision, name: revision.content.name, since: revision.submittedAt, change: true });
    } else {
      orphans.push(doc.ref.delete().catch((error) => console.error("orphan revision cleanup failed", error)));
    }
  });
  await Promise.all(orphans);

  const counts = {
    listings: waiting.filter((item) => !item.change).length,
    changes: waiting.filter((item) => item.change).length,
  };
  if (waiting.length === 0 || scope) return counts;

  /* ადმინის შეტყობინება მაღაზიას ასახელებს (AGENTS.md): ასე ჩანს, ვის
     ელოდება, და სატესტო მაღაზიის `[e2e]` ნიშანიც ტექსტში ხვდება */
  const vendorIds = [...new Set(waiting.map((item) => item.vendorId))];
  const vendors = await adminDb.getAll(
    ...vendorIds.map((id) => adminDb.collection(COLLECTIONS.vendors).doc(id))
  );
  const shop = new Map(
    vendors.map((doc) => [doc.id, (doc.exists ? (doc.data() as Vendor).businessName : "") || "მაღაზია"])
  );
  const days = (since: number) => Math.max(1, Math.floor((Date.now() - since) / MODERATION_NUDGE_MS));
  const describe = (item: Waiting) =>
    `${shop.get(item.vendorId)}: „${item.name ?? ""}", ${item.change ? "ცვლილება" : "ახალი"}, ${days(item.since)} დღე`;
  waiting.sort((a, b) => a.since - b.since);
  const parts = [
    counts.listings ? `ახალი ნივთი: ${counts.listings}` : "",
    counts.changes ? `ცვლილება: ${counts.changes}` : "",
  ].filter(Boolean);
  const entry = {
    type: "admin.digest" as const,
    title: `მოდერაციას ელოდება: ${waiting.length}`,
    body: `${parts.join("; ")}. ახალი ნივთი შემოწმებამდე საიტზე არ ჩანს, ცვლილება მაღაზიას ელოდება. ყველაზე ძველი: ${waiting
      .slice(0, NUDGE_EXAMPLES)
      .map(describe)
      .join("; ")}.`,
    lines: waiting.map(describe),
    href: waiting.some((item) => item.kind === "products") ? "/admin/products" : "/admin/services",
  };
  await notify((await adminUids()).map((uid) => ({ uid, ...entry })));
  return counts;
}

/** შემოწმების წინ: ცვლილება ჯერ ისევ ელოდება? */
export async function readRevision(
  tx: Transaction,
  kind: ListingKind,
  listingId: string
): Promise<ListingRevision> {
  const snap = await tx.get(revisionRef(kind, listingId));
  if (!snap.exists) {
    throw new RevisionError("ეს ცვლილება უკვე განხილულია. განაახლეთ გვერდი.");
  }
  return snap.data() as ListingRevision;
}
