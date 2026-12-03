import { useEffect, useMemo, useRef, useState } from "react";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { EditorView, Decoration, keymap, type DecorationSet } from "@codemirror/view";
import { Prec, StateEffect, StateField, type Extension } from "@codemirror/state";
import { indentUnit, syntaxHighlighting } from "@codemirror/language";
import { indentWithTab } from "@codemirror/commands";
import { classHighlighter } from "@lezer/highlight";
import { python } from "@codemirror/lang-python";

const loaders: Record<string, () => Promise<Extension>> = {
  python: async () => python(),
  javascript: async () => (await import("@codemirror/lang-javascript")).javascript(),
  sql: async () => {
    const { sql, SQLite } = await import("@codemirror/lang-sql");
    return sql({ dialect: SQLite, upperCaseKeywords: true });
  },
  typescript: async () => (await import("@codemirror/lang-javascript")).javascript({ typescript: true }),
  html: async () => (await import("@codemirror/lang-html")).html(),
  cpp: async () => (await import("@codemirror/lang-cpp")).cpp(),
  rust: async () => (await import("@codemirror/lang-rust")).rust(),
  luau: async () => {
    const [{ StreamLanguage }, { lua }] = await Promise.all([import("@codemirror/language"), import("@codemirror/legacy-modes/mode/lua")]);
    return StreamLanguage.define(lua);
  },
};

const setErrorLine = StateEffect.define<number | null>();
const errorLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) {
      if (e.is(setErrorLine)) {
        if (e.value === null || e.value < 1 || e.value > tr.state.doc.lines) return Decoration.none;
        const line = tr.state.doc.line(e.value);
        return Decoration.set([Decoration.line({ class: "cm-error-line" }).range(line.from)]);
      }
    }
    return tr.docChanged ? Decoration.none : deco.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

const baseTheme = EditorView.theme({ "&": { color: "var(--color-snow)" }, ".cm-content": { caretColor: "var(--color-crimson)" } });

interface Props {
  value: string;
  onChange: (value: string) => void;
  language: string;
  fontSize: number;
  errorLine?: number | null;
  onRun?: () => void;
  onSubmit?: () => void;
}

export function CodeEditor({ value, onChange, language, fontSize, errorLine = null, onRun, onSubmit }: Props) {
  const ref = useRef<ReactCodeMirrorRef>(null);
  const [lang, setLang] = useState<Extension | null>(language === "python" ? python() : null);
  const actions = useRef({ onRun, onSubmit });
  actions.current = { onRun, onSubmit };

  useEffect(() => {
    let cancelled = false;
    const load = loaders[language];
    if (load) load().then((ext) => !cancelled && setLang(ext));
    else setLang(null);
    return () => {
      cancelled = true;
    };
  }, [language]);

  useEffect(() => {
    ref.current?.view?.dispatch({ effects: setErrorLine.of(errorLine) });
  }, [errorLine]);

  const extensions = useMemo(() => {
    const keys = Prec.highest(
      keymap.of([
        { key: "Mod-Enter", run: () => (actions.current.onRun?.(), true) },
        { key: "Mod-Shift-Enter", run: () => (actions.current.onSubmit?.(), true) },
        indentWithTab,
      ]),
    );
    const list: Extension[] = [keys, indentUnit.of("    "), syntaxHighlighting(classHighlighter), errorLineField, baseTheme];
    if (lang) list.push(lang);
    return list;
  }, [lang]);

  return (
    <div className="editor-host h-full min-h-0" style={{ ["--editor-font-size" as string]: `${fontSize}px` }}>
      <CodeMirror
        ref={ref}
        value={value}
        height="100%"
        theme="none"
        onChange={onChange}
        extensions={extensions}
        basicSetup={{
          lineNumbers: true,
          foldGutter: false,
          bracketMatching: true,
          closeBrackets: true,
          indentOnInput: true,
          autocompletion: false,
          highlightActiveLine: true,
          highlightSelectionMatches: false,
          tabSize: 4,
        }}
        className="h-full"
        spellCheck={false}
        autoFocus
      />
    </div>
  );
}
