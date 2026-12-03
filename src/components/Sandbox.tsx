import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { href, SANDBOX_LANGS, type SandboxLang } from "../lib/router";
import type { RunnerType } from "../runners";
import { useExecution } from "../hooks/useExecution";
import { progress, SANDBOX_STARTER } from "../state/progress";
import { ConsolePanel } from "./ConsolePanel";
import { PreviewFrame } from "./OutputTabs";
import { EditorPanel } from "./EditorPanel";
import { SplitPane } from "./SplitPane";
import { TopBar } from "./TopBar";

const BlocksSandbox = lazy(() => import("../blocks/BlocksSandbox").then((m) => ({ default: m.BlocksSandbox })));

const LABELS: Record<SandboxLang, string> = { python: "Python", javascript: "JavaScript", typescript: "TypeScript", sql: "SQL", html: "HTML & CSS", luau: "Luau", cpp: "C++", rust: "Rust", scratch: "Scratch" };

interface TextSandbox {
  runner: RunnerType;
  language: string;
  fileName: string;
  starter: string;
  input: RegExp;
}

const TEXT_SANDBOXES: Record<Exclude<SandboxLang, "scratch">, TextSandbox> = {
  python: { runner: "pyodide", language: "python", fileName: "scratch.py", starter: SANDBOX_STARTER, input: /\binput\s*\(/ },
  javascript: {
    runner: "js-sandbox",
    language: "javascript",
    fileName: "scratch.js",
    starter: 'const name = prompt("What is your name?");\nconsole.log(`Hello, ${name}! Welcome to the sandbox.`);\n',
    input: /\bprompt\s*\(/,
  },
  html: {
    runner: "html-preview",
    language: "html",
    fileName: "index.html",
    starter:
      '<!DOCTYPE html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8">\n    <title>Sandbox</title>\n    <style>\n      body { font-family: system-ui, sans-serif; }\n    </style>\n  </head>\n  <body>\n    <h1>Hello!</h1>\n    <script>\n      console.log("Edit me and press Run");\n    </script>\n  </body>\n</html>\n',
    input: /$^/,
  },
  luau: {
    runner: "luau",
    language: "luau",
    fileName: "scratch.luau",
    starter: 'local name = input("What is your name?")\nprint(`Hello, {name}! Welcome to the sandbox.`)\n\ntask.wait(1)\nprint("One second later...")\n',
    input: /\binput\s*\(/,
  },
  cpp: {
    runner: "cpp",
    language: "cpp",
    fileName: "main.cpp",
    starter: '#include <iostream>\n#include <string>\n\nint main() {\n    std::string name;\n    std::cout << "What is your name? ";\n    std::getline(std::cin, name);\n    std::cout << "Hello, " << name << "! Welcome to the sandbox.\\n";\n    return 0;\n}\n',
    input: /\bcin\b|getline\s*\(/,
  },
  sql: {
    runner: "sql",
    language: "sql",
    fileName: "query.sql",
    starter: "-- Tables: customers, products, orders\nSELECT c.name, p.name AS product, o.qty\nFROM orders o\nJOIN customers c ON c.id = o.customer_id\nJOIN products p ON p.id = o.product_id\nORDER BY o.ordered;\n",
    input: /$^/,
  },
  typescript: {
    runner: "typescript",
    language: "typescript",
    fileName: "scratch.ts",
    starter: 'interface Player {\n  name: string;\n  score: number;\n}\n\nconst players: Player[] = [\n  { name: "Ada", score: 120 },\n  { name: "Linus", score: 95 },\n];\n\nfor (const p of players) {\n  console.log(`${p.name}: ${p.score}`);\n}\n',
    input: /\bprompt\s*\(/,
  },
  rust: {
    runner: "rust",
    language: "rust",
    fileName: "main.rs",
    starter: 'fn main() {\n    let name = "Ferris";\n    let langs = ["Rust", "C++", "Python"];\n    println!("Hello, {name}!");\n    for (i, lang) in langs.iter().enumerate() {\n        println!("{}. {lang}", i + 1);\n    }\n}\n',
    input: /$^/,
  },
};

function LanguageSwitch({ lang }: { lang: SandboxLang }) {
  return (
    <div className="flex items-center gap-3 border-l border-line pl-4">
      <div className="flex rounded-[3px] border border-line p-0.5 text-[12px]">
        {SANDBOX_LANGS.map((l) => (
          <a
            key={l}
            href={href.sandbox(l)}
            className={`rounded px-3 py-1 font-medium ${lang === l ? "bg-raised text-snow" : "text-dim hover:text-snow"}`}
          >
            {LABELS[l]}
          </a>
        ))}
      </div>
      <span className="text-[13px] text-dim">Saves as you type</span>
    </div>
  );
}

export function Sandbox({ lang = "python" }: { lang?: SandboxLang }) {
  if (lang === "scratch") {
    return (
      <div className="flex h-full flex-col">
        <TopBar active="sandbox">
          <LanguageSwitch lang="scratch" />
        </TopBar>
        <Suspense fallback={<div className="grid flex-1 place-items-center text-[13px] text-dim">Loading blocks…</div>}>
          <BlocksSandbox />
        </Suspense>
      </div>
    );
  }
  return <CodeSandbox key={lang} lang={lang} />;
}

function CodeSandbox({ lang }: { lang: Exclude<SandboxLang, "scratch"> }) {
  const config = TEXT_SANDBOXES[lang];
  const exec = useExecution(config.runner, config.language);
  const [code, setCode] = useState(() =>
    lang === "python" ? progress.get().sandbox.code : (progress.get().sandboxFiles[lang]?.code ?? config.starter),
  );
  const codeRef = useRef(code);
  codeRef.current = code;

  const onChange = useCallback(
    (value: string) => {
      setCode(value);
      if (lang === "python") progress.saveSandbox(value);
      else progress.saveSandboxFile(lang, value);
    },
    [lang],
  );

  const run = useCallback(() => void exec.run(codeRef.current), [exec]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
      if ((e.target as HTMLElement | null)?.closest(".cm-editor, input, textarea")) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run]);

  return (
    <div className="flex h-full flex-col">
      <TopBar active="sandbox">
        <LanguageSwitch lang={lang} />
      </TopBar>
      <SplitPane direction="row" initial={0.6} min={320} storageKey="sandbox" className="min-h-0 flex-1">
        <EditorPanel
          fileName={config.fileName}
          language={config.language}
          code={code}
          onChange={onChange}
          exec={exec}
          onRun={run}
          onReset={() => onChange(config.starter)}
        />
        {exec.hasPreview ? (
          <SplitPane direction="column" initial={0.7} min={100} storageKey="sandbox-preview" className="h-full">
            <div className="flex h-full flex-col bg-ink">
              <div className="flex h-10 shrink-0 items-center border-b border-line px-3 text-[12px] font-medium text-snow">Page preview</div>
              <div className="min-h-0 flex-1">
                <PreviewFrame html={exec.preview} />
              </div>
            </div>
            <div className="flex h-full flex-col bg-ink">
              <div className="flex h-9 shrink-0 items-center border-b border-line px-3 text-[12px] font-medium text-snow">Console</div>
              <div className="min-h-0 flex-1">
                <ConsolePanel exec={exec} showStdinBox={false} />
              </div>
            </div>
          </SplitPane>
        ) : (
          <div className="flex h-full flex-col bg-ink">
            <div className="flex h-10 shrink-0 items-center border-b border-line px-3 text-[12px] font-medium text-snow">
              Output
            </div>
            <div className="min-h-0 flex-1">
              <ConsolePanel exec={exec} showStdinBox={!exec.interactiveInput && config.input.test(code)} />
            </div>
          </div>
        )}
      </SplitPane>
    </div>
  );
}
