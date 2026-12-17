import React, { useState } from 'react';
import { FilterParams, LocaleCode } from '../types/studio';
import { CanvasEngine } from '../engine/canvasEngine';
import { t } from '../i18n/locales';

const PALETTES: Record<string, string[]> = {
  'Studio Core': [
    '#0f172a', '#334155', '#64748b', '#cbd5e1', '#ffffff', '#ef4444', '#f97316', '#f59e0b',
    '#eab308', '#84cc16', '#10b981', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899',
  ],
  'Anime & Skin': [
    '#fff5eb', '#ffe4d1', '#ffd0b5', '#f5b895', '#e09876', '#c27456', '#8d4c37', '#4a261d',
    '#ffb3c6', '#ff8fab', '#fb6f92', '#80ed99', '#56cfe1', '#7400b8', '#22223b', '#f2e9e4',
  ],
  'Cyber Neon': [
    '#090414', '#1b0c3b', '#3a0ca3', '#7209b7', '#f72585', '#ff006e', '#fb5607', '#ffbe0b',
    '#00f5d4', '#00bbf9', '#4cc9f0', '#9b5de5', '#f15bb5', '#fee440', '#8ac926', '#ffffff',
  ],
};

interface ColorPanelProps {
  color: string;
  recentColors: string[];
  onChangeColor: (hex: string) => void;
}

export const ColorPanel: React.FC<ColorPanelProps> = ({ color, recentColors, onChangeColor }) => {
  const [paletteName, setPaletteName] = useState('Studio Core');

  return (
    <div className="panel-scroll">
      <div className="card">
        <div className="card-title">Color Picker</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input
            type="color"
            value={color}
            onChange={(e) => onChangeColor(e.target.value)}
            style={{ width: 64, height: 64, padding: 2, cursor: 'pointer' }}
          />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input
              type="text"
              value={color}
              onChange={(e) => {
                if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) onChangeColor(e.target.value);
              }}
              placeholder="#6366f1"
            />
            <div className="grid-2">
              <button onClick={() => onChangeColor('#000000')}>Black</button>
              <button onClick={() => onChangeColor('#ffffff')}>White</button>
            </div>
          </div>
        </div>
      </div>

      {recentColors.length > 0 && (
        <div className="card">
          <div className="card-title">Recent Colors</div>
          <div className="palette-grid">
            {recentColors.map((c, idx) => (
              <button
                key={`${c}-${idx}`}
                className={`swatch-cell ${c.toLowerCase() === color.toLowerCase() ? 'active' : ''}`}
                style={{ background: c }}
                onClick={() => onChangeColor(c)}
                title={c}
              />
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-title">
          <span>Swatches</span>
          <select
            value={paletteName}
            onChange={(e) => setPaletteName(e.target.value)}
            style={{ padding: '2px 6px', fontSize: 11 }}
          >
            {Object.keys(PALETTES).map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
        <div className="palette-grid">
          {PALETTES[paletteName].map((c) => (
            <button
              key={c}
              className={`swatch-cell ${c.toLowerCase() === color.toLowerCase() ? 'active' : ''}`}
              style={{ background: c }}
              onClick={() => onChangeColor(c)}
              title={c}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

interface FiltersPanelProps {
  engine: CanvasEngine;
  locale: LocaleCode;
  onRefresh: () => void;
  onNotify: (msg: string) => void;
}

export const FiltersPanel: React.FC<FiltersPanelProps> = ({
  engine,
  locale,
  onRefresh,
  onNotify,
}) => {
  const [hue, setHue] = useState(0);
  const [sat, setSat] = useState(0);
  const [light, setLight] = useState(0);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [blurRadius, setBlurRadius] = useState(4);
  const [lineThreshold, setLineThreshold] = useState(210);
  const [halftoneDot, setHalftoneDot] = useState(7);

  const run = (params: FilterParams, label: string) => {
    engine.applyFilter(params);
    onRefresh();
    onNotify(`Applied filter: ${label}`);
  };

  return (
    <div className="panel-scroll">
      <div className="card">
        <div className="card-title">Hue / Saturation / Lightness</div>
        <div className="field-row">
          <div className="field-label"><span>Hue</span><strong>{hue}°</strong></div>
          <input type="range" min={-180} max={180} value={hue} onChange={(e) => setHue(Number(e.target.value))} />
        </div>
        <div className="field-row">
          <div className="field-label"><span>Saturation</span><strong>{sat}</strong></div>
          <input type="range" min={-100} max={100} value={sat} onChange={(e) => setSat(Number(e.target.value))} />
        </div>
        <div className="field-row">
          <div className="field-label"><span>Lightness</span><strong>{light}</strong></div>
          <input type="range" min={-100} max={100} value={light} onChange={(e) => setLight(Number(e.target.value))} />
        </div>
        <button className="primary" onClick={() => run({ type: 'hsl', hue, saturation: sat, lightness: light }, 'HSL')}>
          {t(locale, 'apply')} HSL
        </button>
      </div>

      <div className="card">
        <div className="card-title">Brightness & Contrast</div>
        <div className="field-row">
          <div className="field-label"><span>Brightness</span><strong>{brightness}</strong></div>
          <input type="range" min={-100} max={100} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} />
        </div>
        <div className="field-row">
          <div className="field-label"><span>Contrast</span><strong>{contrast}</strong></div>
          <input type="range" min={-100} max={100} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} />
        </div>
        <button className="primary" onClick={() => run({ type: 'brightness-contrast', brightness, contrast }, 'Brightness/Contrast')}>
          {t(locale, 'apply')}
        </button>
      </div>

      <div className="card">
        <div className="card-title">Manga & ibisPaint FX</div>
        <div className="field-row">
          <div className="field-label"><span>Extract Lineart Threshold</span><strong>{lineThreshold}</strong></div>
          <input type="range" min={80} max={250} value={lineThreshold} onChange={(e) => setLineThreshold(Number(e.target.value))} />
        </div>
        <button onClick={() => run({ type: 'extract-lineart', threshold: lineThreshold }, 'Extract Line Drawing')}>
          {t(locale, 'extractLineart')}
        </button>

        <div className="field-row">
          <div className="field-label"><span>Gaussian Blur</span><strong>{blurRadius}px</strong></div>
          <input type="range" min={1} max={30} value={blurRadius} onChange={(e) => setBlurRadius(Number(e.target.value))} />
        </div>
        <div className="grid-2">
          <button onClick={() => run({ type: 'blur', radius: blurRadius }, 'Gaussian Blur')}>Blur</button>
          <button onClick={() => run({ type: 'sharpen', strength: 0.9 }, 'Sharpen')}>Sharpen</button>
        </div>

        <div className="field-row">
          <div className="field-label"><span>Manga Screentone Dot</span><strong>{halftoneDot}px</strong></div>
          <input type="range" min={3} max={18} value={halftoneDot} onChange={(e) => setHalftoneDot(Number(e.target.value))} />
        </div>
        <div className="grid-2">
          <button onClick={() => run({ type: 'halftone', dotSize: halftoneDot }, 'Manga Halftone')}>Screentone</button>
          <button onClick={() => run({ type: 'chromatic', radius: 6 }, 'Chromatic Aberration')}>Chromatic</button>
          <button onClick={() => run({ type: 'auto-levels' }, 'Auto Levels')}>Auto Levels</button>
          <button onClick={() => run({ type: 'grayscale' }, 'Grayscale')}>Grayscale</button>
          <button onClick={() => run({ type: 'invert' }, 'Invert')}>Invert</button>
        </div>
      </div>
    </div>
  );
};
