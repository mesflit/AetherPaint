import { ThemeId } from '../types/studio';
import { ATELIER_THEMES, AtelierTheme } from '../design-system/tokens';

export const THEMES: Record<ThemeId, AtelierTheme> = ATELIER_THEMES;

export function applyThemeToDocument(themeId: ThemeId, accentColor?: string): void {
  const th = ATELIER_THEMES[themeId] ?? ATELIER_THEMES.obsidian;
  const root = document.documentElement;
  root.style.setProperty('--surface-base', th.surfaceBase);
  root.style.setProperty('--surface-panel', th.surfacePanel);
  root.style.setProperty('--surface-control', th.surfaceControl);
  root.style.setProperty('--surface-recessed', th.surfaceRecessed);
  root.style.setProperty('--stage-bg', th.stageBg);
  root.style.setProperty('--stage-grid', th.stageGrid);
  root.style.setProperty('--hairline', th.hairline);
  root.style.setProperty('--hairline-strong', th.hairlineStrong);
  root.style.setProperty('--ink-primary', th.inkPrimary);
  root.style.setProperty('--ink-secondary', th.inkSecondary);
  root.style.setProperty('--ink-muted', th.inkMuted);
  root.style.setProperty('--accent', accentColor || th.defaultAccent);
  root.style.setProperty('--accent-ink', th.accentInk);
  root.style.setProperty('--status-ok', th.statusOk);
  root.style.setProperty('--status-warn', th.statusWarn);
  root.style.setProperty('--status-danger', th.statusDanger);
  root.dataset.themeMode = th.isLight ? 'light' : 'dark';
}
