// Scratch-style project runtime. Interprets saved block JSON on a 480×360 stage.
// Pure TypeScript with no DOM access, so lessons can be graded headlessly.

export interface BlockJson {
  type: string;
  id?: string;
  fields?: Record<string, unknown>;
  inputs?: Record<string, { block?: BlockJson; shadow?: BlockJson }>;
  next?: { block?: BlockJson };
  x?: number;
  y?: number;
}

export interface ProjectJson {
  blocks?: { blocks?: BlockJson[] };
  variables?: { id: string; name: string; type?: string }[];
}

export interface PenLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  size: number;
}

export interface SpriteState {
  x: number;
  y: number;
  direction: number;
  size: number;
  visible: boolean;
  costume: number;
  bubble: { text: string; kind: "say" | "think" } | null;
  penDown: boolean;
  penColor: string;
  penSize: number;
}

export interface Sprite extends SpriteState {
  id: number;
  isClone: boolean;
  locals: Map<string, Value>;
}

export const STAGE_W = 480;
export const STAGE_H = 360;
export const COSTUMES = ["standing", "waving", "ball", "star", "block", "coin"];
/** Half-width and half-height of each costume at 100% size, used for edges and collisions. */
export const COSTUME_BOUNDS: Record<string, [number, number]> = {
  standing: [30, 42],
  waving: [30, 42],
  ball: [10, 10],
  star: [14, 14],
  block: [50, 8],
  coin: [11, 11],
};
export const PEN_COLORS: Record<string, string> = {
  red: "#dc2626",
  orange: "#f97316",
  yellow: "#facc15",
  green: "#22c55e",
  blue: "#3b82f6",
  purple: "#a855f7",
  white: "#fafafa",
  black: "#18181b",
};

const TICK = 1 / 30;
const MAX_ITERATIONS_PER_TICK = 4000;
const MAX_CLONES = 300;
const WARP_LIMIT = 200_000;

export type Value = string | number | boolean;
type Frame = Record<string, Value> | null;
type Wait = { kind: "yield" } | { kind: "until"; time: number } | { kind: "ask"; question: string };

interface Thread {
  sprite: Sprite;
  hat: BlockJson;
  gen: Generator<Wait, void, void>;
  wait: Wait | null;
  done: boolean;
}

export class ScriptError extends Error {}

const toNumber = (v: Value): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(v.trim());
  return v.trim() === "" || Number.isNaN(n) ? 0 : n;
};

const isNumeric = (v: Value) => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)));

function compare(a: Value, b: Value) {
  if (isNumeric(a) && isNumeric(b)) return toNumber(a) - toNumber(b);
  const sa = String(a).toLowerCase();
  const sb = String(b).toLowerCase();
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

const toBool = (v: Value) => (typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : v !== "" && v !== "0" && v.toLowerCase() !== "false");

const fmt = (v: Value): string => {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return v > 0 ? "Infinity" : v < 0 ? "-Infinity" : "NaN";
    return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
  }
  return String(v);
};

const wrapDirection = (d: number) => {
  const r = ((((d + 179) % 360) + 360) % 360) - 179;
  return r === -180 ? 180 : r;
};

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

export interface RuntimeOptions {
  /** Deterministic random numbers for grading. */
  seed?: number;
  answers?: string[];
  onAsk?: (question: string) => void;
}

export class Runtime {
  sprites: Sprite[] = [];
  vars = new Map<string, Value>();
  lists = new Map<string, Value[]>();
  lines: PenLine[] = [];
  said: string[] = [];
  thought: string[] = [];
  asked: string[] = [];
  broadcasts: string[] = [];
  clonesCreated = 0;
  time = 0;
  timerStart = 0;
  answer = "";
  error: string | null = null;
  redraw = false;
  mouse = { x: 0, y: 0, down: false };

  private varInfo = new Map<string, { name: string; type: string }>();
  private hats: BlockJson[] = [];
  private procedures = new Map<string, BlockJson>();
  private threads: Thread[] = [];
  private keysDown = new Set<string>();
  private pendingAnswers: string[];
  private nextSpriteId = 1;
  private rng: () => number;
  private readonly options: RuntimeOptions;
  readonly opcodes = new Map<string, number>();
  readonly original: Sprite;

  constructor(project: ProjectJson, options: RuntimeOptions = {}) {
    this.options = options;
    for (const v of project.variables ?? []) {
      const type = v.type ?? "";
      this.varInfo.set(v.id, { name: v.name, type });
      if (type === "list") this.lists.set(v.name, []);
      else if (type !== "local") this.vars.set(v.name, 0);
    }
    for (const top of project.blocks?.blocks ?? []) {
      if (top.type.startsWith("event_when") || top.type === "control_start_as_clone") this.hats.push(top);
      if (top.type === "procedures_definition") {
        const name = String(top.fields?.NAME ?? "").trim().toLowerCase();
        if (name) this.procedures.set(name, top);
      }
      this.countOpcodes(top);
    }
    this.pendingAnswers = [...(options.answers ?? [])];
    let seed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
    this.rng = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    this.original = this.makeSprite();
    this.sprites = [this.original];
  }

  static initialSprite(): SpriteState {
    return { x: 0, y: 0, direction: 90, size: 100, visible: true, costume: 0, bubble: null, penDown: false, penColor: PEN_COLORS.blue, penSize: 2 };
  }

  /** The original sprite (clones are in `sprites`). */
  get sprite(): Sprite {
    return this.original;
  }

  get running() {
    return this.threads.some((t) => !t.done);
  }

  get waitingForAnswer() {
    return this.threads.find((t) => !t.done && t.wait?.kind === "ask")?.wait as { question: string } | undefined;
  }

  get clones() {
    return this.sprites.filter((s) => s.isClone);
  }

  private makeSprite(from?: Sprite): Sprite {
    const base = from ? { ...from, bubble: null } : Runtime.initialSprite();
    const locals = new Map<string, Value>();
    for (const info of this.varInfo.values()) if (info.type === "local") locals.set(info.name, from?.locals.get(info.name) ?? 0);
    return { ...base, id: this.nextSpriteId++, isClone: Boolean(from), locals };
  }

  private countOpcodes(block: BlockJson | undefined) {
    if (!block) return;
    this.opcodes.set(block.type, (this.opcodes.get(block.type) ?? 0) + 1);
    for (const input of Object.values(block.inputs ?? {})) this.countOpcodes(input.block);
    this.countOpcodes(block.next?.block);
  }

  /* ---------- events ---------- */

  greenFlag() {
    this.stopAll();
    const fresh = this.makeSprite();
    Object.assign(this.original, { ...fresh, id: this.original.id });
    this.sprites = [this.original];
    this.lines = [];
    for (const name of this.vars.keys()) this.vars.set(name, 0);
    for (const name of this.lists.keys()) this.lists.set(name, []);
    this.answer = "";
    this.timerStart = this.time;
    this.startHats((h) => h.type === "event_whenflagclicked");
  }

  keyPressed(key: string) {
    this.keysDown.add(key);
    this.startHats((h) => h.type === "event_whenkeypressed" && (h.fields?.KEY === key || h.fields?.KEY === "any"));
  }

  keyReleased(key: string) {
    this.keysDown.delete(key);
  }

  /** Clicks the topmost visible sprite under the point. */
  clickAt(x: number, y: number) {
    this.mouse = { ...this.mouse, x, y };
    const target = [...this.sprites].reverse().find((s) => s.visible && this.contains(s, x, y));
    if (target) this.spriteClicked(target);
  }

  spriteClicked(target: Sprite = this.original) {
    this.startHats((h) => h.type === "event_whenthisspriteclicked", [target]);
  }

  hitsSprite(x: number, y: number) {
    return this.sprites.some((s) => s.visible && this.contains(s, x, y));
  }

  broadcast(message: string) {
    const msg = message.trim().toLowerCase();
    this.broadcasts.push(message);
    this.startHats((h) => h.type === "event_whenbroadcastreceived" && String(h.fields?.MESSAGE ?? "").trim().toLowerCase() === msg);
  }

  submitAnswer(text: string) {
    const thread = this.threads.find((t) => !t.done && t.wait?.kind === "ask");
    if (!thread) return;
    this.answer = text;
    thread.sprite.bubble = null;
    thread.wait = null;
  }

  stopAll() {
    for (const t of this.threads) t.done = true;
    this.threads = [];
    for (const s of this.sprites) s.bubble = null;
  }

  private startHats(match: (h: BlockJson) => boolean, targets: Sprite[] = this.sprites) {
    const hats = this.hats.filter(match);
    for (const sprite of [...targets]) {
      for (const hat of hats) {
        if (hat.type === "control_start_as_clone" && !sprite.isClone) continue;
        for (const t of this.threads) if (t.hat === hat && t.sprite === sprite) t.done = true;
        this.threads.push({ sprite, hat, gen: this.runStack(hat.next?.block, sprite, null), wait: null, done: false });
      }
    }
  }

  /* ---------- scheduler ---------- */

  /**
   * Advances one frame. Like Scratch, threads keep running within a frame
   * until something changes on screen or every thread is waiting.
   */
  tick(dt = TICK) {
    this.time += dt;
    this.redraw = false;
    let iterations = 0;
    while (!this.redraw && iterations < MAX_ITERATIONS_PER_TICK) {
      let ran = false;
      for (const thread of [...this.threads]) {
        if (thread.done) continue;
        if (thread.wait?.kind === "ask") {
          if (!this.pendingAnswers.length) continue;
          this.submitAnswer(this.pendingAnswers.shift()!);
        }
        if (thread.wait?.kind === "until" && this.time < thread.wait.time) continue;
        thread.wait = null;
        try {
          const step = thread.gen.next();
          if (step.done) thread.done = true;
          else thread.wait = step.value;
        } catch (err) {
          this.error = err instanceof Error ? err.message : String(err);
          this.stopAll();
          return;
        }
        ran = true;
        iterations++;
      }
      if (!ran) break;
    }
    this.threads = this.threads.filter((t) => !t.done);
  }

  /** Runs until every script finishes or `maxSeconds` of virtual time pass. */
  runHeadless(maxSeconds = 20, events: HeadlessEvent[] = []) {
    this.greenFlag();
    const queue = [...events].sort((a, b) => a.time - b.time);
    while (this.time < maxSeconds) {
      while (queue.length && queue[0].time <= this.time) {
        const e = queue.shift()!;
        if (e.mouse) this.mouse = { ...this.mouse, ...e.mouse };
        if (e.key) {
          this.keyPressed(e.key);
          if (!e.hold) this.keyReleased(e.key);
        }
        if (e.release) this.keyReleased(e.release);
        if (e.click) {
          if (typeof e.click === "object") this.clickAt(e.click.x, e.click.y);
          else this.spriteClicked();
        }
        if (e.broadcast) this.broadcast(e.broadcast);
      }
      if (!this.running && !queue.length) break;
      if (this.waitingForAnswer && !this.pendingAnswers.length) {
        this.error = "The project asked a question but no answer was given.";
        break;
      }
      this.tick();
      if (this.error) break;
    }
    return { finished: !this.running, timedOut: this.running && this.time >= maxSeconds };
  }

  /* ---------- geometry ---------- */

  private halfSize(s: Sprite): [number, number] {
    const [w, h] = COSTUME_BOUNDS[COSTUMES[s.costume]] ?? [30, 42];
    return [(w * s.size) / 100, (h * s.size) / 100];
  }

  private contains(s: Sprite, x: number, y: number) {
    const [w, h] = this.halfSize(s);
    return Math.abs(x - s.x) <= w && Math.abs(y - s.y) <= h;
  }

  private overlaps(a: Sprite, b: Sprite) {
    const [aw, ah] = this.halfSize(a);
    const [bw, bh] = this.halfSize(b);
    return Math.abs(a.x - b.x) < aw + bw && Math.abs(a.y - b.y) < ah + bh;
  }

  private touchingEdge(s: Sprite) {
    const [w, h] = this.halfSize(s);
    return Math.abs(s.x) + w > STAGE_W / 2 || Math.abs(s.y) + h > STAGE_H / 2;
  }

  private moveTo(s: Sprite, rawX: number, rawY: number) {
    const x = round6(rawX);
    const y = round6(rawY);
    if (s.penDown && (x !== s.x || y !== s.y)) {
      this.lines.push({ x1: s.x, y1: s.y, x2: x, y2: y, color: s.penColor, size: s.penSize });
    }
    s.x = x;
    s.y = y;
    this.redraw = true;
  }

  /* ---------- variables and lists ---------- */

  private variable(block: BlockJson, field = "VARIABLE") {
    const raw = block.fields?.[field] as { id?: string } | string | undefined;
    const id = typeof raw === "string" ? raw : raw?.id;
    const info = id ? this.varInfo.get(id) : undefined;
    if (!info) throw new ScriptError("A block points to a variable or list that doesn't exist.");
    return info;
  }

  private getVar(s: Sprite, block: BlockJson) {
    const { name, type } = this.variable(block);
    return type === "local" ? (s.locals.get(name) ?? 0) : (this.vars.get(name) ?? 0);
  }

  private setVar(s: Sprite, block: BlockJson, value: Value) {
    const { name, type } = this.variable(block);
    if (type === "local") s.locals.set(name, value);
    else this.vars.set(name, value);
  }

  private list(block: BlockJson) {
    const { name, type } = this.variable(block, "LIST");
    if (type !== "list") throw new ScriptError(`"${name}" isn't a list.`);
    let list = this.lists.get(name);
    if (!list) this.lists.set(name, (list = []));
    return list;
  }

  private listIndex(list: Value[], raw: Value, forInsert = false) {
    const text = String(raw).trim().toLowerCase();
    if (text === "last") return forInsert ? list.length : list.length - 1;
    if (text === "random" || text === "any") return Math.floor(this.rng() * (list.length + (forInsert ? 1 : 0)));
    return Math.floor(toNumber(raw)) - 1;
  }

  /* ---------- interpreter ---------- */

  private *runStack(block: BlockJson | undefined, s: Sprite, frame: Frame): Generator<Wait, void, void> {
    for (let b = block; b; b = b.next?.block) yield* this.exec(b, s, frame);
  }

  private input(block: BlockJson, name: string, s: Sprite, frame: Frame): Value {
    const slot = block.inputs?.[name];
    const target = slot?.block ?? slot?.shadow;
    if (!target) return "";
    return this.evaluate(target, s, frame);
  }

  private num(block: BlockJson, name: string, s: Sprite, frame: Frame) {
    return toNumber(this.input(block, name, s, frame));
  }

  private evaluate(b: BlockJson, s: Sprite, frame: Frame): Value {
    const f = b.fields ?? {};
    const num = (name: string) => this.num(b, name, s, frame);
    const val = (name: string) => this.input(b, name, s, frame);
    switch (b.type) {
      case "math_number":
        return toNumber(String(f.NUM ?? 0));
      case "text":
        return String(f.TEXT ?? "");
      case "motion_xposition":
        return round6(s.x);
      case "motion_yposition":
        return round6(s.y);
      case "motion_direction":
        return s.direction;
      case "looks_size":
        return Math.round(s.size);
      case "looks_costumenumber":
        return s.costume + 1;
      case "looks_costumename":
        return COSTUMES[s.costume];
      case "sensing_answer":
        return this.answer;
      case "sensing_keypressed":
        return f.KEY === "any" ? this.keysDown.size > 0 : this.keysDown.has(String(f.KEY));
      case "sensing_touchingedge":
        return this.touchingEdge(s);
      case "sensing_touchingobject": {
        const target = String(f.TARGET ?? "_edge_");
        if (target === "_edge_") return this.touchingEdge(s);
        if (target === "_mouse_") return this.contains(s, this.mouse.x, this.mouse.y);
        return this.sprites.some((o) => o !== s && o.visible && s.visible && this.overlaps(s, o));
      }
      case "sensing_distanceto": {
        const target = String(f.TARGET ?? "_mouse_");
        const [tx, ty] = target === "_center_" ? [0, 0] : target === "_original_" ? [this.original.x, this.original.y] : [this.mouse.x, this.mouse.y];
        return round6(Math.hypot(s.x - tx, s.y - ty));
      }
      case "sensing_mousex":
        return this.mouse.x;
      case "sensing_mousey":
        return this.mouse.y;
      case "sensing_mousedown":
        return this.mouse.down;
      case "sensing_timer":
        return Math.round((this.time - this.timerStart) * 100) / 100;
      case "sensing_isclone":
        return s.isClone;
      case "sensing_clonecount":
        return this.clones.length;
      case "operator_add":
        return num("NUM1") + num("NUM2");
      case "operator_subtract":
        return num("NUM1") - num("NUM2");
      case "operator_multiply":
        return num("NUM1") * num("NUM2");
      case "operator_divide": {
        const d = num("NUM2");
        return d === 0 ? Infinity : num("NUM1") / d;
      }
      case "operator_mod": {
        const n = num("NUM1");
        const m = num("NUM2");
        return m === 0 ? NaN : ((n % m) + m) % m;
      }
      case "operator_round":
        return Math.round(num("NUM"));
      case "operator_mathop": {
        const n = num("NUM");
        switch (String(f.OPERATOR)) {
          case "abs": return Math.abs(n);
          case "floor": return Math.floor(n);
          case "ceiling": return Math.ceil(n);
          case "sqrt": return Math.sqrt(n);
          case "sin": return round6(Math.sin(rad(n)));
          case "cos": return round6(Math.cos(rad(n)));
          case "tan": return round6(Math.tan(rad(n)));
          case "asin": return round6(deg(Math.asin(n)));
          case "acos": return round6(deg(Math.acos(n)));
          case "atan": return round6(deg(Math.atan(n)));
          case "ln": return Math.log(n);
          case "log": return Math.log10(n);
          case "e ^": return Math.exp(n);
          case "10 ^": return 10 ** n;
          default: return n;
        }
      }
      case "operator_random": {
        const from = num("FROM");
        const to = num("TO");
        const [lo, hi] = from <= to ? [from, to] : [to, from];
        if (Number.isInteger(lo) && Number.isInteger(hi)) return lo + Math.floor(this.rng() * (hi - lo + 1));
        return lo + this.rng() * (hi - lo);
      }
      case "operator_gt":
        return compare(val("OPERAND1"), val("OPERAND2")) > 0;
      case "operator_lt":
        return compare(val("OPERAND1"), val("OPERAND2")) < 0;
      case "operator_equals":
        return compare(val("OPERAND1"), val("OPERAND2")) === 0;
      case "operator_and":
        return toBool(val("OPERAND1")) && toBool(val("OPERAND2"));
      case "operator_or":
        return toBool(val("OPERAND1")) || toBool(val("OPERAND2"));
      case "operator_not":
        return !toBool(val("OPERAND"));
      case "operator_join":
        return fmt(val("STRING1")) + fmt(val("STRING2"));
      case "operator_letter_of":
        return fmt(val("STRING")).charAt(num("LETTER") - 1);
      case "operator_length":
        return fmt(val("STRING")).length;
      case "operator_contains":
        return fmt(val("STRING1")).toLowerCase().includes(fmt(val("STRING2")).toLowerCase());
      case "data_variable":
        return this.getVar(s, b);
      case "data_listcontents": {
        const list = this.list(b);
        const single = list.every((v) => fmt(v).length === 1);
        return list.map(fmt).join(single ? "" : " ");
      }
      case "data_itemoflist": {
        const list = this.list(b);
        return list[this.listIndex(list, val("INDEX"))] ?? "";
      }
      case "data_itemnumoflist": {
        const list = this.list(b);
        const item = val("ITEM");
        return list.findIndex((v) => compare(v, item) === 0) + 1;
      }
      case "data_lengthoflist":
        return this.list(b).length;
      case "data_listcontainsitem": {
        const item = val("ITEM");
        return this.list(b).some((v) => compare(v, item) === 0);
      }
      case "argument_reporter": {
        const name = String(f.NAME ?? "").trim().toLowerCase();
        if (!frame || !(name in frame)) throw new ScriptError(`"${f.NAME}" is only available inside its custom block.`);
        return frame[name];
      }
      default:
        throw new ScriptError(`The "${b.type}" block can't be used as a value.`);
    }
  }

  private *wait(seconds: number): Generator<Wait, void, void> {
    yield { kind: "until", time: this.time + Math.max(0, seconds) };
  }

  private *callProcedure(b: BlockJson, s: Sprite, frame: Frame): Generator<Wait, void, void> {
    const name = String(b.fields?.NAME ?? "").trim().toLowerCase();
    const def = this.procedures.get(name);
    if (!def) throw new ScriptError(`There's no custom block called "${b.fields?.NAME}". Add a define block first.`);
    const params = String(def.fields?.PARAMS ?? "")
      .split(",")
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    const args: Record<string, Value> = {};
    params.forEach((p, i) => (args[p] = this.input(b, `ARG${i}`, s, frame)));
    const body = this.runStack(def.next?.block, s, args);
    if (def.fields?.WARP !== true && def.fields?.WARP !== "TRUE") {
      yield* body;
      return;
    }
    // "Run without screen refresh": finish loops in one go, only pausing for real waits.
    let steps = 0;
    for (let step = body.next(); !step.done; step = body.next()) {
      if (step.value.kind !== "yield") yield step.value;
      if (++steps > WARP_LIMIT) {
        yield { kind: "yield" };
        steps = 0;
      }
    }
  }

  private *exec(b: BlockJson, s: Sprite, frame: Frame): Generator<Wait, void, void> {
    const f = b.fields ?? {};
    const num = (name: string) => this.num(b, name, s, frame);
    const val = (name: string) => this.input(b, name, s, frame);
    switch (b.type) {
      case "motion_movesteps": {
        const steps = num("STEPS");
        this.moveTo(s, s.x + steps * Math.sin(rad(s.direction)), s.y + steps * Math.cos(rad(s.direction)));
        break;
      }
      case "motion_turnright":
        s.direction = wrapDirection(s.direction + num("DEGREES"));
        this.redraw = true;
        break;
      case "motion_turnleft":
        s.direction = wrapDirection(s.direction - num("DEGREES"));
        this.redraw = true;
        break;
      case "motion_pointindirection":
        s.direction = wrapDirection(num("DIRECTION"));
        this.redraw = true;
        break;
      case "motion_pointtowards": {
        const [tx, ty] = f.TARGET === "_center_" ? [0, 0] : [this.mouse.x, this.mouse.y];
        if (tx !== s.x || ty !== s.y) s.direction = wrapDirection(round6(deg(Math.atan2(tx - s.x, ty - s.y))));
        this.redraw = true;
        break;
      }
      case "motion_gotoxy":
        this.moveTo(s, num("X"), num("Y"));
        break;
      case "motion_gotorandom":
        this.moveTo(s, Math.round(this.rng() * STAGE_W - STAGE_W / 2), Math.round(this.rng() * STAGE_H - STAGE_H / 2));
        break;
      case "motion_changexby":
        this.moveTo(s, s.x + num("DX"), s.y);
        break;
      case "motion_setx":
        this.moveTo(s, num("X"), s.y);
        break;
      case "motion_changeyby":
        this.moveTo(s, s.x, s.y + num("DY"));
        break;
      case "motion_sety":
        this.moveTo(s, s.x, num("Y"));
        break;
      case "motion_glidesecstoxy": {
        const secs = num("SECS");
        const [sx, sy] = [s.x, s.y];
        const [tx, ty] = [num("X"), num("Y")];
        const start = this.time;
        while (this.time - start < secs) {
          const t = Math.min(1, (this.time - start) / secs);
          this.moveTo(s, sx + (tx - sx) * t, sy + (ty - sy) * t);
          yield { kind: "yield" };
        }
        this.moveTo(s, tx, ty);
        break;
      }
      case "motion_ifonedgebounce": {
        const [w, h] = this.halfSize(s);
        const maxX = STAGE_W / 2 - w;
        const maxY = STAGE_H / 2 - h;
        let dx = Math.sin(rad(s.direction));
        let dy = Math.cos(rad(s.direction));
        let bounced = false;
        if (Math.abs(s.x) > maxX) {
          dx = -Math.sign(s.x) * Math.abs(dx);
          s.x = Math.sign(s.x) * maxX;
          bounced = true;
        }
        if (Math.abs(s.y) > maxY) {
          dy = -Math.sign(s.y) * Math.abs(dy);
          s.y = Math.sign(s.y) * maxY;
          bounced = true;
        }
        if (bounced) {
          s.direction = wrapDirection(round6(deg(Math.atan2(dx, dy))));
          this.redraw = true;
        }
        break;
      }
      case "looks_say":
      case "looks_think": {
        const text = fmt(val("MESSAGE"));
        const kind = b.type === "looks_say" ? "say" : "think";
        (kind === "say" ? this.said : this.thought).push(text);
        s.bubble = text ? { text, kind } : null;
        this.redraw = true;
        break;
      }
      case "looks_sayforsecs":
      case "looks_thinkforsecs": {
        const text = fmt(val("MESSAGE"));
        const kind = b.type === "looks_sayforsecs" ? "say" : "think";
        (kind === "say" ? this.said : this.thought).push(text);
        const bubble = { text, kind } as const;
        s.bubble = bubble;
        this.redraw = true;
        yield* this.wait(num("SECS"));
        if (s.bubble === bubble) s.bubble = null;
        break;
      }
      case "looks_switchcostumeto": {
        const i = COSTUMES.indexOf(String(f.COSTUME));
        s.costume = i === -1 ? 0 : i;
        this.redraw = true;
        break;
      }
      case "looks_nextcostume":
        s.costume = s.costume === 0 ? 1 : s.costume === 1 ? 0 : (s.costume + 1) % COSTUMES.length;
        this.redraw = true;
        break;
      case "looks_changesizeby":
        s.size = Math.max(5, Math.min(500, s.size + num("CHANGE")));
        this.redraw = true;
        break;
      case "looks_setsizeto":
        s.size = Math.max(5, Math.min(500, num("SIZE")));
        this.redraw = true;
        break;
      case "looks_show":
        s.visible = true;
        this.redraw = true;
        break;
      case "looks_hide":
        s.visible = false;
        this.redraw = true;
        break;
      case "looks_gotofront": {
        this.sprites = [...this.sprites.filter((o) => o !== s), s];
        this.redraw = true;
        break;
      }
      case "pen_clear":
        this.lines = [];
        this.redraw = true;
        break;
      case "pen_pendown":
        s.penDown = true;
        break;
      case "pen_penup":
        s.penDown = false;
        break;
      case "pen_setpencolorto":
        s.penColor = PEN_COLORS[String(f.COLOR)] ?? PEN_COLORS.blue;
        break;
      case "pen_setpensizeto":
        s.penSize = Math.max(1, Math.min(50, num("SIZE")));
        break;
      case "control_wait":
        yield* this.wait(num("DURATION"));
        break;
      case "control_repeat": {
        const times = Math.round(num("TIMES"));
        for (let i = 0; i < times; i++) {
          yield* this.runStack(b.inputs?.SUBSTACK?.block, s, frame);
          yield { kind: "yield" };
        }
        break;
      }
      case "control_forever":
        for (;;) {
          yield* this.runStack(b.inputs?.SUBSTACK?.block, s, frame);
          yield { kind: "yield" };
        }
      case "control_repeat_until":
        while (!toBool(val("CONDITION"))) {
          yield* this.runStack(b.inputs?.SUBSTACK?.block, s, frame);
          yield { kind: "yield" };
        }
        break;
      case "control_while":
        while (toBool(val("CONDITION"))) {
          yield* this.runStack(b.inputs?.SUBSTACK?.block, s, frame);
          yield { kind: "yield" };
        }
        break;
      case "control_wait_until":
        while (!toBool(val("CONDITION"))) yield { kind: "yield" };
        break;
      case "control_if":
        if (toBool(val("CONDITION"))) yield* this.runStack(b.inputs?.SUBSTACK?.block, s, frame);
        break;
      case "control_if_else":
        if (toBool(val("CONDITION"))) yield* this.runStack(b.inputs?.SUBSTACK?.block, s, frame);
        else yield* this.runStack(b.inputs?.SUBSTACK2?.block, s, frame);
        break;
      case "control_stop":
        this.stopAll();
        yield { kind: "yield" };
        return;
      case "control_create_clone_of": {
        if (this.clones.length >= MAX_CLONES) break;
        const clone = this.makeSprite(s);
        const at = this.sprites.indexOf(s);
        this.sprites.splice(at, 0, clone);
        this.clonesCreated++;
        this.startHats((h) => h.type === "control_start_as_clone", [clone]);
        this.redraw = true;
        break;
      }
      case "control_delete_this_clone":
        if (!s.isClone) break;
        this.sprites = this.sprites.filter((o) => o !== s);
        for (const t of this.threads) if (t.sprite === s) t.done = true;
        this.redraw = true;
        yield { kind: "yield" };
        return;
      case "event_broadcast":
        this.broadcast(fmt(val("MESSAGE")));
        break;
      case "event_broadcastandwait": {
        const message = fmt(val("MESSAGE")).trim().toLowerCase();
        this.broadcast(message);
        const started = this.threads.filter((t) => t.hat.type === "event_whenbroadcastreceived" && String(t.hat.fields?.MESSAGE ?? "").trim().toLowerCase() === message);
        while (started.some((t) => !t.done)) yield { kind: "yield" };
        break;
      }
      case "sensing_askandwait": {
        const question = fmt(val("QUESTION"));
        this.asked.push(question);
        s.bubble = question ? { text: question, kind: "say" } : null;
        this.redraw = true;
        this.options.onAsk?.(question);
        yield { kind: "ask", question };
        break;
      }
      case "sensing_resettimer":
        this.timerStart = this.time;
        break;
      case "data_setvariableto":
        this.setVar(s, b, val("VALUE"));
        break;
      case "data_changevariableby":
        this.setVar(s, b, toNumber(this.getVar(s, b)) + num("VALUE"));
        break;
      case "data_addtolist":
        this.list(b).push(val("ITEM"));
        break;
      case "data_deleteoflist": {
        const list = this.list(b);
        const text = String(val("INDEX")).trim().toLowerCase();
        if (text === "all") list.length = 0;
        else {
          const i = this.listIndex(list, val("INDEX"));
          if (i >= 0 && i < list.length) list.splice(i, 1);
        }
        break;
      }
      case "data_deletealloflist":
        this.list(b).length = 0;
        break;
      case "data_insertatlist": {
        const list = this.list(b);
        const i = this.listIndex(list, val("INDEX"), true);
        if (i >= 0 && i <= list.length) list.splice(i, 0, val("ITEM"));
        break;
      }
      case "data_replaceitemoflist": {
        const list = this.list(b);
        const i = this.listIndex(list, val("INDEX"));
        if (i >= 0 && i < list.length) list[i] = val("ITEM");
        break;
      }
      case "procedures_call":
        yield* this.callProcedure(b, s, frame);
        break;
      case "procedures_definition":
        break;
      default:
        if (b.type.startsWith("event_when") || b.type === "control_start_as_clone") break;
        throw new ScriptError(`Unknown block "${b.type}".`);
    }
  }
}

export const formatValue = fmt;

/* ---------- grading ---------- */

export interface HeadlessEvent {
  time: number;
  key?: string;
  /** Keep the key held down until a later `release` event. */
  hold?: boolean;
  release?: string;
  click?: boolean | { x: number; y: number };
  mouse?: { x?: number; y?: number; down?: boolean };
  broadcast?: string;
}

export interface BlocksTestResult {
  name: string;
  passed: boolean;
  message: string;
}

export interface RunOptions {
  answers?: string[];
  events?: HeadlessEvent[];
  seconds?: number;
  seed?: number;
  /** Compare said/asked text exactly instead of ignoring case and , . ! */
  strict?: boolean;
}

/** Ignores capitals, commas, full stops, exclamation marks and extra spaces. */
export const looseText = (v: unknown) =>
  String(v ?? "")
    .replace(/[,.!]/g, "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");

/** An array whose `includes` forgives capitals and minor punctuation. */
class LooseList extends Array<string> {
  override includes(item: string) {
    const target = looseText(item);
    return this.some((s) => s === item || looseText(s) === target);
  }
}

const textList = (items: string[], strict: boolean) => (strict ? [...items] : LooseList.from(items));

const snapshot = (s: Sprite) => {
  const { locals, ...rest } = s;
  return { ...rest, locals: Object.fromEntries(locals) as Record<string, Value> };
};

export function runProject(project: ProjectJson, opts: RunOptions = {}) {
  const rt = new Runtime(project, { seed: opts.seed ?? 7, answers: opts.answers });
  const outcome = rt.runHeadless(opts.seconds ?? 20, opts.events);
  const strict = opts.strict ?? false;
  return {
    sprite: snapshot(rt.original),
    sprites: rt.sprites.map(snapshot),
    clones: rt.clones.map(snapshot),
    clonesCreated: rt.clonesCreated,
    vars: Object.fromEntries(rt.vars) as Record<string, Value>,
    lists: Object.fromEntries([...rt.lists].map(([k, v]) => [k, [...v]])) as Record<string, Value[]>,
    said: textList(rt.said, strict),
    thought: textList(rt.thought, strict),
    asked: textList(rt.asked, strict),
    lines: rt.lines,
    broadcasts: rt.broadcasts,
    error: rt.error,
    time: rt.time,
    ...outcome,
  };
}

export type ProjectResult = ReturnType<typeof runProject>;

export function parseProject(code: string): ProjectJson {
  try {
    const parsed = JSON.parse(code || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** Runs a lesson's JavaScript tests against a project. */
export function gradeProject(code: string, testCode: string, opts: RunOptions = {}): { results: BlocksTestResult[]; result: ProjectResult } {
  const project = parseProject(code);
  const result = runProject(project, opts);
  const counts = new Runtime(project).opcodes;
  const tests: { name: string; fn: () => void }[] = [];
  const assert = (cond: unknown, message = "Not quite right yet.") => {
    if (!cond) throw new Error(message);
  };
  const strict = opts.strict ?? false;
  const helpers = {
    test: (name: string, fn: () => void) => tests.push({ name, fn }),
    assert,
    result,
    run: (o: RunOptions = {}) => runProject(project, { ...opts, ...o }),
    uses: (type: string) => (counts.get(type) ?? 0) > 0,
    count: (type: string) => counts.get(type) ?? 0,
    near: (a: number, b: number, tolerance = 0.5) => Math.abs(a - b) <= tolerance,
    /** Text equality that forgives capitals and , . ! unless the lesson is strict. */
    same: (a: unknown, b: unknown) => (strict ? String(a) === String(b) : looseText(a) === looseText(b)),
  };
  const results: BlocksTestResult[] = [];
  if (result.error) {
    results.push({ name: "Project runs", passed: false, message: result.error });
  }
  if (counts.size === 0) {
    results.push({ name: "Project has blocks", passed: false, message: "Drag some blocks into the workspace first." });
    return { results, result };
  }
  try {
    new Function(...Object.keys(helpers), testCode)(...Object.values(helpers));
  } catch (err) {
    results.push({ name: "Test suite", passed: false, message: err instanceof Error ? err.message : String(err) });
  }
  for (const t of tests) {
    try {
      t.fn();
      results.push({ name: t.name, passed: true, message: "" });
    } catch (err) {
      results.push({ name: t.name, passed: false, message: err instanceof Error ? err.message : String(err) });
    }
  }
  return { results, result };
}
