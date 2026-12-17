import React from 'react';
import { BlendMode, CanvasBackground, LayerMeta, LocaleCode } from '../types/studio';
import { CanvasEngine } from '../engine/canvasEngine';
import { t } from '../i18n/locales';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Merge,
  Plus,
  Scissors,
  Shield,
  Trash2,
  Unlock,
} from 'lucide-react';

const BLEND_MODES: Array<{ value: BlendMode; label: string }> = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'soft-light', label: 'Soft Light' },
  { value: 'hard-light', label: 'Hard Light' },
  { value: 'color-dodge', label: 'Color Dodge' },
  { value: 'color-burn', label: 'Color Burn' },
  { value: 'lighter', label: 'Add (Linear Dodge)' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'difference', label: 'Difference' },
  { value: 'exclusion', label: 'Exclusion' },
  { value: 'hue', label: 'Hue' },
  { value: 'saturation', label: 'Saturation' },
  { value: 'color', label: 'Color' },
  { value: 'luminosity', label: 'Luminosity' },
];

interface LayersPanelProps {
  engine: CanvasEngine;
  layers: LayerMeta[];
  activeLayerId: string;
  locale: LocaleCode;
  onSelectLayer: (id: string) => void;
  onRefresh: () => void;
}

export const LayersPanel: React.FC<LayersPanelProps> = ({
  engine,
  layers,
  activeLayerId,
  locale,
  onSelectLayer,
  onRefresh,
}) => {
  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0];
  const displayLayers = [...layers].reverse();

  return (
    <div className="panel-scroll">
      {/* Toolbar Band */}
      <div className="inspector-section" style={{ padding: '8px 10px' }}>
        <div className="top-group" style={{ justifyContent: 'space-between' }}>
          <button className="primary" onClick={() => { engine.addLayer(); onRefresh(); }}>
            <Plus size={13} /> {t(locale, 'addLayer')}
          </button>
          <div className="top-group">
            <button
              className="icon-btn"
              title={t(locale, 'duplicate')}
              onClick={() => { if (activeLayer) { engine.duplicateLayer(activeLayer.id); onRefresh(); } }}
            >
              <Copy size={13} />
            </button>
            <button
              className="icon-btn"
              title={t(locale, 'mergeDown')}
              onClick={() => { if (activeLayer) { engine.mergeDown(activeLayer.id); onRefresh(); } }}
            >
              <Merge size={13} />
            </button>
            <button
              className="icon-btn"
              title={t(locale, 'clear')}
              onClick={() => { if (activeLayer) { engine.clearLayer(activeLayer.id); onRefresh(); } }}
            >
              <Eraser size={13} />
            </button>
            <button
              className="icon-btn danger"
              title="Delete Layer"
              onClick={() => { if (activeLayer) { engine.deleteLayer(activeLayer.id); onRefresh(); } }}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Active Layer Properties */}
      {activeLayer && (
        <div className="inspector-section">
          <div className="field-row">
            <div className="field-label">
              <span>{t(locale, 'blendMode')}</span>
            </div>
            <select
              value={activeLayer.blendMode}
              onChange={(e) => {
                engine.updateLayerMeta(activeLayer.id, { blendMode: e.target.value as BlendMode });
                onRefresh();
              }}
            >
              {BLEND_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>{t(locale, 'opacity')}</span>
              <strong>{Math.round(activeLayer.opacity * 100)}%</strong>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(activeLayer.opacity * 100)}
              onChange={(e) => {
                engine.updateLayerMeta(activeLayer.id, { opacity: Number(e.target.value) / 100 });
                onRefresh();
              }}
            />
          </div>

          <div className="seg-group cols-2">
            <button
              className={`seg-btn ${activeLayer.alphaLock ? 'active-accent' : ''}`}
              onClick={() => {
                engine.updateLayerMeta(activeLayer.id, { alphaLock: !activeLayer.alphaLock });
                onRefresh();
              }}
            >
              <Shield size={11} /> {t(locale, 'alphaLock')}
            </button>
            <button
              className={`seg-btn ${activeLayer.clippingMask ? 'active-accent' : ''}`}
              onClick={() => {
                engine.updateLayerMeta(activeLayer.id, { clippingMask: !activeLayer.clippingMask });
                onRefresh();
              }}
            >
              <Scissors size={11} /> {t(locale, 'clipping')}
            </button>
          </div>
        </div>
      )}

      {/* Flush Hairline Layer Stack */}
      <div className="layer-list">
        {displayLayers.map((layer) => {
          const engineIndex = layers.findIndex((l) => l.id === layer.id);
          const isActive = layer.id === activeLayerId;
          return (
            <div
              key={layer.id}
              className={`layer-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelectLayer(layer.id)}
            >
              <button
                className="icon-btn"
                style={{ width: 22, height: 22 }}
                onClick={(e) => {
                  e.stopPropagation();
                  engine.updateLayerMeta(layer.id, { visible: !layer.visible });
                  onRefresh();
                }}
              >
                {layer.visible ? <Eye size={13} /> : <EyeOff size={13} opacity={0.35} />}
              </button>

              <img
                src={layer.thumbnail || ''}
                alt={layer.name}
                className="layer-thumb checkerboard-bg"
              />

              <div className="layer-info">
                <div
                  className="layer-name"
                  onDoubleClick={() => {
                    const nextName = window.prompt('Rename layer:', layer.name);
                    if (nextName && nextName.trim()) {
                      engine.updateLayerMeta(layer.id, { name: nextName.trim() });
                      onRefresh();
                    }
                  }}
                >
                  {layer.clippingMask ? '└ ' : ''}
                  {layer.name}
                </div>
                <div className="layer-sub">
                  <span>{Math.round(layer.opacity * 100)}%</span>
                  {layer.blendMode !== 'source-over' && <span className="tag">{layer.blendMode}</span>}
                  {layer.alphaLock && <span className="tag amber">α</span>}
                  {layer.clippingMask && <span className="tag green">CLIP</span>}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 1 }}>
                <button
                  className="icon-btn"
                  style={{ width: 20, height: 20 }}
                  title="Move Up"
                  onClick={(e) => {
                    e.stopPropagation();
                    engine.moveLayer(engineIndex, engineIndex + 1);
                    onRefresh();
                  }}
                >
                  <ArrowUp size={11} />
                </button>
                <button
                  className="icon-btn"
                  style={{ width: 20, height: 20 }}
                  title="Move Down"
                  onClick={(e) => {
                    e.stopPropagation();
                    engine.moveLayer(engineIndex, engineIndex - 1);
                    onRefresh();
                  }}
                >
                  <ArrowDown size={11} />
                </button>
                <button
                  className="icon-btn"
                  style={{ width: 20, height: 20 }}
                  title="Lock"
                  onClick={(e) => {
                    e.stopPropagation();
                    engine.updateLayerMeta(layer.id, { locked: !layer.locked });
                    onRefresh();
                  }}
                >
                  {layer.locked ? <Lock size={11} /> : <Unlock size={11} opacity={0.35} />}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Paper Surface & Flatten */}
      <div className="inspector-section">
        <div className="section-label">
          <span>Paper Stock</span>
          <button
            style={{ padding: '2px 6px', fontSize: 10.5 }}
            onClick={() => {
              engine.flattenAll();
              onRefresh();
            }}
          >
            <Layers size={11} /> {t(locale, 'flatten')}
          </button>
        </div>
        <div className="seg-group cols-3">
          {(['white', 'dark', 'transparent'] as CanvasBackground[]).map((bg) => (
            <button
              key={bg}
              className={`seg-btn ${engine.background === bg ? 'active' : ''}`}
              onClick={() => {
                engine.background = bg;
                engine.renderComposite();
                onRefresh();
              }}
            >
              {bg}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
