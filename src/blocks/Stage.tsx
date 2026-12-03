import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { COSTUMES, formatValue, Runtime, STAGE_H, STAGE_W, type SpriteState } from "./runtime";

const KEY_MAP: Record<string, string> = {
  " ": "space",
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

function drawProp(ctx: CanvasRenderingContext2D, costume: string) {
  ctx.strokeStyle = "#09090b";
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  if (costume === "ball") {
    ctx.fillStyle = "#3b82f6";
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#bfdbfe";
    ctx.beginPath();
    ctx.arc(-3, -3, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (costume === "star") {
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 6.5 : 15;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (costume === "block") {
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.roundRect(-50, -8, 100, 16, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#15803d";
    ctx.fillRect(-48, 2, 96, 4);
  } else if (costume === "coin") {
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#fde68a";
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Draws a sprite: "Bit", Redline's robot (waving on costume 2), or one of the prop costumes. */
function drawSprite(ctx: CanvasRenderingContext2D, s: SpriteState) {
  ctx.save();
  ctx.translate(s.x, -s.y);
  ctx.rotate(((s.direction - 90) * Math.PI) / 180);
  ctx.scale(s.size / 100, s.size / 100);
  const costume = COSTUMES[s.costume];
  if (costume !== "standing" && costume !== "waving") {
    drawProp(ctx, costume);
    ctx.restore();
    return;
  }

  ctx.strokeStyle = "#09090b";
  ctx.lineWidth = 2.5;
  ctx.lineJoin = "round";

  // arms
  ctx.fillStyle = "#b91c1c";
  ctx.beginPath();
  ctx.roundRect(-30, 2, 9, 20, 4);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  if (s.costume === 1) {
    ctx.translate(25, 4);
    ctx.rotate(-2.4);
    ctx.beginPath();
    ctx.roundRect(-4.5, 0, 9, 22, 4);
  } else {
    ctx.beginPath();
    ctx.roundRect(21, 2, 9, 20, 4);
  }
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // body
  ctx.fillStyle = "#dc2626";
  ctx.beginPath();
  ctx.roundRect(-22, -4, 44, 32, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fafafa";
  ctx.beginPath();
  ctx.roundRect(-8, 6, 16, 5, 2.5);
  ctx.fill();

  // head
  ctx.fillStyle = "#ef4444";
  ctx.beginPath();
  ctx.roundRect(-20, -32, 40, 28, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#18181b";
  ctx.beginPath();
  ctx.roundRect(-14, -26, 28, 14, 7);
  ctx.fill();
  ctx.fillStyle = "#fafafa";
  ctx.beginPath();
  ctx.arc(-5, -19, 3, 0, Math.PI * 2);
  ctx.arc(7, -19, 3, 0, Math.PI * 2);
  ctx.fill();

  // antenna
  ctx.beginPath();
  ctx.moveTo(0, -32);
  ctx.lineTo(0, -40);
  ctx.stroke();
  ctx.fillStyle = "#fafafa";
  ctx.beginPath();
  ctx.arc(0, -42, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > width && line) {
      lines.push(line);
      line = word;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 5);
}

function drawBubble(ctx: CanvasRenderingContext2D, s: SpriteState) {
  if (!s.bubble || !s.visible) return;
  ctx.save();
  ctx.font = "600 13px Inter, 'Segoe UI', system-ui, sans-serif";
  const lines = wrapText(ctx, s.bubble.text, 150);
  const w = Math.max(40, ...lines.map((l) => ctx.measureText(l).width)) + 20;
  const h = lines.length * 17 + 14;
  const r = (36 * s.size) / 100;
  let bx = s.x + r * 0.6;
  let by = -s.y - r - h - 8;
  bx = Math.min(Math.max(bx, -STAGE_W / 2 + 4), STAGE_W / 2 - w - 4);
  by = Math.min(Math.max(by, -STAGE_H / 2 + 4), STAGE_H / 2 - h - 14);

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#d4d4d8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, 12);
  ctx.fill();
  ctx.stroke();
  if (s.bubble.kind === "say") {
    ctx.beginPath();
    ctx.moveTo(bx + 14, by + h - 1);
    ctx.lineTo(bx + 8, by + h + 10);
    ctx.lineTo(bx + 26, by + h - 1);
    ctx.fill();
  } else {
    for (const [dx, dy, rr] of [[10, 8, 4], [4, 16, 2.5]]) {
      ctx.beginPath();
      ctx.arc(bx + dx, by + h + dy, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.fillStyle = "#18181b";
  ctx.textBaseline = "top";
  lines.forEach((l, i) => ctx.fillText(l, bx + 10, by + 8 + i * 17));
  ctx.restore();
}

function render(ctx: CanvasRenderingContext2D, rt: Runtime | null) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const scale = ctx.canvas.width / STAGE_W;
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(scale, 0, 0, scale, (STAGE_W / 2) * scale, (STAGE_H / 2) * scale);

  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  for (let x = -200; x <= 200; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, -STAGE_H / 2);
    ctx.lineTo(x, STAGE_H / 2);
    ctx.stroke();
  }
  for (let y = -160; y <= 160; y += 40) {
    ctx.beginPath();
    ctx.moveTo(-STAGE_W / 2, y);
    ctx.lineTo(STAGE_W / 2, y);
    ctx.stroke();
  }

  const sprites: SpriteState[] = rt?.sprites ?? [Runtime.initialSprite()];
  ctx.lineCap = "round";
  for (const l of rt?.lines ?? []) {
    ctx.strokeStyle = l.color;
    ctx.lineWidth = l.size;
    ctx.beginPath();
    ctx.moveTo(l.x1, -l.y1);
    ctx.lineTo(l.x2, -l.y2);
    ctx.stroke();
  }
  for (const sprite of sprites) if (sprite.visible) drawSprite(ctx, sprite);
  for (const sprite of sprites) drawBubble(ctx, sprite);
}

interface Props {
  runtime: Runtime | null;
  onFinished?: () => void;
}

export function Stage({ runtime, onFinished }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [vars, setVars] = useState<[string, string][]>([]);
  const [error, setError] = useState<string | null>(null);
  const finishedRef = useRef(onFinished);
  finishedRef.current = onFinished;

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    setError(null);
    let frame = 0;
    let last = performance.now();
    let wasRunning = runtime?.running ?? false;
    let lastVars = "";
    let lastAsk: string | null = null;
    const loop = (now: number) => {
      if (runtime) {
        const dt = Math.min(0.1, (now - last) / 1000);
        if (runtime.running) runtime.tick(dt);
        const ask = runtime.waitingForAnswer?.question ?? null;
        if (ask !== lastAsk) setAsking((lastAsk = ask));
        const entries = [...runtime.vars].map(([k, v]): [string, string] => [k, formatValue(v)]);
        const key = JSON.stringify(entries);
        if (key !== lastVars) {
          lastVars = key;
          setVars(entries);
        }
        if (runtime.error) setError(runtime.error);
        if (wasRunning && !runtime.running) finishedRef.current?.();
        wasRunning = runtime.running;
      }
      last = now;
      render(ctx, runtime);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [runtime]);

  useEffect(() => {
    if (!runtime) return;
    const down = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, .blocklyWidgetDiv, .blockly-host")) return;
      const key = KEY_MAP[e.key] ?? (e.key.length === 1 ? e.key.toLowerCase() : null);
      if (!key) return;
      if (key === "space" || key.length > 1) e.preventDefault();
      runtime.keyPressed(key);
    };
    const up = (e: KeyboardEvent) => {
      const key = KEY_MAP[e.key] ?? (e.key.length === 1 ? e.key.toLowerCase() : null);
      if (key) runtime.keyReleased(key);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [runtime]);

  const toStage = (e: MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / rect.width) * STAGE_W - STAGE_W / 2),
      y: Math.round(STAGE_H / 2 - ((e.clientY - rect.top) / rect.height) * STAGE_H),
    };
  };
  const onMove = (e: MouseEvent<HTMLCanvasElement>) => {
    if (runtime) runtime.mouse = { ...runtime.mouse, ...toStage(e) };
  };
  const onDown = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!runtime) return;
    const { x, y } = toStage(e);
    runtime.mouse = { x, y, down: true };
    runtime.clickAt(x, y);
  };
  const onUp = () => {
    if (runtime) runtime.mouse = { ...runtime.mouse, down: false };
  };

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[3px] border border-line bg-white">
      <canvas
        ref={canvas}
        width={STAGE_W * 2}
        height={STAGE_H * 2}
        onMouseMove={onMove}
        onMouseDown={onDown}
        onMouseUp={onUp}
        onMouseLeave={onUp}
        className="h-full w-full"
      />
      {vars.length > 0 && (
        <div className="pointer-events-none absolute top-2 left-2 flex flex-col gap-1">
          {vars.map(([name, value]) => (
            <div key={name} className="flex overflow-hidden rounded border border-zinc-300 bg-zinc-100 text-[11px] font-semibold text-zinc-700">
              <span className="px-1.5 py-0.5">{name}</span>
              <span className="min-w-6 bg-[#FF8C1A] px-1.5 py-0.5 text-center text-white">{value}</span>
            </div>
          ))}
        </div>
      )}
      {asking !== null && runtime && (
        <form
          className="absolute inset-x-3 bottom-3 flex gap-2 rounded-[3px] border border-zinc-300 bg-white p-2 shadow-lg"
          onSubmit={(e) => {
            e.preventDefault();
            runtime.submitAnswer(answer);
            setAnswer("");
          }}
        >
          <input
            autoFocus
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            aria-label={asking || "Answer"}
            placeholder="Type your answer"
            className="min-w-0 flex-1 rounded border border-zinc-300 px-2 py-1 text-[13px] text-zinc-900 outline-none focus:border-[#5CB1D6]"
          />
          <button className="rounded bg-[#5CB1D6] px-3 text-[13px] font-semibold text-white">✓</button>
        </form>
      )}
      {error && (
        <div className="absolute inset-x-3 top-3 rounded border border-crimson bg-white px-3 py-2 text-[12px] text-crimson">{error}</div>
      )}
    </div>
  );
}

/** Keeps the stage at 4:3, as large as the pane allows. */
export function StageFit({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = host.current!;
    const observer = new ResizeObserver(() => {
      const w = Math.max(0, Math.min(el.clientWidth - 24, ((el.clientHeight - 24) * 4) / 3));
      setSize({ w, h: (w * 3) / 4 });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={host} className="grid h-full w-full place-items-center p-3">
      <div style={{ width: size.w, height: size.h }}>{size.w > 0 && children}</div>
    </div>
  );
}

