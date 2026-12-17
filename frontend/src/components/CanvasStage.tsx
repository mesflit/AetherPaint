import React, { useEffect, useRef, useState } from 'react';
import {
  BrushPreset,
  RulerConfig,
  SymmetryConfig,
  ToolId,
} from '../types/studio';
import { CanvasEngine } from '../engine/canvasEngine';
import {
  FlipHorizontal2,
  Maximize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface CanvasStageProps {
  engine: CanvasEngine;
  tool: ToolId;
  brush: BrushPreset;
  color: string;
  symmetry: SymmetryConfig;
  ruler: RulerConfig;
  showQuickSliders: boolean;
  palmRejection: boolean;
  fillTolerance: number;
  fillExpand: number;
  fillRefAll: boolean;
  shapeFilled: boolean;
  onColorPicked: (hex: string) => void;
  onBrushPatch: (patch: Partial<BrushPreset>) => void;
  onOpenColorPanel: () => void;
  onGestureUndo?: () => void;
  onGestureRedo?: () => void;
  onStrokeComplete?: () => void;
  renderTick: number;
}

/**
 * Precision pointer-captured vertical fader — zero browser writing-mode quirks.
 * Works identically on Firefox, Chromium, Safari, touchscreens, and pen tablets.
 */
const VerticalFader: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  displayValue: string;
  nonLinear?: boolean;
  title?: string;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, displayValue, nonLinear = false, title, onChange }) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const clamped = Math.max(min, Math.min(max, value));
  const linearRatio = (clamped - min) / Math.max(1e-6, max - min);
  // Optional quadratic curve gives finer precision for small brush sizes (1px–40px)
  const ratio = nonLinear ? Math.sqrt(Math.max(0, linearRatio)) : linearRatio;

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const norm = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    const mapped = nonLinear ? norm * norm : norm;
    const next = Math.round(min + mapped * (max - min));
    onChange(Math.max(min, Math.min(max, next)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.preventDefault();
    e.stopPropagation();
    updateFromClientY(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    setDragging(false);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const step = nonLinear ? Math.max(1, Math.round(clamped * 0.1)) : 2;
    const next = e.deltaY < 0 ? clamped + step : clamped - step;
    onChange(Math.max(min, Math.min(max, Math.round(next))));
  };

  return (
    <div className="v-slider-wrap" title={title}>
      <span className="v-slider-label">{label}</span>
      <div
        ref={trackRef}
        className={`v-fader-track ${dragging ? 'dragging' : ''}`}
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Math.round(clamped)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      >
        <div className="v-fader-rail">
          <div className="v-fader-fill" style={{ height: `${ratio * 100}%` }} />
        </div>
        <div className="v-fader-thumb" style={{ bottom: `${ratio * 100}%` }} />
      </div>
      <span className="v-slider-val">{displayValue}</span>
    </div>
  );
};

export const CanvasStage: React.FC<CanvasStageProps> = ({
  engine,
  tool,
  brush,
  color,
  symmetry,
  ruler,
  showQuickSliders,
  palmRejection,
  fillTolerance,
  fillExpand,
  fillRefAll,
  shapeFilled,
  onColorPicked,
  onBrushPatch,
  onOpenColorPanel,
  onGestureUndo,
  onGestureRedo,
  onStrokeComplete,
  renderTick,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

  const [zoom, setZoom] = useState(0.65);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [isPanning, setIsPanning] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);

  const panStartRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const shapeStartRef = useRef<{ x: number; y: number } | null>(null);
  const activePointerId = useRef<number | null>(null);

  // Multi-touch gesture state (ibisPaint / Procreate mobile ergonomics)
  const touchesRef = useRef<Map<number, { x: number; y: number; startX: number; startY: number }>>(new Map());
  const gestureStartRef = useRef<{
    time: number;
    maxTouches: number;
    moved: boolean;
    dist: number;
    angle: number;
    midX: number;
    midY: number;
    zoom: number;
    panX: number;
    panY: number;
    rotation: number;
  } | null>(null);

  const fitToScreen = () => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const pad = 80;
    const s = Math.min((rect.width - pad) / engine.width, (rect.height - pad) / engine.height, 1.5);
    setZoom(Math.max(0.08, Math.round(s * 100) / 100));
    setPan({ x: 0, y: 0 });
    setRotation(0);
  };

  useEffect(() => {
    fitToScreen();
  }, [engine.width, engine.height]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    const disp = displayCanvasRef.current;
    if (!disp) return;
    if (disp.width !== engine.width || disp.height !== engine.height) {
      disp.width = engine.width;
      disp.height = engine.height;
    }
    const ctx = disp.getContext('2d')!;
    ctx.clearRect(0, 0, disp.width, disp.height);
    ctx.drawImage(engine.compositeCanvas, 0, 0);

    if (engine.showAiMask) {
      ctx.save();
      ctx.globalAlpha = 0.52;
      ctx.drawImage(engine.aiMaskCanvas, 0, 0);
      ctx.restore();
    }

    drawGuides();
  }, [renderTick, engine.width, engine.height, symmetry, ruler, engine.showAiMask]);

  const drawGuides = (shapeEnd?: { x: number; y: number }) => {
    const ov = overlayCanvasRef.current;
    if (!ov) return;
    if (ov.width !== engine.width || ov.height !== engine.height) {
      ov.width = engine.width;
      ov.height = engine.height;
    }
    const ctx = ov.getContext('2d')!;
    ctx.clearRect(0, 0, ov.width, ov.height);

    // Drafting Symmetry Guides (Cadmium Vermilion)
    if (symmetry.mode !== 'none' && symmetry.showGuides) {
      const cx = symmetry.centerX * engine.width;
      const cy = symmetry.centerY * engine.height;
      ctx.save();
      ctx.strokeStyle = 'rgba(224, 79, 38, 0.82)';
      ctx.lineWidth = Math.max(1.25, 1.5 / zoom);
      ctx.setLineDash([7 / zoom, 5 / zoom]);

      if (symmetry.mode === 'vertical' || symmetry.mode === 'quad') {
        ctx.beginPath();
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, engine.height);
        ctx.stroke();
      }
      if (symmetry.mode === 'horizontal' || symmetry.mode === 'quad') {
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(engine.width, cy);
        ctx.stroke();
      }
      if (symmetry.mode === 'radial' || symmetry.mode === 'kaleidoscope') {
        const axes = Math.max(2, symmetry.axes);
        const len = Math.hypot(engine.width, engine.height);
        for (let i = 0; i < axes; i++) {
          const a = (i * Math.PI * 2) / axes;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
      ctx.fillStyle = '#e04f26';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(3.5, 4.5 / zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Precision Ruler Guides (Drafting Cobalt)
    if (ruler.mode !== 'none' && ruler.visible) {
      const cx = ruler.centerX * engine.width;
      const cy = ruler.centerY * engine.height;
      ctx.save();
      ctx.strokeStyle = 'rgba(43, 127, 255, 0.85)';
      ctx.lineWidth = Math.max(1.25, 1.5 / zoom);
      if (ruler.mode === 'straight') {
        const rad = (ruler.angle * Math.PI) / 180;
        const len = Math.hypot(engine.width, engine.height);
        ctx.beginPath();
        ctx.moveTo(cx - Math.cos(rad) * len, cy - Math.sin(rad) * len);
        ctx.lineTo(cx + Math.cos(rad) * len, cy + Math.sin(rad) * len);
        ctx.stroke();
      } else if (ruler.mode === 'circle') {
        ctx.beginPath();
        ctx.arc(cx, cy, ruler.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else if (ruler.mode === 'radial') {
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI * 2) / 12;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * engine.width, cy + Math.sin(a) * engine.height);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (shapeStartRef.current && shapeEnd) {
      const s = shapeStartRef.current;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = Math.max(1, brush.size);
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      if (tool === 'shape-line') {
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(shapeEnd.x, shapeEnd.y);
        ctx.stroke();
      } else if (tool === 'shape-rect') {
        const rx = Math.min(s.x, shapeEnd.x);
        const ry = Math.min(s.y, shapeEnd.y);
        const rw = Math.abs(shapeEnd.x - s.x);
        const rh = Math.abs(shapeEnd.y - s.y);
        if (shapeFilled) ctx.fillRect(rx, ry, rw, rh);
        else ctx.strokeRect(rx, ry, rw, rh);
      } else if (tool === 'shape-ellipse') {
        ctx.ellipse(
          (s.x + shapeEnd.x) / 2,
          (s.y + shapeEnd.y) / 2,
          Math.max(1, Math.abs(shapeEnd.x - s.x) / 2),
          Math.max(1, Math.abs(shapeEnd.y - s.y) / 2),
          0,
          0,
          Math.PI * 2
        );
        if (shapeFilled) ctx.fill();
        else ctx.stroke();
      }
      ctx.restore();
    }
  };

  const clientToCanvas = (clientX: number, clientY: number): { x: number; y: number } => {
    const disp = displayCanvasRef.current!;
    const rect = disp.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const rad = (-rotation * Math.PI) / 180;
    const rx = (dx * Math.cos(rad) - dy * Math.sin(rad)) / zoom;
    const ry = (dx * Math.sin(rad) + dy * Math.cos(rad)) / zoom;
    return {
      x: rx + engine.width / 2,
      y: ry + engine.height / 2,
    };
  };

  const getEffectiveBrush = (): BrushPreset => {
    if (tool === 'eraser') return { ...brush, isEraser: true, isSmudge: false, isBlur: false, isAiMask: false };
    if (tool === 'smudge') return { ...brush, isSmudge: true, isEraser: false, isBlur: false, isAiMask: false, wetMix: Math.max(0.65, brush.wetMix) };
    if (tool === 'blur') return { ...brush, isBlur: true, isEraser: false, isSmudge: false, isAiMask: false };
    if (tool === 'ai-mask') return { ...brush, isAiMask: true, isEraser: false, isSmudge: false, isBlur: false, hardness: 0.85, opacity: 0.9 };
    return { ...brush, isEraser: false, isSmudge: false, isBlur: false, isAiMask: false };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    // Track multi-touch pointers for pinch-zoom, 2-finger pan/rotate, and 2/3-finger tap undo/redo
    if (e.pointerType === 'touch') {
      touchesRef.current.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
      });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

      if (touchesRef.current.size >= 2) {
        // Cancel any single-finger stroke that just started
        if (activePointerId.current !== null) {
          engine.endStroke();
          activePointerId.current = null;
        }
        const pts = Array.from(touchesRef.current.values());
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const prevMax = gestureStartRef.current?.maxTouches ?? 0;
        gestureStartRef.current = {
          time: performance.now(),
          maxTouches: Math.max(prevMax, touchesRef.current.size),
          moved: gestureStartRef.current?.moved ?? false,
          dist: Math.max(1, Math.hypot(dx, dy)),
          angle: Math.atan2(dy, dx),
          midX: (pts[0].x + pts[1].x) / 2,
          midY: (pts[0].y + pts[1].y) / 2,
          zoom,
          panX: pan.x,
          panY: pan.y,
          rotation,
        };
        return;
      }

      // Palm rejection: ignore single-finger touch drawing when stylus-only mode is active
      if (palmRejection) return;
    }

    if (e.button === 1 || tool === 'hand' || spacePressed) {
      setIsPanning(true);
      panStartRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;

    activePointerId.current = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const pt = clientToCanvas(e.clientX, e.clientY);

    if (tool === 'eyedropper') {
      onColorPicked(engine.pickColor(pt.x, pt.y));
      return;
    }

    if (tool === 'fill') {
      engine.bucketFill(pt.x, pt.y, color, brush.opacity, fillTolerance, fillExpand, fillRefAll);
      onStrokeComplete?.();
      return;
    }

    if (tool === 'text') {
      const text = window.prompt('Text:');
      if (text) {
        engine.drawText(text, pt.x, pt.y, color, Math.max(18, brush.size * 2.5));
        onStrokeComplete?.();
      }
      return;
    }

    if (tool === 'shape-line' || tool === 'shape-rect' || tool === 'shape-ellipse') {
      shapeStartRef.current = pt;
      drawGuides(pt);
      return;
    }

    const pressure = e.pointerType === 'pen' ? e.pressure : 0.65;
    engine.beginStroke(pt.x, pt.y, pressure, getEffectiveBrush(), color, symmetry, ruler);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && touchesRef.current.has(e.pointerId)) {
      const prev = touchesRef.current.get(e.pointerId)!;
      touchesRef.current.set(e.pointerId, { ...prev, x: e.clientX, y: e.clientY });

      if (touchesRef.current.size >= 2 && gestureStartRef.current) {
        const pts = Array.from(touchesRef.current.values());
        const g = gestureStartRef.current;
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const curDist = Math.max(1, Math.hypot(dx, dy));
        const curMidX = (pts[0].x + pts[1].x) / 2;
        const curMidY = (pts[0].y + pts[1].y) / 2;
        const curAngle = Math.atan2(dy, dx);

        const moveDelta = Math.hypot(curMidX - g.midX, curMidY - g.midY) + Math.abs(curDist - g.dist);
        if (moveDelta > 14) g.moved = true;

        const nextZoom = Math.max(0.08, Math.min(16, g.zoom * (curDist / g.dist)));
        const angleDiffDeg = ((curAngle - g.angle) * 180) / Math.PI;
        setZoom(Math.round(nextZoom * 1000) / 1000);
        setPan({ x: g.panX + (curMidX - g.midX), y: g.panY + (curMidY - g.midY) });
        if (Math.abs(angleDiffDeg) > 6) {
          setRotation(Math.round(g.rotation + angleDiffDeg));
        }
        return;
      }
    }

    const pt = clientToCanvas(e.clientX, e.clientY);
    setCursorPos({ x: Math.round(pt.x), y: Math.round(pt.y) });

    if (isPanning && panStartRef.current) {
      setPan({
        x: panStartRef.current.px + (e.clientX - panStartRef.current.x),
        y: panStartRef.current.py + (e.clientY - panStartRef.current.y),
      });
      return;
    }

    if (activePointerId.current !== e.pointerId) return;

    if (shapeStartRef.current) {
      drawGuides(pt);
      return;
    }

    if (tool === 'eyedropper') {
      onColorPicked(engine.pickColor(pt.x, pt.y));
      return;
    }

    const pressure = e.pointerType === 'pen' ? e.pressure : 0.65;
    engine.continueStroke(pt.x, pt.y, pressure, symmetry, ruler);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      touchesRef.current.delete(e.pointerId);
      if (touchesRef.current.size === 0 && gestureStartRef.current) {
        const g = gestureStartRef.current;
        const elapsed = performance.now() - g.time;
        gestureStartRef.current = null;
        if (!g.moved && elapsed < 290) {
          if (g.maxTouches === 2) onGestureUndo?.();
          else if (g.maxTouches >= 3) onGestureRedo?.();
        }
        return;
      }
    }

    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
      return;
    }
    if (activePointerId.current !== e.pointerId) return;
    activePointerId.current = null;

    if (shapeStartRef.current) {
      const pt = clientToCanvas(e.clientX, e.clientY);
      const kind = tool === 'shape-line' ? 'line' : tool === 'shape-rect' ? 'rect' : 'ellipse';
      engine.drawShape(
        kind,
        shapeStartRef.current.x,
        shapeStartRef.current.y,
        pt.x,
        pt.y,
        color,
        Math.max(1, brush.size),
        shapeFilled,
        brush.opacity
      );
      shapeStartRef.current = null;
      drawGuides();
      onStrokeComplete?.();
      return;
    }

    engine.endStroke();
    onStrokeComplete?.();
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey || !e.shiftKey) {
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      setZoom((z) => Math.max(0.05, Math.min(16, Math.round(z * factor * 1000) / 1000)));
    } else {
      setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    }
  };

  return (
    <div
      ref={stageRef}
      className="canvas-stage"
      style={{ cursor: isPanning || tool === 'hand' || spacePressed ? 'grab' : 'crosshair' }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
    >
      {/* Tactile Quick Fader Strip */}
      {showQuickSliders && (
        <div
          className="floating-quick-sliders"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          <button
            className="color-swatch-btn"
            style={{ background: color }}
            onClick={onOpenColorPanel}
            title="Active Pigment"
          />
          <VerticalFader
            label="SZ"
            value={brush.size}
            min={1}
            max={300}
            displayValue={`${Math.round(brush.size)}`}
            nonLinear
            title="Brush Size ([ / ] or drag / scroll)"
            onChange={(val) => onBrushPatch({ size: val })}
          />
          <VerticalFader
            label="OP"
            value={Math.round(brush.opacity * 100)}
            min={1}
            max={100}
            displayValue={`${Math.round(brush.opacity * 100)}%`}
            title="Brush Opacity (drag / scroll)"
            onChange={(val) => onBrushPatch({ opacity: val / 100 })}
          />
        </div>
      )}

      {/* Transformable Canvas Stack */}
      <div
        className="canvas-wrapper checkerboard-bg"
        style={{
          width: engine.width,
          height: engine.height,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
        }}
      >
        <canvas
          ref={displayCanvasRef}
          style={{
            display: 'block',
            width: engine.width,
            height: engine.height,
            imageRendering: zoom > 3 ? 'pixelated' : 'auto',
          }}
        />
        <canvas
          ref={overlayCanvasRef}
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            width: engine.width,
            height: engine.height,
          }}
        />
      </div>

      {/* Bottom Telemetry Strip */}
      <div className="canvas-hud-bottom" onPointerDown={(e) => e.stopPropagation()}>
        <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => setZoom((z) => Math.max(0.05, z * 0.85))} title="Zoom Out">
          <ZoomOut size={12} />
        </button>
        <span className="hud-badge">{Math.round(zoom * 100)}%</span>
        <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => setZoom((z) => Math.min(16, z * 1.18))} title="Zoom In">
          <ZoomIn size={12} />
        </button>
        <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={fitToScreen} title="Fit Canvas">
          <Maximize2 size={11} />
        </button>
        <span className="hud-divider" />
        <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => setRotation((r) => (r + 15) % 360)} title="Rotate 15°">
          <RotateCcw size={11} />
        </button>
        <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => engine.flipCanvas('horizontal')} title="Flip Horizontal">
          <FlipHorizontal2 size={11} />
        </button>
        <span className="hud-divider" />
        <span className="hud-badge">
          {engine.width}×{engine.height} · {engine.dpi}DPI
        </span>
        {cursorPos && (
          <>
            <span className="hud-divider" />
            <span className="hud-badge">
              X:{cursorPos.x} Y:{cursorPos.y}
            </span>
          </>
        )}
      </div>
    </div>
  );
};
