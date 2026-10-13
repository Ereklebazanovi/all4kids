import { collection, getDocsFromServer, limit as fbLimit, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase/clientApp";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { PANEL_LIMIT } from "@/lib/panel-limits";
import type { SearchMiss } from "@/types";

/* ==========================================================================
   ძებნის ჩიხები ადმინის პანელისთვის.

   მხოლოდ წაკითხვა და ეს არ არის დაუდევრობა: ჩაწერას კატალოგის სერვერული
   გვერდი აკეთებს და `firestore.rules` ბრაუზერის ჩაწერას საერთოდ არ იღებს.
   წაშლაც განზრახ არ არის: სია თავისით სუფთავდება ღამის cron-ში
   (`sweepSearchMisses`), ხოლო ხელით წაშლა ადმინს იმის დამალვის საშუალებას
   მისცემდა, რაც სწორედ რომ სანახავია.
   ========================================================================== */

/**
 * ჩიხები სიხშირის მიხედვით.
 *
 * მხოლოდ `count`-ით ლაგდება და არა `count`-ითა და თარიღით: ორ ველზე
 * დალაგება ახალ კომპოზიციურ ინდექსს მოითხოვდა, ერთ ველზე კი Firestore-ის
 * ავტომატური ინდექსი ჰყოფნის. თარიღი სიაში ისედაც ჩანს.
 */
export async function getSearchMisses(): Promise<SearchMiss[]> {
  const snap = await getDocsFromServer(
    query(
      collection(db, COLLECTIONS.searchMisses),
      orderBy("count", "desc"),
      fbLimit(PANEL_LIMIT)
    )
  );

  return snap.docs.map(
    (d) => ({ ...(d.data() as Omit<SearchMiss, "id">), id: d.id })
  );
}
