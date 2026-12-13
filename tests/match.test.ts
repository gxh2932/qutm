import { expect, test } from "bun:test";
import { match, oriented, StableMatch, strength, Trail, type Point } from "../src/components/Layout/Match";
import { references } from "../src/components/Layout/References";
import type { ZoneLayout } from "../src/components/Layout/LayoutState";

const source: ZoneLayout = {
  name: "test", lines: [{fromIconId: 0, toIconId: 2}],
  icons: [
    {id: "entrance", x: .14, y: .71},
    {id: "waypoint", x: .33, y: .75},
    {id: "checkpoint", x: .87, y: .68},
    {id: "checkpoint", x: .81, y: .42},
    {id: "boss", x: .39, y: .18},
  ],
};

const project = (l: ZoneLayout, t: number): Point[] =>
  oriented(l, t).icons.map((v, i) => ({
    id: v.id, x: Math.round(v.x * 900 + 144 + i % 4),
    y: Math.round(v.y * 900 - 50 - i % 3),
  }));

test("translation, zoom, detection noise, rotation and reflection", () => {
  const original = JSON.stringify(source);
  for (let t = 0; t < 8; t++) {
    const input = project(source, t).slice(0, 4).reverse();
    const fit = match([...references("G2_10_1"), source], input);
    expect(fit?.index).toBe(8);
    expect(fit?.transform).toBe(t);
    expect(fit?.count).toBe(4);
    expect(oriented(source, t).lines).toEqual(source.lines);
  }
  expect(JSON.stringify(source)).toBe(original);
});

test("two markers yield at most a tentative fit, symmetric and duplicate fits abstain", () => {
  const frame = project(source, 0);
  expect(strength(match([source], frame.slice(0,2))!)).toBe("Tentative");
  expect(match([source], [])).toBeUndefined();
  expect(match([source], frame.slice(0,1))).toBeUndefined();
  expect(match([source, source], frame)).toBeUndefined();
  const symmetric = { ...source, icons: [source.icons[0], {...source.icons[1], y: .71}] };
  expect(match([symmetric], project(symmetric, 0))).toBeUndefined();
  expect(match([source], Array(13).fill(frame[0]))).toBeUndefined();
});

test("32 labelled topology references can be recovered in idealized noisy observations", () => {
  let total = 0;
  for (const zone of ["G1_11", "G2_10_1", "G2_2", "G2_5_2"]) {
    const variants = references(zone);
    variants.forEach((layout, i) => {
      const fit = match(variants, project(layout, i % 8));
      expect(fit?.index).toBe(i);
      expect(fit?.transform).toBe(i % 8);
      total++;
    });
  }
  expect(total).toBe(32);
  expect(references("missing")).toEqual([]);
  expect(references("G2_10_2").length).toBe(4);
});

test("do not guess from repeated untyped markers", () => {
  const pts = project(source, 4);
  const clutter = [pts[2], {...pts[2], x: 690}, pts[3]];
  expect(match([source], clutter)).toBeUndefined();
  expect(match([source], pts.slice(0, 3).map((v) => ({...v, x:1,y:2})))).toBeUndefined();
});

test("require two consecutive observations, keep last fit when Tab closes", () => {
  const state = new StableMatch();
  const a = match([source], project(source, 0))!;
  const b = match([source], project(source, 5))!;
  expect(state.observe(a)).toBeUndefined();
  expect(state.observe()).toBeUndefined();
  expect(state.observe(a)).toBeUndefined();
  expect(state.observe(b)).toBeUndefined();
  expect(state.observe(b)).toEqual(b);
  expect(state.observe()).toEqual(b);
  expect(strength(b)).toBe("Strong fit");
  expect(new StableMatch().current).toBeUndefined();
});

test("pan carries landmarks only with a unique pair and matching scale", () => {
  const trail = new Trail();
  const frame = project(source, 0);
  const shifted = frame.slice(1,4).map(v => ({...v, x:v.x - 408, y:v.y + 11}));
  trail.update(frame.slice(0,3));
  const together = trail.update(shifted);
  expect(together.length).toBe(4);
  expect(match([source], together)?.count).toBe(4);
  const zoomed = shifted.map(p => ({...p, x:p.x * 1.7, y:p.y * 1.7}));
  expect(trail.update(zoomed)).toEqual(zoomed);
});
