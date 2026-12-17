export type ToolId =
  | 'brush'
  | 'eraser'
  | 'smudge'
  | 'blur'
  | 'fill'
  | 'eyedropper'
  | 'lasso'
  | 'rect-select'
  | 'wand'
  | 'shape-line'
  | 'shape-rect'
  | 'shape-ellipse'
  | 'text'
  | 'transform'
  | 'hand'
  | 'ai-mask';

export type BlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'hard-light'
  | 'soft-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity'
  | 'lighter';

export type BrushTipShape =
  | 'round'
  | 'flat'
  | 'charcoal'
  | 'watercolor'
  | 'pixel'
  | 'airbrush'
  | 'ink'
  | 'star';

export interface BrushPreset {
  id: string;
  name: string;
  category: 'pen' | 'paint' | 'airbrush' | 'texture' | 'pixel' | 'fx' | 'utility';
  tipShape: BrushTipShape;
  size: number; // 1 - 500
  minSizeRatio: number; // 0 - 1
  opacity: number; // 0.01 - 1
  flow: number; // 0.05 - 1
  hardness: number; // 0 - 1
  spacing: number; // 0.04 - 2.0 (fraction of brush size)
  scatter: number; // 0 - 2.0
  sizeJitter: number; // 0 - 1
  opacityJitter: number; // 0 - 1
  angleJitter: number; // 0 - 1
  roundness: number; // 0.1 - 1
  angle: number; // 0 - 360
  pressureSize: boolean;
  pressureOpacity: boolean;
  velocitySize: boolean;
  stabilizer: number; // 0 - 10
  forceFade: boolean;
  fadeStart: number; // 0 - 0.5
  fadeEnd: number; // 0 - 0.5
  grain: number; // 0 - 1
  wetMix: number; // 0 - 1 (for smudge/watercolor/oil)
  isEraser?: boolean;
  isSmudge?: boolean;
  isBlur?: boolean;
  isAiMask?: boolean;
}

export type SymmetryMode =
  | 'none'
  | 'vertical'
  | 'horizontal'
  | 'quad'
  | 'radial'
  | 'kaleidoscope';

export type RulerMode = 'none' | 'straight' | 'circle' | 'radial';

export interface SymmetryConfig {
  mode: SymmetryMode;
  axes: number; // 2 - 16 for radial/kaleidoscope
  centerX: number; // 0 - 1 normalized
  centerY: number; // 0 - 1 normalized
  showGuides: boolean;
}

export interface RulerConfig {
  mode: RulerMode;
  angle: number; // degrees for straight ruler
  centerX: number; // 0 - 1
  centerY: number; // 0 - 1
  radius: number; // px for circle ruler
  visible: boolean;
}

export interface LayerMeta {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  alphaLock: boolean;
  clippingMask: boolean;
  opacity: number; // 0 - 1
  blendMode: BlendMode;
  thumbnail?: string;
}

export type CanvasBackground = 'transparent' | 'white' | 'dark' | 'custom';

export interface CanvasPreset {
  id: string;
  name: string;
  category: 'illustration' | 'social' | 'print' | 'hd' | 'pixel' | 'manga';
  width: number;
  height: number;
  dpi: number;
}

export interface FilterParams {
  type:
    | 'hsl'
    | 'brightness-contrast'
    | 'blur'
    | 'sharpen'
    | 'extract-lineart'
    | 'halftone'
    | 'chromatic'
    | 'invert'
    | 'grayscale'
    | 'auto-levels';
  hue?: number; // -180..180
  saturation?: number; // -100..100
  lightness?: number; // -100..100
  brightness?: number; // -100..100
  contrast?: number; // -100..100
  radius?: number; // 1..30
  strength?: number; // 0..2
  threshold?: number; // 0..255
  dotSize?: number; // 2..20
}

export type AIProviderType =
  | 'local-bridge'
  | 'snapdragon-device'
  | 'comfyui'
  | 'a1111'
  | 'diffusers'
  | 'ollama'
  | 'koboldcpp'
  | 'openai'
  | 'gemini'
  | 'fal'
  | 'replicate'
  | 'stability'
  | 'custom';

export interface AIProviderEndpoint {
  id: string;
  name: string;
  type: AIProviderType;
  baseUrl: string;
  apiKey?: string;
  enabled: boolean;
  defaultModel?: string;
  customHeaders?: Record<string, string>;
  status?: 'unknown' | 'online' | 'offline';
}

export interface AIModelEntry {
  id: string;
  name: string;
  providerId: string;
  providerType: AIProviderType;
  kind: 'checkpoint' | 'lora' | 'controlnet' | 'upscaler' | 'vae' | 'llm' | 'bg-remove' | 'cloud';
  architecture?: string; // SD1.5, SDXL, Flux, SD3.5, Real-ESRGAN, GGUF, etc.
  path?: string;
  sizeMb?: number;
}

export type AITaskMode =
  | 'txt2img'
  | 'img2img'
  | 'inpaint'
  | 'outpaint'
  | 'upscale'
  | 'remove-bg'
  | 'lineart'
  | 'prompt-enhance';

export interface AIGenerationParams {
  mode: AITaskMode;
  providerId: string;
  model: string;
  prompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  denoiseStrength: number;
  sampler: string;
  scheduler: string;
  seed: number; // -1 for random
  batchSize: number;
  upscaleFactor: number; // 2, 4, 8
  upscaleModel: string;
  upscaleTileSize: number;
  outpaintPad: { top: number; right: number; bottom: number; left: number };
  controlNetModel?: string;
  controlNetWeight?: number;
  controlNetPreprocessor?: 'none' | 'canny' | 'lineart' | 'scribble' | 'depth' | 'openpose';
  loras: Array<{ name: string; weight: number }>;
  customWorkflowJson?: string;
  applyAsNewLayer: boolean;
  liveSketchMode: boolean;
}

export type WorkspacePreset = 'studio' | 'compact' | 'ai-split' | 'zen';

export type ThemeId = 'obsidian' | 'midnight' | 'paper' | 'neon' | 'nord' | 'sakura';

export type LocaleCode = 'en' | 'tr' | 'ja' | 'es' | 'zh' | 'de' | 'fr' | 'ko';

export interface UILayoutConfig {
  workspace: WorkspacePreset;
  theme: ThemeId;
  accentColor: string;
  uiScale: number; // 0.85 - 1.2
  dockSide: 'right' | 'left';
  showTopBar: boolean;
  showToolBar: boolean;
  showQuickSliders: boolean;
  showNavigator: boolean;
  rightPanelTab: 'layers' | 'brush' | 'color' | 'ai' | 'filters' | 'none';
  panelWidth: number; // 260 - 460
  compactButtons: boolean;
  palmRejection?: boolean;
}
