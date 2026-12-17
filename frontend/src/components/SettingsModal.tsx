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
import { Download, Film, FileImage, Layers, X } from 'lucide-react';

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
          <div className="card">
            <div className="card-title">{t(locale, 'customResolution')} (16px – 16384px)</div>
            <div className="grid-3">
              <div className="field-row">
                <label className="field-label">{t(locale, 'width')} (px)</label>
                <input
                  type="number"
                  min={16}
                  max={16384}
                  value={width}
                  onChange={(e) => onWidthChange(Number(e.target.value))}
                />
              </div>
              <div className="field-row">
                <label className="field-label">{t(locale, 'height')} (px)</label>
                <input
                  type="number"
                  min={16}
                  max={16384}
                  value={height}
                  onChange={(e) => onHeightChange(Number(e.target.value))}
                />
              </div>
              <div className="field-row">
                <label className="field-label">{t(locale, 'dpi')}</label>
                <input
                  type="number"
                  min={72}
                  max={1200}
                  value={dpi}
                  onChange={(e) => setDpi(Number(e.target.value))}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button onClick={() => { setWidth(width * 2); setHeight(height * 2); }}>2× Resolution</button>
              <button onClick={() => { setWidth(width * 4); setHeight(height * 4); }}>4× Resolution</button>
              <button onClick={() => { const tmp = width; setWidth(height); setHeight(tmp); }}>Swap W/H</button>
              <label className="checkbox-row" style={{ gap: 6 }}>
                <input type="checkbox" checked={lockRatio} onChange={(e) => setLockRatio(e.target.checked)} />
                <span>Lock Aspect</span>
              </label>
            </div>

            {mode === 'resize' ? (
              <label className="checkbox-row">
                <span>{t(locale, 'scaleContent')} (resample vs crop/pad)</span>
                <input
                  type="checkbox"
                  checked={scaleContent}
                  onChange={(e) => setScaleContent(e.target.checked)}
                />
              </label>
            ) : (
              <div className="grid-3">
                {(['white', 'dark', 'transparent'] as CanvasBackground[]).map((b) => (
                  <button
                    key={b}
                    className={`pill ${bg === b ? 'active' : ''}`}
                    onClick={() => setBg(b)}
                  >
                    BG: {b}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-title">Global Presets (HD, 4K, 8K, Print, Manga, Pixel)</div>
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
                  <span className="tag">{p.dpi}dpi</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button onClick={onClose}>{t(locale, 'cancel')}</button>
          <button className="primary" onClick={submit}>
            {t(locale, 'apply')} ({width}×{height})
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
          <span>{t(locale, 'export')} ({engine.width}×{engine.height})</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="grid-2">
            <button
              className="primary"
              style={{ padding: 12 }}
              onClick={() => {
                downloadUrl(engine.exportFlatDataUrl('image/png'), `aetherpaint-${engine.width}x${engine.height}.png`);
                onNotify('Exported PNG');
              }}
            >
              <FileImage size={15} /> PNG (Lossless)
            </button>
            <button
              style={{ padding: 12 }}
              onClick={() => {
                downloadUrl(engine.exportFlatDataUrl('image/webp', 0.94), `aetherpaint-${engine.width}x${engine.height}.webp`);
                onNotify('Exported WebP');
              }}
            >
              <FileImage size={15} /> WebP (94%)
            </button>
            <button
              style={{ padding: 12 }}
              onClick={() => {
                downloadUrl(engine.exportFlatDataUrl('image/jpeg', 0.94), `aetherpaint-${engine.width}x${engine.height}.jpg`);
                onNotify('Exported JPEG');
              }}
            >
              <FileImage size={15} /> JPEG (94%)
            </button>
            <button
              style={{ padding: 12 }}
              onClick={() => {
                const psd = engine.exportPsdBlob();
                downloadBlob(psd, `aetherpaint-layered-${Date.now()}.psd`);
                onNotify('Exported multi-layer PSD!');
              }}
            >
              <Layers size={15} /> Photoshop .PSD (Layered)
            </button>
            <button
              style={{ padding: 12 }}
              onClick={() => {
                const json = engine.exportProjectJson();
                downloadBlob(new Blob([json], { type: 'application/json' }), `aetherpaint-project-${Date.now()}.apaint`);
                onNotify('Saved .apaint project');
              }}
            >
              <Download size={15} /> Project (.apaint)
            </button>
            <button
              style={{ padding: 12 }}
              disabled={busy}
              onClick={handleTimelapse}
            >
              <Film size={15} /> {busy ? 'Rendering...' : `${t(locale, 'timelapse')} (.webm)`}
            </button>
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
          <div className="card">
            <div className="card-title">{t(locale, 'language')} (Global i18n)</div>
            <div className="grid-3">
              {(Object.keys(LOCALE_NAMES) as LocaleCode[]).map((code) => (
                <button
                  key={code}
                  className={`pill ${locale === code ? 'active' : ''}`}
                  onClick={() => onChangeLocale(code)}
                >
                  {LOCALE_NAMES[code]}
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-title">{t(locale, 'workspace')}</div>
            <div className="grid-2">
              {(['studio', 'compact', 'ai-split', 'zen'] as WorkspacePreset[]).map((ws) => (
                <button
                  key={ws}
                  className={`pill ${layout.workspace === ws ? 'active' : ''}`}
                  onClick={() => {
                    if (ws === 'zen') {
                      onUpdateLayout({ workspace: ws, showTopBar: false, showToolBar: false, rightPanelTab: 'none' });
                    } else if (ws === 'compact') {
                      onUpdateLayout({ workspace: ws, showTopBar: true, showToolBar: true, showQuickSliders: true, panelWidth: 275 });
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

          <div className="card">
            <div className="card-title">{t(locale, 'theme')} & {t(locale, 'accentColor')}</div>
            <div className="grid-3">
              {(Object.keys(THEMES) as ThemeId[]).map((tid) => (
                <button
                  key={tid}
                  className={`pill ${layout.theme === tid ? 'active' : ''}`}
                  onClick={() => onUpdateLayout({ theme: tid, accentColor: THEMES[tid].defaultAccent })}
                >
                  {THEMES[tid].name}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>{t(locale, 'accentColor')}:</span>
              <input
                type="color"
                value={layout.accentColor}
                onChange={(e) => onUpdateLayout({ accentColor: e.target.value })}
                style={{ width: 42, height: 28, padding: 1 }}
              />
              {['#6366f1', '#ec4899', '#10b981', '#38bdf8', '#f59e0b', '#a855f7'].map((c) => (
                <button
                  key={c}
                  className="swatch-cell"
                  style={{ width: 22, height: 22, background: c }}
                  onClick={() => onUpdateLayout({ accentColor: c })}
                />
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-title">Modular Panel Layout</div>
            <div className="grid-2">
              <button
                className={`pill ${layout.dockSide === 'right' ? 'active' : ''}`}
                onClick={() => onUpdateLayout({ dockSide: 'right' })}
              >
                Dock: Right
              </button>
              <button
                className={`pill ${layout.dockSide === 'left' ? 'active' : ''}`}
                onClick={() => onUpdateLayout({ dockSide: 'left' })}
              >
                Dock: Left (Left-Handed)
              </button>
            </div>
            <div className="field-row">
              <div className="field-label">
                <span>Panel Width</span>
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
              <span>Floating Quick Brush/Opacity Sliders</span>
              <input
                type="checkbox"
                checked={layout.showQuickSliders}
                onChange={(e) => onUpdateLayout({ showQuickSliders: e.target.checked })}
              />
            </label>
          </div>
        </div>

        <div className="modal-footer">
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
