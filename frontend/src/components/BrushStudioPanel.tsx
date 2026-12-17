import React, { useEffect, useRef, useState } from 'react';
import { BrushPreset, BrushTipShape, LocaleCode } from '../types/studio';
import { t } from '../i18n/locales';
import { Download, Plus, Upload } from 'lucide-react';

interface BrushStudioPanelProps {
  brushes: BrushPreset[];
  activeBrush: BrushPreset;
  locale: LocaleCode;
  onSelectBrush: (brush: BrushPreset) => void;
  onUpdateBrush: (patch: Partial<BrushPreset>) => void;
  onAddCustomBrush: (brush: BrushPreset) => void;
}

const CATEGORIES: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pen', label: 'Ink' },
  { id: 'paint', label: 'Paint' },
  { id: 'airbrush', label: 'Air' },
  { id: 'texture', label: 'Dry' },
  { id: 'pixel', label: 'Px' },
  { id: 'fx', label: 'FX' },
];

/**
 * Renders a genuine live calligraphic S-curve preview of the active brush dynamics
 * (size, hardness, spacing, scatter, grain, roundness, angle, force fade).
 */
const BrushStrokePreview: React.FC<{ brush: BrushPreset }> = ({ brush }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = 290;
    const h = 68;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    // Subtle horizontal drafting baseline
    ctx.strokeStyle = 'rgba(242, 237, 228, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12, h / 2);
    ctx.lineTo(w - 12, h / 2);
    ctx.stroke();

    const previewSize = Math.max(2, Math.min(28, brush.size * 0.65));
    const step = Math.max(1.2, previewSize * Math.max(0.08, brush.spacing));
    const totalPts = Math.min(260, Math.max(24, Math.floor(240 / step)));

    // Deterministic pseudo-random so preview doesn't flicker wildly
    let seed = 42;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const isLight = document.documentElement.dataset.themeMode === 'light';
    const [r, g, b] = brush.isAiMask
      ? [224, 79, 38]
      : isLight
        ? [23, 21, 18]
        : [242, 237, 228];

    for (let i = 0; i <= totalPts; i++) {
      const u = i / totalPts;
      const x = 22 + u * (w - 44);
      const y = h / 2 + Math.sin(u * Math.PI * 2) * 16;

      // Simulated stylus pressure envelope + Force Fade taper
      let pressure = Math.sin(u * Math.PI);
      if (brush.forceFade) {
        const taperStart = u < 0.2 ? u / 0.2 : 1;
        const taperEnd = u > 0.78 ? (1 - u) / 0.22 : 1;
        pressure *= Math.min(taperStart, taperEnd);
      } else {
        pressure = 0.35 + pressure * 0.65;
      }

      const pSize = brush.pressureSize
        ? brush.minSizeRatio + (1 - brush.minSizeRatio) * pressure
        : 1;
      const jSize = brush.sizeJitter > 0 ? 1 - rand() * brush.sizeJitter : 1;
      const rad = Math.max(0.7, (previewSize * pSize * jSize) / 2);

      const pOp = brush.pressureOpacity ? Math.max(0.18, pressure) : 1;
      const alpha = Math.max(0.04, Math.min(1, brush.opacity * brush.flow * pOp));

      const scDist = brush.scatter > 0 ? brush.scatter * previewSize * 0.55 * rand() : 0;
      const scAng = rand() * Math.PI * 2;
      const dx = x + Math.cos(scAng) * scDist;
      const dy = y + Math.sin(scAng) * scDist;

      ctx.save();
      if (brush.tipShape === 'pixel') {
        const sz = Math.max(2, Math.round(rad * 1.6));
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
        ctx.fillRect(Math.floor(dx / sz) * sz, Math.floor(dy / sz) * sz, sz, sz);
        ctx.restore();
        continue;
      }

      ctx.translate(dx, dy);
      const rot = (brush.angle * Math.PI) / 180 + (brush.angleJitter > 0 ? (rand() - 0.5) * Math.PI * 2 * brush.angleJitter : 0);
      ctx.rotate(rot);
      ctx.scale(1, brush.roundness);

      if (brush.tipShape === 'star') {
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rr = k % 2 === 0 ? rad : rad * 0.28;
          const a = (k * Math.PI) / 4;
          if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
      } else if (brush.tipShape === 'charcoal' || brush.grain > 0.25) {
        const specks = Math.max(4, Math.min(16, Math.round(rad * 1.1)));
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha * 0.65})`;
        for (let s = 0; s < specks; s++) {
          const a = rand() * Math.PI * 2;
          const dist = Math.sqrt(rand()) * rad;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, Math.max(0.7, rad * 0.22), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (brush.hardness >= 0.92) {
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grad = ctx.createRadialGradient(0, 0, rad * brush.hardness, 0, 0, rad);
        grad.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }, [brush]);

  return <canvas ref={ref} className="brush-preview-box" />;
};

export const BrushStudioPanel: React.FC<BrushStudioPanelProps> = ({
  brushes,
  activeBrush,
  locale,
  onSelectBrush,
  onUpdateBrush,
  onAddCustomBrush,
}) => {
  const [cat, setCat] = useState('all');

  const filtered = cat === 'all' ? brushes : brushes.filter((b) => b.category === cat);

  const exportBrushJson = () => {
    const blob = new Blob([JSON.stringify(activeBrush, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeBrush.id}.aetherbrush.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importBrushJson = () => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text()) as BrushPreset;
        if (parsed.name && typeof parsed.size === 'number') {
          const imported: BrushPreset = {
            ...parsed,
            id: `custom_${Date.now().toString(36)}`,
          };
          onAddCustomBrush(imported);
          onSelectBrush(imported);
        }
      } catch {
        alert('Invalid brush JSON file.');
      }
    };
    inp.click();
  };

  const saveAsNewPreset = () => {
    const name = window.prompt('Preset name:', `${activeBrush.name} Custom`);
    if (!name) return;
    const next: BrushPreset = {
      ...activeBrush,
      id: `custom_${Date.now().toString(36)}`,
      name: name.trim(),
    };
    onAddCustomBrush(next);
    onSelectBrush(next);
  };

  return (
    <div className="panel-scroll">
      {/* Live Stroke Telemetry & Preview */}
      <div className="inspector-section">
        <div className="section-label">
          <span>Stroke Preview</span>
          <span className="mono">{activeBrush.name}</span>
        </div>
        <BrushStrokePreview brush={activeBrush} />

        {/* Category Filter Bar */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              className={`seg-btn ${cat === c.id ? 'active-accent' : ''}`}
              style={{ border: '1px solid var(--hairline)', padding: '3px 7px' }}
              onClick={() => setCat(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Flush Brush Library */}
        <div className="brush-list">
          {filtered.map((b) => (
            <button
              key={b.id}
              className={`brush-item ${b.id === activeBrush.id ? 'active' : ''}`}
              onClick={() => onSelectBrush(b)}
            >
              <span style={{ fontWeight: b.id === activeBrush.id ? 600 : 400 }}>{b.name}</span>
              <span className="mono" style={{ fontSize: 10, color: 'var(--ink-muted)' }}>
                {Math.round(b.size)}px
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Dynamics & Tip Engineering */}
      <div className="inspector-section">
        <div className="section-label">
          <span>Nib & Dynamics</span>
          <div style={{ display: 'flex', gap: 3 }}>
            <button style={{ padding: '2px 6px' }} title="Save Preset" onClick={saveAsNewPreset}>
              <Plus size={11} />
            </button>
            <button style={{ padding: '2px 6px' }} title="Export JSON" onClick={exportBrushJson}>
              <Download size={11} />
            </button>
            <button style={{ padding: '2px 6px' }} title="Import JSON" onClick={importBrushJson}>
              <Upload size={11} />
            </button>
          </div>
        </div>

        <div className="field-row">
          <div className="field-label"><span>Tip Geometry</span></div>
          <select
            value={activeBrush.tipShape}
            onChange={(e) => onUpdateBrush({ tipShape: e.target.value as BrushTipShape })}
          >
            <option value="round">Round Nib</option>
            <option value="flat">Flat Calligraphic</option>
            <option value="ink">Manga G-Pen</option>
            <option value="watercolor">Watercolor Wet Edge</option>
            <option value="charcoal">Charcoal Grain</option>
            <option value="airbrush">Soft Airbrush</option>
            <option value="pixel">Crisp Pixel Grid</option>
            <option value="star">Scatter Star</option>
          </select>
        </div>

        <SliderField label={t(locale, 'brushSize')} value={activeBrush.size} min={1} max={400} suffix="px" onChange={(v) => onUpdateBrush({ size: v })} />
        <SliderField label={t(locale, 'opacity')} value={Math.round(activeBrush.opacity * 100)} min={1} max={100} suffix="%" onChange={(v) => onUpdateBrush({ opacity: v / 100 })} />
        <SliderField label={t(locale, 'flow')} value={Math.round(activeBrush.flow * 100)} min={5} max={100} suffix="%" onChange={(v) => onUpdateBrush({ flow: v / 100 })} />
        <SliderField label={t(locale, 'hardness')} value={Math.round(activeBrush.hardness * 100)} min={0} max={100} suffix="%" onChange={(v) => onUpdateBrush({ hardness: v / 100 })} />
        <SliderField label={t(locale, 'stabilizer')} value={activeBrush.stabilizer} min={0} max={10} suffix="/10" onChange={(v) => onUpdateBrush({ stabilizer: v })} />
        <SliderField label={t(locale, 'spacing')} value={Math.round(activeBrush.spacing * 100)} min={4} max={150} suffix="%" onChange={(v) => onUpdateBrush({ spacing: v / 100 })} />
        <SliderField label={t(locale, 'scatter')} value={Math.round(activeBrush.scatter * 100)} min={0} max={180} suffix="%" onChange={(v) => onUpdateBrush({ scatter: v / 100 })} />
        <SliderField label={t(locale, 'grain')} value={Math.round(activeBrush.grain * 100)} min={0} max={100} suffix="%" onChange={(v) => onUpdateBrush({ grain: v / 100 })} />
        <SliderField label="Size Jitter" value={Math.round(activeBrush.sizeJitter * 100)} min={0} max={100} suffix="%" onChange={(v) => onUpdateBrush({ sizeJitter: v / 100 })} />
        <SliderField label="Roundness" value={Math.round(activeBrush.roundness * 100)} min={15} max={100} suffix="%" onChange={(v) => onUpdateBrush({ roundness: v / 100 })} />
        <SliderField label="Nib Angle" value={Math.round(activeBrush.angle)} min={0} max={360} suffix="°" onChange={(v) => onUpdateBrush({ angle: v })} />
      </div>

      <div className="inspector-section">
        <div className="section-label">Stylus Response</div>
        <label className="checkbox-row">
          <span>{t(locale, 'forceFade')}</span>
          <input type="checkbox" checked={activeBrush.forceFade} onChange={(e) => onUpdateBrush({ forceFade: e.target.checked })} />
        </label>
        <label className="checkbox-row">
          <span>{t(locale, 'pressureSize')}</span>
          <input type="checkbox" checked={activeBrush.pressureSize} onChange={(e) => onUpdateBrush({ pressureSize: e.target.checked })} />
        </label>
        <label className="checkbox-row">
          <span>{t(locale, 'pressureOpacity')}</span>
          <input type="checkbox" checked={activeBrush.pressureOpacity} onChange={(e) => onUpdateBrush({ pressureOpacity: e.target.checked })} />
        </label>
        <label className="checkbox-row">
          <span>Velocity Taper</span>
          <input type="checkbox" checked={activeBrush.velocitySize} onChange={(e) => onUpdateBrush({ velocitySize: e.target.checked })} />
        </label>
      </div>
    </div>
  );
};

const SliderField: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, suffix = '', onChange }) => (
  <div className="field-row">
    <div className="field-label">
      <span>{label}</span>
      <strong>
        {value}
        {suffix}
      </strong>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </div>
);
