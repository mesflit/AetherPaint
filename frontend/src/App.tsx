import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AIGenerationParams,
  AIModelEntry,
  AIProviderEndpoint,
  AITaskMode,
  BrushPreset,
  LayerMeta,
  LocaleCode,
  RulerConfig,
  SymmetryConfig,
  SymmetryMode,
  ToolId,
  UILayoutConfig,
} from './types/studio';
import { DEFAULT_BRUSHES } from './engine/brushes';
import { CanvasEngine } from './engine/canvasEngine';
import { aiClient, BridgeHealthResponse, DEFAULT_PROVIDERS } from './ai/aiClient';
import {
  applyNativeSnapdragonProfile,
  cancelOnDeviceInference,
  DEFAULT_SNAPDRAGON_PROFILE,
  detectDeviceHardware,
  DeviceHardwareInfo,
  isMobileViewport,
  listOnDeviceModels,
  runOnDeviceMobileTask,
  SnapdragonProfileConfig,
  subscribeOnDeviceLog,
} from './ai/mobileRuntime';
import { applyThemeToDocument } from './themes/themes';
import { t } from './i18n/locales';
import { CanvasStage } from './components/CanvasStage';
import { LayersPanel } from './components/LayersPanel';
import { BrushStudioPanel } from './components/BrushStudioPanel';
import { ColorPanel, FiltersPanel } from './components/ColorFiltersPanel';
import { AIStudioPanel } from './components/AIStudioPanel';
import { ExportModal, ResolutionModal, SettingsModal } from './components/SettingsModal';
import {
  Brush,
  Circle,
  Compass,
  Cpu,
  Download,
  Droplet,
  Eraser,
  FilePlus2,
  FolderOpen,
  Hand,
  Layers,
  Minus,
  PaintBucket,
  Palette,
  Pipette,
  Redo2,
  Ruler,
  Settings,
  SlidersHorizontal,
  Square,
  Type,
  Undo2,
  Wand2,
  Wind,
} from 'lucide-react';

const DEFAULT_LAYOUT: UILayoutConfig = {
  workspace: 'studio',
  theme: 'obsidian',
  accentColor: '#e04f26',
  uiScale: 1,
  dockSide: 'right',
  showTopBar: true,
  showToolBar: true,
  showQuickSliders: true,
  showNavigator: true,
  rightPanelTab: 'brush',
  panelWidth: 316,
  compactButtons: false,
};

const DEFAULT_AI_PARAMS: AIGenerationParams = {
  mode: 'txt2img',
  providerId: 'local-bridge',
  model: 'auto',
  prompt: '',
  negativePrompt: 'blurry, lowres, watermark, artifacts',
  width: 1024,
  height: 1024,
  steps: 20,
  cfgScale: 7,
  denoiseStrength: 0.65,
  sampler: 'euler',
  scheduler: 'normal',
  seed: -1,
  batchSize: 1,
  upscaleFactor: 2,
  upscaleModel: 'builtin:aethersharp-tiled',
  upscaleTileSize: 512,
  outpaintPad: { top: 0, right: 128, bottom: 0, left: 128 },
  loras: [],
  applyAsNewLayer: true,
  liveSketchMode: false,
};

/** Bespoke geometric drafting-nib emblem (no generic SaaS dots/sparkles) */
const AtelierNibMark: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 2.5L18.5 15L12 21.5L5.5 15L12 2.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="miter" />
    <line x1="12" y1="2.5" x2="12" y2="12.5" stroke="var(--accent)" strokeWidth="1.6" />
    <circle cx="12" cy="13.8" r="1.6" fill="var(--accent)" />
  </svg>
);

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}

export const App: React.FC = () => {
  const engine = useMemo(() => new CanvasEngine(1024, 1024, 300), []);
  const [renderTick, setRenderTick] = useState(0);
  const [layers, setLayers] = useState<LayerMeta[]>(() => engine.getLayerMetas());
  const [activeLayerId, setActiveLayerId] = useState<string>(() => engine.activeLayerId);

  const [tool, setTool] = useState<ToolId>('brush');
  const [brushes, setBrushes] = useState<BrushPreset[]>(DEFAULT_BRUSHES);
  const [activeBrushId, setActiveBrushId] = useState<string>(DEFAULT_BRUSHES[0].id);
  const [color, setColor] = useState('#171512');
  const [recentColors, setRecentColors] = useState<string[]>([
    '#121110', '#f2ede4', '#e04f26', '#c99746', '#36a874', '#2b7fff', '#9c3d54', '#565048',
  ]);
  const [fillTolerance] = useState(32);
  const [fillExpand] = useState(1);
  const [shapeFilled, setShapeFilled] = useState(false);

  const [symmetry, setSymmetry] = useState<SymmetryConfig>({
    mode: 'none',
    axes: 6,
    centerX: 0.5,
    centerY: 0.5,
    showGuides: true,
  });
  const [ruler, setRuler] = useState<RulerConfig>({
    mode: 'none',
    angle: 0,
    centerX: 0.5,
    centerY: 0.5,
    radius: 260,
    visible: true,
  });
  const [showSymPopover, setShowSymPopover] = useState(false);

  const [layout, setLayout] = useState<UILayoutConfig>(() => {
    const loaded = loadJson('aetherpaint_layout_v2', DEFAULT_LAYOUT);
    if (isMobileViewport() && !localStorage.getItem('aetherpaint_layout_v2')) {
      return { ...loaded, rightPanelTab: 'none', workspace: 'compact' };
    }
    return loaded;
  });
  const [locale, setLocale] = useState<LocaleCode>(() => {
    const saved = localStorage.getItem('aetherpaint_locale') as LocaleCode | null;
    if (saved) return saved;
    return navigator.language.startsWith('tr') ? 'tr' : 'en';
  });

  const [resModal, setResModal] = useState<'new' | 'resize' | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealthResponse | null>(null);
  const [deviceHw, setDeviceHw] = useState<DeviceHardwareInfo | null>(null);
  const [snapdragonProfile, setSnapdragonProfile] = useState<SnapdragonProfileConfig>(() =>
    loadJson('aetherpaint_snapdragon_v1', DEFAULT_SNAPDRAGON_PROFILE)
  );
  const [providers, setProviders] = useState<AIProviderEndpoint[]>(() => {
    try {
      const raw = localStorage.getItem('aetherpaint_providers_v2');
      return raw ? JSON.parse(raw) : DEFAULT_PROVIDERS;
    } catch {
      return DEFAULT_PROVIDERS;
    }
  });
  const [extraModelDirs, setExtraModelDirs] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('aetherpaint_model_dirs_v1');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [models, setModels] = useState<AIModelEntry[]>([]);
  const [aiParams, setAiParams] = useState<AIGenerationParams>(DEFAULT_AI_PARAMS);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiLiveLog, setAiLiveLog] = useState('');
  const [aiResults, setAiResults] = useState<string[]>([]);
  const [aiBeforeImage, setAiBeforeImage] = useState<string | null>(null);
  const [aiMetaInfo, setAiMetaInfo] = useState('');

  const liveSketchTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const refreshCanvas = useCallback(() => {
    setRenderTick((v) => v + 1);
    setLayers(engine.getLayerMetas());
    setActiveLayerId(engine.activeLayerId);
  }, [engine]);

  useEffect(() => {
    engine.onChange = () => setRenderTick((v) => v + 1);
    engine.onLayersChange = () => {
      setLayers(engine.getLayerMetas());
      setActiveLayerId(engine.activeLayerId);
    };
  }, [engine]);

  useEffect(() => {
    applyThemeToDocument(layout.theme, layout.accentColor);
    localStorage.setItem('aetherpaint_layout_v2', JSON.stringify(layout));
  }, [layout]);

  useEffect(() => {
    localStorage.setItem('aetherpaint_locale', locale);
  }, [locale]);

  useEffect(() => {
    localStorage.setItem('aetherpaint_providers_v2', JSON.stringify(providers));
  }, [providers]);

  useEffect(() => {
    localStorage.setItem('aetherpaint_snapdragon_v1', JSON.stringify(snapdragonProfile));
    void applyNativeSnapdragonProfile(snapdragonProfile);
  }, [snapdragonProfile]);

  useEffect(() => {
    localStorage.setItem('aetherpaint_model_dirs_v1', JSON.stringify(extraModelDirs));
  }, [extraModelDirs]);

  const scanAllModels = useCallback(async () => {
    const hw = await detectDeviceHardware();
    setDeviceHw(hw);
    if (hw.isSnapdragon || hw.platform === 'android-native') {
      setSnapdragonProfile((prev) => ({
        ...prev,
        backend: hw.recommendedBackend,
        tileSize: hw.recommendedTileSize,
      }));
    }

    const bridgeProv = providers.find((p) => p.type === 'local-bridge');
    if (bridgeProv?.baseUrl) aiClient.setBridgeUrl(bridgeProv.baseUrl);
    const health = await aiClient.checkBridgeHealth();
    setBridgeHealth(health);

    const [{ models: found, providerStatuses }, onDevice] = await Promise.all([
      aiClient.scanModels(providers, extraModelDirs),
      listOnDeviceModels(),
    ]);

    const mobileModels: AIModelEntry[] = onDevice.map((m) => ({
      id: `device:${m.path}`,
      name: m.name,
      providerId: 'snapdragon-device',
      providerType: 'snapdragon-device',
      kind: (m.kind as AIModelEntry['kind']) || 'checkpoint',
      architecture: m.format.toUpperCase(),
      path: m.path,
      sizeMb: m.sizeMb,
    }));

    const combined = [...mobileModels, ...found];
    setModels(combined);
    setAiParams((cur) => {
      if (cur.model && cur.model !== 'auto') return cur;
      if (hw.platform === 'android-native' && !health) {
        const firstMob = mobileModels[0];
        return {
          ...cur,
          providerId: 'snapdragon-device',
          model: firstMob ? firstMob.id : 'on-device-auto',
        };
      }
      const firstCkpt =
        combined.find((m) => m.kind === 'checkpoint' && m.name.toLowerCase().includes('lcm')) ??
        combined.find((m) => m.kind === 'checkpoint');
      return firstCkpt ? { ...cur, providerId: firstCkpt.providerId, model: firstCkpt.id } : cur;
    });
    setProviders((prev) =>
      prev.map((p) => ({
        ...p,
        status:
          p.type === 'snapdragon-device'
            ? 'online'
            : providerStatuses[p.id] ?? (p.type === 'local-bridge' && health ? 'online' : p.status),
      }))
    );
  }, [providers, extraModelDirs]);

  useEffect(() => {
    void scanAllModels();
    let unsub: (() => void) | null = null;
    void subscribeOnDeviceLog((msg) =>
      setAiLiveLog((prev) => {
        const lines = prev ? prev.split('\n') : [];
        if (lines[lines.length - 1] === msg) return prev;
        return [...lines.slice(-3), msg].join('\n');
      })
    ).then((fn) => {
      unsub = fn;
    });
    return () => {
      unsub?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeBrush = useMemo(
    () => brushes.find((b) => b.id === activeBrushId) ?? brushes[0],
    [brushes, activeBrushId]
  );

  const updateActiveBrush = useCallback(
    (patch: Partial<BrushPreset>) => {
      setBrushes((prev) => prev.map((b) => (b.id === activeBrushId ? { ...b, ...patch } : b)));
    },
    [activeBrushId]
  );

  const pickColor = useCallback((hex: string) => {
    setColor(hex);
    setRecentColors((prev) => [hex, ...prev.filter((c) => c.toLowerCase() !== hex.toLowerCase())].slice(0, 16));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) void engine.redo().then(refreshCanvas);
        else void engine.undo().then(refreshCanvas);
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        void engine.redo().then(refreshCanvas);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        setLayout((l) =>
          l.workspace === 'zen'
            ? { ...l, workspace: 'studio', showTopBar: true, showToolBar: true, rightPanelTab: 'layers' }
            : { ...l, workspace: 'zen', showTopBar: false, showToolBar: false, rightPanelTab: 'none' }
        );
        return;
      }
      const k = e.key.toLowerCase();
      if (k === 'b') setTool('brush');
      else if (k === 'e') setTool('eraser');
      else if (k === 'g') setTool('fill');
      else if (k === 'i') setTool('eyedropper');
      else if (k === 'h') setTool('hand');
      else if (k === 'm') setTool('ai-mask');
      else if (k === '[') updateActiveBrush({ size: Math.max(1, Math.round(activeBrush.size * 0.85)) });
      else if (k === ']') updateActiveBrush({ size: Math.min(400, Math.round(activeBrush.size * 1.18) + 1) });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeBrush.size, engine, refreshCanvas, updateActiveBrush]);

  const runAITask = useCallback(
    async (overrideMode?: AITaskMode) => {
      const mode = overrideMode ?? aiParams.mode;
      const provider = providers.find((p) => p.id === aiParams.providerId) ?? providers[0];
      const needsImage = mode !== 'txt2img' && mode !== 'prompt-enhance';
      const canvasImg = needsImage ? engine.exportFlatDataUrl('image/png') : undefined;
      const maskImg = mode === 'inpaint' ? engine.exportAiMaskDataUrl() : undefined;

      aiAbortRef.current?.abort();
      const controller = new AbortController();
      aiAbortRef.current = controller;

      setAiBusy(true);
      setAiLiveLog('');
      setAiBeforeImage(canvasImg ?? null);
      try {
        // Route directly to On-Device Snapdragon Engine when selected or when offline on Android
        const useOnDevice =
          provider.type === 'snapdragon-device' ||
          (!bridgeHealth && (mode === 'upscale' || mode === 'remove-bg' || mode === 'lineart'));

        const res = useOnDevice
          ? await runOnDeviceMobileTask({
              mode,
              modelPath: aiParams.model.replace(/^device:/, ''),
              prompt: aiParams.prompt,
              negativePrompt: aiParams.negativePrompt,
              imageBase64: canvasImg,
              maskBase64: maskImg,
              width: engine.width,
              height: engine.height,
              steps: snapdragonProfile.preferLcmTurbo ? Math.min(8, aiParams.steps) : aiParams.steps,
              cfgScale: snapdragonProfile.preferLcmTurbo ? Math.min(2.2, aiParams.cfgScale) : aiParams.cfgScale,
              denoiseStrength: aiParams.denoiseStrength,
              seed: aiParams.seed,
              upscaleFactor: aiParams.upscaleFactor,
              profile: snapdragonProfile,
            })
          : await aiClient.runTask(
              { ...aiParams, mode, width: engine.width, height: engine.height },
              provider,
              canvasImg,
              maskImg,
              Boolean(bridgeHealth),
              controller.signal
            );
        if (controller.signal.aborted) return;
        if (res.images?.length) {
          setAiResults(res.images);
          setAiMetaInfo(
            res.width && res.height
              ? `${res.width}×${res.height} · ${res.providerUsed}`
              : res.providerUsed
          );
          // Automatically place generated result onto the canvas as a new layer so it's immediately visible!
          if (aiParams.applyAsNewLayer) {
            await engine.applyImageDataUrl(
              res.images[0],
              true,
              `AI ${mode}`,
              mode === 'upscale' || mode === 'outpaint'
            );
            refreshCanvas();
          }
          notify(`Done via ${res.providerUsed}`);
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          notify('AI processing cancelled');
        } else {
          notify(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (aiAbortRef.current === controller) {
          aiAbortRef.current = null;
          setAiBusy(false);
        }
      }
    },
    [aiParams, bridgeHealth, engine, notify, providers, snapdragonProfile]
  );

  const handleEnhancePrompt = useCallback(async () => {
    const llmProvider =
      providers.find((p) => (p.type === 'ollama' || p.type === 'koboldcpp') && p.enabled) ??
      providers[0];
    setAiBusy(true);
    try {
      const res = await aiClient.runTask(
        { ...aiParams, mode: 'prompt-enhance' },
        llmProvider,
        undefined,
        undefined,
        Boolean(bridgeHealth)
      );
      if (res.enhancedPrompt) {
        setAiParams((p) => ({ ...p, prompt: res.enhancedPrompt! }));
        notify(`Prompt expanded via ${res.providerUsed}`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err));
    } finally {
      setAiBusy(false);
    }
  }, [aiParams, bridgeHealth, notify, providers]);

  const handleStrokeComplete = useCallback(() => {
    if (aiParams.liveSketchMode && aiParams.mode === 'img2img' && !aiBusy) {
      if (liveSketchTimerRef.current) window.clearTimeout(liveSketchTimerRef.current);
      liveSketchTimerRef.current = window.setTimeout(() => {
        void runAITask('img2img');
      }, 650);
    }
  }, [aiBusy, aiParams.liveSketchMode, aiParams.mode, runAITask]);

  const handleImportFile = () => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*,.apaint,.json';
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      if (f.name.endsWith('.apaint') || f.name.endsWith('.json')) {
        try {
          await engine.importProjectJson(await f.text());
          refreshCanvas();
          notify(`Opened ${f.name}`);
        } catch (err) {
          notify(`Open error: ${String(err)}`);
        }
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        await engine.applyImageDataUrl(String(reader.result), true, f.name.replace(/\.[^.]+$/, ''));
        refreshCanvas();
        notify(`Imported ${f.name}`);
      };
      reader.readAsDataURL(f);
    };
    inp.click();
  };

  const toggleTab = (tab: UILayoutConfig['rightPanelTab']) => {
    setLayout((l) => ({ ...l, rightPanelTab: l.rightPanelTab === tab ? 'none' : tab }));
  };

  const toolsList: Array<{ id: ToolId; icon: React.ReactNode; label: string }> = [
    { id: 'brush', icon: <Brush size={15} />, label: 'Brush (B)' },
    { id: 'eraser', icon: <Eraser size={15} />, label: 'Eraser (E)' },
    { id: 'smudge', icon: <Wind size={15} />, label: 'Smudge' },
    { id: 'blur', icon: <Droplet size={15} />, label: 'Blur' },
    { id: 'fill', icon: <PaintBucket size={15} />, label: 'Bucket Fill (G)' },
    { id: 'eyedropper', icon: <Pipette size={15} />, label: 'Eyedropper (I)' },
    { id: 'shape-line', icon: <Minus size={15} />, label: 'Line' },
    { id: 'shape-rect', icon: <Square size={15} />, label: 'Rectangle' },
    { id: 'shape-ellipse', icon: <Circle size={15} />, label: 'Ellipse' },
    { id: 'text', icon: <Type size={15} />, label: 'Text' },
    { id: 'ai-mask', icon: <Wand2 size={15} />, label: 'Inpaint Mask Brush (M)' },
    { id: 'hand', icon: <Hand size={15} />, label: 'Pan (Space / H)' },
  ];

  const panelMeta: Record<Exclude<UILayoutConfig['rightPanelTab'], 'none'>, { idx: string; label: string }> = {
    brush: { idx: '01', label: t(locale, 'brushes') },
    layers: { idx: '02', label: t(locale, 'layers') },
    color: { idx: '03', label: t(locale, 'color') },
    ai: { idx: '04', label: t(locale, 'aiStudio') },
    filters: { idx: '05', label: t(locale, 'filters') },
  };

  return (
    <div className="studio-shell">
      {/* Precision Top Instrument Bar */}
      {layout.showTopBar && (
        <header className="top-bar">
          <div className="top-group">
            <div className="brand-mark">
              <AtelierNibMark />
              <span>AetherPaint</span>
              <span className="brand-ver">1.0</span>
            </div>
            <span className="top-sep" />
            <button className="ghost" onClick={() => setResModal('new')} title={t(locale, 'newCanvas')}>
              <FilePlus2 size={13} /> {t(locale, 'newCanvas')}
            </button>
            <button className="doc-readout-btn" onClick={() => setResModal('resize')} title={t(locale, 'resizeCanvas')}>
              {engine.width}×{engine.height} · {engine.dpi}DPI
            </button>
            <button className="icon-btn" onClick={handleImportFile} title={t(locale, 'importImage')}>
              <FolderOpen size={14} />
            </button>
          </div>

          <div className="top-group">
            <button
              className="icon-btn"
              disabled={!engine.canUndo()}
              onClick={() => void engine.undo().then(refreshCanvas)}
              title={`${t(locale, 'undo')} (Ctrl+Z)`}
            >
              <Undo2 size={14} />
            </button>
            <button
              className="icon-btn"
              disabled={!engine.canRedo()}
              onClick={() => void engine.redo().then(refreshCanvas)}
              title={`${t(locale, 'redo')} (Ctrl+Y)`}
            >
              <Redo2 size={14} />
            </button>

            <span className="top-sep" />

            <button
              className={`pill ${symmetry.mode !== 'none' || ruler.mode !== 'none' ? 'active' : ''}`}
              onClick={() => setShowSymPopover((s) => !s)}
              title="Symmetry & Rulers"
            >
              <Compass size={13} /> {symmetry.mode !== 'none' ? symmetry.mode : t(locale, 'symmetry')}
            </button>

            <button
              className={`pill ${layout.rightPanelTab === 'ai' ? 'active' : ''}`}
              onClick={() => toggleTab('ai')}
            >
              <Cpu size={13} /> {t(locale, 'aiStudio')}
            </button>

            <button className="primary" onClick={() => setShowExportModal(true)}>
              <Download size={13} /> {t(locale, 'export')}
            </button>

            <button className="icon-btn" onClick={() => setShowSettingsModal(true)} title={t(locale, 'settings')}>
              <Settings size={14} />
            </button>
          </div>
        </header>
      )}

      {layout.workspace === 'zen' && (
        <button
          className="zen-exit-btn"
          onClick={() =>
            setLayout((l) => ({ ...l, workspace: 'studio', showTopBar: true, showToolBar: true, rightPanelTab: 'layers' }))
          }
        >
          EXIT ZEN [TAB]
        </button>
      )}

      {/* Symmetry & Ruler Popover */}
      {showSymPopover && (
        <div className="atelier-popover">
          <div className="inspector-section">
            <div className="section-label">
              <span>{t(locale, 'symmetry')}</span>
              <button className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => setShowSymPopover(false)}>
                ×
              </button>
            </div>
            <div className="seg-group cols-3">
              {(['none', 'vertical', 'horizontal', 'quad', 'radial', 'kaleidoscope'] as SymmetryMode[]).map((m) => (
                <button
                  key={m}
                  className={`seg-btn ${symmetry.mode === m ? 'active-accent' : ''}`}
                  style={{ fontSize: 10.5 }}
                  onClick={() => setSymmetry((s) => ({ ...s, mode: m }))}
                >
                  {m}
                </button>
              ))}
            </div>
            {(symmetry.mode === 'radial' || symmetry.mode === 'kaleidoscope') && (
              <div className="field-row">
                <div className="field-label"><span>Axes</span><strong>{symmetry.axes}</strong></div>
                <input
                  type="range"
                  min={2}
                  max={16}
                  value={symmetry.axes}
                  onChange={(e) => setSymmetry((s) => ({ ...s, axes: Number(e.target.value) }))}
                />
              </div>
            )}
          </div>

          <div className="inspector-section">
            <div className="section-label">
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <Ruler size={11} /> {t(locale, 'ruler')}
              </span>
            </div>
            <div className="seg-group cols-2">
              {(['none', 'straight', 'circle', 'radial'] as const).map((rm) => (
                <button
                  key={rm}
                  className={`seg-btn ${ruler.mode === rm ? 'active-accent' : ''}`}
                  onClick={() => setRuler((r) => ({ ...r, mode: rm }))}
                >
                  {rm}
                </button>
              ))}
            </div>
            {ruler.mode === 'straight' && (
              <div className="field-row">
                <div className="field-label"><span>Angle</span><strong>{ruler.angle}°</strong></div>
                <input type="range" min={0} max={180} value={ruler.angle} onChange={(e) => setRuler((r) => ({ ...r, angle: Number(e.target.value) }))} />
              </div>
            )}
            {ruler.mode === 'circle' && (
              <div className="field-row">
                <div className="field-label"><span>Radius</span><strong>{ruler.radius}px</strong></div>
                <input type="range" min={40} max={Math.round(engine.width * 0.48)} value={ruler.radius} onChange={(e) => setRuler((r) => ({ ...r, radius: Number(e.target.value) }))} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Studio Workspace */}
      <div className={`studio-body ${layout.dockSide === 'left' ? 'dock-left' : ''}`}>
        {layout.showToolBar && (
          <aside className="tool-rail">
            {toolsList.map((item) => (
              <button
                key={item.id}
                className={`icon-btn ${tool === item.id ? 'active' : ''}`}
                title={item.label}
                onClick={() => setTool(item.id)}
              >
                {item.icon}
              </button>
            ))}
            <div className="tool-divider" />
            {(tool === 'shape-rect' || tool === 'shape-ellipse') && (
              <button
                className={`icon-btn ${shapeFilled ? 'active' : ''}`}
                title="Toggle Filled Shape"
                onClick={() => setShapeFilled((f) => !f)}
              >
                <Square size={14} fill={shapeFilled ? 'currentColor' : 'none'} />
              </button>
            )}
          </aside>
        )}

        <CanvasStage
          engine={engine}
          tool={tool}
          brush={activeBrush}
          color={color}
          symmetry={symmetry}
          ruler={ruler}
          showQuickSliders={layout.showQuickSliders}
          palmRejection={Boolean(layout.palmRejection)}
          fillTolerance={fillTolerance}
          fillExpand={fillExpand}
          fillRefAll={true}
          shapeFilled={shapeFilled}
          onColorPicked={(hex) => {
            pickColor(hex);
            notify(`Sampled ${hex.toUpperCase()}`);
          }}
          onBrushPatch={updateActiveBrush}
          onOpenColorPanel={() => setLayout((l) => ({ ...l, rightPanelTab: 'color' }))}
          onGestureUndo={() => void engine.undo().then(() => { refreshCanvas(); notify('Undo'); })}
          onGestureRedo={() => void engine.redo().then(() => { refreshCanvas(); notify('Redo'); })}
          onStrokeComplete={handleStrokeComplete}
          renderTick={renderTick}
        />

        {layout.workspace !== 'zen' && (
          <aside className="dock-container">
            {layout.rightPanelTab !== 'none' && (
              <div className="dock-content" style={{ width: layout.panelWidth }}>
                <div className="panel-header">
                  <div className="panel-header-title">
                    <span className="panel-index">{panelMeta[layout.rightPanelTab].idx}</span>
                    <span>{panelMeta[layout.rightPanelTab].label}</span>
                  </div>
                  <button
                    className="icon-btn"
                    style={{ width: 24, height: 24 }}
                    onClick={() => setLayout((l) => ({ ...l, rightPanelTab: 'none' }))}
                    title="Collapse"
                  >
                    ×
                  </button>
                </div>

                {layout.rightPanelTab === 'layers' && (
                  <LayersPanel
                    engine={engine}
                    layers={layers}
                    activeLayerId={activeLayerId}
                    locale={locale}
                    onSelectLayer={(id) => {
                      engine.activeLayerId = id;
                      setActiveLayerId(id);
                    }}
                    onRefresh={refreshCanvas}
                  />
                )}

                {layout.rightPanelTab === 'brush' && (
                  <BrushStudioPanel
                    brushes={brushes}
                    activeBrush={activeBrush}
                    locale={locale}
                    onSelectBrush={(b) => {
                      setActiveBrushId(b.id);
                      if (b.isEraser) setTool('eraser');
                      else if (b.isSmudge) setTool('smudge');
                      else if (b.isAiMask) setTool('ai-mask');
                      else setTool('brush');
                    }}
                    onUpdateBrush={updateActiveBrush}
                    onAddCustomBrush={(b) => setBrushes((prev) => [b, ...prev])}
                  />
                )}

                {layout.rightPanelTab === 'color' && (
                  <ColorPanel color={color} recentColors={recentColors} onChangeColor={pickColor} />
                )}

                {layout.rightPanelTab === 'filters' && (
                  <FiltersPanel
                    engine={engine}
                    locale={locale}
                    onRefresh={refreshCanvas}
                    onNotify={notify}
                  />
                )}

                {layout.rightPanelTab === 'ai' && (
                  <AIStudioPanel
                    engine={engine}
                    locale={locale}
                    bridgeHealth={bridgeHealth}
                    deviceHw={deviceHw}
                    snapdragonProfile={snapdragonProfile}
                    providers={providers}
                    models={models}
                    extraModelDirs={extraModelDirs}
                    params={aiParams}
                    busy={aiBusy}
                    liveLog={aiLiveLog}
                    lastResults={aiResults}
                    lastBeforeImage={aiBeforeImage}
                    lastMetaInfo={aiMetaInfo}
                    onUpdateParams={(patch) => setAiParams((p) => ({ ...p, ...patch }))}
                    onUpdateSnapdragon={(patch) => setSnapdragonProfile((s) => ({ ...s, ...patch }))}
                    onUpdateProviders={setProviders}
                    onUpdateExtraDirs={setExtraModelDirs}
                    onScanModels={() => void scanAllModels()}
                    onRunAI={(mode) => void runAITask(mode)}
                    onCancelAI={() => {
                      aiAbortRef.current?.abort();
                      aiAbortRef.current = null;
                      setAiBusy(false);
                      setAiLiveLog('Cancelled');
                      void cancelOnDeviceInference();
                      notify('AI processing cancelled');
                    }}
                    onEnhancePrompt={() => void handleEnhancePrompt()}
                    onActivateMaskBrush={() => {
                      setTool('ai-mask');
                      notify('Mask brush active');
                    }}
                    onApplyResult={async (dataUrl, asNewLayer, resizeToImage) => {
                      await engine.applyImageDataUrl(dataUrl, asNewLayer, `AI ${aiParams.mode}`, resizeToImage);
                      refreshCanvas();
                      notify(asNewLayer ? 'Applied on new layer' : 'Replaced active layer');
                    }}
                  />
                )}
              </div>
            )}

            <div className="dock-tabs">
              <button
                className={`icon-btn ${layout.rightPanelTab === 'brush' ? 'active' : ''}`}
                title={t(locale, 'brushes')}
                onClick={() => toggleTab('brush')}
              >
                <Brush size={15} />
              </button>
              <button
                className={`icon-btn ${layout.rightPanelTab === 'layers' ? 'active' : ''}`}
                title={t(locale, 'layers')}
                onClick={() => toggleTab('layers')}
              >
                <Layers size={15} />
              </button>
              <button
                className={`icon-btn ${layout.rightPanelTab === 'color' ? 'active' : ''}`}
                title={t(locale, 'color')}
                onClick={() => toggleTab('color')}
              >
                <Palette size={15} />
              </button>
              <button
                className={`icon-btn ${layout.rightPanelTab === 'ai' ? 'active' : ''}`}
                title={t(locale, 'aiStudio')}
                onClick={() => toggleTab('ai')}
              >
                <Cpu size={15} />
              </button>
              <button
                className={`icon-btn ${layout.rightPanelTab === 'filters' ? 'active' : ''}`}
                title={t(locale, 'filters')}
                onClick={() => toggleTab('filters')}
              >
                <SlidersHorizontal size={15} />
              </button>
            </div>
          </aside>
        )}
      </div>

      {resModal && (
        <ResolutionModal
          mode={resModal}
          engine={engine}
          locale={locale}
          onClose={() => setResModal(null)}
          onDone={() => {
            refreshCanvas();
            notify(`Canvas ${engine.width}×${engine.height} @ ${engine.dpi}DPI`);
          }}
        />
      )}

      {showExportModal && (
        <ExportModal
          engine={engine}
          locale={locale}
          onClose={() => setShowExportModal(false)}
          onNotify={notify}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          layout={layout}
          locale={locale}
          onUpdateLayout={(patch) => setLayout((l) => ({ ...l, ...patch }))}
          onChangeLocale={setLocale}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};
