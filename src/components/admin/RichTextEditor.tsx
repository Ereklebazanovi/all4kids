"use client";

import { useCallback, useEffect } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import UploadWidget from "@/components/UploadWidget";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  Link2Off,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  TextCursorInput,
  Undo2,
} from "lucide-react";
import { cn } from "@/lib/cn";

/* ==========================================================================
   ბლოგის ტექსტური რედაქტორი (დანართი 2.1).

   რატომ Tiptap და არა ჩვენი კოდი. პროექტში დამოკიდებულება შეგნებულად ცოტაა და
   ორ ადგილას ბიბლიოთეკა განზრახ არ დაემატა (push-ის ოქმი, ფოსტა). იმ ორივე
   შემთხვევაში მიზეზი ერთი იყო: სტანდარტი ჩაყინულია და მას გამოქვეყნებული
   საკონტროლო მაგალითები აქვს, ანუ ჩვენი ასლი ნამდვილად სწორად მოწმდება.
   რედაქტორი საპირისპირო შემთხვევაა. `contentEditable` ბრაუზერების ყველაზე
   არათანმიმდევრული ნაწილია: კურსორის ქცევა, ჩასმა Word-იდან, გაუქმების
   ისტორია და ქართული კლავიატურის შემდგენი შემონატანი (IME) თითოეული ცალკე
   ჭაობია. ამის ხელით დაწერა კვირებია და ის მაინც ცუდად იმუშავებდა.

   ლიცენზია (ხელშეკრულების 4.3). Tiptap-ის ბირთვი და ყველა ის გაფართოება,
   რომელსაც აქ ვიყენებთ, MIT-ია, ისევე როგორც მთელი `prosemirror-*` ხე, რომელსაც
   ის მოაქვს: ორმოცდაექვსივე ახალი პაკეტი MIT-ია, ერთი გამონაკლისის გარეშე.
   ფასიანი მხოლოდ მათი ღრუბლოვანი მოდულებია (Comments, AI, Snapshots), რომლებიც
   არც შემოტანილია და არც საჭიროა. არც ლიცენზიის გასაღები, არც გარე მოთხოვნა
   გაშვების დროს: დამკვეთი პლატფორმას სრულად ფლობს და თავისუფლად გადასცემს.

   რაც აქ განზრახ არ არის: ცხრილები, ვიდეოს ჩაშენება, ფერები და შრიფტის ზომა.
   თითოეული ნიშნავს ახალ ნებადართულ ტეგს ან ატრიბუტს `html-sanitize.mjs`-ში და
   ერთ ხვრელს დიზაინის სისტემაში. ბლოგის სტატიას ისინი არ სჭირდება: მას
   სათაურები, აბზაცები, სიები, ბმულები და სურათები სჭირდება.
   ========================================================================== */

interface Props {
  value: string;
  onChange: (html: string) => void;
  /** მარკირების გარეშე სიგრძე. ფორმას მინიმუმის შესამოწმებლად სჭირდება */
  onTextLengthChange?: (length: number) => void;
}

/** ხელსაწყოს ღილაკი. ჩართული მდგომარეობა ფონით ჩანს და არა მხოლოდ ფერით */
function ToolButton({
  onClick,
  active,
  disabled,
  label,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={cn(
        "flex h-8 w-8 items-center justify-center rounded-md transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-40",
        active
          ? "bg-secondary-100 text-secondary-800"
          : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
      )}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-0.5 h-6 w-px shrink-0 bg-gray-200" />;
}

/**
 * სურათის აღწერა (`alt`).
 *
 * ჩვეულებრივ საიტზე ეს წვრილმანია, ბლოგზე კი არა. ბლოგი მთლიანად ძიებისთვის
 * დგას, Google კი სურათს სწორედ `alt`-ით კითხულობს: აღწერის გარეშე ფოტო მისთვის
 * ცარიელი ადგილია. იმავე ტექსტს კითხულობს ეკრანის წამკითხველიც, ანუ უსინათლო
 * მკითხველისთვის აღწერის გარეშე სურათი საერთოდ არ არსებობს.
 *
 * `prompt` და არა ჩვენი ფანჯარა, იმავე მიზეზით რითაც ბმულზე: ერთი ველია, ერთ
 * პანელში, რომელსაც მხოლოდ ადმინი ხედავს.
 *
 * ცარიელი პასუხი ნებადართულია და ეს შეცდომა არაა: წმინდა დეკორატიულ სურათს
 * `alt` არ სჭირდება და ცარიელი `alt` სწორედ ამას ეუბნება წამკითხველს.
 */
function askImageAlt(editor: Editor) {
  const current = (editor.getAttributes("image").alt as string | undefined) ?? "";
  const alt = window.prompt(
    "სურათის მოკლე აღწერა. ამას კითხულობს Google და ეკრანის წამკითხველი. ცარიელი დატოვეთ, თუ სურათი მხოლოდ დეკორატიულია.",
    current
  );
  if (alt === null) return;
  editor.chain().focus().updateAttributes("image", { alt: alt.trim() }).run();
}

function Toolbar({ editor }: { editor: Editor }) {
  /**
   * ბმულის დამატება.
   *
   * `prompt` და არა ჩვენი ფანჯარა: ეს ერთადერთი ველია, ერთადერთ პანელში,
   * რომელსაც მხოლოდ ადმინი ხედავს. საკუთარი მოდალი აქ ორმოცდაათი სტრიქონია
   * იმისთვის, რაც ბრაუზერს ისედაც აქვს.
   */
  const setLink = useCallback(() => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("ბმულის მისამართი", previous ?? "https://");

    // გაუქმება: ტექსტი ხელუხლებელი რჩება
    if (url === null) return;

    if (url.trim() === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }

    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: url.trim() })
      .run();
  }, [editor]);

  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-gray-200 bg-gray-50 px-2 py-1.5">
      <ToolButton
        label="მსხვილი"
        onClick={() => editor.chain().focus().toggleBold().run()}
        active={editor.isActive("bold")}
      >
        <Bold size={16} />
      </ToolButton>
      <ToolButton
        label="დახრილი"
        onClick={() => editor.chain().focus().toggleItalic().run()}
        active={editor.isActive("italic")}
      >
        <Italic size={16} />
      </ToolButton>
      <ToolButton
        label="გადახაზული"
        onClick={() => editor.chain().focus().toggleStrike().run()}
        active={editor.isActive("strike")}
      >
        <Strikethrough size={16} />
      </ToolButton>

      <Divider />

      {/* `h1` სიაში არ არის: სტატიის მთავარი სათაური გვერდის `h1`-ია და
          ტექსტში მეორე `h1` სტრუქტურას ტეხს. ფილტრიც მას არ გამოტოვებს. */}
      <ToolButton
        label="სათაური"
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        active={editor.isActive("heading", { level: 2 })}
      >
        <Heading2 size={16} />
      </ToolButton>
      <ToolButton
        label="ქვესათაური"
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        active={editor.isActive("heading", { level: 3 })}
      >
        <Heading3 size={16} />
      </ToolButton>

      <Divider />

      <ToolButton
        label="ნიშნებიანი სია"
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        active={editor.isActive("bulletList")}
      >
        <List size={16} />
      </ToolButton>
      <ToolButton
        label="დანომრილი სია"
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        active={editor.isActive("orderedList")}
      >
        <ListOrdered size={16} />
      </ToolButton>
      <ToolButton
        label="ციტატა"
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        active={editor.isActive("blockquote")}
      >
        <Quote size={16} />
      </ToolButton>
      <ToolButton
        label="კოდი"
        onClick={() => editor.chain().focus().toggleCode().run()}
        active={editor.isActive("code")}
      >
        <Code size={16} />
      </ToolButton>
      <ToolButton
        label="გამყოფი ხაზი"
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
      >
        <Minus size={16} />
      </ToolButton>

      <Divider />

      <ToolButton label="ბმული" onClick={setLink} active={editor.isActive("link")}>
        <Link2 size={16} />
      </ToolButton>
      <ToolButton
        label="ბმულის მოხსნა"
        onClick={() => editor.chain().focus().unsetLink().run()}
        disabled={!editor.isActive("link")}
      >
        <Link2Off size={16} />
      </ToolButton>

      {/* სურათის აღწერის შესწორება. მოქმედია მხოლოდ მაშინ, როცა კურსორი
          სურათზე დგას: ატვირთვისას აღწერას ისედაც ვეკითხებით, ეს კი იმ
          შემთხვევისთვისაა, როცა ადმინი მოგვიანებით ასწორებს ან ავსებს. */}
      <ToolButton
        label="სურათის აღწერა"
        onClick={() => askImageAlt(editor)}
        disabled={!editor.isActive("image")}
      >
        <TextCursorInput size={16} />
      </ToolButton>

      {/* სურათი პირდაპირ Cloudinary-ზე. სხვა ჰოსტიდან ჩასმულს ფილტრი
          ისედაც არ გამოტოვებს, ანუ ატვირთვა ერთადერთი გზაა.

          სრული მისამართი და არა იდენტიფიკატორი: `<img src>`-ს ის სჭირდება,
          და სწორედ ეს მისამართი მოწმდება `html-sanitize.mjs`-ში. */}
      <UploadWidget
        onUploaded={(asset) => {
          /* აღწერას ატვირთვისთანავე ვეკითხებით და არა მოგვიანებით.

             ცალკე ღილაკი ისედაც არსებობს, მაგრამ თუ კითხვა არავის დაუსვამს,
             პასუხიც არავის ეცოდინება: ბლოგი დაიწერება, სურათები აღწერის
             გარეშე დარჩება და ამას ვერავინ შეამჩნევს, სანამ ვინმე Google-ის
             შედეგებს არ გადახედავს. გამოტოვება Enter-ით შეიძლება. */
          editor.chain().focus().setImage({ src: asset.url }).run();
          askImageAlt(editor);
        }}
      >
        {(open) => (
          <ToolButton label="სურათი" onClick={open}>
            <ImagePlus size={16} />
          </ToolButton>
        )}
      </UploadWidget>

      <Divider />

      <ToolButton
        label="დაბრუნება"
        onClick={() => editor.chain().focus().undo().run()}
        disabled={!editor.can().undo()}
      >
        <Undo2 size={16} />
      </ToolButton>
      <ToolButton
        label="გამეორება"
        onClick={() => editor.chain().focus().redo().run()}
        disabled={!editor.can().redo()}
      >
        <Redo2 size={16} />
      </ToolButton>
    </div>
  );
}

export default function RichTextEditor({
  value,
  onChange,
  onTextLengthChange,
}: Props) {
  const editor = useEditor({
    /* Next-ის სერვერზე რენდერი აქ გამორთულია. `contentEditable` მხოლოდ
       ბრაუზერშია და ჩართული მდგომარეობაში ის კლიენტსა და სერვერს შორის
       განსხვავებას იწვევს (hydration mismatch). */
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        /* `h1` ტექსტში არ იშვება: სტატიის სათაური გვერდის `h1`-ია */
        heading: { levels: [2, 3, 4] },
        link: false,
      }),
      Link.configure({
        openOnClick: false,
        /* ავტომატური ბმული ჩაწერისას: ადმინი მისამართს აკოპირებს და ის
           თავისთავად უნდა გაიაქტიურდეს. */
        autolink: true,
        /* `javascript:`-ს რედაქტორიც არ იღებს. ეს მოხერხებულობაა და არა
           დაცვა: ნამდვილი ბარიერი `html-sanitize.mjs`-ია სერვერზე. */
        protocols: ["http", "https", "mailto", "tel"],
      }),
      Image.configure({ inline: false }),
    ],
    content: value,
    editorProps: {
      attributes: {
        /* `article-body` იგივე უტილიტაა, რითაც გამოქვეყნებული სტატია იხატება.
           სწორედ ეს აქცევს რედაქტორს ნამდვილ „რასაც ხედავ, ის მიიღეო". */
        class: "article-body min-h-80 px-4 py-4 focus:outline-none",
      },
    },
    /* სიგრძე შექმნისთანავე უნდა ითქვას და არა მხოლოდ ცვლილებაზე.

       ამის გარეშე არსებული სტატიის გახსნა ფორმას ნულოვან სიგრძეს აჩვენებდა:
       ეკრანზე ხუთი აბზაცი ეწერა, ქვემოთ კი „0 სიმბოლო, გამოსაქვეყნებლად
       საჭიროა 200", და ხელახლა გამოქვეყნება უარს იღებდა მანამ, სანამ ადმინი
       რამეს არ აკრეფდა. `onUpdate` მაშინ არ ეშვება, როცა ტექსტი თავიდანვე
       მოცემულია, ხოლო ქვემოთა ეფექტი მხოლოდ განსხვავებისას მუშაობს. */
    onCreate: ({ editor: current }) => {
      onTextLengthChange?.(current.getText().trim().length);
    },
    onUpdate: ({ editor: current }) => {
      onChange(current.getHTML());
      onTextLengthChange?.(current.getText().trim().length);
    },
  });

  /* გარედან მოსული ტექსტი: რედაქტირების გვერდი მას ჩატვირთვის შემდეგ აწვდის.
     შედარება აუცილებელია, თორემ ყოველი ჩაწერა კურსორს ტექსტის თავში აბრუნებს:
     `onUpdate` მშობელს ატყობინებს, მშობელი ხელახლა ხატავს, და ეს ეფექტი
     იმავე ტექსტს უკან აყენებდა. */
  useEffect(() => {
    if (!editor) return;
    if (value !== editor.getHTML()) {
      editor.commands.setContent(value, { emitUpdate: false });
      onTextLengthChange?.(editor.getText().trim().length);
    }
  }, [editor, value, onTextLengthChange]);

  if (!editor) {
    /* სიმაღლე ტოლია სამუშაო არისა: ჩატვირთვისას ფორმა არ უნდა გადმოხტეს */
    return (
      <div className="h-96 animate-pulse rounded-md border border-gray-300 bg-gray-50" />
    );
  }

  return (
    <div className="overflow-hidden rounded-md border border-gray-300 bg-white focus-within:border-secondary-500 focus-within:ring-2 focus-within:ring-secondary-500/20">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}
