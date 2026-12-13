// Relative nodes transcribed from PoE2DB's public topology diagrams.
// See VISUAL_MATCHING.md for sources and projection limits. Only the layout
// widget sees these extra choices, never the editor or saved/imported layouts.
import type { ZoneLayout } from "./LayoutState";

type Node = [string, string, number, number];

const graphs: Record<string, Node[][]> = {
  G2_10_1: [
    [["entrance","Caravan",8,3],["entrance","Mine",5,9],["checkpoint","",3,2],["checkpoint","",3,8]],
    [["checkpoint","",1,7],["entrance","Caravan",7,8],["entrance","Mine",4,1],["checkpoint","",7,2]],
    [["checkpoint","",4,8],["entrance","Caravan",8,7],["entrance","Mine",6,0],["checkpoint","",3,1]],
    [["entrance","Caravan",1,8],["checkpoint","",8,6],["checkpoint","",2,2],["entrance","Mine",9,4]],
    [["checkpoint","",5,1],["entrance","Caravan",0,0],["entrance","Mine",4,8],["checkpoint","",9,7]],
    [["checkpoint","",8,2],["entrance","Caravan",1,1],["entrance","Mine",9,5],["checkpoint","",4,9]],
    [["checkpoint","",6,0],["entrance","Caravan",0,2],["checkpoint","",5,8],["entrance","Mine",2,9]],
    [["checkpoint","",2,4],["entrance","Caravan",0,8],["entrance","Mine",8,6],["checkpoint","",8,1]],
  ],
  G2_10_2: [
    [["entrance","Quarry",0,0],["boss","Rudja",6,6],["empty","",4,4]],
    [["entrance","Quarry",3,0],["boss","Rudja",4,6],["empty","",2,6],["empty","",4,4]],
    [["entrance","Quarry",0,0],["boss","Rudja",9,2],["empty","",5,4],["empty","",7,0]],
    [["entrance","Quarry",2,0],["boss","Rudja",4,6],["empty","",1,5],["empty","",4,3]],
  ],
  G1_11: [
    [["boss","Crowbell",0,0],["entrance","Farmlands",3,9],["entrance","Cemetery",9,1],["entrance","Freythorn",8,8]],
    [["boss","Crowbell",0,0],["entrance","Farmlands",5,0],["entrance","Cemetery",9,5],["entrance","Freythorn",2,9]],
    [["boss","Crowbell",2,0],["entrance","Farmlands",1,8],["entrance","Cemetery",9,4],["entrance","Freythorn",0,0]],
    [["boss","Crowbell",4,6],["entrance","Farmlands",4,0],["entrance","Cemetery",1,9],["entrance","Freythorn",8,1]],
    [["boss","Crowbell",0,4],["entrance","Farmlands",2,0],["entrance","Cemetery",9,8],["entrance","Freythorn",7,0]],
    [["boss","Crowbell",0,8],["entrance","Farmlands",0,1],["entrance","Cemetery",9,8],["entrance","Freythorn",5,0]],
    [["boss","Crowbell",0,0],["entrance","Farmlands",9,4],["entrance","Cemetery",5,1],["entrance","Freythorn",1,8]],
    [["boss","Crowbell",0,0],["entrance","Farmlands",7,9],["entrance","Cemetery",7,1],["entrance","Freythorn",2,9]],
    [["boss","Crowbell",8,0],["entrance","Farmlands",0,6],["entrance","Cemetery",2,0],["entrance","Freythorn",8,8]],
    [["boss","Crowbell",0,0],["entrance","Farmlands",8,8],["entrance","Cemetery",0,6],["entrance","Freythorn",2,9]],
    [["boss","Crowbell",1,0],["entrance","Farmlands",6,9],["entrance","Cemetery",0,5],["entrance","Freythorn",9,8]],
    [["boss","Crowbell",0,0],["entrance","Farmlands",8,0],["entrance","Cemetery",0,9],["entrance","Freythorn",9,7]],
  ],
  G2_2: [
    [["boss","Balbala",2,6],["entrance","Caravan",12,3],["entrance","Halani Gates",0,2]],
    [["boss","Balbala",7,2],["entrance","Caravan",14,3],["entrance","Halani Gates",1,2]],
    [["boss","Balbala",1,4],["entrance","Caravan",12,4],["entrance","Halani Gates",0,7]],
    [["boss","Balbala",6,2],["entrance","Caravan",3,12],["entrance","Halani Gates",0,1]],
    [["entrance","Caravan",4,12],["entrance","Halani Gates",7,1],["boss","Balbala",1,12]],
    [["entrance","Caravan",1,7],["entrance","Halani Gates",12,1],["boss","Balbala",5,3]],
    [["boss","Balbala",7,12],["entrance","Caravan",4,0],["entrance","Halani Gates",1,12]],
    [["boss","Balbala",12,1],["entrance","Caravan",0,4],["entrance","Halani Gates",12,7]],
  ],
  G2_5_2: [
    [["entrance","Badlands",0,9],["boss","Boss",8,1],["checkpoint","",7,8],["checkpoint","",5,6],["checkpoint","",1,3]],
    [["entrance","Badlands",7,9],["boss","Boss",3,0],["checkpoint","",9,6],["checkpoint","",6,6],["checkpoint","",1,7]],
    [["entrance","Badlands",0,0],["boss","Boss",9,10],["checkpoint","",2,8],["checkpoint","",7,7],["checkpoint","",9,6]],
    [["entrance","Badlands",6,0],["checkpoint","",1,5],["boss","Boss",1,10],["checkpoint","",8,8],["checkpoint","",4,6]],
  ],
};

function project(nodes: Node[], index: number): ZoneLayout {
  const xy = nodes.map(([id, label, u, v]) => ({
    id, label, x: u - v, y: (u + v) * 0.6,
  }));
  const xs = xy.map((p) => p.x);
  const ys = xy.map((p) => p.y);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const scale = 0.74 / Math.max(1, Math.max(...xs)-Math.min(...xs), Math.max(...ys)-Math.min(...ys));
  return {
    name: "Topology " + (index + 1),
    icons: xy.map((p) => ({ ...p, x: 0.5 + (p.x - cx) * scale, y: 0.5 + (p.y - cy) * scale })),
    lines: [],
  };
}

const extras: Record<string, ZoneLayout[]> = Object.fromEntries(
  Object.entries(graphs).map(([zone, rows]) => [zone, rows.map(project)]),
);

export function references(zone: string) {
  return extras[zone] ?? [];
}
