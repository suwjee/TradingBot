import { parseTehranMetadataTime } from "../raw-file-contract.js";

export const cookingExample = `Stage-1 {
  from: *,
  to: *,
  tf: 30s,
  direction: bullish
}

Stage-2 {
  a AND red.s
}

Stage-3 {
  ep: red.s.close,
  sl: a.low,
  tp: *
}`;

const tokens = /(#[^\r\n]*|\s+)|(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2})|(stage-[123]\b)|([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?(?:[smhdr]\b)?)|([a-z_][a-z_0-9]*)|("(?:[^"\\\r\n]|\\.)*")|(>=|<=|!=|==|[{}\[\]().,;:*<>=])/iy;
const MAX_SOURCE_LENGTH = 16_000;
const MAX_PATHS = 64;
const MAX_SEQUENCE = 16;
const units = { s: 1, m: 60, h: 3600, d: 86400 };
const comparisons = { "=": "eq", "==": "eq", "!=": "ne", ">": "gt", ">=": "gte", "<": "lt", "<=": "lte",
  contains: "contains", excludes: "excludes", exists: "exists", missing: "missing" };
const candleFields = new Set(["open", "high", "low", "close", "color"]);
const priceField = /(?:Price|Level|Extreme|Top|Bottom|\.(?:open|high|low|close|level|price)|^price)$/;
const colored = /^(red|blue)\.(s|e\d*)$/;
const numbered = /^(e|stopall|ph|pl)(\d+)$/;

export class CookingSyntaxError extends Error {
  constructor(source, offset, message) {
    const lines = source.slice(0, offset).split(/\r\n|\n|\r/);
    const line = lines.length, column = lines.at(-1).length + 1;
    super(`Line ${line}, column ${column} · ${message}`);
    this.line = line;
    this.column = column;
    this.offset = offset;
  }
}

function lex(source) {
  const result = [];
  for (let offset = 0; offset < source.length;) {
    tokens.lastIndex = offset;
    const token = tokens.exec(source);
    if (!token) throw new CookingSyntaxError(source, offset, `Unexpected character "${source[offset]}".`);
    if (!token[1]) {
      const kind = token[2] ? "date" : token[3] ? "stage" : token[4] ? "number"
        : token[5] ? "word" : token[6] ? "string" : "symbol";
      result.push({ text: token[0], lower: token[0].toLowerCase(), offset, kind });
    }
    offset = tokens.lastIndex;
  }
  result.push({ text: "", lower: "", offset: source.length, kind: "end" });
  return result;
}

function catalogFields(catalog) {
  const definitions = Object.assign({}, ...Object.values(catalog.groups));
  const types = Object.entries(catalog.fieldTypes).map(([type, pattern]) => [type, new RegExp(pattern)]);
  const behaviorFields = Object.fromEntries(Object.entries(definitions).map(([name, definition]) => {
    const words = [catalog.common, definition[4], definition[2] == null ? catalog.nativeDecision : ""].join(" ");
    const fields = words.trim().split(/\s+/).flatMap(word => (catalog.expansions[word] ?? word).split(" "));
    return [name, new Map(fields.map(field => [field.toLowerCase(), field]))];
  }));
  const fieldType = field => types.find(([, pattern]) => pattern.test(field))?.[0] ?? "text";
  return { behaviorFields, fieldType };
}

function selector(name, behaviors) {
  const parts = name.split(".");
  const directional = parts.length === 2 && ["bullish", "bearish"].includes(parts[0]);
  const bare = directional ? parts[1] : name;
  const color = colored.exec(bare);
  const type = color?.[2] ?? bare;
  const numeric = numbered.exec(type);
  const behavior = numeric?.[1] ?? type;
  if (!Object.hasOwn(behaviors, behavior)) return null;
  const filters = [];
  if (color) filters.push({ field: "color", operator: "eq", value: color[1] });
  if (numeric) filters.push({ field: "number", operator: "eq", value: numeric[2] });
  if (directional) filters.push({ field: "direction", operator: "eq", value: parts[0] });
  return { behavior, filters };
}

function tehranDate(token) {
  return parseTehranMetadataTime(`${token.text.replace("T", " ")} Asia/Tehran`);
}

export function parseCookingStrategy(source, catalog) {
  if (typeof source !== "string") throw new Error("Cooking strategy must be text.");
  if (source.length > MAX_SOURCE_LENGTH) throw new CookingSyntaxError(source, 0, "Strategy is too long.");
  const input = lex(source);
  const { behaviorFields, fieldType } = catalogFields(catalog);
  let index = 0;
  const peek = () => input[index];
  function fail(message, token = peek()) {
    throw new CookingSyntaxError(source, token.offset, message);
  }
  function take(text) {
    if (peek().lower !== text) return false;
    index += 1;
    return true;
  }
  function require(text, message = `Expected "${text}".`) {
    if (!take(text)) fail(message);
  }
  function readPath() {
    if (peek().kind !== "word") fail("Expected a behavior, capture, or field name.");
    let path = input[index++].lower;
    while (take(".")) {
      if (peek().kind !== "word") fail('Expected a name after ".".');
      path += "." + input[index++].lower;
    }
    return path;
  }
  function readAssignments(readers) {
    const values = {};
    while (!take("}")) {
      const token = peek();
      const key = token.lower;
      if (!Object.hasOwn(readers, key)) fail(`Expected ${Object.keys(readers).join(", ")} or "}".`);
      if (Object.hasOwn(values, key)) fail(`"${key}" is already defined.`);
      index += 1;
      require(":");
      values[key] = readers[key]();
      take(",") || take(";");
    }
    for (const key of Object.keys(readers)) {
      if (!Object.hasOwn(values, key)) fail(`Define "${key}" in this stage.`, input[index - 1]);
    }
    return values;
  }
  function readDate() {
    if (take("*")) return "*";
    const token = peek();
    if (token.kind !== "date") fail('Expected a Tehran date in YYYY-MM-DD HH:mm:ss form or "*".');
    let timestamp;
    try { timestamp = tehranDate(token); } catch { timestamp = Number.NaN; }
    if (!Number.isSafeInteger(timestamp)) fail("This Tehran date or time is invalid.", token);
    index += 1;
    return timestamp;
  }
  function readTimeframe() {
    if (take("*")) return "*";
    const token = peek();
    const match = /^(\d+)([smhd])$/.exec(token.lower);
    const seconds = match && Number(match[1]) * units[match[2]];
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86400) fail("Use a timeframe such as 30s, 5m, or 1h.");
    index += 1;
    return seconds;
  }
  function readDirection() {
    const token = peek();
    if (!["bullish", "bearish", "*"].includes(token.lower)) fail('Use bullish, bearish, or "*".');
    index += 1;
    return token.lower;
  }
  function candleField(path) {
    return candleFields.has(path) ? `candle.${path}` : path;
  }
  function fieldFor(behavior, path) {
    return behaviorFields[behavior].get(path) ?? behaviorFields[behavior].get(candleField(path));
  }
  function readComparison(selection) {
    const token = peek();
    const path = readPath();
    const field = fieldFor(selection.behavior, path);
    if (!field) fail(`Unknown field "${path}" for ${selection.behavior}.`, token);
    const op = Object.hasOwn(comparisons, peek().lower) && comparisons[peek().lower];
    if (!op) fail("Expected a comparison, exists, or missing.");
    index += 1;
    if (op === "exists" || op === "missing") return { field, operator: op };
    const type = fieldType(field);
    const allowed = type === "list" ? ["eq", "ne", "contains", "excludes"]
      : ["number", "time"].includes(type) ? ["eq", "ne", "gt", "gte", "lt", "lte"] : ["eq", "ne"];
    if (!allowed.includes(op)) fail(`This comparison is unavailable for "${path}".`, input[index - 1]);
    if (take("*")) {
      if (!["eq", "ne"].includes(op)) fail('Use "*" with "=" or "!=".', input[index - 1]);
      return { field, operator: op === "eq" ? "exists" : "missing" };
    }
    const value = peek();
    if (value.kind === "word" && ["number", "time"].includes(type)) {
      const other = fieldFor(selection.behavior, readPath());
      if (!other || fieldType(other) !== type || field === other) fail("Use a different field of the same type.", value);
      return { field, operator: op, valueField: other };
    }
    let literal = value.text;
    if (type === "time") literal = readDate();
    else {
      if (type === "number" && (value.kind !== "number" || !Number.isFinite(Number(value.text)))) fail("Expected a finite number.");
      if (type === "boolean" && !["true", "false"].includes(value.lower)) fail("Expected true or false.");
      if (type === "boolean") literal = value.lower === "true";
      else if (value.kind === "string") {
        try { literal = JSON.parse(value.text); } catch { fail("Invalid quoted text.", value); }
      } else if (!["word", "number"].includes(value.kind)) fail("Expected a value.");
      index += 1;
    }
    const choices = catalog.options[`${field}.${selection.behavior}`] ?? catalog.options[field];
    if (choices && !choices.some(choice => choice.toLowerCase() === String(literal).toLowerCase())) {
      fail(`Expected one of ${choices.join(", ")}.`, value);
    }
    return { field, operator: op, value: literal };
  }
  function readAtom(depth) {
    if (take("(")) {
      if (depth >= MAX_SEQUENCE) fail("Conditions are nested too deeply.");
      const result = readOr(depth + 1);
      require(")");
      return result;
    }
    const token = peek();
    const name = take("*") ? "*" : readPath();
    if (name.endsWith(".e") || name === "e") take("*");
    const selected = name === "*"
      ? Object.keys(behaviorFields).map(behavior => ({ behavior, filters: [] }))
      : [selector(name, behaviorFields)];
    if (!selected[0]) fail(`Unknown behavior "${name}".`, token);
    if (take("[")) {
      if (selected.length !== 1) fail("Select a behavior before adding field conditions.");
      do {
        if (selected[0].filters.length >= 16) fail("Use at most 16 filters per behavior.");
        selected[0].filters.push(readComparison(selected[0]));
      } while (take(","));
      require("]");
    }
    const capture = take("as") ? readPath() : null;
    if (capture?.includes(".")) fail("A capture name must be a single identifier.", token);
    return [[selected.map(selection => ({ ...selection, name, capture }))]];
  }
  function readAnd(depth) {
    let paths = readAtom(depth);
    while (take("and") || take("then")) {
      const next = readAtom(depth);
      if (paths.length * next.length > MAX_PATHS || paths.some(left => next.some(right => left.length + right.length > MAX_SEQUENCE))) {
        fail("A strategy supports up to 64 alternatives and 16 sequential behaviors.");
      }
      paths = paths.flatMap(path => next.map(other => [...path, ...other]));
    }
    return paths;
  }
  function readOr(depth) {
    let paths = readAnd(depth);
    while (take("or")) {
      paths = paths.concat(readAnd(depth));
      if (paths.length > MAX_PATHS) fail("A strategy supports up to 64 alternatives.");
    }
    return paths;
  }
  function readPrice() {
    const token = peek();
    if (token.kind === "number" && Number.isFinite(Number(token.text))) {
      index += 1;
      return { literal: token.text };
    }
    const parts = readPath().split(".");
    if (parts.length < 2) fail("Use a matched behavior and a price field, for example red.s.close.", token);
    return { parts, token };
  }
  function readTarget() {
    if (take("*")) return "*";
    const token = peek();
    const decimal = token.lower.replace(/r$/, "");
    if (token.kind !== "number" || !Number.isFinite(Number(decimal)) || Number(decimal) <= 0) fail('Use a positive R multiple or "*".');
    index += 1;
    return decimal;
  }
  function resolvePrice(ref, path) {
    if (ref.literal !== undefined) return ref;
    const { parts, token } = ref;
    const matches = [];
    for (const [index, alternatives] of path.entries()) {
      const bindings = alternatives.map(clause => {
        const name = [clause.capture, clause.name].find(value => value && parts.join(".").startsWith(`${value}.`));
        if (!name) return null;
        const field = fieldFor(clause.behavior, parts.join(".").slice(name.length + 1));
        return field && priceField.test(field) ? field : null;
      });
      if (bindings.every(field => field && field === bindings[0])) matches.push({ index, field: bindings[0] });
    }
    if (matches.length !== 1) fail("The price must refer to exactly one matched behavior in every alternative. Use AS to name repeated behaviors.", token);
    return matches[0];
  }
  require("stage-1", "Start the strategy with Stage-1.");
  require("{");
  const basis = readAssignments({ from: readDate, to: readDate, tf: readTimeframe, direction: readDirection });
  require("stage-2");
  require("{");
  const paths = readOr(0);
  require("}");
  let trade = null;
  if (take("stage-3")) {
    require("{");
    trade = readAssignments({ ep: readPrice, sl: readPrice, tp: readTarget });
  }
  if (peek().kind !== "end") fail("Unexpected content after the strategy.");
  for (const path of paths) {
    const captures = path.map(alternatives => alternatives[0].capture).filter(Boolean);
    if (new Set(captures).size !== captures.length) fail("Capture names must be distinct within a sequence.");
  }
  return {
    ...basis,
    paths: paths.map(path => ({
      stages: path.map(alternatives => ({ alternatives: alternatives.map(
        ({ behavior, filters }) => [{ behavior, filters }],
      ) })),
      trade: trade && { ep: resolvePrice(trade.ep, path), sl: resolvePrice(trade.sl, path), tp: trade.tp },
    })),
  };
}
