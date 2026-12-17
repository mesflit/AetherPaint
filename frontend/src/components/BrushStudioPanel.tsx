import React, { useState } from 'react';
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
  { id: 'pen', label: 'Pen' },
  { id: 'paint', label: 'Paint' },
  { id: 'airbrush', label: 'Air' },
  { id: 'texture', label: 'Texture' },
  { id: 'pixel', label: 'Pixel' },
  { id: 'fx', label: 'FX' },
];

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
    const name = window.prompt('New brush preset name:', `${activeBrush.name} Custom`);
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
      {/* Category Pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            className={`pill ${cat === c.id ? 'active' : ''}`}
            style={{ padding: '3px 7px', fontSize: 11 }}
            onClick={() => setCat(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Brush Library */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 195, overflowY: 'auto' }}>
        {filtered.map((b) => (
          <button
            key={b.id}
            className={`brush-item ${b.id === activeBrush.id ? 'active' : ''}`}
            onClick={() => onSelectBrush(b)}
          >
            <span style={{ fontWeight: 500 }}>{b.name}</span>
            <span className="tag">{b.tipShape} · {Math.round(b.size)}px</span>
          </button>
        ))}
      </div>

      {/* Deep Brush Physics Customizer */}
      <div className="card">
        <div className="card-title">
          <span>Brush Engine Studio</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button style={{ padding: '2px 6px' }} title="Save as New Preset" onClick={saveAsNewPreset}>
              <Plus size={11} />
            </button>
            <button style={{ padding: '2px 6px' }} title="Export Brush JSON" onClick={exportBrushJson}>
              <Download size={11} />
            </button>
            <button style={{ padding: '2px 6px' }} title="Import Brush JSON" onClick={importBrushJson}>
              <Upload size={11} />
            </button>
          </div>
        </div>

        <div className="field-row">
          <div className="field-label">
            <span>Tip Shape</span>
          </div>
          <select
            value={activeBrush.tipShape}
            onChange={(e) => onUpdateBrush({ tipShape: e.target.value as BrushTipShape })}
          >
            <option value="round">Round</option>
            <option value="flat">Flat / Calligraphic</option>
            <option value="ink">Manga Ink</option>
            <option value="watercolor">Watercolor Wet Edge</option>
            <option value="charcoal">Charcoal / Grain</option>
            <option value="airbrush">Soft Airbrush</option>
            <option value="pixel">Crisp Pixel Art</option>
            <option value="star">Sparkle / Star</option>
          </select>
        </div>

        <SliderField
          label={t(locale, 'brushSize')}
          value={activeBrush.size}
          min={1}
          max={400}
          suffix="px"
          onChange={(v) => onUpdateBrush({ size: v })}
        />
        <SliderField
          label={t(locale, 'opacity')}
          value={Math.round(activeBrush.opacity * 100)}
          min={1}
          max={100}
          suffix="%"
          onChange={(v) => onUpdateBrush({ opacity: v / 100 })}
        />
        <SliderField
          label={t(locale, 'flow')}
          value={Math.round(activeBrush.flow * 100)}
          min={5}
          max={100}
          suffix="%"
          onChange={(v) => onUpdateBrush({ flow: v / 100 })}
        />
        <SliderField
          label={t(locale, 'hardness')}
          value={Math.round(activeBrush.hardness * 100)}
          min={0}
          max={100}
          suffix="%"
          onChange={(v) => onUpdateBrush({ hardness: v / 100 })}
        />
        <SliderField
          label={t(locale, 'stabilizer')}
          value={activeBrush.stabilizer}
          min={0}
          max={10}
          suffix="/10"
          onChange={(v) => onUpdateBrush({ stabilizer: v })}
        />
        <SliderField
          label={t(locale, 'spacing')}
          value={Math.round(activeBrush.spacing * 100)}
          min={4}
          max={150}
          suffix="%"
          onChange={(v) => onUpdateBrush({ spacing: v / 100 })}
        />
        <SliderField
          label={t(locale, 'scatter')}
          value={Math.round(activeBrush.scatter * 100)}
          min={0}
          max={180}
          suffix="%"
          onChange={(v) => onUpdateBrush({ scatter: v / 100 })}
        />
        <SliderField
          label={t(locale, 'grain')}
          value={Math.round(activeBrush.grain * 100)}
          min={0}
          max={100}
          suffix="%"
          onChange={(v) => onUpdateBrush({ grain: v / 100 })}
        />
        <SliderField
          label="Size Jitter"
          value={Math.round(activeBrush.sizeJitter * 100)}
          min={0}
          max={100}
          suffix="%"
          onChange={(v) => onUpdateBrush({ sizeJitter: v / 100 })}
        />
        <SliderField
          label="Roundness"
          value={Math.round(activeBrush.roundness * 100)}
          min={15}
          max={100}
          suffix="%"
          onChange={(v) => onUpdateBrush({ roundness: v / 100 })}
        />
        <SliderField
          label="Angle"
          value={Math.round(activeBrush.angle)}
          min={0}
          max={360}
          suffix="°"
          onChange={(v) => onUpdateBrush({ angle: v })}
        />

        <label className="checkbox-row">
          <span>{t(locale, 'forceFade')} (Taper)</span>
          <input
            type="checkbox"
            checked={activeBrush.forceFade}
            onChange={(e) => onUpdateBrush({ forceFade: e.target.checked })}
          />
        </label>
        <label className="checkbox-row">
          <span>{t(locale, 'pressureSize')}</span>
          <input
            type="checkbox"
            checked={activeBrush.pressureSize}
            onChange={(e) => onUpdateBrush({ pressureSize: e.target.checked })}
          />
        </label>
        <label className="checkbox-row">
          <span>{t(locale, 'pressureOpacity')}</span>
          <input
            type="checkbox"
            checked={activeBrush.pressureOpacity}
            onChange={(e) => onUpdateBrush({ pressureOpacity: e.target.checked })}
          />
        </label>
        <label className="checkbox-row">
          <span>Velocity → Taper</span>
          <input
            type="checkbox"
            checked={activeBrush.velocitySize}
            onChange={(e) => onUpdateBrush({ velocitySize: e.target.checked })}
          />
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
