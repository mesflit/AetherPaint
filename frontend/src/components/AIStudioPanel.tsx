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
import {
  DeviceHardwareInfo,
  downloadOnDeviceModel,
  MOBILE_MODEL_CATALOG,
  ModelDownloadProgress,
  SnapdragonBackend,
  SnapdragonPerfMode,
  SnapdragonPrecision,
  SnapdragonProfileConfig,
} from '../ai/mobileRuntime';
import { CanvasEngine } from '../engine/canvasEngine';
import { t } from '../i18n/locales';
import {
  ArrowUpRight,
  Cpu,
  Eraser,
  FolderSearch,
  Layers,
  Paintbrush,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Sliders,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';

interface AIStudioPanelProps {
  engine: CanvasEngine;
  locale: LocaleCode;
  bridgeHealth: BridgeHealthResponse | null;
  deviceHw: DeviceHardwareInfo | null;
  snapdragonProfile: SnapdragonProfileConfig;
  providers: AIProviderEndpoint[];
  models: AIModelEntry[];
  extraModelDirs: string[];
  params: AIGenerationParams;
  busy: boolean;
  liveLog?: string;
  lastResults: string[];
  lastBeforeImage: string | null;
  lastMetaInfo: string;
  onUpdateParams: (patch: Partial<AIGenerationParams>) => void;
  onUpdateSnapdragon: (patch: Partial<SnapdragonProfileConfig>) => void;
  onUpdateProviders: (next: AIProviderEndpoint[]) => void;
  onUpdateExtraDirs: (dirs: string[]) => void;
  onScanModels: () => void;
  onRunAI: (overrideMode?: AITaskMode) => void;
  onCancelAI?: () => void;
  onEnhancePrompt: () => void;
  onActivateMaskBrush: () => void;
  onApplyResult: (dataUrl: string, asNewLayer: boolean, resizeToImage: boolean) => void;
}

const AI_MODES: Array<{ id: AITaskMode; label: string }> = [
  { id: 'txt2img', label: 'Txt2Img' },
  { id: 'img2img', label: 'Sketch' },
  { id: 'inpaint', label: 'Inpaint' },
  { id: 'outpaint', label: 'Outpaint' },
  { id: 'upscale', label: 'Upscale' },
  { id: 'remove-bg', label: 'Cutout' },
  { id: 'lineart', label: 'Ink' },
];

export const AIStudioPanel: React.FC<AIStudioPanelProps> = ({
  engine,
  locale,
  bridgeHealth,
  deviceHw,
  snapdragonProfile,
  providers,
  models,
  extraModelDirs,
  params,
  busy,
  liveLog,
  lastResults,
  lastBeforeImage,
  lastMetaInfo,
  onUpdateParams,
  onUpdateSnapdragon,
  onUpdateProviders,
  onUpdateExtraDirs,
  onScanModels,
  onRunAI,
  onCancelAI,
  onEnhancePrompt,
  onActivateMaskBrush,
  onApplyResult,
}) => {
  const [showProvidersModal, setShowProvidersModal] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showSnapdragon, setShowSnapdragon] = useState(
    () => Boolean(deviceHw?.isSnapdragon || deviceHw?.platform === 'android-native')
  );
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [compareSplit, setCompareSplit] = useState(50);
  const [newDirInput, setNewDirInput] = useState('');
  const [customModelUrl, setCustomModelUrl] = useState('');
  const [dlProgress, setDlProgress] = useState<ModelDownloadProgress | null>(null);
  const [dlError, setDlError] = useState<string | null>(null);

  const handleMobileDownload = async (url: string, filename?: string) => {
    setDlError(null);
    setDlProgress({ filename: filename || 'model', downloadedMb: 0, totalMb: 0, percent: 0 });
    try {
      const res = await downloadOnDeviceModel(url, filename, (p) => setDlProgress(p));
      setDlProgress(null);
      onScanModels();
      onUpdateParams({ providerId: 'snapdragon-device', model: `device:${res.path}` });
    } catch (err) {
      setDlProgress(null);
      setDlError(err instanceof Error ? err.message : String(err));
    }
  };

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
      {/* Bridge Telemetry Band */}
      <div className="inspector-section" style={{ padding: '8px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: 1,
                background: bridgeHealth ? 'var(--status-ok)' : 'var(--status-warn)',
                flexShrink: 0,
              }}
            />
            <span className="mono" style={{ fontSize: 10.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {bridgeHealth ? `BRIDGE:${bridgeHealth.mode.toUpperCase()}` : 'STANDALONE'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button style={{ padding: '3px 6px' }} title={t(locale, 'scanLocalModels')} onClick={onScanModels}>
              <RefreshCw size={11} />
            </button>
            <button style={{ padding: '3px 7px' }} onClick={() => setShowProvidersModal(true)}>
              <Cpu size={11} /> Models [{models.length}]
            </button>
          </div>
        </div>
        {bridgeHealth && (
          <div className="mono" style={{ fontSize: 10, color: 'var(--ink-muted)' }}>
            HW: {bridgeHealth.capabilities.gpu}
          </div>
        )}
      </div>

      {/* Qualcomm Snapdragon Accelerator Rack (Hexagon NPU / Adreno Vulkan / Thermal Guard) */}
      <div className="inspector-section" style={{ padding: '8px 12px' }}>
        <button
          className="ghost"
          style={{ justifyContent: 'space-between', padding: '2px 0', width: '100%' }}
          onClick={() => setShowSnapdragon((s) => !s)}
        >
          <span className="section-label" style={{ gap: 6 }}>
            <span>SNAPDRAGON / ON-DEVICE</span>
            {deviceHw?.isSnapdragon && <span className="tag green">QCOM</span>}
          </span>
          <span className="mono" style={{ fontSize: 11 }}>{showSnapdragon ? '−' : '+'}</span>
        </button>

        {showSnapdragon && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 4 }}>
            <div className="mono" style={{ fontSize: 10, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
              <div>SOC: {deviceHw?.socMarketingName ?? 'Detecting...'}</div>
              <div>GPU: {deviceHw?.gpuName ?? '—'} {deviceHw?.hasFp16 ? '[FP16]' : ''}</div>
              <div>
                MEM: {deviceHw?.ramGb ?? '?'}GB · THERMAL:{' '}
                <span style={{ color: deviceHw?.thermalStatus === 'nominal' ? 'var(--status-ok)' : 'var(--status-warn)' }}>
                  {(deviceHw?.thermalStatus ?? 'nominal').toUpperCase()}
                </span>
              </div>
            </div>

            <div className="field-row">
              <div className="field-label"><span>Accelerator Backend</span></div>
              <select
                value={snapdragonProfile.backend}
                onChange={(e) => onUpdateSnapdragon({ backend: e.target.value as SnapdragonBackend })}
              >
                <option value="qnn-htp">Hexagon NPU (QNN HTP — Lowest Power)</option>
                <option value="adreno-vulkan">Adreno GPU (Vulkan FP16 / FlashAttn)</option>
                <option value="nnapi">Android NNAPI Delegate</option>
                <option value="webgpu">WebGPU Compute (Adreno)</option>
                <option value="cpu">Kryo CPU (ARM64 NEON / i8mm)</option>
              </select>
            </div>

            <div className="field-row">
              <div className="field-label"><span>Quantization</span></div>
              <div className="seg-group cols-3">
                {(['w8a16', 'int8', 'fp16'] as SnapdragonPrecision[]).map((pr) => (
                  <button
                    key={pr}
                    className={`seg-btn mono ${snapdragonProfile.precision === pr ? 'active-accent' : ''}`}
                    onClick={() => onUpdateSnapdragon({ precision: pr })}
                  >
                    {pr.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-row">
              <div className="field-label"><span>HTP / GPU Power Mode</span></div>
              <div className="seg-group cols-4">
                {(['burst', 'sustained', 'balanced', 'power-saver'] as SnapdragonPerfMode[]).map((pm) => (
                  <button
                    key={pm}
                    className={`seg-btn ${snapdragonProfile.perfMode === pm ? 'active-accent' : ''}`}
                    style={{ fontSize: 10, padding: '3px 2px' }}
                    onClick={() => onUpdateSnapdragon({ perfMode: pm })}
                  >
                    {pm === 'power-saver' ? 'Eco' : pm === 'sustained' ? 'Sust' : pm === 'balanced' ? 'Bal' : 'Burst'}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-row">
              <div className="field-label">
                <span>Mobile VRAM Tile</span>
                <strong>{snapdragonProfile.tileSize}px</strong>
              </div>
              <input
                type="range"
                min={192}
                max={768}
                step={64}
                value={snapdragonProfile.tileSize}
                onChange={(e) => onUpdateSnapdragon({ tileSize: Number(e.target.value) })}
              />
            </div>

            <label className="checkbox-row">
              <span>Thermal Headroom Guard (Auto Tile Stepdown)</span>
              <input
                type="checkbox"
                checked={snapdragonProfile.thermalGuard}
                onChange={(e) => onUpdateSnapdragon({ thermalGuard: e.target.checked })}
              />
            </label>
            <label className="checkbox-row">
              <span>Prefer Fast LCM / Turbo (4–8 Steps)</span>
              <input
                type="checkbox"
                checked={snapdragonProfile.preferLcmTurbo}
                onChange={(e) => onUpdateSnapdragon({ preferLcmTurbo: e.target.checked })}
              />
            </label>

            {/* 100% PC-Free On-Device Model Downloader */}
            <div style={{ borderTop: '1px solid var(--hairline)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="section-label">
                <span>PC-Free On-Device Models</span>
                <span className={`tag ${deviceHw?.hasNativeSdEngine ? 'green' : 'amber'}`}>
                  {deviceHw?.hasNativeSdEngine ? 'SD ENGINE READY' : 'APK ONLY'}
                </span>
              </div>

              {dlProgress && (
                <div className="mono" style={{ fontSize: 10, color: 'var(--accent)' }}>
                  Downloading {dlProgress.filename}: {dlProgress.downloadedMb}MB
                  {dlProgress.totalMb > 0 ? ` / ${dlProgress.totalMb}MB (${dlProgress.percent}%)` : '...'}
                </div>
              )}
              {dlError && (
                <div style={{ fontSize: 10.5, color: 'var(--status-danger)' }}>{dlError}</div>
              )}

              {MOBILE_MODEL_CATALOG.map((m) => (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '5px 7px',
                    background: 'var(--surface-recessed)',
                    border: '1px solid var(--hairline)',
                    borderRadius: 2,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 600 }}>{m.name}</div>
                    <div className="mono" style={{ fontSize: 9.5, color: 'var(--ink-muted)' }}>
                      {m.sizeLabel} · {m.note}
                    </div>
                  </div>
                  <button
                    className="primary"
                    style={{ padding: '3px 7px', fontSize: 10.5, flexShrink: 0 }}
                    disabled={Boolean(dlProgress)}
                    onClick={() => void handleMobileDownload(m.url, m.filename)}
                  >
                    Get
                  </button>
                </div>
              ))}

              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  style={{ flex: 1, fontSize: 11 }}
                  className="mono"
                  value={customModelUrl}
                  onChange={(e) => setCustomModelUrl(e.target.value)}
                  placeholder="Custom .safetensors / .gguf URL"
                />
                <button
                  disabled={Boolean(dlProgress) || !customModelUrl.trim()}
                  onClick={() => {
                    void handleMobileDownload(customModelUrl.trim());
                    setCustomModelUrl('');
                  }}
                >
                  Download
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mode Rack */}
      <div className="inspector-section" style={{ padding: '9px 12px' }}>
        <div className="section-label">Operation</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
          {AI_MODES.map((m) => (
            <button
              key={m.id}
              className={`seg-btn ${params.mode === m.id ? 'active-accent' : ''}`}
              style={{ border: '1px solid var(--hairline)', padding: '4px 7px' }}
              onClick={() => onUpdateParams({ mode: m.id })}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Provider & Model Selector */}
      {params.mode !== 'remove-bg' && params.mode !== 'lineart' && (
        <div className="inspector-section">
          {params.mode !== 'upscale' && (
            <div className="field-row">
              <div className="field-label">
                <span>Engine</span>
                <span className={`tag ${activeProvider?.status === 'online' ? 'green' : 'amber'}`}>
                  {(activeProvider?.status ?? 'ready').toUpperCase()}
                </span>
              </div>
              <select
                value={params.providerId}
                onChange={(e) => onUpdateParams({ providerId: e.target.value })}
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field-row">
            <div className="field-label">
              <span>{params.mode === 'upscale' ? 'Upscaler' : 'Model / Weights'}</span>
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
                    {m.name} {m.architecture ? `[${m.architecture}]` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={params.model}
                onChange={(e) => onUpdateParams({ model: e.target.value })}
                placeholder="Model name, .safetensors path, or repo ID"
              />
            )}
          </div>
        </div>
      )}

      {/* Mode Controls */}
      {params.mode === 'upscale' ? (
        <div className="inspector-section">
          <div className="section-label">Resolution Scaling</div>
          <div className="seg-group cols-3">
            {[2, 4, 8].map((f) => (
              <button
                key={f}
                className={`seg-btn mono ${params.upscaleFactor === f ? 'active-accent' : ''}`}
                onClick={() => onUpdateParams({ upscaleFactor: f })}
              >
                {f}x
              </button>
            ))}
          </div>
          <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-secondary)' }}>
            TARGET: {Math.min(16384, engine.width * params.upscaleFactor)} × {Math.min(16384, engine.height * params.upscaleFactor)} px
          </div>
          <div className="field-row">
            <div className="field-label">
              <span>Tile Size</span>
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
          <div style={{ display: 'flex', gap: 5 }}>
            <button className="primary" style={{ flex: 1 }} disabled={busy} onClick={() => onRunAI('upscale')}>
              <ArrowUpRight size={13} /> {busy ? 'Processing...' : `${t(locale, 'upscale')} ${params.upscaleFactor}x`}
            </button>
            {busy && onCancelAI && (
              <button className="danger" onClick={onCancelAI}>
                {t(locale, 'cancel')}
              </button>
            )}
          </div>
          {liveLog && (
            <div className="mono" style={{ fontSize: 10, color: 'var(--ink-secondary)' }}>
              {liveLog}
            </div>
          )}
        </div>
      ) : params.mode === 'remove-bg' || params.mode === 'lineart' ? (
        <div className="inspector-section">
          <div className="section-label">
            {params.mode === 'remove-bg' ? 'Subject Isolation' : 'Ink Line Extraction'}
          </div>
          <p style={{ margin: 0, fontSize: 11.5, color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
            {params.mode === 'remove-bg'
              ? 'Separates foreground subject onto a clean RGBA layer (uses rembg/BiRefNet when installed, or local edge-matting).'
              : 'Extracts dark ink contours onto a transparent layer ready for color flatting.'}
          </p>
          <div style={{ display: 'flex', gap: 5 }}>
            <button className="primary" style={{ flex: 1 }} disabled={busy} onClick={() => onRunAI(params.mode)}>
              <Scissors size={13} /> {busy ? 'Running...' : params.mode === 'remove-bg' ? t(locale, 'removeBg') : t(locale, 'extractLineart')}
            </button>
            {busy && onCancelAI && (
              <button className="danger" onClick={onCancelAI}>
                {t(locale, 'cancel')}
              </button>
            )}
          </div>
          {liveLog && (
            <div className="mono" style={{ fontSize: 10, color: 'var(--ink-secondary)' }}>
              {liveLog}
            </div>
          )}
        </div>
      ) : (
        <div className="inspector-section">
          <div className="field-row">
            <div className="field-label">
              <span>{t(locale, 'prompt')}</span>
              <button
                style={{ padding: '2px 6px', fontSize: 10.5 }}
                disabled={busy}
                onClick={onEnhancePrompt}
                title="Expand prompt via Ollama / KoboldCPP"
              >
                <Wand2 size={10} /> Expand
              </button>
            </div>
            <textarea
              rows={3}
              value={params.prompt}
              onChange={(e) => onUpdateParams({ prompt: e.target.value })}
              placeholder="Subject, medium, lighting, composition..."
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
              placeholder="Elements to exclude..."
            />
          </div>

          {params.mode === 'inpaint' && (
            <div className="grid-2">
              <button onClick={onActivateMaskBrush}>
                <Paintbrush size={12} /> Mask Brush
              </button>
              <button onClick={() => engine.clearAiMask()}>
                <Eraser size={12} /> {t(locale, 'clearMask')}
              </button>
            </div>
          )}

          {params.mode === 'outpaint' && (
            <div className="grid-2">
              {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                <div key={side} className="field-row">
                  <label className="field-label">
                    <span>{side}</span>
                    <strong>+{params.outpaintPad[side]}px</strong>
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
                <span>Denoise Strength</span>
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
              <span>{t(locale, 'liveSketch')} (auto on stroke)</span>
              <input
                type="checkbox"
                checked={params.liveSketchMode}
                onChange={(e) => onUpdateParams({ liveSketchMode: e.target.checked })}
              />
            </label>
          )}

          <button
            className="ghost"
            style={{ justifyContent: 'space-between', padding: '4px 6px', border: '1px solid var(--hairline)' }}
            onClick={() => setShowAdvanced((s) => !s)}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
              <Sliders size={11} /> Sampler / Seed / LoRA / Workflow
            </span>
            <span className="mono">{showAdvanced ? '−' : '+'}</span>
          </button>

          {showAdvanced && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, paddingTop: 4 }}>
              <div className="grid-2">
                <div className="field-row">
                  <div className="field-label"><span>Steps</span><strong>{params.steps}</strong></div>
                  <input type="range" min={1} max={60} value={params.steps} onChange={(e) => onUpdateParams({ steps: Number(e.target.value) })} />
                </div>
                <div className="field-row">
                  <div className="field-label"><span>CFG</span><strong>{params.cfgScale}</strong></div>
                  <input type="range" min={1} max={20} step={0.5} value={params.cfgScale} onChange={(e) => onUpdateParams({ cfgScale: Number(e.target.value) })} />
                </div>
              </div>
              <div className="grid-2">
                <div className="field-row">
                  <label className="field-label">Sampler</label>
                  <select value={params.sampler} onChange={(e) => onUpdateParams({ sampler: e.target.value })}>
                    <option value="euler">Euler</option>
                    <option value="euler_ancestral">Euler a</option>
                    <option value="dpmpp_2m">DPM++ 2M</option>
                    <option value="dpmpp_sde">DPM++ SDE</option>
                    <option value="lcm">LCM</option>
                    <option value="ddim">DDIM</option>
                  </select>
                </div>
                <div className="field-row">
                  <label className="field-label">Seed (-1 rand)</label>
                  <input type="number" value={params.seed} onChange={(e) => onUpdateParams({ seed: Number(e.target.value) })} />
                </div>
              </div>

              {availableLoras.length > 0 && (
                <div className="field-row">
                  <label className="field-label">LoRA Stack</label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      onUpdateParams({ loras: [...params.loras, { name: val, weight: 0.75 }] });
                      e.target.value = '';
                    }}
                  >
                    <option value="">+ Attach LoRA...</option>
                    {availableLoras.map((l) => (
                      <option key={l.id} value={l.name}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  {params.loras.map((l, idx) => (
                    <div key={`${l.name}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span className="mono" style={{ flex: 1, fontSize: 10.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {l.name} ({l.weight})
                      </span>
                      <button
                        className="icon-btn danger"
                        style={{ width: 20, height: 20 }}
                        onClick={() => onUpdateParams({ loras: params.loras.filter((_, i) => i !== idx) })}
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {activeProvider?.type === 'comfyui' && (
                <div className="field-row">
                  <label className="field-label">Custom ComfyUI Workflow JSON</label>
                  <textarea
                    rows={3}
                    className="mono"
                    style={{ fontSize: 10.5 }}
                    value={params.customWorkflowJson ?? ''}
                    onChange={(e) => onUpdateParams({ customWorkflowJson: e.target.value })}
                    placeholder="Placeholders: __PROMPT__, __NEGATIVE__, __SEED__, __MODEL__"
                  />
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: 5 }}>
            <button className="primary" style={{ flex: 1 }} disabled={busy} onClick={() => onRunAI()}>
              <Play size={12} /> {busy ? 'Running...' : t(locale, 'generate')}
            </button>
            {busy && onCancelAI && (
              <button className="danger" onClick={onCancelAI}>
                {t(locale, 'cancel')}
              </button>
            )}
          </div>
          {liveLog && (
            <pre
              className="mono"
              style={{
                margin: 0,
                fontSize: 9.5,
                lineHeight: 1.4,
                color: 'var(--ink-secondary)',
                background: 'var(--surface-recessed)',
                border: '1px solid var(--hairline)',
                padding: '6px 7px',
                borderRadius: 2,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {liveLog}
            </pre>
          )}
        </div>
      )}

      {/* Output Comparison Rack */}
      {activePreview && (
        <div className="inspector-section">
          <div className="section-label">
            <span>Output</span>
            {lastMetaInfo && <span className="tag green">{lastMetaInfo}</span>}
          </div>

          <div className="compare-box checkerboard-bg">
            {lastBeforeImage && <img src={lastBeforeImage} alt="Source" />}
            <img
              src={activePreview}
              alt="Output"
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
                <span>Split Compare</span>
                <strong>{compareSplit}%</strong>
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
            <div style={{ display: 'flex', gap: 3 }}>
              {lastResults.map((_, i) => (
                <button
                  key={i}
                  className={`seg-btn mono ${selectedIdx === i ? 'active-accent' : ''}`}
                  style={{ border: '1px solid var(--hairline)' }}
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
              <Layers size={12} /> New Layer
            </button>
            <button
              onClick={() =>
                onApplyResult(activePreview, false, params.mode === 'upscale' || params.mode === 'outpaint')
              }
            >
              Replace
            </button>
          </div>
        </div>
      )}

      {/* Models & Local Folders Modal */}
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
              <div className="inspector-section">
                <div className="section-label">
                  <span>Local Model Directories (.safetensors / .ckpt / .gguf / .onnx / .pth)</span>
                  <button className="primary" style={{ padding: '3px 8px' }} onClick={onScanModels}>
                    <FolderSearch size={12} /> Scan
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    style={{ flex: 1 }}
                    className="mono"
                    value={newDirInput}
                    onChange={(e) => setNewDirInput(e.target.value)}
                    placeholder="/path/to/models"
                  />
                  <button
                    onClick={() => {
                      if (!newDirInput.trim()) return;
                      onUpdateExtraDirs([...extraModelDirs, newDirInput.trim()]);
                      setNewDirInput('');
                    }}
                  >
                    <Plus size={12} /> Add Path
                  </button>
                </div>
                {extraModelDirs.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {extraModelDirs.map((dir) => (
                      <span key={dir} className="tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 6px' }}>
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

              <div className="inspector-section">
                <div className="section-label">
                  <span>Endpoints (Local & Cloud)</span>
                  <button
                    style={{ padding: '3px 8px' }}
                    onClick={() => {
                      const next: AIProviderEndpoint = {
                        id: `custom_${Date.now().toString(36)}`,
                        name: 'Custom Endpoint',
                        type: 'custom',
                        baseUrl: 'http://127.0.0.1:8000/v1',
                        apiKey: '',
                        enabled: true,
                        defaultModel: '',
                      };
                      onUpdateProviders([...providers, next]);
                    }}
                  >
                    <Plus size={11} /> Add Endpoint
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {providers.map((p) => (
                    <div key={p.id} className="provider-row">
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
                            style={{ width: 24, height: 24 }}
                            onClick={() => onUpdateProviders(providers.filter((x) => x.id !== p.id))}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                      <div className="grid-2">
                        <input
                          className="mono"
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
                          placeholder="API key (stored locally only)"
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
                Save & Scan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
