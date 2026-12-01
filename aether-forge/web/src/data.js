// Game data exported from the Roblox version's shared modules (web/export.luau).
import raw from './data.json';
import { decode } from './math.js';

export const DATA = decode(raw);
for (const name in DATA.rigs) {
  const rig = DATA.rigs[name];
  for (const j in rig.joints) rig.joints[j].c1inv = rig.joints[j].c1.inv();
}
export const Config = DATA.config;
export const Moves = DATA.moves;
export const Arena = DATA.arena;
export const Rigs = DATA.rigs;
export const Weapons = DATA.weapons;

// Color helpers: exported colors are sRGB {r,g,b} in 0..1
export const rgb = (r, g, b) => ({ r: r / 255, g: g / 255, b: b / 255, isColor: true });
export const css = (c, a = 1) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
export const Palette = Config.Palette;
export const VIOLET = rgb(176, 90, 255);
export const WHITE = rgb(255, 255, 255);
