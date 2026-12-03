// Formats values the way Node's console.log does, so printed output matches what
// learners see in any JavaScript tutorial or terminal.

const BREAK_LENGTH = 80;
const MAX_DEPTH = 2;
const MAX_ARRAY = 100;

interface Ctx {
  seen: object[];
  indent: number;
  depth: number;
}

const IDENT = /^[A-Za-z_][A-Za-z_0-9]*$/;

export function quote(str: string): string {
  let q = "'";
  if (str.includes("'")) q = !str.includes('"') ? '"' : !str.includes("`") && !str.includes("${") ? "`" : "'";
  let out = "";
  for (const ch of str) {
    if (ch === q || ch === "\\") out += "\\" + ch;
    else if (ch === "\n") out += "\\n";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\b") out += "\\b";
    else if (ch === "\f") out += "\\f";
    else if (ch === "\v") out += "\\v";
    else if (ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f) out += "\\x" + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");
    else out += ch;
  }
  return q + out + q;
}

function formatNumber(n: number): string {
  return Object.is(n, -0) ? "-0" : String(n);
}

function formatKey(key: string): string {
  return IDENT.test(key) ? key : quote(key);
}

function className(value: object): string | null {
  let proto = Object.getPrototypeOf(value);
  if (proto === null) return null;
  while (proto) {
    const desc = Object.getOwnPropertyDescriptor(proto, "constructor");
    if (desc && typeof desc.value === "function" && desc.value.name) return desc.value.name as string;
    proto = Object.getPrototypeOf(proto);
  }
  return null;
}

function formatFunction(fn: Function): string {
  const src = Function.prototype.toString.call(fn);
  if (src.startsWith("class")) {
    const parent = Object.getPrototypeOf(fn);
    const ext = parent && parent !== Function.prototype && parent.name ? ` extends ${parent.name}` : "";
    return `[class ${fn.name || "(anonymous)"}${ext}]`;
  }
  const kind = src.startsWith("async") ? (src.includes("*") && /^async\s*function\s*\*/.test(src) ? "AsyncGeneratorFunction" : "AsyncFunction") : /^function\s*\*/.test(src) ? "GeneratorFunction" : "Function";
  return fn.name ? `[${kind}: ${fn.name}]` : `[${kind} (anonymous)]`;
}

function isBelowBreakLength(output: string[], start: number, base: string): boolean {
  let total = output.length + start;
  if (total + output.length > BREAK_LENGTH) return false;
  for (const entry of output) {
    total += entry.length;
    if (total > BREAK_LENGTH) return false;
  }
  return base === "" || !base.includes("\n");
}

// Port of Node's column layout for long arrays of short items.
function groupArrayElements(ctx: Ctx, output: string[], hidden: number): string[] {
  let totalLength = 0;
  let maxLength = 0;
  let i = 0;
  let outputLength = output.length;
  if (hidden > 0) outputLength--;
  const separatorSpace = 2;
  const dataLen: number[] = new Array(outputLength);
  for (; i < outputLength; i++) {
    const len = output[i].length;
    dataLen[i] = len;
    totalLength += len + separatorSpace;
    if (maxLength < len) maxLength = len;
  }
  const actualMax = maxLength + separatorSpace;
  if (actualMax * 3 + ctx.indent < BREAK_LENGTH && (totalLength / actualMax > 5 || maxLength <= 6)) {
    const approxCharHeights = 2.5;
    const averageBias = Math.sqrt(actualMax - totalLength / output.length);
    const biasedMax = Math.max(actualMax - 3 - averageBias, 1);
    const columns = Math.min(
      Math.round(Math.sqrt(approxCharHeights * biasedMax * outputLength) / biasedMax),
      Math.floor((BREAK_LENGTH - ctx.indent) / actualMax),
      12,
      15,
    );
    if (columns <= 1) return output;
    const tmp: string[] = [];
    const maxLineLength: number[] = [];
    for (let c = 0; c < columns; c++) {
      let lineLength = 0;
      for (let j = c; j < output.length; j += columns) if (dataLen[j] > lineLength) lineLength = dataLen[j];
      maxLineLength.push(lineLength + separatorSpace);
    }
    const allNumbers = output.slice(0, outputLength).every((s) => /^-?[\d.e+n]+$|^NaN$|^-?Infinity$/.test(s));
    for (let r = 0; r < outputLength; r += columns) {
      const max = Math.min(r + columns, outputLength);
      let str = "";
      let j = r;
      for (; j < max - 1; j++) {
        const padding = maxLineLength[j - r] + output[j].length - dataLen[j];
        const cell = `${output[j]}, `;
        str += allNumbers ? cell.padStart(padding, " ") : cell.padEnd(padding, " ");
      }
      if (allNumbers) {
        const padding = maxLineLength[j - r] + output[j].length - dataLen[j] - separatorSpace;
        str += output[j].padStart(padding, " ");
      } else {
        str += output[j];
      }
      tmp.push(str);
    }
    if (hidden > 0) tmp.push(output[outputLength]);
    return tmp;
  }
  return output;
}

function reduceToSingleString(ctx: Ctx, output: string[], base: string, braces: [string, string], isArray: boolean, hidden: number): string {
  const entries = output.length;
  if (isArray && entries > 6) output = groupArrayElements(ctx, output, hidden);
  if (entries === output.length) {
    const start = output.length + ctx.indent + braces[0].length + base.length + 10;
    if (isBelowBreakLength(output, start, base)) {
      const joined = output.join(", ");
      if (!joined.includes("\n")) return `${base ? `${base} ` : ""}${braces[0]} ${joined} ${braces[1]}`;
    }
  }
  const indentation = `\n${" ".repeat(ctx.indent)}`;
  return `${base ? `${base} ` : ""}${braces[0]}${indentation}  ${output.join(`,${indentation}  `)}${indentation}${braces[1]}`;
}

function formatValue(value: unknown, ctx: Ctx, nested: boolean): string {
  switch (typeof value) {
    case "string":
      return nested ? quote(value) : value;
    case "number":
      return formatNumber(value);
    case "bigint":
      return `${value}n`;
    case "boolean":
      return String(value);
    case "undefined":
      return "undefined";
    case "symbol":
      return value.toString();
    case "function": {
      const base = formatFunction(value);
      const keys = Object.keys(value);
      if (!keys.length) return base;
      return formatObject(value as unknown as object, ctx, base);
    }
  }
  if (value === null) return "null";
  return formatObject(value as object, ctx, "");
}

function formatObject(value: object, ctx: Ctx, fnBase: string): string {
  if (ctx.seen.includes(value)) return "[Circular *1]";
  const name = className(value);

  if (value instanceof Date) return isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
  if (value instanceof RegExp) return String(value);
  if (value instanceof Error) {
    const head = value.stack && value.stack.startsWith(`${value.name}`) ? `${value.name}: ${value.message}` : `${value.name}: ${value.message}`;
    return value.message ? head : value.name;
  }
  if (value instanceof Promise) return "Promise { <pending> }";
  if (value instanceof WeakMap) return "WeakMap { <items unknown> }";
  if (value instanceof WeakSet) return "WeakSet { <items unknown> }";

  if (ctx.depth > MAX_DEPTH) {
    if (Array.isArray(value)) return "[Array]";
    return `[${name ?? "Object: null prototype"}]`;
  }

  ctx.seen.push(value);
  ctx.depth++;
  const output: string[] = [];
  let braces: [string, string] = ["{", "}"];
  let base = fnBase;
  let isArray = false;
  let hidden = 0;
  const child = (v: unknown, extraIndent = 2) => {
    ctx.indent += extraIndent;
    const s = formatValue(v, ctx, true);
    ctx.indent -= extraIndent;
    return s;
  };

  try {
    if (Array.isArray(value)) {
      isArray = true;
      const prefix = name !== "Array" ? `${name ?? "[Array: null prototype]"}(${value.length}) ` : "";
      braces = [`${prefix}[`, "]"];
      const shown = Math.min(value.length, MAX_ARRAY);
      let holes = 0;
      for (let i = 0; i < shown; i++) {
        if (!(i in value)) {
          holes++;
          continue;
        }
        if (holes) output.push(`<${holes} empty item${holes > 1 ? "s" : ""}>`), (holes = 0);
        output.push(child(value[i]));
      }
      if (holes) output.push(`<${holes} empty item${holes > 1 ? "s" : ""}>`);
      if (value.length > MAX_ARRAY) {
        output.push(`... ${value.length - MAX_ARRAY} more item${value.length - MAX_ARRAY > 1 ? "s" : ""}`);
        hidden = 1;
      }
      for (const key of Object.keys(value)) if (!/^\d+$/.test(key)) output.push(`${formatKey(key)}: ${child((value as unknown as Record<string, unknown>)[key])}`);
      if (output.length === 0) return `${braces[0]}]`;
    } else if (value instanceof Map) {
      braces = [`${name ?? "Map"}(${value.size}) {`, "}"];
      for (const [k, v] of value) output.push(`${child(k)} => ${child(v)}`);
      if (!output.length) return `${braces[0]}}`;
    } else if (value instanceof Set) {
      braces = [`${name ?? "Set"}(${value.size}) {`, "}"];
      for (const v of value) output.push(child(v));
      if (!output.length) return `${braces[0]}}`;
    } else {
      if (!fnBase) {
        if (name === null) braces = ["[Object: null prototype] {", "}"];
        else if (name !== "Object") braces = [`${name} {`, "}"];
      }
      for (const key of Object.keys(value)) {
        const desc = Object.getOwnPropertyDescriptor(value, key)!;
        let shown: string;
        if (desc.get || desc.set) shown = desc.get && desc.set ? "[Getter/Setter]" : desc.get ? "[Getter]" : "[Setter]";
        else shown = child(desc.value);
        output.push(`${formatKey(key)}: ${shown}`);
      }
      if (!output.length) {
        if (fnBase) return fnBase;
        return braces[0] === "{" ? "{}" : `${braces[0]}}`;
      }
      if (fnBase) {
        base = fnBase;
        braces = ["{", "}"];
      }
    }
    return reduceToSingleString(ctx, output, base, braces, isArray, hidden);
  } finally {
    ctx.seen.pop();
    ctx.depth--;
  }
}

export function inspect(value: unknown): string {
  return formatValue(value, { seen: [], indent: 0, depth: 0 }, true);
}

/** console.log: strings print raw, everything else is inspected; %s/%d/%o substitutions are supported. */
export function formatLog(args: unknown[]): string {
  if (typeof args[0] === "string" && args.length > 1 && /%[sdifoOjc%]/.test(args[0])) {
    let rest = args.slice(1);
    const first = (args[0] as string).replace(/%([sdifoOjc%])/g, (m, f: string) => {
      if (f === "%") return "%";
      if (!rest.length) return m;
      const v = rest[0];
      rest = rest.slice(1);
      switch (f) {
        case "s":
          return typeof v === "string" ? v : inspect(v);
        case "d":
        case "i":
          return typeof v === "number" ? String(f === "i" ? Math.trunc(v) : v) : String(Number(v));
        case "f":
          return String(Number(v));
        case "j":
          return JSON.stringify(v);
        case "c":
          return "";
        default:
          return inspect(v);
      }
    });
    return [first, ...rest.map((v) => (typeof v === "string" ? v : inspect(v)))].join(" ");
  }
  return args.map((v) => (typeof v === "string" ? v : inspect(v))).join(" ");
}
