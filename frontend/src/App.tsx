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
  Download,
  Droplet,
  Eraser,
  FilePlus2,
  FolderOpen,
  Hand,
  Layers,
  Maximize,
  Minus,
  PaintBucket,
  Palette,
  Pipette,
  Redo2,
  Ruler,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  Type,
  Undo2,
  Wand2,
  Wind,
} from 'lucide-react';

const DEFAULT_LAYOUT: UILayoutConfig = {
  workspace: 'studio',
  theme: 'obsidian',
  accentColor: '#6366f1',
  uiScale: 1,
  dockSide: 'right',
  showTopBar: true,
  showToolBar: true,
  showQuickSliders: true,
  showNavigator: true,
  rightPanelTab: 'ai',
  panelWidth: 324,
  compactButtons: false,
};

const DEFAULT_AI_PARAMS: AIGenerationParams = {
  mode: 'txt2img',
  providerId: 'local-bridge',
  model: 'auto',
  prompt: 'anime style fantasy floating crystal island at twilight, glowing lanterns, crisp lineart',
  negativePrompt: 'blurry, lowres, watermark, text, ugly, deformed',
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

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}

export const App: React.FC = () => {
  // Persistent Canvas Engine instance
  const engine = useMemo(() => new CanvasEngine(1024, 1024, 300), []);
  const [renderTick, setRenderTick] = useState(0);
  const [layers, setLayers] = useState<LayerMeta[]>(() => engine.getLayerMetas());
  const [activeLayerId, setActiveLayerId] = useState<string>(() => engine.activeLayerId);

  // Drawing Tools & Brushes
  const [tool, setTool] = useState<ToolId>('brush');
  const [brushes, setBrushes] = useState<BrushPreset[]>(DEFAULT_BRUSHES);
  const [activeBrushId, setActiveBrushId] = useState<string>(DEFAULT_BRUSHES[0].id);
  const [color, setColor] = useState('#6366f1');
  const [recentColors, setRecentColors] = useState<string[]>([
    '#0f172a', '#ffffff', '#6366f1', '#ec4899', '#10b981', '#f59e0b', '#38bdf8', '#ef4444',
  ]);
  const [fillTolerance] = useState(32);
  const [fillExpand] = useState(1);
  const [shapeFilled, setShapeFilled] = useState(false);

  // Symmetry & Rulers (ibisPaint signature)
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

  // Modular UI Layout & Localization
  const [layout, setLayout] = useState<UILayoutConfig>(() =>
    loadJson('aetherpaint_layout_v1', DEFAULT_LAYOUT)
  );
  const [locale, setLocale] = useState<LocaleCode>(() => {
    const saved = localStorage.getItem('aetherpaint_locale') as LocaleCode | null;
    if (saved) return saved;
    return navigator.language.startsWith('tr') ? 'tr' : 'en';
  });

  // Modals & Toast
  const [resModal, setResModal] = useState<'new' | 'resize' | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // AI State
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealthResponse | null>(null);
  const [providers, setProviders] = useState<AIProviderEndpoint[]>(() => {
    try {
      const raw = localStorage.getItem('aetherpaint_providers_v1');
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
  const [aiResults, setAiResults] = useState<string[]>([]);
  const [aiBeforeImage, setAiBeforeImage] = useState<string | null>(null);
  const [aiMetaInfo, setAiMetaInfo] = useState('');

  const liveSketchTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const refreshCanvas = useCallback(() => {
    setRenderTick((v) => v + 1);
    setLayers(engine.getLayerMetas());
    setActiveLayerId(engine.activeLayerId);
  }, [engine]);

  // Attach engine listeners
  useEffect(() => {
    engine.onChange = () => setRenderTick((v) => v + 1);
    engine.onLayersChange = () => {
      setLayers(engine.getLayerMetas());
      setActiveLayerId(engine.activeLayerId);
    };
  }, [engine]);

  // Apply theme & persist UI layout
  useEffect(() => {
    applyThemeToDocument(layout.theme, layout.accentColor);
    localStorage.setItem('aetherpaint_layout_v1', JSON.stringify(layout));
  }, [layout]);

  useEffect(() => {
    localStorage.setItem('aetherpaint_locale', locale);
  }, [locale]);

  useEffect(() => {
    localStorage.setItem('aetherpaint_providers_v1', JSON.stringify(providers));
  }, [providers]);

  useEffect(() => {
    localStorage.setItem('aetherpaint_model_dirs_v1', JSON.stringify(extraModelDirs));
  }, [extraModelDirs]);

  // Discover Local AI Bridge & Models on boot
  const scanAllModels = useCallback(async () => {
    const bridgeProv = providers.find((p) => p.type === 'local-bridge');
    if (bridgeProv?.baseUrl) aiClient.setBridgeUrl(bridgeProv.baseUrl);
    const health = await aiClient.checkBridgeHealth();
    setBridgeHealth(health);

    const { models: found, providerStatuses } = await aiClient.scanModels(providers, extraModelDirs);
    setModels(found);
    setProviders((prev) =>
      prev.map((p) => ({
        ...p,
        status: providerStatuses[p.id] ?? (p.type === 'local-bridge' && health ? 'online' : p.status),
      }))
    );
  }, [providers, extraModelDirs]);

  useEffect(() => {
    void scanAllModels();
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

  // Global Studio Keyboard Shortcuts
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

  // Run AI Task
  const runAITask = useCallback(
    async (overrideMode?: AITaskMode) => {
      const mode = overrideMode ?? aiParams.mode;
      const provider = providers.find((p) => p.id === aiParams.providerId) ?? providers[0];
      const needsImage = mode !== 'txt2img' && mode !== 'prompt-enhance';
      const canvasImg = needsImage ? engine.exportFlatDataUrl('image/png') : undefined;
      const maskImg = mode === 'inpaint' ? engine.exportAiMaskDataUrl() : undefined;

      setAiBusy(true);
      setAiBeforeImage(canvasImg ?? null);
      try {
        const res = await aiClient.runTask(
          { ...aiParams, mode, width: engine.width, height: engine.height },
          provider,
          canvasImg,
          maskImg,
          Boolean(bridgeHealth)
        );
        if (res.images?.length) {
          setAiResults(res.images);
          setAiMetaInfo(
            res.width && res.height
              ? `${res.width}×${res.height} · ${res.providerUsed}`
              : res.providerUsed
          );
          notify(`AI completed via ${res.providerUsed}`);
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err));
      } finally {
        setAiBusy(false);
      }
    },
    [aiParams, bridgeHealth, engine, notify, providers]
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
        notify(`Prompt enhanced via ${res.providerUsed}`);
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
          notify(`Opened project: ${f.name}`);
        } catch (err) {
          notify(`Could not open project: ${String(err)}`);
        }
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        await engine.applyImageDataUrl(String(reader.result), true, f.name.replace(/\.[^.]+$/, ''));
        refreshCanvas();
        notify(`Imported layer: ${f.name}`);
      };
      reader.readAsDataURL(f);
    };
    inp.click();
  };

  const toggleTab = (tab: UILayoutConfig['rightPanelTab']) => {
    setLayout((l) => ({ ...l, rightPanelTab: l.rightPanelTab === tab ? 'none' : tab }));
  };

  const toolsList: Array<{ id: ToolId; icon: React.ReactNode; label: string }> = [
    { id: 'brush', icon: <Brush size={16} />, label: 'Brush (B)' },
    { id: 'eraser', icon: <Eraser size={16} />, label: 'Eraser (E)' },
    { id: 'smudge', icon: <Wind size={16} />, label: 'Smudge' },
    { id: 'blur', icon: <Droplet size={16} />, label: 'Blur Brush' },
    { id: 'fill', icon: <PaintBucket size={16} />, label: 'Bucket Fill (G)' },
    { id: 'eyedropper', icon: <Pipette size={16} />, label: 'Eyedropper (I)' },
    { id: 'shape-line', icon: <Minus size={16} />, label: 'Line' },
    { id: 'shape-rect', icon: <Square size={16} />, label: 'Rectangle' },
    { id: 'shape-ellipse', icon: <Circle size={16} />, label: 'Ellipse' },
    { id: 'text', icon: <Type size={16} />, label: 'Text' },
    { id: 'ai-mask', icon: <Wand2 size={16} />, label: 'AI Inpaint Mask Brush (M)' },
    { id: 'hand', icon: <Hand size={16} />, label: 'Pan Canvas (Space / H)' },
  ];

  return (
    <div className="studio-shell">
      {/* Compact Top Studio Bar */}
      {layout.showTopBar && (
        <header className="top-bar">
          <div className="top-group">
            <div className="brand-pill">
              <span className="brand-dot" />
              <span>AetherPaint</span>
            </div>
            <button onClick={() => setResModal('new')} title={t(locale, 'newCanvas')}>
              <FilePlus2 size={14} /> {t(locale, 'newCanvas')}
            </button>
            <button onClick={() => setResModal('resize')} title={t(locale, 'resizeCanvas')}>
              <Maximize size={14} /> {engine.width}×{engine.height}
            </button>
            <button onClick={handleImportFile} title={t(locale, 'importImage')}>
              <FolderOpen size={14} />
            </button>
            <button className="primary" onClick={() => setShowExportModal(true)}>
              <Download size={14} /> {t(locale, 'export')}
            </button>
          </div>

          <div className="top-group">
            <button
              className="icon-btn"
              disabled={!engine.canUndo()}
              onClick={() => void engine.undo().then(refreshCanvas)}
              title={`${t(locale, 'undo')} (Ctrl+Z)`}
            >
              <Undo2 size={15} />
            </button>
            <button
              className="icon-btn"
              disabled={!engine.canRedo()}
              onClick={() => void engine.redo().then(refreshCanvas)}
              title={`${t(locale, 'redo')} (Ctrl+Y)`}
            >
              <Redo2 size={15} />
            </button>

            {/* Symmetry & Ruler Quick Toggle */}
            <button
              className={`pill ${symmetry.mode !== 'none' || ruler.mode !== 'none' ? 'active' : ''}`}
              onClick={() => setShowSymPopover((s) => !s)}
              title="Symmetry & Drawing Rulers"
            >
              <Compass size={14} /> {symmetry.mode !== 'none' ? symmetry.mode : t(locale, 'symmetry')}
            </button>

            <button
              className={`pill ${layout.rightPanelTab === 'ai' ? 'active' : ''}`}
              onClick={() => toggleTab('ai')}
            >
              <Sparkles size={14} /> {t(locale, 'aiStudio')}
            </button>

            <button className="icon-btn" onClick={() => setShowSettingsModal(true)} title={t(locale, 'settings')}>
              <Settings size={15} />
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
          Exit Zen (Tab)
        </button>
      )}

      {/* Symmetry & Ruler Floating Popover */}
      {showSymPopover && (
        <div
          className="card"
          style={{
            position: 'fixed',
            top: 48,
            right: 120,
            width: 280,
            zIndex: 60,
            boxShadow: '0 14px 42px rgba(0,0,0,0.55)',
          }}
        >
          <div className="card-title">
            <span>{t(locale, 'symmetry')} (ibisPaint Mirror)</span>
            <button className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => setShowSymPopover(false)}>
              ×
            </button>
          </div>
          <div className="grid-3">
            {(['none', 'vertical', 'horizontal', 'quad', 'radial', 'kaleidoscope'] as SymmetryMode[]).map((m) => (
              <button
                key={m}
                className={`pill ${symmetry.mode === m ? 'active' : ''}`}
                style={{ fontSize: 10.5, padding: '4px 5px' }}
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

          <div className="card-title" style={{ marginTop: 4 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <Ruler size={11} /> {t(locale, 'ruler')}
            </span>
          </div>
          <div className="grid-2">
            {(['none', 'straight', 'circle', 'radial'] as const).map((rm) => (
              <button
                key={rm}
                className={`pill ${ruler.mode === rm ? 'active' : ''}`}
                onClick={() => setRuler((r) => ({ ...r, mode: rm }))}
              >
                {rm}
              </button>
            ))}
          </div>
          {ruler.mode === 'straight' && (
            <div className="field-row">
              <div className="field-label"><span>Angle</span><strong>{ruler.angle}°</strong></div>
              <input
                type="range"
                min={0}
                max={180}
                value={ruler.angle}
                onChange={(e) => setRuler((r) => ({ ...r, angle: Number(e.target.value) }))}
              />
            </div>
          )}
          {ruler.mode === 'circle' && (
            <div className="field-row">
              <div className="field-label"><span>Radius</span><strong>{ruler.radius}px</strong></div>
              <input
                type="range"
                min={40}
                max={Math.round(engine.width * 0.48)}
                value={ruler.radius}
                onChange={(e) => setRuler((r) => ({ ...r, radius: Number(e.target.value) }))}
              />
            </div>
          )}
        </div>
      )}

      {/* Main Modular Studio Body */}
      <div className={`studio-body ${layout.dockSide === 'left' ? 'dock-left' : ''}`}>
        {/* Compact Left Tool Rail */}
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

        {/* Interactive Infinite Zoom/Rotate Drawing Canvas */}
        <CanvasStage
          engine={engine}
          tool={tool}
          brush={activeBrush}
          color={color}
          symmetry={symmetry}
          ruler={ruler}
          showQuickSliders={layout.showQuickSliders}
          fillTolerance={fillTolerance}
          fillExpand={fillExpand}
          fillRefAll={true}
          shapeFilled={shapeFilled}
          onColorPicked={(hex) => {
            pickColor(hex);
            notify(`Picked color ${hex}`);
          }}
          onBrushPatch={updateActiveBrush}
          onOpenColorPanel={() => setLayout((l) => ({ ...l, rightPanelTab: 'color' }))}
          onStrokeComplete={handleStrokeComplete}
          renderTick={renderTick}
        />

        {/* Modular Dockable Right/Left Panel */}
        {layout.workspace !== 'zen' && (
          <aside className="dock-container">
            {layout.rightPanelTab !== 'none' && (
              <div className="dock-content" style={{ width: layout.panelWidth }}>
                <div className="panel-header">
                  <span>
                    {layout.rightPanelTab === 'layers' && t(locale, 'layers')}
                    {layout.rightPanelTab === 'brush' && t(locale, 'brushes')}
                    {layout.rightPanelTab === 'color' && t(locale, 'color')}
                    {layout.rightPanelTab === 'ai' && t(locale, 'aiStudio')}
                    {layout.rightPanelTab === 'filters' && t(locale, 'filters')}
                  </span>
                  <button
                    className="icon-btn"
                    style={{ width: 24, height: 24 }}
                    onClick={() => setLayout((l) => ({ ...l, rightPanelTab: 'none' }))}
                    title="Collapse Panel"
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
                    providers={providers}
                    models={models}
                    extraModelDirs={extraModelDirs}
                    params={aiParams}
                    busy={aiBusy}
                    lastResults={aiResults}
                    lastBeforeImage={aiBeforeImage}
                    lastMetaInfo={aiMetaInfo}
                    onUpdateParams={(patch) => setAiParams((p) => ({ ...p, ...patch }))}
                    onUpdateProviders={setProviders}
                    onUpdateExtraDirs={setExtraModelDirs}
                    onScanModels={() => void scanAllModels()}
                    onRunAI={(mode) => void runAITask(mode)}
                    onEnhancePrompt={() => void handleEnhancePrompt()}
                    onActivateMaskBrush={() => {
                      setTool('ai-mask');
                      notify('AI Mask Brush active — paint areas to regenerate!');
                    }}
                    onApplyResult={async (dataUrl, asNewLayer, resizeToImage) => {
                      await engine.applyImageDataUrl(dataUrl, asNewLayer, `AI ${aiParams.mode}`, resizeToImage);
                      refreshCanvas();
                      notify(asNewLayer ? 'Applied AI result as new layer!' : 'Applied AI result to canvas!');
                    }}
                  />
                )}
              </div>
            )}

            {/* Compact Panel Icon Strip */}
            <div className="dock-tabs">
              <button
                className={`icon-btn ${layout.rightPanelTab === 'ai' ? 'active' : ''}`}
                title={t(locale, 'aiStudio')}
                onClick={() => toggleTab('ai')}
              >
                <Sparkles size={16} />
              </button>
              <button
                className={`icon-btn ${layout.rightPanelTab === 'layers' ? 'active' : ''}`}
                title={t(locale, 'layers')}
                onClick={() => toggleTab('layers')}
              >
                <Layers size={16} />
              </button>
              <button
                className={`icon-btn ${layout.rightPanelTab === 'brush' ? 'active' : ''}`}
                title={t(locale, 'brushes')}
                onClick={() => toggleTab('brush')}
              >
                <Brush size={16} />
              </button>
              <button
                className={`icon-btn ${layout.rightPanelTab === 'color' ? 'active' : ''}`}
                title={t(locale, 'color')}
                onClick={() => toggleTab('color')}
              >
                <Palette size={16} />
              </button>
              <button
                className={`icon-btn ${layout.rightPanelTab === 'filters' ? 'active' : ''}`}
                title={t(locale, 'filters')}
                onClick={() => toggleTab('filters')}
              >
                <SlidersHorizontal size={16} />
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Modals */}
      {resModal && (
        <ResolutionModal
          mode={resModal}
          engine={engine}
          locale={locale}
          onClose={() => setResModal(null)}
          onDone={() => {
            refreshCanvas();
            notify(`Canvas ready: ${engine.width}×${engine.height} @ ${engine.dpi} DPI`);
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
