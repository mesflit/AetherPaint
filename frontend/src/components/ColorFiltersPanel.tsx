import React, { useEffect, useRef, useState } from 'react';
import { FilterParams, LocaleCode } from '../types/studio';
import { CanvasEngine } from '../engine/canvasEngine';
import { t } from '../i18n/locales';

const PALETTES: Record<string, string[]> = {
  'Sumi & Vermilion': [
    '#121110', '#2b2824', '#565048', '#8d8579', '#c4bcb0', '#f2ede4', '#e04f26', '#c43b24',
    '#d97b29', '#c99746', '#7b8d4e', '#36a874', '#2e7d8a', '#2b5f9e', '#58427c', '#9c3d54',
  ],
  'Portrait & Earth': [
    '#fff5ea', '#fae0ca', '#f0c5a6', '#e0a480', '#c4815e', '#9e5d40', '#6e3c27', '#3a1e14',
    '#e8b4b8', '#d98892', '#b85c68', '#879e7a', '#648391', '#4d5d73', '#2e2b29', '#ede6db',
  ],
  'Editorial Print': [
    '#0d0d0e', '#1c1c20', '#484852', '#8e8e98', '#d4d4dc', '#ffffff', '#ff3b30', '#ff9500',
    '#ffcc00', '#34c759', '#00c7be', '#32ade6', '#007aff', '#5856d6', '#af52de', '#ff2d55',
  ],
};

function hexToHsv(hex: string): [number, number, number] {
  const c = hex.replace('#', '');
  const n = parseInt(c.length === 3 ? c.split('').map((x) => x + x).join('') : c, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  const s = max === 0 ? 0 : d / max;
  return [h * 360, s, max];
}

function hsvToHex(h: number, s: number, v: number): string {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return (
    '#' +
    [r + m, g + m, b + m]
      .map((val) => Math.round(Math.max(0, Math.min(1, val)) * 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

interface ColorPanelProps {
  color: string;
  recentColors: string[];
  onChangeColor: (hex: string) => void;
}

export const ColorPanel: React.FC<ColorPanelProps> = ({ color, recentColors, onChangeColor }) => {
  const [paletteName, setPaletteName] = useState('Sumi & Vermilion');
  const [hsv, setHsv] = useState<[number, number, number]>(() => hexToHsv(color));
  const [hexInput, setHexInput] = useState(color);

  const svRef = useRef<HTMLCanvasElement>(null);
  const hueRef = useRef<HTMLCanvasElement>(null);
  const draggingSv = useRef(false);
  const draggingHue = useRef(false);

  useEffect(() => {
    setHexInput(color.toUpperCase());
    const [nh, ns, nv] = hexToHsv(color);
    setHsv((prev) => [ns < 0.01 ? prev[0] : nh, ns, nv]);
  }, [color]);

  // Draw 2D SV Plane
  useEffect(() => {
    const c = svRef.current;
    if (!c) return;
    const w = 280;
    const h = 152;
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = `hsl(${hsv[0]}, 100%, 50%)`;
    ctx.fillRect(0, 0, w, h);

    const whiteGrad = ctx.createLinearGradient(0, 0, w, 0);
    whiteGrad.addColorStop(0, '#ffffff');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, w, h);

    const blackGrad = ctx.createLinearGradient(0, 0, 0, h);
    blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    blackGrad.addColorStop(1, '#000000');
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, 0, w, h);

    // Precision crosshair reticle
    const rx = hsv[1] * w;
    const ry = (1 - hsv[2]) * h;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(rx, ry, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(rx, ry, 6, 0, Math.PI * 2);
    ctx.stroke();
  }, [hsv]);

  // Draw Hue Strip
  useEffect(() => {
    const c = hueRef.current;
    if (!c) return;
    const w = 280;
    const h = 14;
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 6; i++) {
      grad.addColorStop(i / 6, `hsl(${i * 60}, 100%, 50%)`);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const hx = (hsv[0] / 360) * w;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#121110';
    ctx.lineWidth = 1.5;
    ctx.fillRect(hx - 2.5, 0, 5, h);
    ctx.strokeRect(hx - 2.5, 0, 5, h);
  }, [hsv]);

  const updateSvFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    setHsv([hsv[0], s, v]);
    onChangeColor(hsvToHex(hsv[0], s, v));
  };

  const updateHueFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const h = Math.max(0, Math.min(359.9, ((e.clientX - rect.left) / rect.width) * 360));
    setHsv([h, hsv[1], hsv[2]]);
    onChangeColor(hsvToHex(h, hsv[1], hsv[2]));
  };

  return (
    <div className="panel-scroll">
      <div className="inspector-section">
        <div className="section-label">
          <span>Pigment Field</span>
          <span className="mono">
            H:{Math.round(hsv[0])} S:{Math.round(hsv[1] * 100)} V:{Math.round(hsv[2] * 100)}
          </span>
        </div>

        <canvas
          ref={svRef}
          className="color-sv-canvas"
          onPointerDown={(e) => {
            draggingSv.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateSvFromEvent(e);
          }}
          onPointerMove={(e) => {
            if (draggingSv.current) updateSvFromEvent(e);
          }}
          onPointerUp={() => {
            draggingSv.current = false;
          }}
        />

        <canvas
          ref={hueRef}
          className="color-hue-canvas"
          onPointerDown={(e) => {
            draggingHue.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateHueFromEvent(e);
          }}
          onPointerMove={(e) => {
            if (draggingHue.current) updateHueFromEvent(e);
          }}
          onPointerUp={() => {
            draggingHue.current = false;
          }}
        />

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div
            style={{
              width: 34,
              height: 28,
              background: color,
              border: '1px solid var(--hairline-strong)',
              borderRadius: 2,
              flexShrink: 0,
            }}
          />
          <input
            type="text"
            className="mono"
            style={{ flex: 1 }}
            value={hexInput}
            onChange={(e) => {
              const v = e.target.value;
              setHexInput(v);
              if (/^#[0-9a-fA-F]{6}$/.test(v)) onChangeColor(v);
            }}
          />
          <button onClick={() => onChangeColor('#121110')}>Ink</button>
          <button onClick={() => onChangeColor('#ffffff')}>Wht</button>
        </div>
      </div>

      {recentColors.length > 0 && (
        <div className="inspector-section">
          <div className="section-label">Recent Wells</div>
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

      <div className="inspector-section">
        <div className="section-label">
          <span>Pigment Sets</span>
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
    onNotify(`Filter applied: ${label}`);
  };

  return (
    <div className="panel-scroll">
      <div className="inspector-section">
        <div className="section-label">Color Balance (HSL)</div>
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

      <div className="inspector-section">
        <div className="section-label">Tone & Contrast</div>
        <div className="field-row">
          <div className="field-label"><span>Brightness</span><strong>{brightness}</strong></div>
          <input type="range" min={-100} max={100} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} />
        </div>
        <div className="field-row">
          <div className="field-label"><span>Contrast</span><strong>{contrast}</strong></div>
          <input type="range" min={-100} max={100} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} />
        </div>
        <button className="primary" onClick={() => run({ type: 'brightness-contrast', brightness, contrast }, 'Tone')}>
          {t(locale, 'apply')}
        </button>
      </div>

      <div className="inspector-section">
        <div className="section-label">Ink & Manga FX</div>
        <div className="field-row">
          <div className="field-label"><span>Line Threshold</span><strong>{lineThreshold}</strong></div>
          <input type="range" min={80} max={250} value={lineThreshold} onChange={(e) => setLineThreshold(Number(e.target.value))} />
        </div>
        <button onClick={() => run({ type: 'extract-lineart', threshold: lineThreshold }, 'Extract Lineart')}>
          {t(locale, 'extractLineart')}
        </button>

        <div className="field-row">
          <div className="field-label"><span>Gaussian Radius</span><strong>{blurRadius}px</strong></div>
          <input type="range" min={1} max={30} value={blurRadius} onChange={(e) => setBlurRadius(Number(e.target.value))} />
        </div>
        <div className="grid-2">
          <button onClick={() => run({ type: 'blur', radius: blurRadius }, 'Gaussian Blur')}>Blur</button>
          <button onClick={() => run({ type: 'sharpen', strength: 0.9 }, 'Sharpen')}>Sharpen</button>
        </div>

        <div className="field-row">
          <div className="field-label"><span>Screentone Dot</span><strong>{halftoneDot}px</strong></div>
          <input type="range" min={3} max={18} value={halftoneDot} onChange={(e) => setHalftoneDot(Number(e.target.value))} />
        </div>
        <div className="grid-2">
          <button onClick={() => run({ type: 'halftone', dotSize: halftoneDot }, 'Screentone')}>Screentone</button>
          <button onClick={() => run({ type: 'chromatic', radius: 6 }, 'Chromatic')}>Chromatic</button>
          <button onClick={() => run({ type: 'auto-levels' }, 'Auto Levels')}>Auto Levels</button>
          <button onClick={() => run({ type: 'grayscale' }, 'Grayscale')}>Grayscale</button>
          <button onClick={() => run({ type: 'invert' }, 'Invert')}>Invert</button>
        </div>
      </div>
    </div>
  );
};
