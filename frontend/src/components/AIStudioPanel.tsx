import React, { useState } from 'react';
import {
  AIGenerationParams,
  AIModelEntry,
  AIProviderEndpoint,
  AIProviderType,
  AITaskMode,
  LocaleCode,
} from '../types/studio';
import { BridgeHealthResponse } from '../ai/aiClient';
import { CanvasEngine } from '../engine/canvasEngine';
import { t } from '../i18n/locales';
import {
  Cpu,
  Eraser,
  FolderSearch,
  Layers,
  Paintbrush,
  Plus,
  RefreshCw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';

interface AIStudioPanelProps {
  engine: CanvasEngine;
  locale: LocaleCode;
  bridgeHealth: BridgeHealthResponse | null;
  providers: AIProviderEndpoint[];
  models: AIModelEntry[];
  extraModelDirs: string[];
  params: AIGenerationParams;
  busy: boolean;
  lastResults: string[];
  lastBeforeImage: string | null;
  lastMetaInfo: string;
  onUpdateParams: (patch: Partial<AIGenerationParams>) => void;
  onUpdateProviders: (next: AIProviderEndpoint[]) => void;
  onUpdateExtraDirs: (dirs: string[]) => void;
  onScanModels: () => void;
  onRunAI: (overrideMode?: AITaskMode) => void;
  onEnhancePrompt: () => void;
  onActivateMaskBrush: () => void;
  onApplyResult: (dataUrl: string, asNewLayer: boolean, resizeToImage: boolean) => void;
}

const AI_MODES: Array<{ id: AITaskMode; label: string }> = [
  { id: 'txt2img', label: 'Txt2Img' },
  { id: 'img2img', label: 'Sketch2Img' },
  { id: 'inpaint', label: 'Inpaint' },
  { id: 'outpaint', label: 'Outpaint' },
  { id: 'upscale', label: 'Upscale' },
  { id: 'remove-bg', label: 'Remove BG' },
  { id: 'lineart', label: 'Lineart' },
];

export const AIStudioPanel: React.FC<AIStudioPanelProps> = ({
  engine,
  locale,
  bridgeHealth,
  providers,
  models,
  extraModelDirs,
  params,
  busy,
  lastResults,
  lastBeforeImage,
  lastMetaInfo,
  onUpdateParams,
  onUpdateProviders,
  onUpdateExtraDirs,
  onScanModels,
  onRunAI,
  onEnhancePrompt,
  onActivateMaskBrush,
  onApplyResult,
}) => {
  const [showProvidersModal, setShowProvidersModal] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [compareSplit, setCompareSplit] = useState(50);
  const [newDirInput, setNewDirInput] = useState('');

  const enabledProviders = providers.filter((p) => p.enabled);
  const activeProvider =
    providers.find((p) => p.id === params.providerId) ?? enabledProviders[0] ?? providers[0];

  const matchingModels = models.filter((m) => {
    if (params.mode === 'upscale') return m.kind === 'upscaler';
    if (params.mode === 'remove-bg') return m.kind === 'bg-remove';
    return m.providerId === activeProvider?.id && m.kind !== 'lora' && m.kind !== 'llm';
  });

  const availableLoras = models.filter((m) => m.kind === 'lora');
  const activePreview = lastResults[selectedIdx] ?? lastResults[0];

  return (
    <div className="panel-scroll">
      {/* Bridge Status + Provider Manager */}
      <div className="card" style={{ padding: '7px 9px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: bridgeHealth ? '#10b981' : '#f59e0b',
                flexShrink: 0,
              }}
            />
            <span style={{ fontSize: 11.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {bridgeHealth ? t(locale, 'bridgeOnline') : t(locale, 'bridgeOffline')}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button style={{ padding: '3px 6px' }} title={t(locale, 'scanLocalModels')} onClick={onScanModels}>
              <RefreshCw size={12} />
            </button>
            <button style={{ padding: '3px 7px' }} onClick={() => setShowProvidersModal(true)}>
              <Cpu size={12} /> Models ({models.length})
            </button>
          </div>
        </div>
        {bridgeHealth && (
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            Mode: {bridgeHealth.mode} · GPU: {bridgeHealth.capabilities.gpu}
          </div>
        )}
      </div>

      {/* Mode Switcher */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {AI_MODES.map((m) => (
          <button
            key={m.id}
            className={`pill ${params.mode === m.id ? 'active' : ''}`}
            style={{ padding: '4px 7px', fontSize: 11 }}
            onClick={() => onUpdateParams({ mode: m.id })}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Provider & Model Selector */}
      {params.mode !== 'remove-bg' && params.mode !== 'lineart' && (
        <div className="card">
          {params.mode !== 'upscale' && (
            <div className="field-row">
              <div className="field-label">
                <span>AI Engine / Provider</span>
                <span className={`tag ${activeProvider?.status === 'online' ? 'green' : 'amber'}`}>
                  {activeProvider?.status ?? 'ready'}
                </span>
              </div>
              <select
                value={params.providerId}
                onChange={(e) => onUpdateParams({ providerId: e.target.value })}
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.status === 'online' ? '●' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field-row">
            <div className="field-label">
              <span>{params.mode === 'upscale' ? 'Upscaler Model' : 'Model / Checkpoint'}</span>
            </div>
            {matchingModels.length > 0 ? (
              <select
                value={params.mode === 'upscale' ? params.upscaleModel : params.model}
                onChange={(e) =>
                  params.mode === 'upscale'
                    ? onUpdateParams({ upscaleModel: e.target.value })
                    : onUpdateParams({ model: e.target.value })
                }
              >
                {matchingModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.architecture ? `(${m.architecture})` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={params.model}
                onChange={(e) => onUpdateParams({ model: e.target.value })}
                placeholder="Model name, .safetensors path, or HF repo ID..."
              />
            )}
          </div>
        </div>
      )}

      {/* Mode-Specific Controls */}
      {params.mode === 'upscale' ? (
        <div className="card">
          <div className="card-title">Super-Resolution Upscaler</div>
          <div className="grid-3">
            {[2, 4, 8].map((f) => (
              <button
                key={f}
                className={`pill ${params.upscaleFactor === f ? 'active' : ''}`}
                onClick={() => onUpdateParams({ upscaleFactor: f })}
              >
                {f}× ({Math.min(16384, engine.width * f)}×{Math.min(16384, engine.height * f)})
              </button>
            ))}
          </div>
          <div className="field-row">
            <div className="field-label">
              <span>Tile Size (VRAM Safety)</span>
              <strong>{params.upscaleTileSize}px</strong>
            </div>
            <input
              type="range"
              min={256}
              max={1024}
              step={128}
              value={params.upscaleTileSize}
              onChange={(e) => onUpdateParams({ upscaleTileSize: Number(e.target.value) })}
            />
          </div>
          <button className="primary" disabled={busy} onClick={() => onRunAI('upscale')}>
            <Zap size={14} /> {busy ? 'Upscaling...' : `${t(locale, 'upscale')} ${params.upscaleFactor}×`}
          </button>
        </div>
      ) : params.mode === 'remove-bg' || params.mode === 'lineart' ? (
        <div className="card">
          <div className="card-title">
            {params.mode === 'remove-bg' ? 'One-Click Background Removal' : 'AI Ink & Lineart Extraction'}
          </div>
          <p style={{ margin: 0, fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
            {params.mode === 'remove-bg'
              ? 'Extracts the subject onto a clean transparent RGBA layer (uses rembg/BiRefNet when installed, or built-in smart edge matting).'
              : 'Extracts crisp transparent ink lineart from sketches or photos ready for flatting & coloring.'}
          </p>
          <button className="primary" disabled={busy} onClick={() => onRunAI(params.mode)}>
            <Scissors size={14} /> {busy ? 'Processing...' : params.mode === 'remove-bg' ? t(locale, 'removeBg') : t(locale, 'extractLineart')}
          </button>
        </div>
      ) : (
        /* Generative Modes: txt2img / img2img / inpaint / outpaint */
        <div className="card">
          <div className="field-row">
            <div className="field-label">
              <span>{t(locale, 'prompt')}</span>
              <button
                style={{ padding: '2px 6px', fontSize: 10.5 }}
                disabled={busy}
                onClick={onEnhancePrompt}
                title="Expand prompt using Ollama / KoboldCPP / Built-in AI"
              >
                <Wand2 size={11} /> {t(locale, 'enhancePrompt')}
              </button>
            </div>
            <textarea
              rows={3}
              value={params.prompt}
              onChange={(e) => onUpdateParams({ prompt: e.target.value })}
              placeholder="Describe what to draw, style, lighting, details..."
            />
          </div>

          <div className="field-row">
            <div className="field-label">
              <span>{t(locale, 'negativePrompt')}</span>
            </div>
            <input
              type="text"
              value={params.negativePrompt}
              onChange={(e) => onUpdateParams({ negativePrompt: e.target.value })}
              placeholder="blurry, lowres, watermark, deformed..."
            />
          </div>

          {params.mode === 'inpaint' && (
            <div className="grid-2">
              <button className="pill" onClick={onActivateMaskBrush}>
                <Paintbrush size={12} /> Paint AI Mask
              </button>
              <button
                onClick={() => {
                  engine.clearAiMask();
                }}
              >
                <Eraser size={12} /> {t(locale, 'clearMask')}
              </button>
            </div>
          )}

          {params.mode === 'outpaint' && (
            <div className="grid-2">
              {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                <div key={side} className="field-row">
                  <label className="field-label">
                    <span>Expand {side}</span>
                    <strong>{params.outpaintPad[side]}px</strong>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={512}
                    step={64}
                    value={params.outpaintPad[side]}
                    onChange={(e) =>
                      onUpdateParams({
                        outpaintPad: { ...params.outpaintPad, [side]: Number(e.target.value) },
                      })
                    }
                  />
                </div>
              ))}
            </div>
          )}

          {(params.mode === 'img2img' || params.mode === 'inpaint' || params.mode === 'outpaint') && (
            <div className="field-row">
              <div className="field-label">
                <span>Denoise / AI Creativity</span>
                <strong>{Math.round(params.denoiseStrength * 100)}%</strong>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round(params.denoiseStrength * 100)}
                onChange={(e) => onUpdateParams({ denoiseStrength: Number(e.target.value) / 100 })}
              />
            </div>
          )}

          {params.mode === 'img2img' && (
            <label className="checkbox-row">
              <span>⚡ {t(locale, 'liveSketch')} (Auto-render on stroke)</span>
              <input
                type="checkbox"
                checked={params.liveSketchMode}
                onChange={(e) => onUpdateParams({ liveSketchMode: e.target.checked })}
              />
            </label>
          )}

          {/* Collapsible Advanced Diffusion Controls */}
          <button
            style={{ justifyContent: 'space-between', padding: '5px 8px' }}
            onClick={() => setShowAdvanced((s) => !s)}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Sliders size={12} /> Advanced (Steps, CFG, Seed, LoRA, Workflow)
            </span>
            <span>{showAdvanced ? '▾' : '▸'}</span>
          </button>

          {showAdvanced && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 4 }}>
              <div className="grid-2">
                <div className="field-row">
                  <div className="field-label"><span>Steps</span><strong>{params.steps}</strong></div>
                  <input
                    type="range"
                    min={1}
                    max={60}
                    value={params.steps}
                    onChange={(e) => onUpdateParams({ steps: Number(e.target.value) })}
                  />
                </div>
                <div className="field-row">
                  <div className="field-label"><span>CFG</span><strong>{params.cfgScale}</strong></div>
                  <input
                    type="range"
                    min={1}
                    max={20}
                    step={0.5}
                    value={params.cfgScale}
                    onChange={(e) => onUpdateParams({ cfgScale: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div className="grid-2">
                <div className="field-row">
                  <label className="field-label">Sampler</label>
                  <select
                    value={params.sampler}
                    onChange={(e) => onUpdateParams({ sampler: e.target.value })}
                  >
                    <option value="euler">Euler</option>
                    <option value="euler_ancestral">Euler a</option>
                    <option value="dpmpp_2m">DPM++ 2M</option>
                    <option value="dpmpp_sde">DPM++ SDE</option>
                    <option value="lcm">LCM (Fast)</option>
                    <option value="ddim">DDIM</option>
                  </select>
                </div>
                <div className="field-row">
                  <label className="field-label">Seed (-1 random)</label>
                  <input
                    type="number"
                    value={params.seed}
                    onChange={(e) => onUpdateParams({ seed: Number(e.target.value) })}
                  />
                </div>
              </div>

              {availableLoras.length > 0 && (
                <div className="field-row">
                  <label className="field-label">Add LoRA</label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      onUpdateParams({
                        loras: [...params.loras, { name: val, weight: 0.75 }],
                      });
                      e.target.value = '';
                    }}
                  >
                    <option value="">+ Select LoRA...</option>
                    {availableLoras.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  {params.loras.map((l, idx) => (
                    <div key={`${l.name}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ flex: 1, fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {l.name} ({l.weight})
                      </span>
                      <button
                        className="icon-btn danger"
                        style={{ width: 20, height: 20 }}
                        onClick={() =>
                          onUpdateParams({ loras: params.loras.filter((_, i) => i !== idx) })
                        }
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {activeProvider?.type === 'comfyui' && (
                <div className="field-row">
                  <label className="field-label">Custom ComfyUI Workflow JSON (Optional)</label>
                  <textarea
                    rows={3}
                    value={params.customWorkflowJson ?? ''}
                    onChange={(e) => onUpdateParams({ customWorkflowJson: e.target.value })}
                    placeholder='Paste ComfyUI API JSON (supports __PROMPT__, __NEGATIVE__, __SEED__, __MODEL__)'
                  />
                </div>
              )}
            </div>
          )}

          <button className="primary" disabled={busy} onClick={() => onRunAI()}>
            <Sparkles size={14} /> {busy ? 'Generating...' : t(locale, 'generate')}
          </button>
        </div>
      )}

      {/* Result Preview with Before / After Split Comparator */}
      {activePreview && (
        <div className="card">
          <div className="card-title">
            <span>AI Output Preview</span>
            {lastMetaInfo && <span className="tag green">{lastMetaInfo}</span>}
          </div>

          <div className="compare-box checkerboard-bg">
            {lastBeforeImage && <img src={lastBeforeImage} alt="Before" />}
            <img
              src={activePreview}
              alt="AI Result"
              style={{
                clipPath: lastBeforeImage ? `inset(0 0 0 ${100 - compareSplit}%)` : undefined,
              }}
            />
            {lastBeforeImage && (
              <div className="compare-divider" style={{ left: `${100 - compareSplit}%` }} />
            )}
          </div>

          {lastBeforeImage && (
            <div className="field-row">
              <div className="field-label">
                <span>{t(locale, 'compareBeforeAfter')}</span>
                <strong>{compareSplit}% AI</strong>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={compareSplit}
                onChange={(e) => setCompareSplit(Number(e.target.value))}
              />
            </div>
          )}

          {lastResults.length > 1 && (
            <div style={{ display: 'flex', gap: 4 }}>
              {lastResults.map((_, i) => (
                <button
                  key={i}
                  className={`pill ${selectedIdx === i ? 'active' : ''}`}
                  onClick={() => setSelectedIdx(i)}
                >
                  #{i + 1}
                </button>
              ))}
            </div>
          )}

          <div className="grid-2">
            <button
              className="primary"
              onClick={() =>
                onApplyResult(activePreview, true, params.mode === 'upscale' || params.mode === 'outpaint')
              }
            >
              <Layers size={12} /> {t(locale, 'applyToLayer')}
            </button>
            <button
              onClick={() =>
                onApplyResult(activePreview, false, params.mode === 'upscale' || params.mode === 'outpaint')
              }
            >
              {t(locale, 'replaceCanvas')}
            </button>
          </div>
        </div>
      )}

      {/* Providers & Local Model Directories Modal */}
      {showProvidersModal && (
        <div className="modal-backdrop" onClick={() => setShowProvidersModal(false)}>
          <div className="modal-box" style={{ maxWidth: 660 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>{t(locale, 'models')}</span>
              <button className="icon-btn" onClick={() => setShowProvidersModal(false)}>
                <X size={15} />
              </button>
            </div>

            <div className="modal-body">
              {/* Local Model Directories Scanner */}
              <div className="card">
                <div className="card-title">
                  <span>Local Model Folders (.safetensors, .ckpt, .gguf, .onnx, .pth)</span>
                  <button className="primary" style={{ padding: '3px 8px' }} onClick={onScanModels}>
                    <FolderSearch size={12} /> {t(locale, 'scanLocalModels')}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    style={{ flex: 1 }}
                    value={newDirInput}
                    onChange={(e) => setNewDirInput(e.target.value)}
                    placeholder="/path/to/your/models (e.g. ~/models or ~/ComfyUI/models)"
                  />
                  <button
                    onClick={() => {
                      if (!newDirInput.trim()) return;
                      onUpdateExtraDirs([...extraModelDirs, newDirInput.trim()]);
                      setNewDirInput('');
                    }}
                  >
                    <Plus size={13} /> Add Folder
                  </button>
                </div>
                {extraModelDirs.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {extraModelDirs.map((dir) => (
                      <span key={dir} className="tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 7px' }}>
                        {dir}
                        <X
                          size={10}
                          style={{ cursor: 'pointer' }}
                          onClick={() => onUpdateExtraDirs(extraModelDirs.filter((d) => d !== dir))}
                        />
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Endpoint List */}
              <div className="card">
                <div className="card-title">
                  <span>Connected Local & Cloud AI Engines</span>
                  <button
                    style={{ padding: '3px 8px' }}
                    onClick={() => {
                      const next: AIProviderEndpoint = {
                        id: `custom_${Date.now().toString(36)}`,
                        name: 'Custom Local / Cloud Engine',
                        type: 'custom',
                        baseUrl: 'http://127.0.0.1:8000/v1',
                        apiKey: '',
                        enabled: true,
                        defaultModel: '',
                      };
                      onUpdateProviders([...providers, next]);
                    }}
                  >
                    <Plus size={12} /> Add Custom Endpoint
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {providers.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        padding: 8,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          type="checkbox"
                          checked={p.enabled}
                          onChange={(e) =>
                            onUpdateProviders(
                              providers.map((x) => (x.id === p.id ? { ...x, enabled: e.target.checked } : x))
                            )
                          }
                        />
                        <input
                          style={{ flex: 1, fontWeight: 600 }}
                          value={p.name}
                          onChange={(e) =>
                            onUpdateProviders(
                              providers.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x))
                            )
                          }
                        />
                        <select
                          value={p.type}
                          onChange={(e) =>
                            onUpdateProviders(
                              providers.map((x) =>
                                x.id === p.id ? { ...x, type: e.target.value as AIProviderType } : x
                              )
                            )
                          }
                        >
                          <option value="local-bridge">Local Bridge</option>
                          <option value="comfyui">ComfyUI</option>
                          <option value="a1111">A1111 / Forge</option>
                          <option value="diffusers">Local Diffusers</option>
                          <option value="ollama">Ollama LLM</option>
                          <option value="koboldcpp">KoboldCPP / LM Studio</option>
                          <option value="openai">OpenAI</option>
                          <option value="gemini">Google Gemini/Imagen</option>
                          <option value="fal">Fal.ai</option>
                          <option value="custom">Custom REST</option>
                        </select>
                        {p.id !== 'local-bridge' && (
                          <button
                            className="icon-btn danger"
                            style={{ width: 26, height: 26 }}
                            onClick={() => onUpdateProviders(providers.filter((x) => x.id !== p.id))}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                      <div className="grid-2">
                        <input
                          value={p.baseUrl}
                          placeholder="Endpoint URL"
                          onChange={(e) =>
                            onUpdateProviders(
                              providers.map((x) => (x.id === p.id ? { ...x, baseUrl: e.target.value } : x))
                            )
                          }
                        />
                        <input
                          type="password"
                          value={p.apiKey ?? ''}
                          placeholder="API Key (stored locally in browser only)"
                          onChange={(e) =>
                            onUpdateProviders(
                              providers.map((x) => (x.id === p.id ? { ...x, apiKey: e.target.value } : x))
                            )
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button
                className="primary"
                onClick={() => {
                  onScanModels();
                  setShowProvidersModal(false);
                }}
              >
                Save & Re-Scan Models
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
