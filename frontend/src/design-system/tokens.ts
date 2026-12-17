/**
 * AetherPaint Design System — Single Source of Truth
 *
 * Anti-Slop Design Principles:
 * 1. Physical Atelier Identity: Warm graphite, archival washi paper, sumi ink, and cadmium vermilion.
 *    Zero generic indigo/pink SaaS gradients, zero neon glows, zero default shadcn/Tailwind clones.
 * 2. Architectural Precision: Flush 1px hairlines, 2px-4px crisp radii, recessed slider channels,
 *    and clear spatial rhythm instead of nested floating rounded cards.
 * 3. Typographic Hierarchy: Expressive grotesk UI display paired with technical monospace readouts
 *    (tabular numerals for coordinates, px, DPI, opacity, zoom, seed).
 * 4. Instrument Microcopy: Direct, terse studio terminology — zero filler slogans or decorative emojis.
 */

import { ThemeId } from '../types/studio';

export interface AtelierTheme {
  id: ThemeId;
  name: string;
  materialNote: string;
  surfaceBase: string;
  surfacePanel: string;
  surfaceControl: string;
  surfaceRecessed: string;
  stageBg: string;
  stageGrid: string;
  hairline: string;
  hairlineStrong: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  defaultAccent: string;
  accentInk: string;
  statusOk: string;
  statusWarn: string;
  statusDanger: string;
  isLight?: boolean;
}

export const ATELIER_THEMES: Record<ThemeId, AtelierTheme> = {
  obsidian: {
    id: 'obsidian',
    name: 'Atelier Graphite',
    materialNote: 'Warm drafting charcoal & vermilion seal',
    surfaceBase: '#121110',
    surfacePanel: '#181715',
    surfaceControl: '#22201d',
    surfaceRecessed: '#0e0d0c',
    stageBg: '#0b0a09',
    stageGrid: 'rgba(242, 237, 228, 0.055)',
    hairline: 'rgba(242, 237, 228, 0.09)',
    hairlineStrong: 'rgba(242, 237, 228, 0.18)',
    inkPrimary: '#f2ede4',
    inkSecondary: '#b8b0a2',
    inkMuted: '#7d766b',
    defaultAccent: '#e04f26',
    accentInk: '#fffaf5',
    statusOk: '#3fa36b',
    statusWarn: '#d4942a',
    statusDanger: '#d9483b',
  },
  paper: {
    id: 'paper',
    name: 'Washi Paper',
    materialNote: 'Archival cotton stock & sumi ink',
    surfaceBase: '#ebe6dc',
    surfacePanel: '#f6f3ec',
    surfaceControl: '#ece7dd',
    surfaceRecessed: '#e2dcd0',
    stageBg: '#dcd5c7',
    stageGrid: 'rgba(23, 21, 18, 0.075)',
    hairline: 'rgba(23, 21, 18, 0.11)',
    hairlineStrong: 'rgba(23, 21, 18, 0.24)',
    inkPrimary: '#171512',
    inkSecondary: '#4d473f',
    inkMuted: '#7c7468',
    defaultAccent: '#c43b24',
    accentInk: '#fffcf7',
    statusOk: '#247a4b',
    statusWarn: '#b37414',
    statusDanger: '#be3428',
    isLight: true,
  },
  midnight: {
    id: 'midnight',
    name: 'Drafting Slate',
    materialNote: 'Technical blueprint steel & cobalt ink',
    surfaceBase: '#111418',
    surfacePanel: '#171b21',
    surfaceControl: '#20262f',
    surfaceRecessed: '#0d1014',
    stageBg: '#0a0c10',
    stageGrid: 'rgba(218, 228, 240, 0.05)',
    hairline: 'rgba(218, 228, 240, 0.09)',
    hairlineStrong: 'rgba(218, 228, 240, 0.19)',
    inkPrimary: '#e8edf4',
    inkSecondary: '#9aa7b8',
    inkMuted: '#657282',
    defaultAccent: '#2b7fff',
    accentInk: '#f8fbff',
    statusOk: '#38a169',
    statusWarn: '#d69e2e',
    statusDanger: '#e04f47',
  },
  nord: {
    id: 'nord',
    name: 'Sumi Brass',
    materialNote: 'Pure ink black & machined brass',
    surfaceBase: '#0b0b0c',
    surfacePanel: '#121214',
    surfaceControl: '#1b1b1e',
    surfaceRecessed: '#080809',
    stageBg: '#060607',
    stageGrid: 'rgba(226, 214, 190, 0.05)',
    hairline: 'rgba(226, 214, 190, 0.09)',
    hairlineStrong: 'rgba(226, 214, 190, 0.19)',
    inkPrimary: '#eeeae2',
    inkSecondary: '#a9a295',
    inkMuted: '#6e685e',
    defaultAccent: '#c99746',
    accentInk: '#120e07',
    statusOk: '#4a9e6f',
    statusWarn: '#d49a3a',
    statusDanger: '#cf4c40',
  },
  neon: {
    id: 'neon',
    name: 'Botanical Ink',
    materialNote: 'Deep pine slate & viridian pigment',
    surfaceBase: '#0f1412',
    surfacePanel: '#141c19',
    surfaceControl: '#1d2824',
    surfaceRecessed: '#0b100e',
    stageBg: '#090d0b',
    stageGrid: 'rgba(220, 236, 226, 0.05)',
    hairline: 'rgba(220, 236, 226, 0.09)',
    hairlineStrong: 'rgba(220, 236, 226, 0.19)',
    inkPrimary: '#e9f0ec',
    inkSecondary: '#9ab0a4',
    inkMuted: '#64796e',
    defaultAccent: '#36a874',
    accentInk: '#06150e',
    statusOk: '#36a874',
    statusWarn: '#d49a3a',
    statusDanger: '#d9534f',
  },
  sakura: {
    id: 'sakura',
    name: 'Terracotta Clay',
    materialNote: 'Kiln umber & burnt sienna',
    surfaceBase: '#161211',
    surfacePanel: '#1e1816',
    surfaceControl: '#29211e',
    surfaceRecessed: '#110d0c',
    stageBg: '#0d0a09',
    stageGrid: 'rgba(244, 228, 218, 0.05)',
    hairline: 'rgba(244, 228, 218, 0.09)',
    hairlineStrong: 'rgba(244, 228, 218, 0.19)',
    inkPrimary: '#f4ebe4',
    inkSecondary: '#b8a59b',
    inkMuted: '#7f6e66',
    defaultAccent: '#d66844',
    accentInk: '#fffaf7',
    statusOk: '#4da370',
    statusWarn: '#d99834',
    statusDanger: '#d9483b',
  },
};

export const DESIGN_ACCENT_SWATCHES = [
  { name: 'Vermilion Seal', hex: '#e04f26' },
  { name: 'Machined Brass', hex: '#c99746' },
  { name: 'Viridian Pigment', hex: '#36a874' },
  { name: 'Cobalt Drafting', hex: '#2b7fff' },
  { name: 'Burnt Sienna', hex: '#d66844' },
  { name: 'Crimson Lacquer', hex: '#c43b24' },
];
