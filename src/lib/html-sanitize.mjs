/* ==========================================================================
   HTML-ის გაფილტვრა ნებადართულთა სიით.

   ბლოგის ტექსტი ერთადერთი ადგილია პროექტში, სადაც ბაზიდან წაკითხული სტრიქონი
   მარკირებად იქცევა (`dangerouslySetInnerHTML`). ყველა დანარჩენი ტექსტი React-ს
   გადის და ის ისედაც ეკრანავს.

   რას იცავს ეს ფაილი და რას არა. ტექსტს მხოლოდ ადმინი წერს და ჩაწერა მხოლოდ
   სერვერის მარშრუტიდან ხდება, ანუ „უცხო თავს გვესხმის" აქ მთავარი საფრთხე
   არაა. მთავარი საფრთხე ყოველდღიურია: Word-იდან ან სხვა საიტიდან ჩასმული
   ტექსტი მოაქვს `<span style>`, `<font>`, `class`-ები და ხანდახან `<script>`-იც,
   რაც დიზაინის სისტემას ჩუმად აუქმებს. ორივეს ერთი და იგივე პასუხი აქვს:
   გამოტოვდეს მხოლოდ ის, რისი აწყობაც ჩვენს რედაქტორს შეუძლია, დანარჩენი კი
   ჩამოცილდეს.

   რატომ ჩვენი და არა ბიბლიოთეკა. `dompurify` ნამდვილ DOM-ს ითხოვს (სერვერზე
   ეს `jsdom`-ია, ათეულობით პაკეტი ერთი ველისთვის), `sanitize-html` კი საკუთარ
   პარსერს მოათრევს. ჩვენი შემთხვევა ორივეზე ვიწროა: ნებადართული ტეგების სია
   ზუსტად ის თოთხმეტია, რასაც Tiptap-ის ჩვენი კონფიგურაცია აწყობს, და მეტს
   არასდროს გააკეთებს.

   რატომ `.mjs` და არა `.ts`: ზუსტად იმ მიზეზით, რითაც `push-protocol.mjs`.
   უსაფრთხოებაზე პასუხისმგებელი კოდი ისე უნდა შემოწმდეს, როგორც ნამდვილად
   მუშაობს. `blog-sanitize-check.mjs` სწორედ ამ ფაილს იმპორტავს და მასზე უშვებს
   XSS-ის ცნობილ ვექტორებს, და არა მის ასლს.
   ========================================================================== */

/**
 * ტეგები, რომლებიც გამოტოვდება.
 *
 * ზუსტად ის სია, რასაც რედაქტორი აწყობს. `h1` განზრახ არ არის: სტატიის
 * მთავარი სათაური გვერდის `h1`-ია და ტექსტში მეორე `h1` სტრუქტურას ტეხს,
 * რასაც Google ხედავს. `div` და `span` არც ერთი: ისინი მხოლოდ სხვა საიტიდან
 * ჩასმულ ტექსტთან ერთად მოდიან.
 */
const ALLOWED_TAGS = new Set([
  "p",
  "h2",
  "h3",
  "h4",
  "strong",
  "em",
  "s",
  "a",
  "ul",
  "ol",
  "li",
  "blockquote",
  "code",
  "pre",
  "br",
  "hr",
  "img",
]);

/** ტეგები, რომლებსაც შიგთავსიც უნდა წაერთვას და არა მხოლოდ ჩარჩო */
const DROP_WITH_CONTENT = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "template",
  "noscript",
  "svg",
  "math",
  "title",
  "textarea",
]);

/** ტეგები, რომლებსაც დამხურავი წყვილი არ აქვთ */
const VOID_TAGS = new Set(["br", "hr", "img"]);

/** თითოეულ ტეგზე დაშვებული ატრიბუტები. სხვა ყველა ჩამოცილდება */
const ALLOWED_ATTRS = {
  a: new Set(["href"]),
  img: new Set(["src", "alt"]),
  ol: new Set(["start"]),
};

/** მისამართის ნებადართული სქემები. სხვა სქემიანი ბმული მთლიანად იშლება */
const ALLOWED_SCHEMES = new Set(["http", "https", "mailto", "tel"]);

/**
 * ტექსტის ჭერი.
 *
 * Firestore-ის დოკუმენტის ზღვარი 1 MiB-ია და ამ ველის გვერდით სათაურიც უნდა
 * დაეტიოს. 200 000 სიმბოლო დაახლოებით 30 000 სიტყვაა, ანუ ბლოგის სტატიაზე
 * ათჯერ მეტი: ეს ჭერი ტექსტს არ ზღუდავს, ის შემთხვევით ჩასმულ ასეულ გვერდს
 * აჩერებს, სანამ ჩაწერა ბაზაზე ჩავარდება.
 */
export const MAX_HTML_LENGTH = 200_000;

/** დასახელებული ენტიტეტების მინიმალური ცხრილი მისამართის გასაშიფრად */
const NAMED_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  colon: ":",
  sol: "/",
  tab: "\t",
  newline: "\n",
};

/**
 * ენტიტეტების გაშიფვრა.
 *
 * მხოლოდ მისამართის შესამოწმებლად. ბრაუზერი `href="javascript&#58;alert(1)"`-ს
 * გაშიფრავს და გაუშვებს, ანუ სქემის შემოწმება გაშიფრულ ტექსტზე უნდა მოხდეს,
 * თორემ ერთი ენტიტეტი მთელ ფილტრს გვერდს უვლის.
 */
function decodeEntities(value) {
  return value.replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z]+);?/g, (match, body) => {
    if (body[0] === "#") {
      const hex = body[1] === "x" || body[1] === "X";
      const code = Number.parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return "";
      try {
        return String.fromCodePoint(code);
      } catch {
        return "";
      }
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named === undefined ? match : named;
  });
}

/**
 * მისამართის შემოწმება. `null` ნიშნავს „არ გამოტოვო".
 *
 * თეთრი სივრცე და კონტროლის სიმბოლოები ჯერ ცილდება: `java\nscript:` ბრაუზერში
 * ერთი სიტყვაა, რეგულარულ გამოსახულებაში კი ორი.
 */
function safeUrl(raw) {
  const decoded = decodeEntities(raw)
    /* ყველა თეთრი სივრცე და უხილავი სიმბოლო ცილდება და არა მხოლოდ კიდეებიდან:
       ნამდვილ მისამართში ისინი არ გვხვდება (სივრცე `%20`-ია), ხოლო გატეხილი
       `java\nscript:` ბრაუზერისთვის ერთი სიტყვაა. */
    .replace(
      /[\s\u0000-\u0020\u007f-\u00a0\u1680\u180e\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u206a-\u206f\u3000\ufeff]/g,
      ""
    );

  if (!decoded) return null;

  /* შედარებითი მისამართი: სქემა არ აქვს. სქემად ითვლება მხოლოდ ის `:`,
     რომელიც `/`-ზე, `?`-ზე და `#`-ზე ადრე დგება, თორემ `/a/b:c` სქემად
     ჩაითვლებოდა. */
  const colon = decoded.indexOf(":");
  const firstPathChar = decoded.search(/[/?#]/);
  const hasScheme = colon !== -1 && (firstPathChar === -1 || colon < firstPathChar);

  if (!hasScheme) {
    /* `//evil.com` სქემის გარეშეა, მაგრამ ბრაუზერი მას გარე მისამართად
       კითხულობს. ჩვენი ტექსტში შედარებითი ბმული ყოველთვის ერთი `/`-ით,
       `#`-ით ან ასოთი იწყება. */
    if (decoded.startsWith("//")) return null;
    return decoded;
  }

  const scheme = decoded.slice(0, colon).toLowerCase();
  if (!/^[a-z][a-z0-9+.-]*$/.test(scheme)) return null;
  return ALLOWED_SCHEMES.has(scheme) ? decoded : null;
}

/**
 * სურათის მისამართის შემოწმება.
 *
 * მხოლოდ ჩვენი Cloudinary. სხვა საიტიდან ჩასმული სურათი ან ერთ დღეს გაქრება,
 * ან იმ საიტს ეუბნება, ვინ კითხულობს ჩვენს ბლოგს (`<img>` მისამართზე
 * მოთხოვნაა), ან ორივე. ატვირთვა რედაქტორშივეა, ანუ სწორი გზა უკეთესია.
 */
function safeImageSrc(raw, cloudName) {
  const url = safeUrl(raw);
  if (!url) return null;
  const prefix = `https://res.cloudinary.com/${cloudName}/`;
  return cloudName && url.startsWith(prefix) ? url : null;
}

/** ტექსტის ეკრანირება: მხოლოდ ის, რაც მარკირებას ტეხს */
function escapeText(value) {
  return value.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** ატრიბუტის მნიშვნელობის ეკრანირება */
function escapeAttr(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * სად მთავრდება ტეგი.
 *
 * `indexOf(">")` აქ არასწორია და ეს ფილტრის ხვრელი იყო: ბრჭყალებში ჩასმულ
 * ატრიბუტში `>` ჩვეულებრივი სიმბოლოა, ანუ `<a href="data:text/html,<b>x</b>">`
 * პირველივე `>`-ზე „მთავრდებოდა" და ტეგის ნარჩენი ტექსტად იღვრებოდა გვერდზე.
 * ბრაუზერი ბრჭყალებს ითვლის და ჩვენც ისე უნდა ვითვლიდეთ, თორემ ორი პარსერი
 * ერთსა და იმავე ტექსტს სხვადასხვანაირად კითხულობს, და სწორედ ეს განსხვავებაა
 * ის ადგილი, სადაც გაფილტვრა გვერდს უვლის თავს.
 *
 * დაუხურავი ბრჭყალი `-1`-ს აბრუნებს, ანუ დარჩენილი ტექსტი მთლიანად ცილდება.
 * ეს განზრახ მკაცრია: ასეთი მარკირება ჩვენი რედაქტორიდან არ მოდის.
 */
function findTagEnd(source, from) {
  let quote = "";
  for (let k = from; k < source.length; k++) {
    const ch = source[k];
    if (quote) {
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ">") return k;
  }
  return -1;
}

/** ატრიბუტების ამოკითხვა ღია ტეგიდან */
function parseAttrs(source) {
  const attrs = [];
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    attrs.push([match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? ""]);
  }
  return attrs;
}

/**
 * გაფილტვრა.
 *
 * ნებადართული ტეგი გამოდის გაფილტრული ატრიბუტებით, აკრძალული ტეგი ცილდება
 * შიგთავსის შენახვით (ანუ `<span>ტექსტი</span>` ტექსტად რჩება), ხოლო
 * `DROP_WITH_CONTENT`-ის ტეგი შიგთავსთან ერთად ქრება.
 *
 * @param {string} html რედაქტორის ნედლი გამონატანი
 * @param {string} [cloudName] Cloudinary-ის ანგარიში. მის გარეშე სურათი არ გაივლის
 * @returns {string}
 */
export function sanitizeHtml(html, cloudName = "") {
  if (typeof html !== "string" || !html) return "";

  const input = html.slice(0, MAX_HTML_LENGTH);
  const out = [];
  /** ღია ტეგების დასტა: ბოლოს დაუხურავი ტეგები ჩვენ უნდა დავხუროთ */
  const stack = [];
  let i = 0;

  while (i < input.length) {
    const lt = input.indexOf("<", i);
    if (lt === -1) {
      out.push(escapeText(input.slice(i)));
      break;
    }
    if (lt > i) out.push(escapeText(input.slice(i, lt)));

    // კომენტარი
    if (input.startsWith("<!--", lt)) {
      const end = input.indexOf("-->", lt + 4);
      i = end === -1 ? input.length : end + 3;
      continue;
    }
    // დეკლარაცია (`<!doctype`, `<![CDATA[`)
    if (input.startsWith("<!", lt) || input.startsWith("<?", lt)) {
      const end = input.indexOf(">", lt + 2);
      i = end === -1 ? input.length : end + 1;
      continue;
    }

    const gt = findTagEnd(input, lt + 1);
    if (gt === -1) {
      /* დაუმთავრებელი ტეგი. ტექსტად გამოტანა ნიშნავდა, რომ `<img src=x
         onerror=...` ეკრანზე გამოჩნდებოდა, ამიტომ უბრალოდ ჩამოვჭრით. */
      break;
    }

    const inner = input.slice(lt + 1, gt);
    const closing = inner[0] === "/";
    const nameMatch = /^\/?\s*([a-zA-Z][a-zA-Z0-9-]*)/.exec(inner);

    if (!nameMatch) {
      /* `2 < 3` ან `<>`: ეს ტეგი არაა, ტექსტია.

         გამოდის მხოლოდ ერთი სიმბოლო და კითხვა `lt + 1`-იდან გრძელდება.
         `gt`-მდე ყველაფრის ტექსტად გამოტანა ნიშნავდა, რომ „2 < 3</p>"-ში
         ნამდვილი `</p>` ტექსტში ჩაიყლაპებოდა და აბზაცი დაუხურავი დარჩებოდა:
         ერთი ნაკლებობის ნიშანი სტატიის დანარჩენ სტრუქტურას ტეხდა. */
      out.push("&lt;");
      i = lt + 1;
      continue;
    }

    const name = nameMatch[1].toLowerCase();
    i = gt + 1;

    if (DROP_WITH_CONTENT.has(name)) {
      if (!closing) {
        /* შიგთავსიც მიდის. დამხურავს ვეძებთ ტექსტში და არა დასტაში:
           `<script>` შიგნით `<` ჩვეულებრივი სიმბოლოა. */
        const close = new RegExp(`</\\s*${name}\\s*>`, "i");
        const rest = input.slice(i);
        const found = close.exec(rest);
        i = found ? i + found.index + found[0].length : input.length;
      }
      continue;
    }

    if (!ALLOWED_TAGS.has(name)) {
      // ჩარჩო ცილდება, შიგთავსი რჩება
      continue;
    }

    if (closing) {
      if (VOID_TAGS.has(name)) continue;
      /* დამხურავი, რომელსაც ღია წყვილი არ აქვს, უბრალოდ იგნორირდება.
         დასტაში ჩაღრმავება იმისთვის, რომ `<em><strong></em>` შემთხვევაში
         ორივე დაიხუროს და გვერდის დანარჩენი ნაწილი არ დაიმახინჯოს. */
      const at = stack.lastIndexOf(name);
      if (at === -1) continue;
      for (let k = stack.length - 1; k >= at; k--) out.push(`</${stack[k]}>`);
      stack.length = at;
      continue;
    }

    // ღია ტეგი: ატრიბუტების გაფილტვრა
    const allowed = ALLOWED_ATTRS[name];
    const parts = [name];
    if (allowed) {
      const attrSource = inner.slice(nameMatch[0].length).replace(/\/\s*$/, "");
      for (const [attr, value] of parseAttrs(attrSource)) {
        if (!allowed.has(attr)) continue;
        if (attr === "href") {
          const url = safeUrl(value);
          if (url) parts.push(`href="${escapeAttr(url)}"`);
          continue;
        }
        if (attr === "src") {
          const url = safeImageSrc(value, cloudName);
          if (url) parts.push(`src="${escapeAttr(url)}"`);
          continue;
        }
        if (attr === "start") {
          const n = Number.parseInt(value, 10);
          if (Number.isFinite(n) && n > 0 && n < 10_000) parts.push(`start="${n}"`);
          continue;
        }
        parts.push(`${attr}="${escapeAttr(value)}"`);
      }
    }

    /* სურათი მისამართის გარეშე აზრს კარგავს და გვერდზე გატეხილ ხატულად ჩანს */
    if (name === "img" && !parts.some((part) => part.startsWith("src="))) continue;

    /* გარე ბმული ახალ ფანჯარაში და `noopener`-ით. `rel` ატრიბუტების სიაში
       განზრახ არ არის: ჩვენ მას თავად ვწერთ და არა რედაქტორიდან ვიღებთ,
       ანუ მისი დაკარგვა შეუძლებელია. */
    if (name === "a") {
      const href = parts.find((part) => part.startsWith("href="));
      if (!href) continue;
      if (/^href="https?:/.test(href)) {
        parts.push('target="_blank"', 'rel="noopener nofollow"');
      }
    }

    if (VOID_TAGS.has(name)) {
      out.push(`<${parts.join(" ")} />`);
    } else {
      out.push(`<${parts.join(" ")}>`);
      stack.push(name);
    }
  }

  // დაუხურავი ტეგები
  for (let k = stack.length - 1; k >= 0; k--) out.push(`</${stack[k]}>`);

  return out.join("");
}

/**
 * ტექსტი მარკირების გარეშე.
 *
 * ორ ადგილას სჭირდება: კითხვის დროის დათვლაზე და ავტომატურ ანოტაციაზე.
 * ორივეს ტეგები არ სჭირდება, `<p>ა</p><p>ბ</p>` კი გაწებების გარეშე
 * „აბ"-ს მოგცემს, ანუ სიტყვების რიცხვიც ცდება.
 */
export function htmlToText(html) {
  if (typeof html !== "string") return "";
  return decodeEntities(
    html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]*>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * კითხვის დრო წუთებში.
 *
 * 180 სიტყვა წუთში და არა ინგლისურისთვის ჩვეული 220: ქართული სიტყვა უფრო
 * გრძელია და ტექსტი ნელა იკითხება. ყოველთვის მინიმუმ ერთი წუთი, რადგან
 * „0 წუთი" ეკრანზე შეცდომად ჩანს.
 */
export function readingMinutes(html) {
  const words = htmlToText(html).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}
