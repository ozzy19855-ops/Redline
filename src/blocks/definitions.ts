import * as Blockly from "blockly/core";
import { COSTUMES, PEN_COLORS } from "./runtime";

const KEYS = [
  ["space", "space"],
  ["up arrow", "up"],
  ["down arrow", "down"],
  ["left arrow", "left"],
  ["right arrow", "right"],
  ["any", "any"],
  ...["a", "b", "c", "d", "s", "w"].map((k) => [k, k]),
];

const colourOptions = Object.keys(PEN_COLORS).map((c) => [c, c]);
const costumeOptions = COSTUMES.map((c) => [c, c]);

const num = (name: string) => ({ type: "input_value", name, check: ["Number", "String", "Boolean"] });
const str = (name: string) => ({ type: "input_value", name });
const bool = (name: string) => ({ type: "input_value", name, check: "Boolean" });

type Def = Record<string, unknown> & { type: string; message0: string };

const VAR_FIELD = { type: "field_variable", name: "VARIABLE", variable: "my variable", variableTypes: ["", "local"], defaultType: "" };
const LIST_FIELD = { type: "field_variable", name: "LIST", variable: "my list", variableTypes: ["list"], defaultType: "list" };

const command = (style: string, type: string, message0: string, args0: unknown[] = []): Def => ({
  type,
  message0,
  args0,
  previousStatement: null,
  nextStatement: null,
  inputsInline: true,
  style,
});

const reporter = (style: string, type: string, message0: string, args0: unknown[] = [], output: string | string[] = ["Number", "String"]): Def => ({
  type,
  message0,
  args0,
  output,
  inputsInline: true,
  style,
});

const hat = (type: string, message0: string, args0: unknown[] = []): Def => ({
  type,
  message0,
  args0,
  nextStatement: null,
  style: "events_blocks",
});

export const BLOCK_DEFINITIONS: Def[] = [
  { type: "math_number", message0: "%1", args0: [{ type: "field_number", name: "NUM", value: 0 }], output: "Number", style: "shadow_blocks" },
  { type: "text", message0: "%1", args0: [{ type: "field_input", name: "TEXT", text: "" }], output: "String", style: "shadow_blocks" },

  hat("event_whenflagclicked", "when ▶ clicked"),
  hat("event_whenkeypressed", "when %1 key pressed", [{ type: "field_dropdown", name: "KEY", options: KEYS }]),
  hat("event_whenthisspriteclicked", "when this sprite clicked"),
  hat("event_whenbroadcastreceived", "when I receive %1", [{ type: "field_input", name: "MESSAGE", text: "message1" }]),
  command("events_blocks", "event_broadcast", "broadcast %1", [str("MESSAGE")]),

  command("motion_blocks", "motion_movesteps", "move %1 steps", [num("STEPS")]),
  command("motion_blocks", "motion_turnright", "turn ↻ %1 degrees", [num("DEGREES")]),
  command("motion_blocks", "motion_turnleft", "turn ↺ %1 degrees", [num("DEGREES")]),
  command("motion_blocks", "motion_gotoxy", "go to x: %1 y: %2", [num("X"), num("Y")]),
  command("motion_blocks", "motion_glidesecstoxy", "glide %1 secs to x: %2 y: %3", [num("SECS"), num("X"), num("Y")]),
  command("motion_blocks", "motion_pointindirection", "point in direction %1", [num("DIRECTION")]),
  command("motion_blocks", "motion_changexby", "change x by %1", [num("DX")]),
  command("motion_blocks", "motion_setx", "set x to %1", [num("X")]),
  command("motion_blocks", "motion_changeyby", "change y by %1", [num("DY")]),
  command("motion_blocks", "motion_sety", "set y to %1", [num("Y")]),
  command("motion_blocks", "motion_ifonedgebounce", "if on edge, bounce"),
  reporter("motion_blocks", "motion_xposition", "x position", [], "Number"),
  reporter("motion_blocks", "motion_yposition", "y position", [], "Number"),
  reporter("motion_blocks", "motion_direction", "direction", [], "Number"),

  command("looks_blocks", "looks_sayforsecs", "say %1 for %2 seconds", [str("MESSAGE"), num("SECS")]),
  command("looks_blocks", "looks_say", "say %1", [str("MESSAGE")]),
  command("looks_blocks", "looks_thinkforsecs", "think %1 for %2 seconds", [str("MESSAGE"), num("SECS")]),
  command("looks_blocks", "looks_think", "think %1", [str("MESSAGE")]),
  command("looks_blocks", "looks_switchcostumeto", "switch costume to %1", [{ type: "field_dropdown", name: "COSTUME", options: costumeOptions }]),
  command("looks_blocks", "looks_nextcostume", "next costume"),
  command("looks_blocks", "looks_changesizeby", "change size by %1", [num("CHANGE")]),
  command("looks_blocks", "looks_setsizeto", "set size to %1 %", [num("SIZE")]),
  command("looks_blocks", "looks_show", "show"),
  command("looks_blocks", "looks_hide", "hide"),
  reporter("looks_blocks", "looks_size", "size", [], "Number"),
  reporter("looks_blocks", "looks_costumenumber", "costume number", [], "Number"),

  command("pen_blocks", "pen_clear", "erase all"),
  command("pen_blocks", "pen_pendown", "pen down"),
  command("pen_blocks", "pen_penup", "pen up"),
  command("pen_blocks", "pen_setpencolorto", "set pen color to %1", [{ type: "field_dropdown", name: "COLOR", options: colourOptions }]),
  command("pen_blocks", "pen_setpensizeto", "set pen size to %1", [num("SIZE")]),

  command("control_blocks", "control_wait", "wait %1 seconds", [num("DURATION")]),
  command("control_blocks", "control_repeat", "repeat %1 %2 %3", [num("TIMES"), { type: "input_dummy" }, { type: "input_statement", name: "SUBSTACK" }]),
  {
    type: "control_forever",
    message0: "forever %1 %2",
    args0: [{ type: "input_dummy" }, { type: "input_statement", name: "SUBSTACK" }],
    previousStatement: null,
    style: "control_blocks",
  },
  command("control_blocks", "control_if", "if %1 then %2 %3", [bool("CONDITION"), { type: "input_dummy" }, { type: "input_statement", name: "SUBSTACK" }]),
  {
    ...command("control_blocks", "control_if_else", "if %1 then %2 %3", [bool("CONDITION"), { type: "input_dummy" }, { type: "input_statement", name: "SUBSTACK" }]),
    message1: "else %1 %2",
    args1: [{ type: "input_dummy" }, { type: "input_statement", name: "SUBSTACK2" }],
  },
  command("control_blocks", "control_repeat_until", "repeat until %1 %2 %3", [bool("CONDITION"), { type: "input_dummy" }, { type: "input_statement", name: "SUBSTACK" }]),
  command("control_blocks", "control_wait_until", "wait until %1", [bool("CONDITION")]),
  { type: "control_stop", message0: "stop all", previousStatement: null, style: "control_blocks" },

  command("sensing_blocks", "sensing_askandwait", "ask %1 and wait", [str("QUESTION")]),
  reporter("sensing_blocks", "sensing_answer", "answer"),
  reporter("sensing_blocks", "sensing_keypressed", "key %1 pressed?", [{ type: "field_dropdown", name: "KEY", options: KEYS }], "Boolean"),
  reporter("sensing_blocks", "sensing_touchingedge", "touching edge?", [], "Boolean"),
  reporter("sensing_blocks", "sensing_timer", "timer", [], "Number"),

  reporter("operators_blocks", "operator_add", "%1 + %2", [num("NUM1"), num("NUM2")], "Number"),
  reporter("operators_blocks", "operator_subtract", "%1 - %2", [num("NUM1"), num("NUM2")], "Number"),
  reporter("operators_blocks", "operator_multiply", "%1 * %2", [num("NUM1"), num("NUM2")], "Number"),
  reporter("operators_blocks", "operator_divide", "%1 / %2", [num("NUM1"), num("NUM2")], "Number"),
  reporter("operators_blocks", "operator_random", "pick random %1 to %2", [num("FROM"), num("TO")], "Number"),
  reporter("operators_blocks", "operator_gt", "%1 > %2", [str("OPERAND1"), str("OPERAND2")], "Boolean"),
  reporter("operators_blocks", "operator_lt", "%1 < %2", [str("OPERAND1"), str("OPERAND2")], "Boolean"),
  reporter("operators_blocks", "operator_equals", "%1 = %2", [str("OPERAND1"), str("OPERAND2")], "Boolean"),
  reporter("operators_blocks", "operator_and", "%1 and %2", [bool("OPERAND1"), bool("OPERAND2")], "Boolean"),
  reporter("operators_blocks", "operator_or", "%1 or %2", [bool("OPERAND1"), bool("OPERAND2")], "Boolean"),
  reporter("operators_blocks", "operator_not", "not %1", [bool("OPERAND")], "Boolean"),
  reporter("operators_blocks", "operator_join", "join %1 %2", [str("STRING1"), str("STRING2")], "String"),
  reporter("operators_blocks", "operator_letter_of", "letter %1 of %2", [num("LETTER"), str("STRING")], "String"),
  reporter("operators_blocks", "operator_length", "length of %1", [str("STRING")], "Number"),
  reporter("operators_blocks", "operator_mod", "%1 mod %2", [num("NUM1"), num("NUM2")], "Number"),
  reporter("operators_blocks", "operator_round", "round %1", [num("NUM")], "Number"),

  command("variables_blocks", "data_setvariableto", "set %1 to %2", [VAR_FIELD, str("VALUE")]),
  command("variables_blocks", "data_changevariableby", "change %1 by %2", [VAR_FIELD, num("VALUE")]),
  reporter("variables_blocks", "data_variable", "%1", [VAR_FIELD]),

  command("lists_blocks", "data_addtolist", "add %1 to %2", [str("ITEM"), LIST_FIELD]),
  command("lists_blocks", "data_deleteoflist", "delete %1 of %2", [str("INDEX"), LIST_FIELD]),
  command("lists_blocks", "data_deletealloflist", "delete all of %1", [LIST_FIELD]),
  command("lists_blocks", "data_insertatlist", "insert %1 at %2 of %3", [str("ITEM"), str("INDEX"), LIST_FIELD]),
  command("lists_blocks", "data_replaceitemoflist", "replace item %1 of %2 with %3", [str("INDEX"), LIST_FIELD, str("ITEM")]),
  reporter("lists_blocks", "data_itemoflist", "item %1 of %2", [str("INDEX"), LIST_FIELD]),
  reporter("lists_blocks", "data_itemnumoflist", "item # of %1 in %2", [str("ITEM"), LIST_FIELD], "Number"),
  reporter("lists_blocks", "data_lengthoflist", "length of %1", [LIST_FIELD], "Number"),
  reporter("lists_blocks", "data_listcontainsitem", "%1 contains %2 ?", [LIST_FIELD, str("ITEM")], "Boolean"),
  reporter("lists_blocks", "data_listcontents", "%1 contents", [LIST_FIELD], "String"),

  {
    type: "procedures_definition",
    message0: "define %1",
    args0: [{ type: "field_input", name: "NAME", text: "my block" }],
    message1: "inputs %1",
    args1: [{ type: "field_input", name: "PARAMS", text: "" }],
    message2: "run without screen refresh %1",
    args2: [{ type: "field_checkbox", name: "WARP", checked: false }],
    nextStatement: null,
    style: "custom_blocks",
    tooltip: "Name your block, list its inputs separated by commas, then attach the blocks it runs.",
  },
  command("custom_blocks", "procedures_call", "%1 %2 %3 %4", [
    { type: "field_input", name: "NAME", text: "my block" },
    str("ARG0"),
    str("ARG1"),
    str("ARG2"),
  ]),
  reporter("custom_blocks", "argument_reporter", "%1", [{ type: "field_input", name: "NAME", text: "input" }], ["Number", "String", "Boolean"]),

  command("control_blocks", "control_create_clone_of", "create clone of myself"),
  hat("control_start_as_clone", "when I start as a clone"),
  { type: "control_delete_this_clone", message0: "delete this clone", previousStatement: null, style: "control_blocks" },
  command("control_blocks", "control_while", "while %1 %2 %3", [bool("CONDITION"), { type: "input_dummy" }, { type: "input_statement", name: "SUBSTACK" }]),

  command("events_blocks", "event_broadcastandwait", "broadcast %1 and wait", [str("MESSAGE")]),

  command("motion_blocks", "motion_pointtowards", "point towards %1", [{ type: "field_dropdown", name: "TARGET", options: [["mouse-pointer", "_mouse_"], ["centre", "_center_"]] }]),
  command("motion_blocks", "motion_gotorandom", "go to random position"),

  reporter("looks_blocks", "looks_costumename", "costume name", [], "String"),
  command("looks_blocks", "looks_gotofront", "go to front layer"),

  reporter("sensing_blocks", "sensing_touchingobject", "touching %1 ?", [{ type: "field_dropdown", name: "TARGET", options: [["edge", "_edge_"], ["mouse-pointer", "_mouse_"], ["another sprite", "_sprite_"]] }], "Boolean"),
  reporter("sensing_blocks", "sensing_distanceto", "distance to %1", [{ type: "field_dropdown", name: "TARGET", options: [["mouse-pointer", "_mouse_"], ["centre", "_center_"], ["original sprite", "_original_"]] }], "Number"),
  reporter("sensing_blocks", "sensing_mousex", "mouse x", [], "Number"),
  reporter("sensing_blocks", "sensing_mousey", "mouse y", [], "Number"),
  reporter("sensing_blocks", "sensing_mousedown", "mouse down?", [], "Boolean"),
  command("sensing_blocks", "sensing_resettimer", "reset timer"),
  reporter("sensing_blocks", "sensing_isclone", "am I a clone?", [], "Boolean"),
  reporter("sensing_blocks", "sensing_clonecount", "number of clones", [], "Number"),

  reporter("operators_blocks", "operator_mathop", "%1 of %2", [
    { type: "field_dropdown", name: "OPERATOR", options: ["abs", "floor", "ceiling", "sqrt", "sin", "cos", "tan", "asin", "acos", "atan", "ln", "log", "e ^", "10 ^"].map((o) => [o, o]) },
    num("NUM"),
  ], "Number"),
  reporter("operators_blocks", "operator_contains", "%1 contains %2 ?", [str("STRING1"), str("STRING2")], "Boolean"),
];

const n = (value: number) => ({ shadow: { type: "math_number", fields: { NUM: value } } });
const t = (value: string) => ({ shadow: { type: "text", fields: { TEXT: value } } });
const b = (type: string, inputs?: Record<string, unknown>, fields?: Record<string, unknown>) => ({ kind: "block", type, inputs, fields });

const CATEGORY_COLOURS = {
  motion: "#4C97FF",
  looks: "#9966FF",
  events: "#FFBF00",
  control: "#FFAB19",
  sensing: "#5CB1D6",
  operators: "#59C059",
  variables: "#FF8C1A",
  pen: "#0FBD8C",
  lists: "#FF661A",
  custom: "#FF6680",
};

export const TOOLBOX = {
  kind: "categoryToolbox",
  contents: [
    {
      kind: "category",
      name: "Motion",
      colour: CATEGORY_COLOURS.motion,
      contents: [
        b("motion_movesteps", { STEPS: n(10) }),
        b("motion_turnright", { DEGREES: n(15) }),
        b("motion_turnleft", { DEGREES: n(15) }),
        b("motion_gotoxy", { X: n(0), Y: n(0) }),
        b("motion_glidesecstoxy", { SECS: n(1), X: n(0), Y: n(0) }),
        b("motion_pointindirection", { DIRECTION: n(90) }),
        b("motion_changexby", { DX: n(10) }),
        b("motion_setx", { X: n(0) }),
        b("motion_changeyby", { DY: n(10) }),
        b("motion_sety", { Y: n(0) }),
        b("motion_gotorandom"),
        b("motion_pointtowards"),
        b("motion_ifonedgebounce"),
        b("motion_xposition"),
        b("motion_yposition"),
        b("motion_direction"),
      ],
    },
    {
      kind: "category",
      name: "Looks",
      colour: CATEGORY_COLOURS.looks,
      contents: [
        b("looks_sayforsecs", { MESSAGE: t("Hello!"), SECS: n(2) }),
        b("looks_say", { MESSAGE: t("Hello!") }),
        b("looks_thinkforsecs", { MESSAGE: t("Hmm..."), SECS: n(2) }),
        b("looks_think", { MESSAGE: t("Hmm...") }),
        b("looks_switchcostumeto"),
        b("looks_nextcostume"),
        b("looks_changesizeby", { CHANGE: n(10) }),
        b("looks_setsizeto", { SIZE: n(100) }),
        b("looks_show"),
        b("looks_hide"),
        b("looks_gotofront"),
        b("looks_size"),
        b("looks_costumenumber"),
        b("looks_costumename"),
      ],
    },
    {
      kind: "category",
      name: "Events",
      colour: CATEGORY_COLOURS.events,
      contents: [
        b("event_whenflagclicked"),
        b("event_whenkeypressed"),
        b("event_whenthisspriteclicked"),
        b("event_whenbroadcastreceived"),
        b("event_broadcast", { MESSAGE: t("message1") }),
        b("event_broadcastandwait", { MESSAGE: t("message1") }),
      ],
    },
    {
      kind: "category",
      name: "Control",
      colour: CATEGORY_COLOURS.control,
      contents: [
        b("control_wait", { DURATION: n(1) }),
        b("control_repeat", { TIMES: n(10) }),
        b("control_forever"),
        b("control_if"),
        b("control_if_else"),
        b("control_wait_until"),
        b("control_repeat_until"),
        b("control_while"),
        b("control_stop"),
        b("control_start_as_clone"),
        b("control_create_clone_of"),
        b("control_delete_this_clone"),
      ],
    },
    {
      kind: "category",
      name: "Sensing",
      colour: CATEGORY_COLOURS.sensing,
      contents: [
        b("sensing_askandwait", { QUESTION: t("What's your name?") }),
        b("sensing_answer"),
        b("sensing_keypressed"),
        b("sensing_touchingedge"),
        b("sensing_touchingobject"),
        b("sensing_distanceto"),
        b("sensing_mousex"),
        b("sensing_mousey"),
        b("sensing_mousedown"),
        b("sensing_timer"),
        b("sensing_resettimer"),
        b("sensing_isclone"),
        b("sensing_clonecount"),
      ],
    },
    {
      kind: "category",
      name: "Operators",
      colour: CATEGORY_COLOURS.operators,
      contents: [
        b("operator_add", { NUM1: n(0), NUM2: n(0) }),
        b("operator_subtract", { NUM1: n(0), NUM2: n(0) }),
        b("operator_multiply", { NUM1: n(0), NUM2: n(0) }),
        b("operator_divide", { NUM1: n(0), NUM2: n(0) }),
        b("operator_random", { FROM: n(1), TO: n(10) }),
        b("operator_gt", { OPERAND1: t(""), OPERAND2: n(50) }),
        b("operator_lt", { OPERAND1: t(""), OPERAND2: n(50) }),
        b("operator_equals", { OPERAND1: t(""), OPERAND2: n(50) }),
        b("operator_and"),
        b("operator_or"),
        b("operator_not"),
        b("operator_join", { STRING1: t("apple "), STRING2: t("banana") }),
        b("operator_letter_of", { LETTER: n(1), STRING: t("apple") }),
        b("operator_length", { STRING: t("apple") }),
        b("operator_mod", { NUM1: n(0), NUM2: n(0) }),
        b("operator_round", { NUM: n(0) }),
        b("operator_mathop", { NUM: n(0) }),
        b("operator_contains", { STRING1: t("apple"), STRING2: t("a") }),
      ],
    },
    { kind: "category", name: "Variables", colour: CATEGORY_COLOURS.variables, custom: "REDLINE_VARIABLES" },
    {
      kind: "category",
      name: "My Blocks",
      colour: CATEGORY_COLOURS.custom,
      contents: [
        b("procedures_definition"),
        b("procedures_call", { ARG0: t(""), ARG1: t(""), ARG2: t("") }),
        b("argument_reporter"),
      ],
    },
    {
      kind: "category",
      name: "Pen",
      colour: CATEGORY_COLOURS.pen,
      contents: [
        b("pen_clear"),
        b("pen_pendown"),
        b("pen_penup"),
        b("pen_setpencolorto"),
        b("pen_setpensizeto", { SIZE: n(2) }),
      ],
    },
  ],
};

function variablesFlyout(workspace: Blockly.WorkspaceSvg) {
  const items: Blockly.utils.toolbox.FlyoutItemInfoArray = [
    { kind: "button", text: "Make a Variable", callbackkey: "CREATE_VARIABLE" },
    { kind: "button", text: "Make a Clone Variable", callbackkey: "CREATE_LOCAL" },
  ];
  const map = workspace.getVariableMap();
  const vars = [...map.getVariablesOfType(""), ...map.getVariablesOfType("local")];
  for (const v of vars) {
    items.push({ kind: "block", type: "data_variable", fields: { VARIABLE: { id: v.getId() } } } as never);
  }
  if (vars.length) {
    const first = { id: vars[0].getId() };
    items.push(
      { kind: "block", type: "data_setvariableto", fields: { VARIABLE: first }, inputs: { VALUE: t("0") } } as never,
      { kind: "block", type: "data_changevariableby", fields: { VARIABLE: first }, inputs: { VALUE: n(1) } } as never,
    );
  }
  items.push({ kind: "button", text: "Make a List", callbackkey: "CREATE_LIST" });
  const lists = map.getVariablesOfType("list");
  for (const l of lists) {
    items.push({ kind: "block", type: "data_listcontents", fields: { LIST: { id: l.getId() } } } as never);
  }
  if (lists.length) {
    const list = { LIST: { id: lists[0].getId() } };
    items.push(
      { kind: "block", type: "data_addtolist", fields: list, inputs: { ITEM: t("thing") } } as never,
      { kind: "block", type: "data_deleteoflist", fields: list, inputs: { INDEX: n(1) } } as never,
      { kind: "block", type: "data_deletealloflist", fields: list } as never,
      { kind: "block", type: "data_insertatlist", fields: list, inputs: { ITEM: t("thing"), INDEX: n(1) } } as never,
      { kind: "block", type: "data_replaceitemoflist", fields: list, inputs: { INDEX: n(1), ITEM: t("thing") } } as never,
      { kind: "block", type: "data_itemoflist", fields: list, inputs: { INDEX: n(1) } } as never,
      { kind: "block", type: "data_itemnumoflist", fields: list, inputs: { ITEM: t("thing") } } as never,
      { kind: "block", type: "data_lengthoflist", fields: list } as never,
      { kind: "block", type: "data_listcontainsitem", fields: list, inputs: { ITEM: t("thing") } } as never,
    );
  }
  return items;
}

const darken = (hex: string, amount = 0.78) =>
  "#" +
  [1, 3, 5]
    .map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * amount).toString(16).padStart(2, "0"))
    .join("");

const blockStyle = (colour: string, extra: Record<string, unknown> = {}) => ({
  colourPrimary: colour,
  colourSecondary: colour,
  colourTertiary: darken(colour),
  ...extra,
});

export const THEME = Blockly.Theme.defineTheme("redline", {
  name: "redline",
  base: Blockly.Themes.Classic,
  blockStyles: {
    motion_blocks: blockStyle(CATEGORY_COLOURS.motion),
    looks_blocks: blockStyle(CATEGORY_COLOURS.looks),
    events_blocks: blockStyle(CATEGORY_COLOURS.events, { hat: "cap" }),
    control_blocks: blockStyle(CATEGORY_COLOURS.control),
    sensing_blocks: blockStyle(CATEGORY_COLOURS.sensing),
    operators_blocks: blockStyle(CATEGORY_COLOURS.operators),
    variables_blocks: blockStyle(CATEGORY_COLOURS.variables),
    pen_blocks: blockStyle(CATEGORY_COLOURS.pen),
    lists_blocks: blockStyle(CATEGORY_COLOURS.lists),
    custom_blocks: blockStyle(CATEGORY_COLOURS.custom),
    shadow_blocks: blockStyle("#FFFFFF", { colourTertiary: "#C8C8C8" }),
  },
  componentStyles: {
    workspaceBackgroundColour: "#ffffff",
    toolboxBackgroundColour: "#ffffff",
    toolboxForegroundColour: "#171717",
    flyoutBackgroundColour: "#f3f3f2",
    flyoutForegroundColour: "#171717",
    flyoutOpacity: 0.97,
    scrollbarColour: "#c9c9c6",
    scrollbarOpacity: 0.8,
    insertionMarkerColour: "#171717",
    insertionMarkerOpacity: 0.2,
    cursorColour: "#e0201b",
  },
  fontStyle: { family: "'Instrument Sans Variable', 'Segoe UI', system-ui, sans-serif", weight: "600", size: 11 },
  startHats: true,
});

export const THEME_DARK = Blockly.Theme.defineTheme("redline-dark", {
  name: "redline-dark",
  base: Blockly.Themes.Classic,
  blockStyles: {
    motion_blocks: blockStyle(CATEGORY_COLOURS.motion),
    looks_blocks: blockStyle(CATEGORY_COLOURS.looks),
    events_blocks: blockStyle(CATEGORY_COLOURS.events, { hat: "cap" }),
    control_blocks: blockStyle(CATEGORY_COLOURS.control),
    sensing_blocks: blockStyle(CATEGORY_COLOURS.sensing),
    operators_blocks: blockStyle(CATEGORY_COLOURS.operators),
    variables_blocks: blockStyle(CATEGORY_COLOURS.variables),
    pen_blocks: blockStyle(CATEGORY_COLOURS.pen),
    lists_blocks: blockStyle(CATEGORY_COLOURS.lists),
    custom_blocks: blockStyle(CATEGORY_COLOURS.custom),
    shadow_blocks: blockStyle("#FFFFFF", { colourTertiary: "#C8C8C8" }),
  },
  componentStyles: {
    workspaceBackgroundColour: "#161615",
    toolboxBackgroundColour: "#161615",
    toolboxForegroundColour: "#ecece8",
    flyoutBackgroundColour: "#222220",
    flyoutForegroundColour: "#ecece8",
    flyoutOpacity: 0.97,
    scrollbarColour: "#4a4a46",
    scrollbarOpacity: 0.8,
    insertionMarkerColour: "#ecece8",
    insertionMarkerOpacity: 0.2,
    cursorColour: "#ff453a",
  },
  fontStyle: { family: "'Instrument Sans Variable', 'Segoe UI', system-ui, sans-serif", weight: "600", size: 11 },
  startHats: true,
});

let registered = false;

export function registerBlocks() {
  if (registered) return;
  registered = true;
  Blockly.common.defineBlocksWithJsonArray(BLOCK_DEFINITIONS);
}

export function attachVariableCategory(workspace: Blockly.WorkspaceSvg) {
  workspace.registerToolboxCategoryCallback("REDLINE_VARIABLES", () => variablesFlyout(workspace));
  workspace.registerButtonCallback("CREATE_VARIABLE", (button) =>
    Blockly.Variables.createVariableButtonHandler(button.getTargetWorkspace(), undefined, ""),
  );
  workspace.registerButtonCallback("CREATE_LOCAL", (button) =>
    Blockly.Variables.createVariableButtonHandler(button.getTargetWorkspace(), undefined, "local"),
  );
  workspace.registerButtonCallback("CREATE_LIST", (button) =>
    Blockly.Variables.createVariableButtonHandler(button.getTargetWorkspace(), undefined, "list"),
  );
}
