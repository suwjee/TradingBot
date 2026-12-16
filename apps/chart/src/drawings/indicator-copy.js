export const INDICATOR_COPY = "indicator-copy";

const PATH_POINTS = { moveTo: 1, lineTo: 1, rect: 2, arc: 1 };
const PATH_PAINT = new Set(["fill", "stroke"]);
const RECT_PAINT = new Set(["fillRect", "strokeRect"]);
const PROPERTY_NAMES = ["globalAlpha", "fillStyle", "strokeStyle", "lineWidth", "lineCap", "lineJoin",
  "font", "textAlign", "textBaseline"];

export function indicatorCopyIds(id) {
  const root = id.replace(/:(verdict|stars|x|na|repeat-count)$/, "");
  return new Set([root, ...["verdict", "stars", "x", "na", "repeat-count", "number"].map(part => `${root}:${part}`)]);
}

// Render on a scratch context once on demand. Recording the actual paint keeps
// custom styles, layout, glyphs and grouped marks identical to the source.
export function recordIndicatorCopy(context, ids, render) {
  const paints = [];
  let active = false, path = [], boundary = null;
  const methods = {
    captureObject: id => { active = ids.has(id); },
    captureRight: x => { boundary = x; },
    beginPath: () => { path = []; },
    clip: () => {},
    ...Object.fromEntries(Object.keys(PATH_POINTS).map(name => [name, (...args) => {
      if (active) path.push([name, ...args]);
    }])),
  };
  for (const op of [...PATH_PAINT, ...RECT_PAINT, "fillText"]) {
    methods[op] = (...args) => {
      if (!active) return;
      const style = Object.fromEntries(PROPERTY_NAMES.map(key => [key, context[key]]));
      if (op.startsWith("stroke")) style.dash = context.getLineDash();
      paints.push({ op, args: PATH_PAINT.has(op) ? path.slice() : args, style, boundary });
    };
  }
  const captured = new Proxy(context, {
    get(target, key) {
      if (Object.hasOwn(methods, key)) return methods[key];
      const value = target[key];
      return typeof value === "function" ? value.bind(target) : value;
    },
    set(target, key, value) { target[key] = value; return true; },
  });
  const hits = render(captured).filter(hit => ids.has(hit.objectId));
  return { paints, hits };
}

function hitPoints(hit) {
  if (hit.shape === "line") return [[hit.x1, hit.y1], [hit.x2, hit.y2]];
  if (hit.shape === "point") return [[hit.x, hit.y]];
  return [[hit.left, hit.top], [hit.right, hit.bottom]];
}

function rectangleArgs(args, point) {
  const [x, y, width, height] = args;
  return [point(x, y), point(x + width, y + height)];
}

export function createIndicatorCopy({ paints, hits }, { anchorAt, name, pixelLayout, origin }) {
  if (!paints.length || !hits.length) return null;
  const firstText = pixelLayout && paints.find(paint => paint.op === "fillText");
  const [x, y] = origin?.pixel ?? (firstText ? firstText.args.slice(1, 3) : hitPoints(hits[0])[0]);
  const anchor = origin?.point ?? anchorAt(x, y);
  if (!anchor) return null;
  const point = (px, py) => {
    if (pixelLayout) return [px - x, py - y];
    const position = anchorAt(px, py);
    return position && [position.time - anchor.time, position.price - anchor.price];
  };
  const operations = paints.map(({ op, args, style, boundary }) => {
    const clip = Number.isFinite(boundary) ? anchorAt(boundary, y)?.time - anchor.time : null;
    if (PATH_PAINT.has(op)) {
      return { op, style, clip, path: args.map(([name, ...values]) => {
        if (name === "rect") return { name, points: rectangleArgs(values, point) };
        return { name, points: [point(values[0], values[1])], radius: values.slice(2) };
      }) };
    }
    if (RECT_PAINT.has(op)) return { op, style, clip, points: rectangleArgs(args, point) };
    return { op, style, clip, points: [point(args[1], args[2])], text: args[0], maxWidth: args[3] };
  });
  const targets = hits.map(hit => ({ shape: hit.shape, area: hit.area, padding: hit.padding, radius: hit.radius,
    points: hitPoints(hit).map(([px, py]) => point(px, py)) }));
  const copy = { type: INDICATOR_COPY, name, a: anchor, pixelLayout, operations, targets };
  return isValidIndicatorCopy(copy) ? copy : null;
}

function validPoints(points, count) {
  return Array.isArray(points) && points.length === count && points.every(point =>
    Array.isArray(point) && point.length === 2 && point.every(Number.isFinite));
}

export function isValidIndicatorCopy({ operations, targets }) {
  return Array.isArray(operations) && operations.length > 0 && operations.every(item => {
    if (!item || !item.style || (item.clip != null && !Number.isFinite(item.clip))) return false;
    if (PATH_PAINT.has(item.op)) return Array.isArray(item.path) && item.path.every(part =>
      part && Object.hasOwn(PATH_POINTS, part.name) && validPoints(part.points, PATH_POINTS[part.name]) &&
      (part.name !== "arc" || (validArc(part.radius))));
    if (RECT_PAINT.has(item.op)) return validPoints(item.points, 2);
    return item.op === "fillText" && typeof item.text === "string" && validPoints(item.points, 1);
  }) && Array.isArray(targets) && targets.length > 0 && targets.every(hit =>
    hit && ["line", "rect", "point"].includes(hit.shape) && validPoints(hit.points, hit.shape === "point" ? 1 : 2));
}

function validArc(values) {
  return Array.isArray(values) && values.length >= 3 && values.length <= 4 && values[0] >= 0 &&
    values.slice(0, 3).every(Number.isFinite) && (values.length === 3 || typeof values[3] === "boolean");
}

function copyProjection(copy, toPixel) {
  if (!copy.pixelLayout) return ([dt, dp]) => toPixel({ time: copy.a.time + dt, price: copy.a.price + dp });
  const anchor = toPixel(copy.a);
  return ([dx, dy]) => anchor && [anchor[0] + dx, anchor[1] + dy];
}

function rectArguments([a, b]) {
  return [a[0], a[1], b[0] - a[0], b[1] - a[1]];
}

export function drawIndicatorCopy(ctx, copy, toPixel, height) {
  const project = copyProjection(copy, toPixel);
  for (const { op, style, clip, path, points, text, maxWidth } of copy.operations) {
    const boundary = clip == null ? null : toPixel({ time: copy.a.time + clip, price: copy.a.price });
    if (boundary && boundary[0] <= 0) continue;
    const vertices = points?.map(project);
    const segments = path?.map(part => ({ ...part, points: part.points.map(project) }));
    if (vertices?.some(point => !point) || segments?.some(segment => segment.points.some(point => !point))) continue;
    ctx.save();
    if (boundary) {
      ctx.beginPath();
      ctx.rect(0, 0, boundary[0], height);
      ctx.clip();
    }
    for (const key of PROPERTY_NAMES) ctx[key] = style[key];
    if (style.dash) ctx.setLineDash(style.dash);
    if (segments) {
      ctx.beginPath();
      for (const { name, points, radius } of segments) {
        if (name === "rect") ctx.rect(...rectArguments(points));
        else if (name === "arc") ctx.arc(...points[0], ...radius);
        else ctx[name](...points[0]);
      }
      ctx[op]();
    } else if (op === "fillText") {
      if (maxWidth == null) ctx.fillText(text, ...vertices[0]);
      else ctx.fillText(text, ...vertices[0], maxWidth);
    } else ctx[op](...rectArguments(vertices));
    ctx.restore();
  }
}

export function indicatorCopyHits(copy, toPixel) {
  const project = copyProjection(copy, toPixel);
  return copy.targets.flatMap(({ points, ...hit }) => {
    const [a, b] = points.map(project);
    if (!a || (points.length === 2 && !b)) return [];
    if (hit.shape === "point") return [{ ...hit, x: a[0], y: a[1] }];
    if (hit.shape === "line") return [{ ...hit, x1: a[0], y1: a[1], x2: b[0], y2: b[1] }];
    return [{ ...hit, left: Math.min(a[0], b[0]), right: Math.max(a[0], b[0]),
      top: Math.min(a[1], b[1]), bottom: Math.max(a[1], b[1]) }];
  });
}
