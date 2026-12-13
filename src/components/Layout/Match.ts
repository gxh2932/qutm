// Pure, deterministic fitting. Coordinates are either normalized reference
// positions or pixels in one 1080-high Tab map. No file or window access.
import type { ZoneLayout } from "./LayoutState";

export interface Point {
  id: string;
  x: number;
  y: number;
}

export interface Fit {
  index: number;
  transform: number;
  count: number;
  error: number;
  span: number;
}

export function orient<T extends Point>(p: T, transform: number): T {
  let x = transform >= 4 ? 1 - p.x : p.x;
  let y = p.y;
  for (let i = 0; i < transform % 4; i++) [x, y] = [1 - y, x];
  return { ...p, x, y };
}

export function oriented(source: ZoneLayout, transform: number) {
  if (!transform) return source;
  return { ...source, icons: source.icons.map((p) => orient(p, transform)) };
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const anchor = (p: Point) =>
  p.id === "entrance" || p.id === "checkpoint" || p.id === "waypoint" || p.id === "boss";

interface Pair {
  source: Point;
  seen: Point;
}

// Least-squares translation and uniform zoom. Rotation and reflection are
// discrete so the reference never stretches to "explain" a bad match.
function fit(pairs: Pair[], index: number, transform: number): Fit | undefined {
  let sx = 0, sy = 0, dx = 0, dy = 0;
  const n = pairs.length;
  for (const { source: a, seen: b } of pairs) {
    sx += a.x / n;
    sy += a.y / n;
    dx += b.x / n;
    dy += b.y / n;
  }
  let denom = 0, dot = 0, span = 0;
  for (const { source: a, seen: b } of pairs) {
    denom += (a.x - sx) ** 2 + (a.y - sy) ** 2;
    dot += (a.x - sx) * (b.x - dx) + (a.y - sy) * (b.y - dy);
    span = Math.max(span, Math.hypot(b.x - dx, b.y - dy));
  }
  if (denom < 0.001 || span < (n === 2 ? 40 : 65)) return;
  const zoom = dot / denom;
  if (zoom < 250 || zoom > 5500) return;
  let total = 0;
  for (const { source: a, seen: b } of pairs) {
    total += ((a.x - sx) * zoom + dx - b.x) ** 2 +
      ((a.y - sy) * zoom + dy - b.y) ** 2;
  }
  const error = Math.sqrt(total / n) / span;
  if (error > (n === 2 ? 0.09 : 0.125)) return;
  return { index, transform, count: n, error, span };
}

// Score distinct correspondences only. A pair proposes a pose and the other
// markers vote on it. This avoids factorial searches in clusters of checkpoints.
function candidate(ref: Point[], seen: Point[], index: number, t: number) {
  let best: Fit | undefined;
  for (let i = 0; i < ref.length; i++) {
    const a = ref[i];
    for (let j = i + 1; j < ref.length; j++) {
      const b = ref[j];
      const gap = dist(a, b);
      if (gap < 0.045) continue;
      for (const p of seen) {
        if (p.id !== a.id) continue;
        for (const q of seen) {
          if (q.id !== b.id || p === q) continue;
          const len = dist(p, q);
          if (len < 80) continue;
          const zoom = len / gap;
          if (zoom < 250 || zoom > 5500) continue;
          const project = (v: Point) => ({
            id: v.id, x: p.x + (v.x - a.x) * zoom, y: p.y + (v.y - a.y) * zoom,
          });
          if (dist(project(b), q) > len * 0.24) continue;
          const pairs = [{ source: a, seen: p }, { source: b, seen: q }];
          const rest = [];
          for (const v of ref) {
            if (v === a || v === b) continue;
            const pos = project(v);
            for (const u of seen) {
              if (v.id !== u.id || p === u || q === u) continue;
              const gapToIcon = dist(pos, u);
              if (gapToIcon < Math.max(26, len * 0.17)) {
                rest.push({ source: v, seen: u, gapToIcon });
              }
            }
          }
          for (const pair of rest.sort((l, r) => l.gapToIcon - r.gapToIcon)) {
            if (!pairs.some((v) => v.seen === pair.seen || v.source === pair.source)) {
              pairs.push(pair);
            }
          }
          if (pairs.length === 2 && (p.id === q.id || seen.length !== 2 ||
              !pairs.some((v) => v.seen.id === "waypoint" || v.seen.id === "boss") ||
              !pairs.some((v) => v.seen.id === "entrance"))) continue;
          if (!pairs.some((v) => v.seen.id === "entrance")) continue;
          const result = fit(pairs, index, t);
          if (result && (!best || compare(result, best) < 0)) best = result;
        }
      }
    }
  }
  return best;
}

const compare = (a: Fit, b: Fit) => b.count - a.count || a.error - b.error;

export function match(choices: ZoneLayout[], points: Point[]): Fit | undefined {
  const seen = points.filter(anchor);
  if (seen.length < 2 || seen.length > 12) return;
  const ranked: Fit[] = [];
  choices.forEach((layout, index) => {
    const ref = layout.icons.filter(anchor);
    if (ref.length < 2 || ref.length > 12) return;
    for (let t = 0; t < 8; t++) {
      const result = candidate(ref.map((p) => orient(p, t)), seen, index, t);
      if (result) ranked.push(result);
    }
  });
  const [best, other] = ranked.sort(compare);
  if (!best || best.count * 2 < seen.length) return;
  // Multiple compatible solutions are common early in a zone. Don't break
  // ties using array order or promote a flipped, symmetric route by chance.
  if (other && best.count === other.count &&
      other.error - best.error < (best.count === 2 ? 0.06 : 0.025)) return;
  return best;
}

export function strength(fit: Fit) {
  if (fit.count < 3) return "Tentative";
  return fit.count >= 4 && fit.error < 0.045 ? "Strong fit" : "Estimate";
}

// Require independent frames for any change. Retain a good fit when Tab
// closes, but never carry it to a new zone or a new instance.
export class StableMatch {
  current?: Fit;
  private prior?: Fit;

  observe(next?: Fit) {
    const prior = this.prior;
    this.prior = next;
    if (next && prior && next.index === prior.index && next.transform === prior.transform &&
        Math.abs(prior.span - next.span) < next.span * 0.1 &&
        (!this.current || this.current.count <= next.count)) {
      this.current = next;
    }
    return this.current;
  }
}

// Keep previous visible landmarks while the player moves. Only combine
// frames with a unique translation agreed on by two separated icons.
// A missed frame, zoom change or ambiguous pan cannot invent an alignment.
export class Trail {
  private points: Point[] = [];

  update(frame: Point[]): Point[] {
    if (frame.length < 2 || frame.length > 12) return [];
    const prior = this.points;
    const shifts: { dx: number; dy: number; votes: number }[] = [];
    for (const a of prior) {
      for (const b of frame) {
        if (a.id !== b.id) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const matches = frame.filter((q) => prior.some((p) =>
          q.id === p.id && Math.hypot(p.x + dx - q.x, p.y + dy - q.y) <= 9));
        if (matches.some((q) => dist(q, b) > 70)) {
          shifts.push({ dx, dy, votes: matches.length });
        }
      }
    }
    shifts.sort((a, b) => b.votes - a.votes);
    const lead = shifts[0];
    if (!lead || shifts.some((v) => v.votes === lead.votes &&
        Math.hypot(v.dx - lead.dx, v.dy - lead.dy) > 18)) {
      this.points = frame;
      return frame;
    }
    const moved = prior.map((p) => ({ ...p, x: p.x + lead.dx, y: p.y + lead.dy }));
    this.points = [...frame, ...moved.filter((p) => !frame.some((q) =>
      dist(p, q) < 18))].slice(0, 12);
    return this.points;
  }
}
