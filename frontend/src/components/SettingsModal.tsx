import React, { useState } from 'react';
import {
  CanvasBackground,
  LocaleCode,
  ThemeId,
  UILayoutConfig,
  WorkspacePreset,
} from '../types/studio';
import { CANVAS_PRESETS } from '../engine/brushes';
import { CanvasEngine } from '../engine/canvasEngine';
import { LOCALE_NAMES, t } from '../i18n/locales';
import { THEMES } from '../themes/themes';
import { DESIGN_ACCENT_SWATCHES } from '../design-system/tokens';
import { Download, FileImage, Film, Layers, X } from 'lucide-react';

interface ResolutionModalProps {
  mode: 'new' | 'resize';
  engine: CanvasEngine;
  locale: LocaleCode;
  onClose: () => void;
  onDone: () => void;
}

export const ResolutionModal: React.FC<ResolutionModalProps> = ({
  mode,
  engine,
  locale,
  onClose,
  onDone,
}) => {
  const [width, setWidth] = useState(engine.width);
  const [height, setHeight] = useState(engine.height);
  const [dpi, setDpi] = useState(engine.dpi);
  const [bg, setBg] = useState<CanvasBackground>(engine.background);
  const [scaleContent, setScaleContent] = useState(true);
  const [lockRatio, setLockRatio] = useState(false);

  const ratio = engine.width / Math.max(1, engine.height);

  const onWidthChange = (w: number) => {
    setWidth(w);
    if (lockRatio) setHeight(Math.max(16, Math.round(w / ratio)));
  };

  const onHeightChange = (h: number) => {
    setHeight(h);
    if (lockRatio) setWidth(Math.max(16, Math.round(h * ratio)));
  };

  const submit = () => {
    if (mode === 'new') {
      engine.newDocument(width, height, dpi, bg);
    } else {
      engine.resizeCanvas(width, height, scaleContent, dpi);
    }
    onDone();
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>{mode === 'new' ? t(locale, 'newCanvas') : t(locale, 'resizeCanvas')}</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          <div className="inspector-section">
            <div className="section-label">{t(locale, 'customResolution')} (16 – 16384 px)</div>
            <div className="grid-3">
              <div className="field-row">
                <label className="field-label">{t(locale, 'width')} (px)</label>
                <input type="number" min={16} max={16384} value={width} onChange={(e) => onWidthChange(Number(e.target.value))} />
              </div>
              <div className="field-row">
                <label className="field-label">{t(locale, 'height')} (px)</label>
                <input type="number" min={16} max={16384} value={height} onChange={(e) => onHeightChange(Number(e.target.value))} />
              </div>
              <div className="field-row">
                <label className="field-label">{t(locale, 'dpi')}</label>
                <input type="number" min={72} max={1200} value={dpi} onChange={(e) => setDpi(Number(e.target.value))} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="mono" onClick={() => { setWidth(width * 2); setHeight(height * 2); }}>2x</button>
              <button className="mono" onClick={() => { setWidth(width * 4); setHeight(height * 4); }}>4x</button>
              <button onClick={() => { const tmp = width; setWidth(height); setHeight(tmp); }}>Swap W/H</button>
              <label className="checkbox-row" style={{ gap: 6, marginLeft: 'auto' }}>
                <input type="checkbox" checked={lockRatio} onChange={(e) => setLockRatio(e.target.checked)} />
                <span>Lock Aspect</span>
              </label>
            </div>

            {mode === 'resize' ? (
              <label className="checkbox-row">
                <span>{t(locale, 'scaleContent')}</span>
                <input type="checkbox" checked={scaleContent} onChange={(e) => setScaleContent(e.target.checked)} />
              </label>
            ) : (
              <div className="seg-group cols-3">
                {(['white', 'dark', 'transparent'] as CanvasBackground[]).map((b) => (
                  <button key={b} className={`seg-btn ${bg === b ? 'active' : ''}`} onClick={() => setBg(b)}>
                    Paper: {b}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="inspector-section">
            <div className="section-label">Standard Formats (HD · 4K · 8K · Print · Manga · Pixel)</div>
            <div className="grid-2" style={{ maxHeight: 220, overflowY: 'auto' }}>
              {CANVAS_PRESETS.map((p) => (
                <button
                  key={p.id}
                  style={{ justifyContent: 'space-between', padding: '7px 9px' }}
                  onClick={() => {
                    setWidth(p.width);
                    setHeight(p.height);
                    setDpi(p.dpi);
                  }}
                >
                  <span>{p.name}</span>
                  <span className="tag">{p.dpi}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button onClick={onClose}>{t(locale, 'cancel')}</button>
          <button className="primary mono" onClick={submit}>
            {t(locale, 'apply')} {width}×{height}
          </button>
        </div>
      </div>
    </div>
  );
};

interface ExportModalProps {
  engine: CanvasEngine;
  locale: LocaleCode;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  engine,
  locale,
  onClose,
  onNotify,
}) => {
  const [busy, setBusy] = useState(false);

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadUrl = (dataUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    a.click();
  };

  const handleTimelapse = async () => {
    setBusy(true);
    try {
      const blob = await engine.exportTimelapseWebM(12);
      downloadBlob(blob, `aetherpaint-timelapse-${Date.now()}.webm`);
      onNotify(`Timelapse exported (${engine.timelapseFrames.length} frames)`);
    } catch (e) {
      onNotify(`Timelapse error: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>
            {t(locale, 'export')} <span className="mono" style={{ color: 'var(--ink-muted)' }}>{engine.width}×{engine.height}</span>
          </span>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="inspector-section">
            <div className="section-label">Flat & Layered Deliverables</div>
            <div className="grid-2">
              <button
                className="primary"
                style={{ padding: 11 }}
                onClick={() => {
                  downloadUrl(engine.exportFlatDataUrl('image/png'), `aetherpaint-${engine.width}x${engine.height}.png`);
                  onNotify('Exported PNG');
                }}
              >
                <FileImage size={14} /> PNG Lossless
              </button>
              <button
                style={{ padding: 11 }}
                onClick={() => {
                  downloadUrl(engine.exportFlatDataUrl('image/webp', 0.94), `aetherpaint-${engine.width}x${engine.height}.webp`);
                  onNotify('Exported WebP');
                }}
              >
                <FileImage size={14} /> WebP (94%)
              </button>
              <button
                style={{ padding: 11 }}
                onClick={() => {
                  downloadUrl(engine.exportFlatDataUrl('image/jpeg', 0.94), `aetherpaint-${engine.width}x${engine.height}.jpg`);
                  onNotify('Exported JPEG');
                }}
              >
                <FileImage size={14} /> JPEG (94%)
              </button>
              <button
                style={{ padding: 11 }}
                onClick={() => {
                  downloadBlob(engine.exportPsdBlob(), `aetherpaint-${Date.now()}.psd`);
                  onNotify('Exported layered PSD');
                }}
              >
                <Layers size={14} /> Adobe .PSD (Layered)
              </button>
              <button
                style={{ padding: 11 }}
                onClick={() => {
                  const json = engine.exportProjectJson();
                  downloadBlob(new Blob([json], { type: 'application/json' }), `aetherpaint-${Date.now()}.apaint`);
                  onNotify('Saved .apaint project');
                }}
              >
                <Download size={14} /> Project (.apaint)
              </button>
              <button style={{ padding: 11 }} disabled={busy} onClick={handleTimelapse}>
                <Film size={14} /> {busy ? 'Encoding...' : `${t(locale, 'timelapse')} (.webm)`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SettingsModalProps {
  layout: UILayoutConfig;
  locale: LocaleCode;
  onUpdateLayout: (patch: Partial<UILayoutConfig>) => void;
  onChangeLocale: (loc: LocaleCode) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  layout,
  locale,
  onUpdateLayout,
  onChangeLocale,
  onClose,
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>{t(locale, 'settings')}</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          <div className="inspector-section">
            <div className="section-label">{t(locale, 'language')}</div>
            <div className="grid-4" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
              {(Object.keys(LOCALE_NAMES) as LocaleCode[]).map((code) => (
                <button
                  key={code}
                  className={`seg-btn ${locale === code ? 'active-accent' : ''}`}
                  style={{ border: '1px solid var(--hairline)' }}
                  onClick={() => onChangeLocale(code)}
                >
                  {LOCALE_NAMES[code]}
                </button>
              ))}
            </div>
          </div>

          <div className="inspector-section">
            <div className="section-label">{t(locale, 'workspace')}</div>
            <div className="seg-group cols-4">
              {(['studio', 'compact', 'ai-split', 'zen'] as WorkspacePreset[]).map((ws) => (
                <button
                  key={ws}
                  className={`seg-btn ${layout.workspace === ws ? 'active-accent' : ''}`}
                  onClick={() => {
                    if (ws === 'zen') {
                      onUpdateLayout({ workspace: ws, showTopBar: false, showToolBar: false, rightPanelTab: 'none' });
                    } else if (ws === 'compact') {
                      onUpdateLayout({ workspace: ws, showTopBar: true, showToolBar: true, showQuickSliders: true, panelWidth: 274 });
                    } else if (ws === 'ai-split') {
                      onUpdateLayout({ workspace: ws, showTopBar: true, showToolBar: true, rightPanelTab: 'ai', panelWidth: 380 });
                    } else {
                      onUpdateLayout({ workspace: ws, showTopBar: true, showToolBar: true, showQuickSliders: true, panelWidth: 316 });
                    }
                  }}
                >
                  {ws.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="inspector-section">
            <div className="section-label">Atelier Surface & Ink Seal</div>
            <div className="grid-2">
              {(Object.keys(THEMES) as ThemeId[]).map((tid) => {
                const th = THEMES[tid];
                const active = layout.theme === tid;
                return (
                  <button
                    key={tid}
                    style={{
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      padding: '8px 10px',
                      borderColor: active ? 'var(--accent)' : 'var(--hairline)',
                      background: active ? 'color-mix(in srgb, var(--accent) 12%, var(--surface-control))' : 'var(--surface-recessed)',
                    }}
                    onClick={() => onUpdateLayout({ theme: tid, accentColor: th.defaultAccent })}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%' }}>
                      <span
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: 2,
                          background: th.surfacePanel,
                          border: `2px solid ${th.defaultAccent}`,
                        }}
                      />
                      <span style={{ fontWeight: 600 }}>{th.name}</span>
                    </div>
                    <span style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>{th.materialNote}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingTop: 4 }}>
              <span style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>Ink Seal:</span>
              {DESIGN_ACCENT_SWATCHES.map((sw) => (
                <button
                  key={sw.hex}
                  className={`swatch-cell ${layout.accentColor.toLowerCase() === sw.hex ? 'active' : ''}`}
                  style={{ width: 22, height: 22, background: sw.hex }}
                  title={sw.name}
                  onClick={() => onUpdateLayout({ accentColor: sw.hex })}
                />
              ))}
              <input
                type="color"
                value={layout.accentColor}
                onChange={(e) => onUpdateLayout({ accentColor: e.target.value })}
                style={{ width: 28, height: 22, padding: 1, marginLeft: 'auto' }}
              />
            </div>
          </div>

          <div className="inspector-section">
            <div className="section-label">Ergonomics</div>
            <div className="seg-group cols-2">
              <button className={`seg-btn ${layout.dockSide === 'right' ? 'active' : ''}`} onClick={() => onUpdateLayout({ dockSide: 'right' })}>
                Inspector: Right
              </button>
              <button className={`seg-btn ${layout.dockSide === 'left' ? 'active' : ''}`} onClick={() => onUpdateLayout({ dockSide: 'left' })}>
                Inspector: Left
              </button>
            </div>
            <div className="field-row">
              <div className="field-label">
                <span>Inspector Width</span>
                <strong>{layout.panelWidth}px</strong>
              </div>
              <input
                type="range"
                min={250}
                max={460}
                value={layout.panelWidth}
                onChange={(e) => onUpdateLayout({ panelWidth: Number(e.target.value) })}
              />
            </div>
            <label className="checkbox-row">
              <span>Quick Brush / Opacity Faders on Stage</span>
              <input
                type="checkbox"
                checked={layout.showQuickSliders}
                onChange={(e) => onUpdateLayout({ showQuickSliders: e.target.checked })}
              />
            </label>
            <label className="checkbox-row">
              <span>Stylus Palm Rejection (Touch = Pan/Zoom Only)</span>
              <input
                type="checkbox"
                checked={Boolean(layout.palmRejection)}
                onChange={(e) => onUpdateLayout({ palmRejection: e.target.checked })}
              />
            </label>
          </div>
        </div>

        <div className="modal-footer">
          <button className="primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
