/* ადმინისტრატორის დამატება და მოხსნა: `/api/admin/admins`.

   ეს მარშრუტი სრულ წვდომას გასცემს და ართმევს, ანუ აქ ყველაზე ძვირი
   შეცდომა ისაა, რომელიც არაფერს ტეხს: როლი არასწორ ადამიანს ენიჭება,
   არსებულ ანგარიშს პაროლი ჩუმად ეცვლება, ან ადმინი საკუთარ თავს კეტავს.
   სკრიპტი სამივეს ზომავს.

   სჭირდება build და სერვერი 3100-ზე.
   გაშვება: node --env-file=.env.local e2e-admins.mjs

   ნამდვილ ადმინებს „ახალი ადმინისტრატორის" შეტყობინება მიუვათ (და წერილიც,
   თუ სერვერზე `RESEND_API_KEY` დგას). ზარის ჩანაწერები ბოლოს იშლება. */
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth as adminGetAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { initializeApp as initClient } from "firebase/app";
import { getAuth, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { randomBytes } from "node:crypto";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3100";
const TAG = "[e2e]";
let passed = 0;
let failed = 0;

function check(label, ok, detail = "") {
  if (ok) {
    console.log(`  ok   ${label}`);
    passed += 1;
  } else {
    console.log(`  FAIL ${label}`);
    if (detail) console.log(`       ${detail}`);
    failed += 1;
  }
}

if (!getApps().length) {
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });
}
const adminAuth = adminGetAuth();
const db = getFirestore();

const clientAuth = getAuth(
  initClient(
    {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    },
    "admins"
  )
);

const rand = randomBytes(4).toString("hex");
const address = (who) => `e2e-admins-${who}-${rand}@example.com`;
const uids = [];

async function makeUser(who, role, password = "e2e-pass-123") {
  const email = address(who);
  const record = await adminAuth.createUser({ email, password });
  uids.push(record.uid);
  const now = Date.now();
  await db.collection("users").doc(record.uid).set({
    uid: record.uid,
    email,
    displayName: `${TAG} ${who}`,
    role,
    createdAt: now,
    updatedAt: now,
  });
  return { uid: record.uid, email, password };
}

async function tokenFor(email, password) {
  const cred = await signInWithEmailAndPassword(clientAuth, email, password);
  const token = await cred.user.getIdToken();
  await signOut(clientAuth);
  return token;
}

async function canSignIn(email, password) {
  try {
    await signInWithEmailAndPassword(clientAuth, email, password);
    await signOut(clientAuth);
    return true;
  } catch {
    return false;
  }
}

/* ყველა მისამართი, რომელიც მარშრუტს გადაეცა, ბოლოს იშლება, ჩავარდა თუ არა
   შემოწმება. ეს ერთხელ უკვე ღირდა: შუაში ჩავარდნილმა გაშვებამ ცოცხალ
   ბაზაში დატოვა superadmin, რომლის პაროლიც ამ ფაილში წერია. */
const attempted = new Set();

const grant = (token, body) => {
  if (body.email) attempted.add(body.email.trim().toLowerCase());
  return fetch(`${BASE}/api/admin/admins`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
};

const revoke = (token, uid) =>
  fetch(`${BASE}/api/admin/admins`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ uid }),
  });

const roleOf = async (uid) => (await db.collection("users").doc(uid).get()).data()?.role;

async function uidByEmail(email) {
  try {
    return (await adminAuth.getUserByEmail(email)).uid;
  } catch {
    return null;
  }
}

async function sweepAdminNotifications() {
  const admins = await db
    .collection("users")
    .where("role", "==", "superadmin")
    .limit(20)
    .get();
  let removed = 0;
  for (const admin of admins.docs) {
    const notes = await admin.ref
      .collection("notifications")
      .where("type", "in", ["admin.granted", "admin.revoked"])
      .limit(100)
      .get();
    for (const note of notes.docs) {
      if (!String(note.data().body ?? "").includes(TAG)) continue;
      await note.ref.delete();
      if (note.data().read === false) {
        await admin.ref.update({ unreadNotifications: FieldValue.increment(-1) });
      }
      removed += 1;
    }
  }
  return removed;
}

async function deleteUser(uid) {
  const ref = db.collection("users").doc(uid);
  const notes = await ref.collection("notifications").get();
  for (const note of notes.docs) await note.ref.delete();
  await ref.delete();
  await db.collection("vendors").doc(uid).delete();
  await adminAuth.deleteUser(uid).catch(() => {});
}

try {
  const admin = await makeUser("admin", "superadmin");
  const customer = await makeUser("customer", "customer");
  const shop = await makeUser("shop", "customer");
  await db.collection("vendors").doc(shop.uid).set({
    ownerUid: shop.uid,
    businessName: `${TAG} მაღაზია`,
    status: "pending",
  });

  const adminToken = await tokenFor(admin.email, admin.password);
  const customerToken = await tokenFor(customer.email, customer.password);

  console.log("\nბარიერი");
  {
    const target = address("by-customer");
    const res = await grant(customerToken, { email: target, password: "long-enough-1" });
    check("მყიდველი ადმინს ვერ ამატებს (403)", res.status === 403, `status ${res.status}`);
    check("ანგარიში არ შექმნილა", (await uidByEmail(target)) === null);

    const anon = await grant("garbage", { email: target, password: "long-enough-1" });
    check("ყალბი ტოკენი უარყოფილია (403)", anon.status === 403, `status ${anon.status}`);
  }

  console.log("\nახალი ანგარიში");
  const fresh = address("fresh");
  const freshPassword = "fresh-pass-12";
  {
    const res = await grant(adminToken, { email: fresh, name: `${TAG} ახალი`, password: "short" });
    check("მოკლე პაროლი უარყოფილია (400)", res.status === 400, `status ${res.status}`);
    check("მოკლე პაროლზე ანგარიში არ შექმნილა", (await uidByEmail(fresh)) === null);

    const none = await grant(adminToken, { email: address("nopass") });
    check("პაროლის გარეშე ახალი ანგარიში არ იქმნება (400)", none.status === 400);

    const bad = await grant(adminToken, { email: "not-an-address", password: freshPassword });
    check("არასწორი ელფოსტა უარყოფილია (400)", bad.status === 400);
  }
  {
    const res = await grant(adminToken, {
      email: `  ${fresh.toUpperCase()} `,
      name: `${TAG} ახალი`,
      password: freshPassword,
    });
    const data = await res.json();
    check("ადმინი ახალ ანგარიშს ქმნის (200)", res.status === 200, JSON.stringify(data));
    check("პასუხი ამბობს created: true", data.created === true);

    const uid = await uidByEmail(fresh);
    if (uid) uids.push(uid);
    check("ელფოსტა პატარა ასოებით და ჰარების გარეშე ჩაიწერა", uid !== null);
    check("როლი superadmin", uid && (await roleOf(uid)) === "superadmin");
    check("მითითებული პაროლით შესვლა მუშაობს", await canSignIn(fresh, freshPassword));

    if (uid) {
      const own = await db
        .collection("users").doc(uid).collection("notifications")
        .where("type", "==", "admin.granted").get();
      check("ახალ ადმინს მისალმება მიუვიდა", own.size === 1);
    }
    const told = await db
      .collection("users").doc(admin.uid).collection("notifications")
      .where("type", "==", "admin.granted").get();
    check(
      "მიმნიჭებელსაც მიუვიდა კვალი",
      told.docs.some((d) => String(d.data().body).includes(fresh))
    );

    const again = await grant(adminToken, { email: fresh, password: freshPassword });
    check("უკვე ადმინზე განმეორება 409-ია", again.status === 409, `status ${again.status}`);
  }

  console.log("\nარსებული ანგარიში");
  {
    const res = await grant(adminToken, { email: customer.email, password: "someone-elses-pw" });
    const data = await res.json();
    check("არსებულ მყიდველს როლი ენიჭება (200)", res.status === 200, JSON.stringify(data));
    check("პასუხი ამბობს created: false", data.created === false);
    check("როლი superadmin", (await roleOf(customer.uid)) === "superadmin");
    check("ძველი პაროლი ისევ მუშაობს", await canSignIn(customer.email, customer.password));
    check("ფორმაში აკრეფილი პაროლი არ ჩაიწერა", !(await canSignIn(customer.email, "someone-elses-pw")));
  }
  {
    const res = await grant(adminToken, { email: shop.email, password: "long-enough-1" });
    check("მაღაზიის მფლობელი უარყოფილია (409)", res.status === 409, `status ${res.status}`);
    check("მაღაზიის მფლობელის როლი უცვლელია", (await roleOf(shop.uid)) === "customer");
  }

  console.log("\nროლის მოხსნა");
  {
    /* `customer` ზემოთ უკვე ადმინი გახდა, ანუ მისი ტოკენი აქ სწორად
       გაივლიდა. ჩვეულებრივ მომხმარებლად მხოლოდ `shop` რჩება. */
    const shopToken = await tokenFor(shop.email, shop.password);
    const denied = await revoke(shopToken, admin.uid);
    check("მყიდველი როლს ვერ ხსნის (403)", denied.status === 403, `status ${denied.status}`);

    const self = await revoke(adminToken, admin.uid);
    check("საკუთარი როლის მოხსნა აკრძალულია (409)", self.status === 409, `status ${self.status}`);
    check("საკუთარი როლი ადგილზეა", (await roleOf(admin.uid)) === "superadmin");

    const missing = await revoke(adminToken, "");
    check("uid-ის გარეშე 400", missing.status === 400, `status ${missing.status}`);

    const notAdmin = await revoke(adminToken, shop.uid);
    check("არაადმინზე 409", notAdmin.status === 409, `status ${notAdmin.status}`);

    // ზემოთ დაწინაურებული მყიდველი
    const res = await revoke(adminToken, customer.uid);
    check("სხვა ადმინს როლი ეხსნება (200)", res.status === 200, `status ${res.status}`);
    check("როლი customer-ზე დაბრუნდა", (await roleOf(customer.uid)) === "customer");
    check("ანგარიში არ წაშლილა", await canSignIn(customer.email, customer.password));

    const own = await db
      .collection("users").doc(customer.uid).collection("notifications")
      .where("type", "==", "admin.revoked").get();
    check("მოხსნილს შეტყობინება მიუვიდა", own.size === 1);
    const told = await db
      .collection("users").doc(admin.uid).collection("notifications")
      .where("type", "==", "admin.revoked").get();
    check(
      "დარჩენილ ადმინს კვალი მიუვიდა",
      told.docs.some((d) => String(d.data().body).includes(customer.email))
    );

    const again = await revoke(adminToken, customer.uid);
    check("განმეორებითი მოხსნა 409-ია", again.status === 409, `status ${again.status}`);

    const exToken = await tokenFor(customer.email, customer.password);
    const locked = await grant(exToken, { email: address("after-revoke"), password: "long-enough-1" });
    check("მოხსნილი ადმინი ვეღარ ამატებს (403)", locked.status === 403, `status ${locked.status}`);

    /* კონსოლიდან დანიშნული ადმინი, რომელსაც მოქმედი მაღაზია აქვს:
       მოხსნისას ვენდორად უნდა დარჩეს და არა მყიდველად. */
    const owner = await makeUser("owner-admin", "superadmin");
    await db.collection("vendors").doc(owner.uid).set({
      ownerUid: owner.uid,
      businessName: `${TAG} მოქმედი მაღაზია`,
      status: "approved",
    });
    const shopRes = await revoke(adminToken, owner.uid);
    check("მაღაზიის მქონე ადმინს როლი ეხსნება (200)", shopRes.status === 200, `status ${shopRes.status}`);
    check("ის ვენდორად რჩება", (await roleOf(owner.uid)) === "vendor");
  }
} catch (error) {
  console.error(error);
  failed += 1;
} finally {
  for (const email of attempted) {
    const uid = await uidByEmail(email);
    if (uid && !uids.includes(uid)) uids.push(uid);
  }
  for (const uid of uids) await deleteUser(uid);
  const swept = await sweepAdminNotifications();
  console.log(`\nგასუფთავდა: ${uids.length} ანგარიში, ${swept} შეტყობინება ნამდვილ ადმინებთან`);
  console.log(`\n${passed} ok, ${failed} fail`);
  process.exitCode = failed ? 1 : 0;
}
