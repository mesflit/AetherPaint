import { ThemeId } from '../types/studio';

export interface ThemeTokens {
  id: ThemeId;
  name: string;
  bgApp: string;
  bgPanel: string;
  bgElevated: string;
  bgCanvasStage: string;
  border: string;
  text: string;
  textMuted: string;
  defaultAccent: string;
}

export const THEMES: Record<ThemeId, ThemeTokens> = {
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian Studio',
    bgApp: '#0c0d12',
    bgPanel: '#13151e',
    bgElevated: '#1c1f2c',
    bgCanvasStage: '#090a0f',
    border: 'rgba(255,255,255,0.08)',
    text: '#f1f5f9',
    textMuted: '#94a3b8',
    defaultAccent: '#6366f1',
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight Ink',
    bgApp: '#080c18',
    bgPanel: '#0f1629',
    bgElevated: '#18223d',
    bgCanvasStage: '#050811',
    border: 'rgba(148,163,184,0.14)',
    text: '#e2e8f0',
    textMuted: '#8ba1be',
    defaultAccent: '#38bdf8',
  },
  paper: {
    id: 'paper',
    name: 'Paper Light',
    bgApp: '#eef1f6',
    bgPanel: '#ffffff',
    bgElevated: '#f3f5f9',
    bgCanvasStage: '#dfe4ec',
    border: 'rgba(15,23,42,0.11)',
    text: '#0f172a',
    textMuted: '#64748b',
    defaultAccent: '#4f46e5',
  },
  neon: {
    id: 'neon',
    name: 'Cyber Neon',
    bgApp: '#0a0712',
    bgPanel: '#140e24',
    bgElevated: '#1f1638',
    bgCanvasStage: '#06040b',
    border: 'rgba(236,72,153,0.22)',
    text: '#fdf4ff',
    textMuted: '#c084fc',
    defaultAccent: '#ec4899',
  },
  nord: {
    id: 'nord',
    name: 'Nord Frost',
    bgApp: '#242933',
    bgPanel: '#2e3440',
    bgElevated: '#3b4252',
    bgCanvasStage: '#1e222a',
    border: 'rgba(216,222,233,0.12)',
    text: '#eceff4',
    textMuted: '#a3b1c6',
    defaultAccent: '#88c0d0',
  },
  sakura: {
    id: 'sakura',
    name: 'Sakura Ink',
    bgApp: '#171016',
    bgPanel: '#211720',
    bgElevated: '#2e202d',
    bgCanvasStage: '#110b10',
    border: 'rgba(244,114,182,0.16)',
    text: '#fdf2f8',
    textMuted: '#d6a4c0',
    defaultAccent: '#f472b6',
  },
};

export function applyThemeToDocument(themeId: ThemeId, accentColor?: string): void {
  const th = THEMES[themeId] ?? THEMES.obsidian;
  const root = document.documentElement;
  root.style.setProperty('--bg-app', th.bgApp);
  root.style.setProperty('--bg-panel', th.bgPanel);
  root.style.setProperty('--bg-elevated', th.bgElevated);
  root.style.setProperty('--bg-stage', th.bgCanvasStage);
  root.style.setProperty('--border', th.border);
  root.style.setProperty('--text', th.text);
  root.style.setProperty('--text-muted', th.textMuted);
  root.style.setProperty('--accent', accentColor || th.defaultAccent);
}
