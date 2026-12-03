import { useEffect, useRef } from "react";
import * as Blockly from "blockly/core";
import * as En from "blockly/msg/en";
import { attachVariableCategory, registerBlocks, THEME, THEME_DARK, TOOLBOX } from "./definitions";
import { useTheme } from "../lib/theme";

Blockly.setLocale(En as unknown as Record<string, string>);

interface Props {
  value: string;
  onChange: (json: string) => void;
  scale: number;
}

/** Re-flows scripts into columns, but only when some of them overlap. */
function untangle(workspace: Blockly.WorkspaceSvg) {
  const blocks = workspace.getTopBlocks(true);
  const boxes = blocks.map((b) => b.getBoundingRectangle());
  const overlaps = boxes.some((a, i) =>
    boxes.some((b, j) => j > i && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom),
  );
  if (!overlaps) return;
  const GAP = 32;
  const COLUMN_HEIGHT = 520;
  let x = 16;
  let y = 16;
  let columnWidth = 0;
  blocks.forEach((block, i) => {
    const box = boxes[i];
    const height = box.bottom - box.top;
    if (y > 16 && y + height > COLUMN_HEIGHT) {
      x += columnWidth + GAP;
      y = 16;
      columnWidth = 0;
    }
    const pos = block.getRelativeToSurfaceXY();
    block.moveBy(x - pos.x, y - pos.y);
    y += height + GAP;
    columnWidth = Math.max(columnWidth, box.right - box.left);
  });
}

function load(workspace: Blockly.WorkspaceSvg, json: string) {
  Blockly.Events.disable();
  try {
    workspace.clear();
    const data = json ? JSON.parse(json) : null;
    if (data) Blockly.serialization.workspaces.load(data, workspace);
    untangle(workspace);
  } catch {
    workspace.clear();
  } finally {
    Blockly.Events.enable();
  }
}

export function BlocksEditor({ value, onChange, scale }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const workspace = useRef<Blockly.WorkspaceSvg | null>(null);
  const lastEmitted = useRef<string | null>(null);
  const theme = useTheme();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    registerBlocks();
    const ws = Blockly.inject(host.current!, {
      renderer: "zelos",
      theme: document.documentElement.dataset.theme === "dark" ? THEME_DARK : THEME,
      toolbox: TOOLBOX,
      media: `${import.meta.env.BASE_URL}blockly-media/`,
      sounds: false,
      trashcan: true,
      move: { scrollbars: true, drag: true, wheel: false },
      zoom: { controls: true, wheel: true, startScale: scale, maxScale: 2, minScale: 0.4, scaleSpeed: 1.1 },
      grid: { spacing: 32, length: 2, colour: "rgba(128, 128, 128, 0.3)", snap: false },
    });
    attachVariableCategory(ws);
    workspace.current = ws;
    load(ws, value);
    lastEmitted.current = value;

    const listener = (e: Blockly.Events.Abstract) => {
      if (e.isUiEvent || ws.isDragging()) return;
      const json = JSON.stringify(Blockly.serialization.workspaces.save(ws));
      if (json === lastEmitted.current) return;
      lastEmitted.current = json;
      onChangeRef.current(json);
    };
    ws.addChangeListener(listener);

    const resize = new ResizeObserver(() => Blockly.svgResize(ws));
    resize.observe(host.current!);
    return () => {
      resize.disconnect();
      ws.dispose();
      workspace.current = null;
    };
    // The workspace is created once; external value changes are handled below.
  }, []);

  useEffect(() => {
    const ws = workspace.current;
    if (!ws || value === lastEmitted.current) return;
    lastEmitted.current = value;
    load(ws, value);
  }, [value]);

  useEffect(() => {
    workspace.current?.setScale(scale);
  }, [scale]);

  useEffect(() => {
    workspace.current?.setTheme(theme === "dark" ? THEME_DARK : THEME);
  }, [theme]);

  return <div ref={host} className="blockly-host h-full w-full" />;
}
