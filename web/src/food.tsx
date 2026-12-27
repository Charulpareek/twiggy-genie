// Original dish drawings, seen from above like food on a table. One drawing per kind of dish in the catalogue.
import type { ReactNode } from "react";

const STEEL = "#dbe3dd", RIM = "#f4f7f4";
/** n points spread evenly inside a circle, used for rice, sprouts and garnish. */
const scatter = (n: number, radius: number) =>
  Array.from({ length: n }, (_, i) => ({ x: 32 + Math.cos(i * 2.4) * Math.sqrt((i + 0.5) / n) * radius, y: 32 + Math.sin(i * 2.4) * Math.sqrt((i + 0.5) / n) * radius, a: (i * 67) % 180 }));
const Leaf = ({ x, y, a = 0, s = 1 }: { x: number; y: number; a?: number; s?: number }) => (
  <path transform={`translate(${x} ${y}) rotate(${a}) scale(${s})`} d="M-5 0C-3-4 3-4 5 0 3 4-3 4-5 0Z" fill="#3f8f3c" />
);
const Bowl = ({ fill, children }: { fill: string; children?: ReactNode }) => (
  <><circle cx="32" cy="32" r="29" fill={STEEL} /><circle cx="32" cy="32" r="26" fill={RIM} /><circle cx="32" cy="32" r="23" fill={fill} />{children}</>
);
const Plate = ({ children }: { children?: ReactNode }) => (
  <><circle cx="32" cy="32" r="29" fill={STEEL} /><circle cx="32" cy="32" r="26.5" fill={RIM} /><circle cx="32" cy="32" r="20" fill="none" stroke={STEEL} />{children}</>
);
const Rice = ({ base, grain, dots }: { base: string; grain: string[]; dots?: ReactNode }) => (
  <Bowl fill={base}>
    {scatter(64, 21).map((p, i) => <rect key={i} x={p.x - 2.4} y={p.y - 0.8} width="4.8" height="1.7" rx=".85" fill={grain[i % grain.length]} transform={`rotate(${p.a} ${p.x} ${p.y})`} />)}
    {dots}
  </Bowl>
);
const Curry = ({ sauce, piece, edge }: { sauce: string; piece: string; edge: string }) => (
  <Bowl fill={sauce}>
    <path d="M17 36c5-9 12 5 18-3s8-6 13-3" fill="none" stroke="#fff3da" strokeWidth="2" strokeLinecap="round" opacity=".75" />
    {[[23, 25, 12], [37, 22, -15], [30, 36, 30], [42, 38, 8], [21, 41, -20]].map(([x, y, a]) => (
      <rect key={x} x={x - 4.5} y={y - 4} width="9" height="8" rx="2" fill={piece} stroke={edge} transform={`rotate(${a} ${x} ${y})`} />
    ))}
    <Leaf x={33} y={29} a={35} /><Leaf x={38} y={31} a={-30} s={0.8} />
  </Bowl>
);
const Cup = ({ x, y, r = 6, fill }: { x: number; y: number; r?: number; fill: string }) => (
  <><circle cx={x} cy={y} r={r} fill={STEEL} stroke="#c3cec6" /><circle cx={x} cy={y} r={r - 1.8} fill={fill} /></>
);
const balls = (fill: string, light: string, r = 7.5) =>
  [[25, 24], [40, 25], [32, 38], [46, 39], [19, 38]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r={r} fill={fill} /><circle cx={x - 2} cy={y - 2.4} r={r / 3.4} fill={light} opacity=".7" /></g>);

const Biryani = ({ children }: { children: ReactNode }) => (
  <Rice base="#e08a1e" grain={["#f7b84b", "#fff1cf", "#f29b2e", "#ffd98a"]} dots={<>{children}<Leaf x={34} y={24} a={-20} /><Leaf x={28} y={41} a={25} /><path d="M41 21q5 1 6 6" stroke="#a63a50" strokeWidth="1.8" fill="none" /></>} />
);
const Egg = ({ x, y }: { x: number; y: number }) => <><ellipse cx={x} cy={y} rx="6.6" ry="5.4" fill="#fffdf5" stroke="#eadfbe" /><circle cx={x} cy={y} r="2.9" fill="#f5b12a" /></>;

const DISHES: Record<string, ReactNode> = {
  biryani: <Biryani>{[[25, 27, 15], [39, 35, -20], [23, 39, 40]].map(([x, y, a]) => <rect key={x} x={x - 4} y={y - 3.5} width="8" height="7" rx="1.6" fill="#fff6e0" stroke="#e3c78e" transform={`rotate(${a} ${x} ${y})`} />)}{[[33, 17], [45, 28], [33, 45]].map(([x, y]) => <circle key={x + y} cx={x} cy={y} r="2.4" fill="#5b9a3a" />)}</Biryani>,
  meatBiryani: <Biryani><circle cx="26" cy="27" r="5.5" fill="#8c3f1a" /><circle cx="39" cy="35" r="5" fill="#9c4a20" /></Biryani>,
  eggBiryani: <Biryani><Egg x={25} y={29} /><Egg x={40} y={36} /></Biryani>,
  dal: <Bowl fill="#6e3218">{scatter(22, 19).map((p, i) => <ellipse key={i} cx={p.x} cy={p.y} rx="2.6" ry="1.8" fill={i % 2 ? "#4a1f0e" : "#8f4a26"} transform={`rotate(${p.a} ${p.x} ${p.y})`} />)}<path d="M32 21a11 11 0 1 1-10 14 8 8 0 1 1 13 2" fill="none" stroke="#fff3da" strokeWidth="2.6" strokeLinecap="round" /><Leaf x={32} y={31} a={25} /></Bowl>,
  rice: <Rice base="#f0dfa4" grain={["#fff8e2", "#fbe9ae", "#fff"]} dots={<>{scatter(9, 17).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="1.7" fill={i % 2 ? "#4c9a45" : "#d9822b"} />)}<Leaf x={33} y={31} a={20} /></>} />,
  khichdi: <Bowl fill="#e9b93c">{scatter(34, 20).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="1.9" fill={i % 3 ? "#f7d571" : "#fff0b8"} />)}<circle cx="32" cy="31" r="5.5" fill="#ffe08a" /><Leaf x={39} y={26} a={-30} /><Leaf x={26} y={39} a={15} s={0.8} /></Bowl>,
  dosa: <Plate><path d="M9 38 48 17c4-2 9 3 6 7L20 47C13 51 5 43 9 38Z" fill="#d98a2b" /><path d="M12 39 49 19c2-1 4 1 3 3L18 44c-4 2-8-3-6-5Z" fill="#eeb055" /><path d="m20 38 6-3m3-2 7-4m3-2 6-4" stroke="#c47520" strokeWidth="1.6" strokeLinecap="round" /><Cup x={42} y={43} fill="#f6f4ea" /><Cup x={30} y={49} r={5} fill="#c4402a" /></Plate>,
  idli: <Plate>{[[23, 24], [38, 22], [29, 38]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r="8.5" fill="#e6e2d3" /><circle cx={x} cy={y - 0.8} r="7.8" fill="#fffdf5" /></g>)}<Cup x={44} y={39} r={8} fill="#cf7a23" /><Leaf x={44} y={39} a={30} s={0.7} /></Plate>,
  vada: <Plate>{[[24, 25], [40, 26], [31, 41]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r="9" fill="#a85f1f" /><circle cx={x} cy={y - 0.8} r="8" fill="#c97b30" /><circle cx={x} cy={y - 0.5} r="2.8" fill="#f4f7f4" /></g>)}<Cup x={47} y={41} r={5} fill="#f6f4ea" /></Plate>,
  curry: <Curry sauce="#d9601f" piece="#fff6e0" edge="#ead9b0" />,
  meat: <Curry sauce="#a93a1c" piece="#c9742f" edge="#8f4a1b" />,
  prawn: <Bowl fill="#df6a2c">{[[24, 26, 0], [41, 27, 100], [32, 42, 215]].map(([x, y, a]) => <g key={x} transform={`translate(${x} ${y}) rotate(${a})`}><path d="M-6 4A7 7 0 1 1 6 4" fill="none" stroke="#ff9d7a" strokeWidth="5.5" strokeLinecap="round" /><path d="M-6 1.5 -3 0M-3.5 -4.5-1.5-2M2-5.5 1.5-2.5" stroke="#e0603c" strokeWidth="1" /><path d="m6 4 3 4-6-1Z" fill="#e0603c" /></g>)}<Leaf x={33} y={33} a={20} /></Bowl>,
  crab: <Plate><g stroke="#c8401f" strokeWidth="2.6" strokeLinecap="round" fill="none"><path d="M21 34 12 30M21 38l-9 2M23 42l-7 6M43 34l9-4M43 38l9 2M41 42l7 6M23 29l-6-9M41 29l6-9" /></g><ellipse cx="32" cy="35" rx="13" ry="10" fill="#e2562f" /><path d="M13 14c5-2 8 3 5 7l-3-3-3 1c-2-2-1-4 1-5ZM51 14c-5-2-8 3-5 7l3-3 3 1c2-2 1-4-1-5Z" fill="#e2562f" /><circle cx="28" cy="29" r="1.6" fill="#17201b" /><circle cx="36" cy="29" r="1.6" fill="#17201b" /><path d="M27 38q5 3 10 0" stroke="#b03516" strokeWidth="1.6" fill="none" strokeLinecap="round" /></Plate>,
  fish: <Plate><path d="M11 33c8-13 25-13 33-2l9-7c1 6 1 11 0 17l-9-7c-8 12-25 12-33-1Z" fill="#d8862c" /><path d="M15 33c7-9 18-10 25-3" stroke="#f2b566" strokeWidth="2.4" fill="none" strokeLinecap="round" /><path d="m25 27 4 12m3-12 4 11" stroke="#a65c15" strokeWidth="2" strokeLinecap="round" /><circle cx="18.5" cy="31.5" r="1.7" fill="#17201b" /><path d="M36 46a7 7 0 0 1 13-3Z" fill="#f4d03c" stroke="#e0b41c" /></Plate>,
  noodles: <Bowl fill="#e2a43a"><g fill="none" stroke="#f9d98c" strokeWidth="2.6" strokeLinecap="round"><path d="M14 27c7-9 14 6 20-2s10-3 14 1M12 34c8-7 14 5 22-1s11-1 18 2M15 42c7-7 13 4 19-2s9 0 14 1M25 15c4 5 10 0 15 3" /><circle cx="32" cy="32" r="7" /><circle cx="32" cy="32" r="3" /></g><path d="m19 21 6 3M44 41l-6 2M41 21l3 5" stroke="#c4402a" strokeWidth="2.6" strokeLinecap="round" /><Leaf x={23} y={39} a={30} /><Leaf x={42} y={33} a={-50} s={0.9} /></Bowl>,
  manchurian: <Bowl fill="#8a2f16">{balls("#b8551f", "#e58d4c")}<Leaf x={33} y={29} a={40} s={0.8} /><Leaf x={26} y={33} a={-20} s={0.7} /></Bowl>,
  salad: <Bowl fill="#6fae4a">{[[22, 23, 10], [40, 21, 80], [45, 36, 140], [31, 45, 200], [18, 38, 290]].map(([x, y, a]) => <path key={x} transform={`translate(${x} ${y}) rotate(${a})`} d="M-9 0C-6-8 6-8 9 0 6 7-6 7-9 0Z" fill={a % 20 ? "#8cc763" : "#4f9440"} />)}<circle cx="29" cy="28" r="5" fill="#e2452f" /><circle cx="29" cy="28" r="3" fill="#f47a5e" /><circle cx="38" cy="38" r="5" fill="#d7efb4" stroke="#7fb75a" />{scatter(12, 14).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="1.2" fill="#fff3cf" />)}</Bowl>,
  grill: <Bowl fill="#e9e3cd"><path d="M12 38a23 23 0 0 0 40 5L32 32Z" fill="#7ab655" />{[[20, 20], [28, 17], [36, 18]].map(([x, y]) => <g key={x} transform={`rotate(12 ${x} ${y})`}><rect x={x} y={y} width="8" height="19" rx="4" fill="#c1702b" /><path d={`M${x + 1} ${y + 6}h6m-6 5h6`} stroke="#7a3d10" strokeWidth="1.7" /></g>)}<circle cx="27" cy="44" r="3.5" fill="#e2452f" /><circle cx="37" cy="46" r="3.5" fill="#e2452f" /></Bowl>,
  bread: <Plate><circle cx="29" cy="32" r="18" fill="#c98a3a" /><circle cx="29" cy="31.5" r="17" fill="#eac07c" />{[[22, 25], [33, 23], [36, 34], [25, 38], [30, 31]].map(([x, y]) => <ellipse key={x} cx={x} cy={y} rx="2.8" ry="2" fill="#b8742a" opacity=".7" />)}<rect x="25" y="28" width="7" height="6" rx="1.5" fill="#fff3b8" /><Cup x={48} y={42} r={7} fill="#fffdf5" /></Plate>,
  chole: <Plate><circle cx="25" cy="26" r="15" fill="#d99a45" /><circle cx="24" cy="24.5" r="13" fill="#f0c987" /><ellipse cx="20" cy="20" rx="4" ry="2.5" fill="#fff0cf" opacity=".8" /><Cup x={43} y={41} r={11} fill="#8a4418" />{[[39, 38], [45, 37], [41, 44], [47, 43]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.4" fill="#d9a35a" />)}</Plate>,
  pav: <Plate><rect x="12" y="20" width="26" height="23" rx="9" fill="#c5792c" /><rect x="13.5" y="20" width="23" height="18" rx="8" fill="#e5a354" /><path d="M13 38q12 6 24 0" stroke="#5e9f45" strokeWidth="3" fill="none" /><ellipse cx="21" cy="25" rx="4.5" ry="2" fill="#f7cf97" /><Cup x={46} y={33} r={8} fill="#d2461f" /><Leaf x={46} y={33} s={0.7} /></Plate>,
  puri: <Plate>{[[21, 23], [35, 20], [27, 35], [41, 33], [31, 47], [17, 36]].map(([x, y]) => <g key={x}><circle cx={x} cy={y} r="6.8" fill="#c98436" /><circle cx={x} cy={y - 0.6} r="6" fill="#eebd72" /><circle cx={x} cy={y} r="2.6" fill="#7a4a1d" /></g>)}<Cup x={46} y={45} r={7} fill="#5b9a3a" /></Plate>,
  roll: <Plate><g transform="rotate(-32 32 32)"><rect x="11" y="23" width="42" height="7.5" rx="3.7" fill="#e9bb74" /><rect x="11" y="34" width="42" height="7.5" rx="3.7" fill="#e9bb74" /><rect x="11" y="23" width="17" height="7.5" rx="2" fill="#fff" stroke={STEEL} /><rect x="36" y="34" width="17" height="7.5" rx="2" fill="#fff" stroke={STEEL} /><circle cx="52" cy="26.7" r="3.6" fill="#b5491d" /><circle cx="12" cy="37.7" r="3.6" fill="#b5491d" /><circle cx="52" cy="26.7" r="1.5" fill="#7ab655" /><circle cx="12" cy="37.7" r="1.5" fill="#7ab655" /></g></Plate>,
  thali: <Plate>{[[21, 20, "#d9601f"], [37, 16, "#e9b93c"], [48, 29, "#5b9a3a"]].map(([x, y, f]) => <Cup key={x} x={x as number} y={y as number} r={7} fill={f as string} />)}<path d="M13 35a20 20 0 0 0 15 16 13 13 0 0 0 3-15 12 12 0 0 0-18-1Z" fill="#fffdf5" stroke="#e8e2cd" /><circle cx="42" cy="44" r="8" fill="#eac07c" stroke="#c98a3a" /></Plate>,
  jamun: <Bowl fill="#e9a94a">{balls("#7a3213", "#c9743a", 7.8)}{scatter(8, 18).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="1.2" fill="#8cc763" />)}</Bowl>,
  rasmalai: <Bowl fill="#ffedb5">{[[24, 25], [40, 26], [32, 40]].map(([x, y]) => <g key={x}><circle cx={x} cy={y + 0.8} r="8.5" fill="#ecd48a" /><circle cx={x} cy={y} r="8" fill="#fffbe9" /><circle cx={x} cy={y} r="1.8" fill="#8cc763" /></g>)}<path d="m30 30 3 1m11 7 3 1M20 38l2 2" stroke="#d6791d" strokeWidth="1.6" strokeLinecap="round" /></Bowl>,
  custard: <Bowl fill="#ffe08a">{scatter(15, 18).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="3" fill={["#e2452f", "#8cc763", "#7a3b8c", "#ff9f3a"][i % 4]} />)}</Bowl>,
  brownie: <Plate><rect x="17" y="18" width="29" height="27" rx="3" fill="#3f1f10" /><rect x="17" y="17" width="29" height="24" rx="3" fill="#6b3a1f" /><path d="M20 23c5 5 9-4 14 1s6-1 9 1M20 32c5 5 9-4 14 1s6-1 9 1" stroke="#c98a5a" strokeWidth="1.8" fill="none" /><circle cx="42" cy="43" r="7" fill="#fffaf0" /><circle cx="40" cy="41" r="2" fill="#fff" /></Plate>,
  chikki: <Plate><g transform="rotate(-10 32 32)">{[[15, 18], [33, 18], [15, 34], [33, 34]].map(([x, y]) => <g key={`${x}${y}`}><rect x={x} y={y} width="16" height="14" rx="2" fill="#b9691f" />{[[4, 4], [10, 5], [6, 10], [12, 10]].map(([a, b]) => <ellipse key={a} cx={x + a} cy={y + b} rx="2.5" ry="1.7" fill="#f2cf94" />)}</g>)}</g></Plate>,
};

const KINDS: [RegExp, string][] = [
  [/fried rice|lemon rice|jeera rice/i, "rice"], [/(chicken|mutton).*biryani/i, "meatBiryani"], [/egg biryani/i, "eggBiryani"], [/biryani/i, "biryani"], [/khichdi|upma/i, "khichdi"], [/dosa/i, "dosa"], [/idli/i, "idli"],
  [/vada pav|pav bhaji|dabeli/i, "pav"], [/vada/i, "vada"], [/prawn|seafood/i, "prawn"], [/crab/i, "crab"], [/fish/i, "fish"], [/noodle/i, "noodles"],
  [/manchurian/i, "manchurian"], [/grilled/i, "grill"], [/salad|sprout|healthy/i, "salad"], [/paratha/i, "bread"], [/chole/i, "chole"], [/puri|chaat/i, "puri"],
  [/roll/i, "roll"], [/thali/i, "thali"], [/jamun|dessert/i, "jamun"], [/rasmalai/i, "rasmalai"], [/custard/i, "custard"], [/brownie/i, "brownie"], [/chikki/i, "chikki"],
  [/dal/i, "dal"], [/chicken|mutton|rogan/i, "meat"],
];
export const FOOD_KINDS = Object.keys(DISHES);
export const foodKind = (name: string) => KINDS.find(([p]) => p.test(name))?.[1] ?? "curry";
export const Food = ({ name, kind, size = 48 }: { name?: string; kind?: string; size?: number }) => (
  <svg className="food" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">{DISHES[kind ?? foodKind(name ?? "")]}</svg>
);

/** A genie's lamp that is also a gravy boat. */
export const Logo = ({ size = 30 }: { size?: number }) => (
  <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 21h20c4 0 6-4 10-5-1 7-6 14-15 14h-5c-6 0-10-4-10-9Z" fill="#f2b221" /><path d="M8 23c-6-2-6-8 0-7" stroke="#f2b221" strokeWidth="2.6" /><path d="M14 34h11" stroke="#f2b221" strokeWidth="3" />
    <path d="M18 16c-4-4 4-5 0-11M24 15c-3-3 3-4 0-8" stroke="currentColor" strokeWidth="2.2" />
  </svg>
);
export const Chilli = () => <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M11 4c2 4-2 10-9 10 4-2 4-7 6-10Z" fill="#d23a24" /><path d="M9.5 4.5C10 2.5 11.5 2 13 2" stroke="#3f8f3c" strokeWidth="1.7" fill="none" strokeLinecap="round" /></svg>;
const LINE: Record<string, ReactNode> = {
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  shield: <><path d="M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6Z" /><path d="m9 12 2 2 4-4" /></>,
  ask: <><path d="M4 5h16v11H10l-5 4v-4H4Z" /><path d="m9 10.5 2 2 4-4" /></>,
  plug: <><path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0ZM12 17v4" /></>,
  shop: <><path d="M4 10v10h16V10M3 10l2-6h14l2 6Z" /><path d="M10 20v-5h4v5" /></>,
  home: <path d="M4 11 12 4l8 7v9h-5v-5H9v5H4Z" />,
  again: <><path d="M20 12a8 8 0 1 1-2.5-5.8" /><path d="M20 3v4h-4" /></>,
};
export const Line = ({ name, size = 22 }: { name: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{LINE[name]}</svg>
);
export const Scooter = () => (
  <svg viewBox="0 0 40 28" width="36" height="25" aria-hidden="true"><rect x="3" y="4" width="13" height="11" rx="2" fill="#f2b221" /><path d="M4 17h13l3 4h6l4-15h4" stroke="#0b5d3b" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /><circle cx="10" cy="22" r="4.5" fill="#17201b" /><circle cx="10" cy="22" r="1.7" fill="#fff" /><circle cx="31" cy="22" r="4.5" fill="#17201b" /><circle cx="31" cy="22" r="1.7" fill="#fff" /></svg>
);
