import {
  createECDH,
  createHmac,
  createPrivateKey,
  createCipheriv,
  randomBytes,
  sign,
} from "node:crypto";

/* ==========================================================================
   Web push, ოქმის დონე.

   ორი სტანდარტი ერთად:

   RFC 8291 (Message Encryption): შეტყობინების ტექსტს **ჩვენ** ვშიფრავთ
   ისე, რომ push სერვისმა (Google, Mozilla, Apple) მისი წაკითხვა ვერ
   შეძლოს. გასაღები მხოლოდ მიმღებ ბრაუზერს აქვს.

   RFC 8292 (VAPID): ხელმოწერა, რომლითაც push სერვისს ვუმტკიცებთ, რომ
   გაგზავნა ჩვენგან მოდის. მის გარეშე ნებისმიერს შეეძლებოდა მოპარული
   მისამართით შეტყობინების გაგზავნა.

   **რატომ არ არის აქ ბიბლიოთეკა.** `web-push` სტანდარტული არჩევანია და
   MPL-2.0-ია, ანუ პროექტის გადაცემას ის რეალურად არ ზღუდავს. მაგრამ ამ
   პროექტს უკვე აქვს ამაზე პასუხი: ფოსტაზე Resend სწორედ იმიტომ აირჩა,
   რომ „ერთი HTTP მოთხოვნაა: არც SDK, არც ახალი დამოკიდებულება". აქაც
   იგივეა, დანარჩენი კი კრიპტოგრაფიაა, რომელიც Node-ს ისედაც აქვს.
   ხელშეკრულების 4.3 მოითხოვს, რომ არაფერი ზღუდავდეს დამკვეთის
   საკუთრებას, და ნულოვანი დამოკიდებულება ამ კითხვას საერთოდ ხურავს.

   **რატომ არის ეს ფაილი ჩვეულებრივი JavaScript.** იგივე მიზეზი, რაც
   `search-tokens.mjs`-ს აქვს: ერთსა და იმავე კოდს იყენებს აპლიკაციაც და
   Node-ის სკრიპტიც. `push-check.mjs` ნამდვილ ბრაუზერს აგზავნინებს
   შეტყობინებას სწორედ ამ ფუნქციებით, ანუ ამოწმებს იმას, რაც პროდაქშენში
   მუშაობს, და არა მის ასლს. `server-only` აქ იმიტომ არ წერია, რომ ის
   სკრიპტიდან იმპორტს ტეხს; გასაღებები კი არგუმენტად მოდის და არა
   გარემოდან, ანუ ამ ფაილს თავისით ვერაფერს გააგზავნის.
   ========================================================================== */

/** რამდენ ხანს ინახოს push სერვისმა, თუ მოწყობილობა გამორთულია */
const TTL_SECONDS = 24 * 60 * 60;

/** პასუხის ლოდინის ჭერი, იგივე მიზეზით რაც ფოსტაზე */
const TIMEOUT_MS = 8000;

function toBase64Url(data) {
  return data.toString("base64url");
}

function fromBase64Url(value) {
  return Buffer.from(value, "base64url");
}

/**
 * HKDF, ორი ნაბიჯი.
 *
 * Node-ს `hkdf` აქვს, მაგრამ ის callback-ზეა და აქ სამჯერ გვჭირდება,
 * ამიტომ ორი HMAC უფრო მოკლეა და უფრო ცხადიც: სტანდარტში ზუსტად ასე
 * წერია.
 */
function hkdf(salt, ikm, info, length) {
  const prk = createHmac("sha256", salt).update(ikm).digest();
  const output = createHmac("sha256", prk)
    .update(Buffer.concat([info, Buffer.from([1])]))
    .digest();
  return output.subarray(0, length);
}

/**
 * შეტყობინების დაშიფვრა (RFC 8291, aes128gcm).
 *
 * მოკლედ რა ხდება: ვქმნით ერთჯერად გასაღებთა წყვილს, ბრაუზერის საჯარო
 * გასაღებთან ერთად ვიღებთ საერთო საიდუმლოს, მისგან ვაწარმოებთ შიფრის
 * გასაღებსა და nonce-ს, და ტექსტს ვშიფრავთ. შედეგის თავში მიდის ის, რაც
 * ბრაუზერს იმავე გასაღების აღსადგენად სჭირდება.
 */
export function encryptPayload(subscription, plaintext, fixed) {
  const userPublic = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);

  /* `fixed` მხოლოდ შემოწმებისთვისაა და პროდაქშენში არასდროს გადმოეცემა.
     დაშიფვრა შემთხვევითობაზეა აგებული, ანუ შედეგი ყოველ ჯერზე სხვაა და
     მისი სისწორის დამტკიცება ჩვეულებრივი შედარებით შეუძლებელია. RFC 8291
     სწორედ ამისთვის აქვეყნებს ფიქსირებულ მაგალითს: იმავე გასაღებებითა და
     მარილით შედეგი ბაიტამდე ცნობილია. ეს ერთადერთი გზაა, დაშიფვრის
     სისწორე ქსელის გარეშე დამტკიცდეს. */
  const ephemeral = createECDH("prime256v1");
  if (fixed?.ephemeralPrivate) {
    ephemeral.setPrivateKey(fromBase64Url(fixed.ephemeralPrivate));
  } else {
    ephemeral.generateKeys();
  }
  const serverPublic = ephemeral.getPublicKey();
  const sharedSecret = ephemeral.computeSecret(userPublic);

  const salt = fixed?.salt ? fromBase64Url(fixed.salt) : randomBytes(16);

  /* პირველი წარმოება საერთო საიდუმლოს „ამ ორ მხარეს" აბამს: info-ში
     ორივე საჯარო გასაღები წერია, ანუ სხვა მიმღებისთვის დაშიფრული
     შეტყობინება ვერ გამოდგება. */
  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0"),
    userPublic,
    serverPublic,
  ]);
  const ikm = hkdf(authSecret, sharedSecret, keyInfo, 32);

  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);

  /* 0x02 ნიშნავს „ეს ბოლო ჩანაწერია". ერთ შეტყობინებას ერთი ჩანაწერი
     აქვს, ანუ ის ყოველთვის ბოლოა. */
  const padded = Buffer.concat([plaintext, Buffer.from([2])]);

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(padded),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  /* სათაური: მარილი, ჩანაწერის ზომა, საჯარო გასაღების სიგრძე და თავად
     გასაღები. ბრაუზერი ამით აღადგენს იმავე შიფრის გასაღებს. */
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096, 0);
  const header = Buffer.concat([
    salt,
    recordSize,
    Buffer.from([serverPublic.length]),
    serverPublic,
  ]);

  return Buffer.concat([header, ciphertext]);
}

/**
 * VAPID ხელმოწერა (RFC 8292).
 *
 * JWT, რომელიც ამბობს: ეს გაგზავნა ჩვენგან მოდის, აი საკონტაქტო
 * მისამართი, და ვადა ამდენია. push სერვისი მას ჩვენივე საჯარო გასაღებით
 * ამოწმებს.
 */
export function vapidAuthorization(endpoint, keys) {
  const audience = new URL(endpoint).origin;
  const header = toBase64Url(
    Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" }))
  );
  const claims = toBase64Url(
    Buffer.from(
      JSON.stringify({
        aud: audience,
        /* 12 საათი. სტანდარტი 24-ს უშვებს, მაგრამ მოკლე ვადა ნიშნავს,
           რომ გადაჭერილი ხელმოწერა დიდხანს არ გამოადგებათ. */
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: keys.subject,
      })
    )
  );

  const signingInput = `${header}.${claims}`;

  /* პრივატული გასაღები ნედლი 32 ბაიტია, Node-ს კი სტრუქტურა სჭირდება.
     JWK ის ერთადერთი ფორმაა, რომელშიც ორივე ნაწილი პირდაპირ ეწერება. */
  const publicBytes = fromBase64Url(keys.publicKey);
  const key = createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: toBase64Url(publicBytes.subarray(1, 33)),
      y: toBase64Url(publicBytes.subarray(33, 65)),
      d: keys.privateKey,
    },
    format: "jwk",
  });

  /* `ieee-p1363` და არა DER: JWT-ს ხელმოწერა ორი რიცხვის მარტივი
     შეერთებით სჭირდება და DER-ის გარსი მას ტეხს. */
  const signature = sign("sha256", Buffer.from(signingInput), {
    key,
    dsaEncoding: "ieee-p1363",
  });

  return `vapid t=${signingInput}.${toBase64Url(signature)}, k=${keys.publicKey}`;
}

/**
 * ერთი შეტყობინება ერთ მოწყობილობაზე.
 *
 * აბრუნებს `"ok"`, `"gone"` ან `"failed"`. `gone` ცალკეა და ეს
 * არსებითია: ის ნიშნავს, რომ ბრაუზერმა გამოწერა გააუქმა (ნებართვა
 * გამორთეს, აპლიკაცია წაშალეს). ასეთი ჩანაწერი უნდა წაიშალოს, თორემ
 * ისინი გროვდება და ყოველი შეტყობინება სულ უფრო მეტ უშედეგო მოთხოვნას
 * აგზავნის.
 *
 * არასდროს აგდებს შეცდომას, ფოსტის ანალოგიით: push დამხმარე არხია და
 * მისი ჩავარდნა ვერაფერს გააუქმებს.
 */
export async function deliverPush(subscription, payload, keys) {
  try {
    const body = encryptPayload(
      subscription,
      Buffer.from(JSON.stringify(payload))
    );

    const response = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        Authorization: vapidAuthorization(subscription.endpoint, keys),
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(TTL_SECONDS),
        /* `high` ნიშნავს, რომ ტელეფონმა ის ძილშიც მიიღოს. ჩვენი
           შეტყობინებები იშვიათი და საქმიანია, ანუ დაყოვნება მათ აზრს
           უკარგავს. */
        Urgency: "high",
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (response.status === 404 || response.status === 410) return "gone";
    if (!response.ok) {
      console.error("push failed", response.status, await response.text());
      return "failed";
    }
    return "ok";
  } catch (error) {
    console.error("push failed", error);
    return "failed";
  }
}
