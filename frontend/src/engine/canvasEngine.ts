import {
  BlendMode,
  BrushPreset,
  CanvasBackground,
  FilterParams,
  LayerMeta,
  RulerConfig,
  SymmetryConfig,
} from '../types/studio';
import { applyCanvasFilter, floodFillLayer, hexToRgba } from './filters';
import { exportToPsd } from './psdExport';

export interface LayerInstance {
  meta: LayerMeta;
  canvas: HTMLCanvasElement;
}

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
  time: number;
}

interface HistorySnapshot {
  width: number;
  height: number;
  activeLayerId: string;
  layers: Array<{
    meta: LayerMeta;
    dataUrl: string;
  }>;
}

function makeId(prefix = 'layer'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export class CanvasEngine {
  public width: number;
  public height: number;
  public dpi: number;
  public background: CanvasBackground = 'white';
  public backgroundColor = '#ffffff';

  public layers: LayerInstance[] = [];
  public activeLayerId = '';

  // Dedicated AI Inpaint Mask Canvas (red semi-transparent overlay, exported as B&W mask)
  public aiMaskCanvas: HTMLCanvasElement;
  public showAiMask = true;

  // Offscreen composite canvas
  public compositeCanvas: HTMLCanvasElement;
  private clipTempCanvas: HTMLCanvasElement;
  private smudgeSampleCanvas: HTMLCanvasElement;

  // History stack
  private undoStack: HistorySnapshot[] = [];
  private redoStack: HistorySnapshot[] = [];
  private maxHistory = 35;

  // Stroke state
  private rawPoints: StrokePoint[] = [];
  private smoothX = 0;
  private smoothY = 0;
  private residualDist = 0;
  private isDrawing = false;
  private currentBrush: BrushPreset | null = null;
  private currentColor = '#111827';
  private strokeBufferCanvas: HTMLCanvasElement | null = null;

  // Time-lapse recorder frames (stored as lightweight JPEG thumbnails at 720p max)
  public timelapseEnabled = true;
  public timelapseFrames: string[] = [];
  private maxTimelapseFrames = 360;

  // Listener callback when canvas needs re-render or metadata changed
  public onChange?: () => void;
  public onLayersChange?: () => void;

  constructor(width = 1024, height = 1024, dpi = 300) {
    this.width = width;
    this.height = height;
    this.dpi = dpi;

    this.compositeCanvas = this.createOffscreen(width, height);
    this.clipTempCanvas = this.createOffscreen(width, height);
    this.aiMaskCanvas = this.createOffscreen(width, height);
    this.smudgeSampleCanvas = this.createOffscreen(128, 128);

    this.initDefaultLayers();
  }

  private createOffscreen(w: number, h: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  private initDefaultLayers(): void {
    this.layers = [];
    const base = this.addLayer('Layer 1', false);
    this.activeLayerId = base.meta.id;
    this.undoStack = [];
    this.redoStack = [];
    this.timelapseFrames = [];
    this.pushHistory();
    this.renderComposite();
  }

  public getActiveLayer(): LayerInstance | undefined {
    return this.layers.find((l) => l.meta.id === this.activeLayerId) ?? this.layers[0];
  }

  public getLayerMetas(): LayerMeta[] {
    return this.layers.map((l) => ({ ...l.meta }));
  }

  public addLayer(name?: string, recordHistory = true): LayerInstance {
    const idx = this.layers.length + 1;
    const meta: LayerMeta = {
      id: makeId('layer'),
      name: name ?? `Layer ${idx}`,
      visible: true,
      locked: false,
      alphaLock: false,
      clippingMask: false,
      opacity: 1,
      blendMode: 'source-over',
    };
    const canvas = this.createOffscreen(this.width, this.height);
    const layer: LayerInstance = { meta, canvas };

    // Insert right above active layer
    const activeIdx = this.layers.findIndex((l) => l.meta.id === this.activeLayerId);
    if (activeIdx >= 0) {
      this.layers.splice(activeIdx + 1, 0, layer);
    } else {
      this.layers.push(layer);
    }
    this.activeLayerId = meta.id;
    this.updateThumbnail(layer);
    if (recordHistory) this.pushHistory();
    this.renderComposite();
    this.onLayersChange?.();
    return layer;
  }

  public duplicateLayer(layerId: string): LayerInstance | undefined {
    const idx = this.layers.findIndex((l) => l.meta.id === layerId);
    if (idx < 0) return;
    const src = this.layers[idx];
    const copyCanvas = this.createOffscreen(this.width, this.height);
    copyCanvas.getContext('2d')!.drawImage(src.canvas, 0, 0);
    const meta: LayerMeta = {
      ...src.meta,
      id: makeId('layer'),
      name: `${src.meta.name} Copy`,
    };
    const copy: LayerInstance = { meta, canvas: copyCanvas };
    this.layers.splice(idx + 1, 0, copy);
    this.activeLayerId = meta.id;
    this.updateThumbnail(copy);
    this.pushHistory();
    this.renderComposite();
    this.onLayersChange?.();
    return copy;
  }

  public deleteLayer(layerId: string): void {
    if (this.layers.length <= 1) {
      this.clearLayer(layerId);
      return;
    }
    const idx = this.layers.findIndex((l) => l.meta.id === layerId);
    if (idx < 0) return;
    this.layers.splice(idx, 1);
    if (this.activeLayerId === layerId) {
      this.activeLayerId = this.layers[Math.max(0, idx - 1)].meta.id;
    }
    this.pushHistory();
    this.renderComposite();
    this.onLayersChange?.();
  }

  public clearLayer(layerId: string): void {
    const layer = this.layers.find((l) => l.meta.id === layerId);
    if (!layer || layer.meta.locked) return;
    layer.canvas.getContext('2d')!.clearRect(0, 0, this.width, this.height);
    this.updateThumbnail(layer);
    this.pushHistory();
    this.renderComposite();
    this.onLayersChange?.();
  }

  public updateLayerMeta(layerId: string, patch: Partial<LayerMeta>): void {
    const layer = this.layers.find((l) => l.meta.id === layerId);
    if (!layer) return;
    layer.meta = { ...layer.meta, ...patch };
    this.renderComposite();
    this.onLayersChange?.();
  }

  public moveLayer(fromIndex: number, toIndex: number): void {
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= this.layers.length ||
      toIndex >= this.layers.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const [item] = this.layers.splice(fromIndex, 1);
    this.layers.splice(toIndex, 0, item);
    this.pushHistory();
    this.renderComposite();
    this.onLayersChange?.();
  }

  public mergeDown(layerId: string): void {
    const idx = this.layers.findIndex((l) => l.meta.id === layerId);
    if (idx <= 0) return;
    const upper = this.layers[idx];
    const lower = this.layers[idx - 1];
    const lCtx = lower.canvas.getContext('2d')!;
    lCtx.save();
    lCtx.globalAlpha = upper.meta.opacity;
    lCtx.globalCompositeOperation = upper.meta.blendMode;
    lCtx.drawImage(upper.canvas, 0, 0);
    lCtx.restore();
    this.layers.splice(idx, 1);
    this.activeLayerId = lower.meta.id;
    this.updateThumbnail(lower);
    this.pushHistory();
    this.renderComposite();
    this.onLayersChange?.();
  }

  public flattenAll(): void {
    this.renderComposite();
    const flat = this.createOffscreen(this.width, this.height);
    const fCtx = flat.getContext('2d')!;
    // Draw layers only (preserving transparency if background is transparent)
    for (const layer of this.layers) {
      if (!layer.meta.visible) continue;
      fCtx.save();
      fCtx.globalAlpha = layer.meta.opacity;
      fCtx.globalCompositeOperation = layer.meta.blendMode;
      fCtx.drawImage(layer.canvas, 0, 0);
      fCtx.restore();
    }
    const meta: LayerMeta = {
      id: makeId('layer'),
      name: 'Merged',
      visible: true,
      locked: false,
      alphaLock: false,
      clippingMask: false,
      opacity: 1,
      blendMode: 'source-over',
    };
    const merged: LayerInstance = { meta, canvas: flat };
    this.layers = [merged];
    this.activeLayerId = meta.id;
    this.updateThumbnail(merged);
    this.pushHistory();
    this.renderComposite();
    this.onLayersChange?.();
  }

  public updateThumbnail(layer: LayerInstance): void {
    const thumb = document.createElement('canvas');
    thumb.width = 48;
    thumb.height = 48;
    const ctx = thumb.getContext('2d')!;
    const scale = Math.min(48 / this.width, 48 / this.height);
    const dw = this.width * scale;
    const dh = this.height * scale;
    ctx.drawImage(layer.canvas, (48 - dw) / 2, (48 - dh) / 2, dw, dh);
    layer.meta.thumbnail = thumb.toDataURL('image/png');
  }

  public renderComposite(): void {
    const ctx = this.compositeCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.width, this.height);

    if (this.background === 'white') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (this.background === 'dark') {
      ctx.fillStyle = '#141622';
      ctx.fillRect(0, 0, this.width, this.height);
    } else if (this.background === 'custom') {
      ctx.fillStyle = this.backgroundColor;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i];
      if (!layer.meta.visible) continue;

      if (layer.meta.clippingMask && i > 0) {
        // Find base layer (first non-clipping layer below)
        let baseIdx = i - 1;
        while (baseIdx > 0 && this.layers[baseIdx].meta.clippingMask) {
          baseIdx--;
        }
        const baseLayer = this.layers[baseIdx];
        if (!baseLayer.meta.visible) continue;

        const cCtx = this.clipTempCanvas.getContext('2d')!;
        cCtx.clearRect(0, 0, this.width, this.height);
        cCtx.globalCompositeOperation = 'source-over';
        cCtx.drawImage(layer.canvas, 0, 0);
        cCtx.globalCompositeOperation = 'destination-in';
        cCtx.drawImage(baseLayer.canvas, 0, 0);

        ctx.save();
        ctx.globalAlpha = layer.meta.opacity;
        ctx.globalCompositeOperation = layer.meta.blendMode;
        ctx.drawImage(this.clipTempCanvas, 0, 0);
        ctx.restore();
      } else {
        ctx.save();
        ctx.globalAlpha = layer.meta.opacity;
        ctx.globalCompositeOperation = layer.meta.blendMode;
        ctx.drawImage(layer.canvas, 0, 0);
        ctx.restore();
      }
    }

    this.onChange?.();
  }

  // ==================== BRUSH & STROKE ENGINE ====================

  private applyRulerConstraint(x: number, y: number, ruler: RulerConfig): [number, number] {
    if (ruler.mode === 'none') return [x, y];
    const cx = ruler.centerX * this.width;
    const cy = ruler.centerY * this.height;

    if (ruler.mode === 'straight') {
      const rad = (ruler.angle * Math.PI) / 180;
      const dx = Math.cos(rad);
      const dy = Math.sin(rad);
      const vx = x - cx;
      const vy = y - cy;
      const proj = vx * dx + vy * dy;
      return [cx + proj * dx, cy + proj * dy];
    }

    if (ruler.mode === 'circle') {
      const angle = Math.atan2(y - cy, x - cx);
      return [cx + Math.cos(angle) * ruler.radius, cy + Math.sin(angle) * ruler.radius];
    }

    if (ruler.mode === 'radial') {
      // Locks stroke along the ray from center to stroke start point
      if (this.rawPoints.length === 0) return [x, y];
      const p0 = this.rawPoints[0];
      const angle = Math.atan2(p0.y - cy, p0.x - cx);
      const dist = Math.hypot(x - cx, y - cy);
      return [cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist];
    }

    return [x, y];
  }

  private getSymmetryPoints(x: number, y: number, sym: SymmetryConfig): Array<[number, number]> {
    if (sym.mode === 'none') return [[x, y]];
    const cx = sym.centerX * this.width;
    const cy = sym.centerY * this.height;
    const pts: Array<[number, number]> = [[x, y]];

    if (sym.mode === 'vertical') {
      pts.push([2 * cx - x, y]);
    } else if (sym.mode === 'horizontal') {
      pts.push([x, 2 * cy - y]);
    } else if (sym.mode === 'quad') {
      pts.push([2 * cx - x, y], [x, 2 * cy - y], [2 * cx - x, 2 * cy - y]);
    } else if (sym.mode === 'radial' || sym.mode === 'kaleidoscope') {
      const axes = Math.max(2, Math.min(16, sym.axes));
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      const baseAngle = Math.atan2(dy, dx);
      for (let i = 1; i < axes; i++) {
        const a = baseAngle + (i * Math.PI * 2) / axes;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      if (sym.mode === 'kaleidoscope') {
        for (let i = 0; i < axes; i++) {
          const a = -baseAngle + (i * Math.PI * 2) / axes;
          pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        }
      }
    }
    return pts;
  }

  public beginStroke(
    x: number,
    y: number,
    pressure: number,
    brush: BrushPreset,
    color: string,
    symmetry: SymmetryConfig,
    ruler: RulerConfig
  ): void {
    const layer = this.getActiveLayer();
    if (!brush.isAiMask && (!layer || layer.meta.locked)) return;

    this.isDrawing = true;
    this.currentBrush = brush;
    this.currentColor = color;
    this.rawPoints = [];
    this.residualDist = 0;

    const [rx, ry] = this.applyRulerConstraint(x, y, ruler);
    this.smoothX = rx;
    this.smoothY = ry;
    this.rawPoints.push({ x: rx, y: ry, pressure: pressure || 0.5, time: performance.now() });

    const targetCanvas = brush.isAiMask ? this.aiMaskCanvas : layer!.canvas;
    const ctx = targetCanvas.getContext('2d')!;
    this.stampSymmetry(ctx, rx, ry, pressure || 0.5, 0, brush, color, symmetry, !brush.isAiMask && !!layer?.meta.alphaLock);
    this.renderComposite();
  }

  public continueStroke(
    x: number,
    y: number,
    pressure: number,
    symmetry: SymmetryConfig,
    ruler: RulerConfig
  ): void {
    if (!this.isDrawing || !this.currentBrush) return;
    const brush = this.currentBrush;
    const layer = this.getActiveLayer();
    if (!brush.isAiMask && (!layer || layer.meta.locked)) return;

    const [rx, ry] = this.applyRulerConstraint(x, y, ruler);

    // Real-time ibisPaint-style Stabilizer (0 = instant, 10 = ultra-smooth)
    const stab = Math.max(0, Math.min(10, brush.stabilizer));
    const lerp = stab === 0 ? 1 : 1 / (1 + stab * 0.72);
    const prevX = this.smoothX;
    const prevY = this.smoothY;
    this.smoothX += (rx - this.smoothX) * lerp;
    this.smoothY += (ry - this.smoothY) * lerp;

    const now = performance.now();
    const lastPt = this.rawPoints[this.rawPoints.length - 1];
    const dt = Math.max(1, now - lastPt.time);
    const dist = Math.hypot(this.smoothX - prevX, this.smoothY - prevY);
    if (dist < 0.25) return;

    const velocity = dist / dt; // px/ms
    const p = pressure || 0.5;
    this.rawPoints.push({ x: this.smoothX, y: this.smoothY, pressure: p, time: now });

    const targetCanvas = brush.isAiMask ? this.aiMaskCanvas : layer!.canvas;
    const ctx = targetCanvas.getContext('2d')!;
    const step = Math.max(0.8, brush.size * brush.spacing);
    const totalLen = this.rawPoints.length;

    let d = this.residualDist;
    while (d <= dist) {
      const t = dist > 0 ? d / dist : 0;
      const ix = prevX + (this.smoothX - prevX) * t;
      const iy = prevY + (this.smoothY - prevY) * t;
      const ip = lastPt.pressure + (p - lastPt.pressure) * t;

      // Force Fade start taper (first ~8 steps ramp smoothly)
      let fadeFactor = 1;
      if (brush.forceFade && brush.fadeStart > 0 && totalLen < 12) {
        fadeFactor = Math.min(1, 0.25 + (totalLen / 12) * 0.75);
      }

      const velFactor = brush.velocitySize ? Math.max(0.45, Math.min(1.25, 1.15 - velocity * 0.22)) : 1;
      this.stampSymmetry(
        ctx,
        ix,
        iy,
        ip * fadeFactor * velFactor,
        Math.atan2(this.smoothY - prevY, this.smoothX - prevX),
        brush,
        this.currentColor,
        symmetry,
        !brush.isAiMask && !!layer?.meta.alphaLock
      );
      d += step;
    }
    this.residualDist = d - dist;
    this.renderComposite();
  }

  public endStroke(): void {
    if (!this.isDrawing) return;
    this.isDrawing = false;
    const brush = this.currentBrush;
    this.currentBrush = null;
    this.rawPoints = [];

    if (!brush?.isAiMask) {
      const layer = this.getActiveLayer();
      if (layer) this.updateThumbnail(layer);
      this.pushHistory();
      this.captureTimelapseFrame();
      this.onLayersChange?.();
    } else {
      this.onChange?.();
    }
  }

  private stampSymmetry(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    pressure: number,
    strokeAngle: number,
    brush: BrushPreset,
    color: string,
    symmetry: SymmetryConfig,
    alphaLock: boolean
  ): void {
    const pts = this.getSymmetryPoints(x, y, symmetry);
    for (const [px, py] of pts) {
      this.stampDab(ctx, px, py, pressure, strokeAngle, brush, color, alphaLock);
    }
  }

  private stampDab(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    pressure: number,
    strokeAngle: number,
    brush: BrushPreset,
    color: string,
    alphaLock: boolean
  ): void {
    const pSize = brush.pressureSize
      ? brush.minSizeRatio + (1 - brush.minSizeRatio) * Math.max(0.05, Math.min(1.2, pressure))
      : 1;
    const jitterS = brush.sizeJitter > 0 ? 1 - Math.random() * brush.sizeJitter : 1;
    const radius = Math.max(0.5, (brush.size * pSize * jitterS) / 2);

    const pOp = brush.pressureOpacity ? Math.max(0.15, Math.min(1, pressure)) : 1;
    const jitterO = brush.opacityJitter > 0 ? 1 - Math.random() * brush.opacityJitter : 1;
    const alpha = Math.max(0.01, Math.min(1, brush.opacity * brush.flow * pOp * jitterO));

    const scatterDist = brush.scatter > 0 ? brush.scatter * brush.size * Math.random() : 0;
    const scatterAng = Math.random() * Math.PI * 2;
    const dx = x + Math.cos(scatterAng) * scatterDist;
    const dy = y + Math.sin(scatterAng) * scatterDist;

    if (brush.isSmudge || brush.isBlur) {
      this.stampSmudgeOrBlur(ctx, dx, dy, radius, alpha, brush.isBlur ? 0.5 : brush.wetMix, strokeAngle);
      return;
    }

    ctx.save();
    if (brush.isEraser) {
      ctx.globalCompositeOperation = 'destination-out';
    } else if (alphaLock) {
      ctx.globalCompositeOperation = 'source-atop';
    } else {
      ctx.globalCompositeOperation = 'source-over';
    }

    const fillCol = brush.isAiMask ? '#ff2a78' : color;
    const [r, g, b] = hexToRgba(fillCol);

    if (brush.tipShape === 'pixel') {
      const sz = Math.max(1, Math.round(brush.size));
      const gx = Math.floor(dx / sz) * sz;
      const gy = Math.floor(dy / sz) * sz;
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.fillRect(gx, gy, sz, sz);
      ctx.restore();
      return;
    }

    ctx.translate(dx, dy);
    const rot =
      ((brush.angle * Math.PI) / 180) +
      (brush.angleJitter > 0 ? (Math.random() - 0.5) * Math.PI * 2 * brush.angleJitter : 0);
    ctx.rotate(rot);
    ctx.scale(1, brush.roundness);

    if (brush.tipShape === 'star') {
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.beginPath();
      const spikes = 4;
      for (let i = 0; i < spikes * 2; i++) {
        const rad = i % 2 === 0 ? radius : radius * 0.28;
        const a = (i * Math.PI) / spikes;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    } else if (brush.tipShape === 'charcoal' || brush.grain > 0.25) {
      // Procedural grain/charcoal bristle dabs
      const specks = Math.max(6, Math.min(28, Math.round(radius * 1.1)));
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha * 0.65})`;
      for (let i = 0; i < specks; i++) {
        const a = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random()) * radius;
        const sr = Math.max(0.8, radius * (0.12 + (1 - brush.grain) * 0.24));
        ctx.beginPath();
        ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Smooth radial stamp with accurate hardness control
      const inner = Math.max(0, Math.min(0.98, brush.hardness));
      if (inner >= 0.94) {
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grad = ctx.createRadialGradient(0, 0, radius * inner, 0, 0, radius);
        grad.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
        if (brush.tipShape === 'watercolor') {
          grad.addColorStop(0.82, `rgba(${r},${g},${b},${alpha * 0.72})`);
          grad.addColorStop(0.95, `rgba(${r},${g},${b},${alpha * 0.95})`); // wet watercolor edge ring!
        }
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private stampSmudgeOrBlur(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    alpha: number,
    strength: number,
    angle: number
  ): void {
    const d = Math.max(4, Math.min(128, Math.round(radius * 2)));
    const sx = Math.max(0, Math.min(this.width - d, Math.round(x - d / 2 - Math.cos(angle) * 3)));
    const sy = Math.max(0, Math.min(this.height - d, Math.round(y - d / 2 - Math.sin(angle) * 3)));
    const sCtx = this.smudgeSampleCanvas.getContext('2d')!;
    sCtx.clearRect(0, 0, 128, 128);
    sCtx.save();
    sCtx.filter = 'blur(2px)';
    sCtx.drawImage(ctx.canvas, sx, sy, d, d, 0, 0, d, d);
    sCtx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha = Math.max(0.1, Math.min(0.85, alpha * strength));
    ctx.drawImage(this.smudgeSampleCanvas, 0, 0, d, d, x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  // ==================== TOOLS: FILL, EYEDROPPER, SHAPES, TEXT ====================

  public bucketFill(
    x: number,
    y: number,
    color: string,
    opacity = 1,
    tolerance = 32,
    expandPx = 1,
    referenceAllLayers = true
  ): void {
    const layer = this.getActiveLayer();
    if (!layer || layer.meta.locked) return;
    const refCanvas = referenceAllLayers ? this.compositeCanvas : layer.canvas;
    const changed = floodFillLayer(layer.canvas, refCanvas, x, y, color, opacity, tolerance, expandPx);
    if (changed) {
      this.updateThumbnail(layer);
      this.pushHistory();
      this.captureTimelapseFrame();
      this.renderComposite();
      this.onLayersChange?.();
    }
  }

  public pickColor(x: number, y: number): string {
    const px = Math.max(0, Math.min(this.width - 1, Math.floor(x)));
    const py = Math.max(0, Math.min(this.height - 1, Math.floor(y)));
    const ctx = this.compositeCanvas.getContext('2d', { willReadFrequently: true })!;
    const [r, g, b] = ctx.getImageData(px, py, 1, 1).data;
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  public drawShape(
    kind: 'line' | 'rect' | 'ellipse',
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    lineWidth: number,
    filled: boolean,
    opacity = 1
  ): void {
    const layer = this.getActiveLayer();
    if (!layer || layer.meta.locked) return;
    const ctx = layer.canvas.getContext('2d')!;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (kind === 'line') {
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    } else if (kind === 'rect') {
      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);
      if (filled) ctx.fillRect(rx, ry, rw, rh);
      else ctx.strokeRect(rx, ry, rw, rh);
    } else if (kind === 'ellipse') {
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const rx = Math.abs(x2 - x1) / 2;
      const ry = Math.abs(y2 - y1) / 2;
      ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
      if (filled) ctx.fill();
      else ctx.stroke();
    }
    ctx.restore();
    this.updateThumbnail(layer);
    this.pushHistory();
    this.captureTimelapseFrame();
    this.renderComposite();
    this.onLayersChange?.();
  }

  public drawText(
    text: string,
    x: number,
    y: number,
    color: string,
    fontSize: number,
    fontFamily = 'Inter, sans-serif',
    bold = false
  ): void {
    const layer = this.getActiveLayer();
    if (!layer || layer.meta.locked || !text.trim()) return;
    const ctx = layer.canvas.getContext('2d')!;
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = `${bold ? 'bold ' : ''}${fontSize}px ${fontFamily}`;
    ctx.textBaseline = 'top';
    const lines = text.split('\n');
    lines.forEach((line, idx) => {
      ctx.fillText(line, x, y + idx * fontSize * 1.25);
    });
    ctx.restore();
    this.updateThumbnail(layer);
    this.pushHistory();
    this.captureTimelapseFrame();
    this.renderComposite();
    this.onLayersChange?.();
  }

  public applyFilter(params: FilterParams): void {
    const layer = this.getActiveLayer();
    if (!layer || layer.meta.locked) return;
    applyCanvasFilter(layer.canvas, params);
    this.updateThumbnail(layer);
    this.pushHistory();
    this.captureTimelapseFrame();
    this.renderComposite();
    this.onLayersChange?.();
  }

  // ==================== AI MASK & IMAGE IMPORT ====================

  public clearAiMask(): void {
    this.aiMaskCanvas.getContext('2d')!.clearRect(0, 0, this.width, this.height);
    this.onChange?.();
  }

  public hasAiMask(): boolean {
    const data = this.aiMaskCanvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, this.width, this.height).data;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 10) return true;
    }
    return false;
  }

  public exportAiMaskDataUrl(): string {
    const out = this.createOffscreen(this.width, this.height);
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, this.width, this.height);

    const src = this.aiMaskCanvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, this.width, this.height);
    const dst = ctx.getImageData(0, 0, this.width, this.height);
    for (let i = 0; i < src.data.length; i += 4) {
      if (src.data[i + 3] > 10) {
        dst.data[i] = 255;
        dst.data[i + 1] = 255;
        dst.data[i + 2] = 255;
        dst.data[i + 3] = 255;
      }
    }
    ctx.putImageData(dst, 0, 0);
    return out.toDataURL('image/png');
  }

  public async applyImageDataUrl(
    dataUrl: string,
    asNewLayer = true,
    layerName = 'AI Output',
    resizeCanvasToImage = false
  ): Promise<void> {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });

    if (resizeCanvasToImage && (img.width !== this.width || img.height !== this.height)) {
      this.resizeCanvas(img.width, img.height, true);
    }

    const target = asNewLayer ? this.addLayer(layerName, false) : this.getActiveLayer() ?? this.addLayer(layerName, false);
    const ctx = target.canvas.getContext('2d')!;
    if (!asNewLayer) ctx.clearRect(0, 0, this.width, this.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, this.width, this.height);
    this.updateThumbnail(target);
    this.pushHistory();
    this.captureTimelapseFrame();
    this.renderComposite();
    this.onLayersChange?.();
  }

  // ==================== RESOLUTION, RESIZE, FLIP, ROTATE ====================

  public resizeCanvas(newWidth: number, newHeight: number, scaleContent = true, dpi?: number): void {
    const w = Math.max(16, Math.min(16384, Math.round(newWidth)));
    const h = Math.max(16, Math.min(16384, Math.round(newHeight)));
    if (dpi) this.dpi = dpi;

    const oldW = this.width;
    const oldH = this.height;
    this.width = w;
    this.height = h;

    for (const layer of this.layers) {
      const next = this.createOffscreen(w, h);
      const nCtx = next.getContext('2d')!;
      nCtx.imageSmoothingEnabled = true;
      nCtx.imageSmoothingQuality = 'high';
      if (scaleContent) {
        nCtx.drawImage(layer.canvas, 0, 0, w, h);
      } else {
        const ox = Math.floor((w - oldW) / 2);
        const oy = Math.floor((h - oldH) / 2);
        nCtx.drawImage(layer.canvas, ox, oy);
      }
      layer.canvas = next;
      this.updateThumbnail(layer);
    }

    // Resize AI mask too
    const nextMask = this.createOffscreen(w, h);
    const mCtx = nextMask.getContext('2d')!;
    if (scaleContent) mCtx.drawImage(this.aiMaskCanvas, 0, 0, w, h);
    else mCtx.drawImage(this.aiMaskCanvas, Math.floor((w - oldW) / 2), Math.floor((h - oldH) / 2));
    this.aiMaskCanvas = nextMask;

    this.compositeCanvas = this.createOffscreen(w, h);
    this.clipTempCanvas = this.createOffscreen(w, h);

    this.pushHistory();
    this.renderComposite();
    this.onLayersChange?.();
  }

  public newDocument(width: number, height: number, dpi = 300, bg: CanvasBackground = 'white'): void {
    this.width = Math.max(16, Math.min(16384, Math.round(width)));
    this.height = Math.max(16, Math.min(16384, Math.round(height)));
    this.dpi = dpi;
    this.background = bg;
    this.compositeCanvas = this.createOffscreen(this.width, this.height);
    this.clipTempCanvas = this.createOffscreen(this.width, this.height);
    this.aiMaskCanvas = this.createOffscreen(this.width, this.height);
    this.initDefaultLayers();
    this.onLayersChange?.();
  }

  public flipCanvas(direction: 'horizontal' | 'vertical'): void {
    for (const layer of this.layers) {
      const copy = this.createOffscreen(this.width, this.height);
      const ctx = copy.getContext('2d')!;
      ctx.save();
      if (direction === 'horizontal') {
        ctx.translate(this.width, 0);
        ctx.scale(-1, 1);
      } else {
        ctx.translate(0, this.height);
        ctx.scale(1, -1);
      }
      ctx.drawImage(layer.canvas, 0, 0);
      ctx.restore();
      layer.canvas = copy;
      this.updateThumbnail(layer);
    }
    this.pushHistory();
    this.renderComposite();
    this.onLayersChange?.();
  }

  public rotateCanvas90(clockwise = true): void {
    const newW = this.height;
    const newH = this.width;
    for (const layer of this.layers) {
      const next = this.createOffscreen(newW, newH);
      const ctx = next.getContext('2d')!;
      ctx.save();
      if (clockwise) {
        ctx.translate(newW, 0);
        ctx.rotate(Math.PI / 2);
      } else {
        ctx.translate(0, newH);
        ctx.rotate(-Math.PI / 2);
      }
      ctx.drawImage(layer.canvas, 0, 0);
      ctx.restore();
      layer.canvas = next;
      this.updateThumbnail(layer);
    }
    this.width = newW;
    this.height = newH;
    this.compositeCanvas = this.createOffscreen(newW, newH);
    this.clipTempCanvas = this.createOffscreen(newW, newH);
    this.aiMaskCanvas = this.createOffscreen(newW, newH);
    this.pushHistory();
    this.renderComposite();
    this.onLayersChange?.();
  }

  // ==================== HISTORY (UNDO / REDO) ====================

  private captureSnapshot(): HistorySnapshot {
    return {
      width: this.width,
      height: this.height,
      activeLayerId: this.activeLayerId,
      layers: this.layers.map((l) => ({
        meta: { ...l.meta },
        dataUrl: l.canvas.toDataURL('image/png'),
      })),
    };
  }

  public pushHistory(): void {
    this.undoStack.push(this.captureSnapshot());
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  public canUndo(): boolean {
    return this.undoStack.length > 1;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  private async restoreSnapshot(snap: HistorySnapshot): Promise<void> {
    this.width = snap.width;
    this.height = snap.height;
    this.compositeCanvas = this.createOffscreen(this.width, this.height);
    this.clipTempCanvas = this.createOffscreen(this.width, this.height);

    const restored: LayerInstance[] = [];
    for (const item of snap.layers) {
      const canvas = this.createOffscreen(this.width, this.height);
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = rej;
        el.src = item.dataUrl;
      });
      canvas.getContext('2d')!.drawImage(img, 0, 0);
      const inst: LayerInstance = { meta: { ...item.meta }, canvas };
      this.updateThumbnail(inst);
      restored.push(inst);
    }
    this.layers = restored;
    this.activeLayerId = snap.activeLayerId;
    this.renderComposite();
    this.onLayersChange?.();
  }

  public async undo(): Promise<void> {
    if (!this.canUndo()) return;
    const current = this.undoStack.pop()!;
    this.redoStack.push(current);
    const prev = this.undoStack[this.undoStack.length - 1];
    await this.restoreSnapshot(prev);
  }

  public async redo(): Promise<void> {
    if (!this.canRedo()) return;
    const next = this.redoStack.pop()!;
    this.undoStack.push(next);
    await this.restoreSnapshot(next);
  }

  // ==================== EXPORT: PNG/JPG/WEBP, PSD, PROJECT, TIMELAPSE ====================

  public exportFlatDataUrl(format: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png', quality = 0.94): string {
    this.renderComposite();
    return this.compositeCanvas.toDataURL(format, quality);
  }

  public exportPsdBlob(): Blob {
    this.renderComposite();
    return exportToPsd(this.width, this.height, this.layers, this.compositeCanvas);
  }

  public exportProjectJson(): string {
    return JSON.stringify(
      {
        format: 'aetherpaint-project',
        version: 1,
        width: this.width,
        height: this.height,
        dpi: this.dpi,
        background: this.background,
        backgroundColor: this.backgroundColor,
        activeLayerId: this.activeLayerId,
        layers: this.layers.map((l) => ({
          meta: l.meta,
          dataUrl: l.canvas.toDataURL('image/png'),
        })),
      },
      null,
      2
    );
  }

  public async importProjectJson(jsonStr: string): Promise<void> {
    const data = JSON.parse(jsonStr);
    if (data.format !== 'aetherpaint-project') {
      throw new Error('Invalid AetherPaint project file');
    }
    this.dpi = data.dpi ?? 300;
    this.background = data.background ?? 'white';
    this.backgroundColor = data.backgroundColor ?? '#ffffff';
    await this.restoreSnapshot({
      width: data.width,
      height: data.height,
      activeLayerId: data.activeLayerId,
      layers: data.layers,
    });
    this.undoStack = [];
    this.redoStack = [];
    this.pushHistory();
  }

  private captureTimelapseFrame(): void {
    if (!this.timelapseEnabled) return;
    const maxDim = 720;
    const scale = Math.min(1, maxDim / Math.max(this.width, this.height));
    const c = document.createElement('canvas');
    c.width = Math.max(64, Math.round(this.width * scale));
    c.height = Math.max(64, Math.round(this.height * scale));
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(this.compositeCanvas, 0, 0, c.width, c.height);
    this.timelapseFrames.push(c.toDataURL('image/jpeg', 0.8));
    if (this.timelapseFrames.length > this.maxTimelapseFrames) {
      // Decimate every 2nd older frame to keep full drawing arc
      this.timelapseFrames = this.timelapseFrames.filter((_, i) => i % 2 === 0 || i > this.maxTimelapseFrames - 20);
    }
  }

  public async exportTimelapseWebM(fps = 12): Promise<Blob> {
    if (this.timelapseFrames.length === 0) {
      this.captureTimelapseFrame();
    }
    const first = await new Promise<HTMLImageElement>((res) => {
      const img = new Image();
      img.onload = () => res(img);
      img.src = this.timelapseFrames[0];
    });
    const canvas = document.createElement('canvas');
    canvas.width = first.width;
    canvas.height = first.height;
    const ctx = canvas.getContext('2d')!;
    const stream = canvas.captureStream(fps);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    const done = new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    });

    recorder.start();
    const frameMs = Math.max(40, Math.round(1000 / fps));
    for (const frameUrl of this.timelapseFrames) {
      const img = await new Promise<HTMLImageElement>((res) => {
        const el = new Image();
        el.onload = () => res(el);
        el.src = frameUrl;
      });
      ctx.drawImage(img, 0, 0);
      await new Promise((r) => setTimeout(r, frameMs));
    }
    // Hold final frame briefly
    await new Promise((r) => setTimeout(r, 700));
    recorder.stop();
    return done;
  }
}
