import type React from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import styles from "./richTextEditor.module.css";
import { useTranslation } from "react-i18next";
import { FaBold, FaItalic, FaStrikethrough, FaListUl, FaListOl } from "react-icons/fa6";

const MenuBar = ({ editor }: { editor: any }) => {
  const { t } = useTranslation(["task", "notes"]);
  if (!editor) return null;

  // Keep the editor's focus/selection on mouse down and focus without scrolling,
  // otherwise the page jumps to the bottom whenever a formatting button is used.
  const run = (apply: (chain: any) => any) => () =>
    apply(editor.chain().focus(null, { scrollIntoView: false })).run();
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();

  return (
    <div className={styles.menuBar}>
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={run((c) => c.toggleBold())}
        className={editor.isActive("bold") ? styles.isActive : ""}
        aria-label={t("notes:bold")}
        title={t("notes:bold")}
      >
        <FaBold aria-hidden="true" />
      </button>
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={run((c) => c.toggleItalic())}
        className={editor.isActive("italic") ? styles.isActive : ""}
        aria-label={t("notes:italic")}
        title={t("notes:italic")}
      >
        <FaItalic aria-hidden="true" />
      </button>
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={run((c) => c.toggleStrike())}
        className={editor.isActive("strike") ? styles.isActive : ""}
        aria-label={t("notes:strike")}
        title={t("notes:strike")}
      >
        <FaStrikethrough aria-hidden="true" />
      </button>
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={run((c) => c.toggleHeading({ level: 1 }))}
        className={editor.isActive("heading", { level: 1 }) ? styles.isActive : ""}
        aria-label={t("notes:heading_1")}
        title={t("notes:heading_1")}
      >
        H1
      </button>
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={run((c) => c.toggleHeading({ level: 2 }))}
        className={editor.isActive("heading", { level: 2 }) ? styles.isActive : ""}
        aria-label={t("notes:heading_2")}
        title={t("notes:heading_2")}
      >
        H2
      </button>
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={run((c) => c.toggleBulletList())}
        className={editor.isActive("bulletList") ? styles.isActive : ""}
        aria-label={t("notes:bullets")}
        title={t("notes:bullets")}
      >
        <FaListUl aria-hidden="true" />
      </button>
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={run((c) => c.toggleOrderedList())}
        className={editor.isActive("orderedList") ? styles.isActive : ""}
        aria-label={t("notes:numbered")}
        title={t("notes:numbered")}
      >
        <FaListOl aria-hidden="true" />
      </button>
    </div>
  );
};

export const RichTextEditor = ({ content, onUpdate }: { content: string, onUpdate: (c: string) => void }) => {
  const editor = useEditor({
    extensions: [
      StarterKit,
    ],
    content: content,
      onUpdate: ({ editor }) => {
      onUpdate(editor.getHTML());
    },
  });

  return (
    <div className={styles.editorContainer}>
      <MenuBar editor={editor} />
      <EditorContent
        editor={editor}
        className={styles.editorContent}
        onMouseDown={(event) => {
          const target = event.target as HTMLElement;
          if (!target.closest(".ProseMirror")) editor?.commands.focus("end");
        }}
      />
    </div>
  );
};
