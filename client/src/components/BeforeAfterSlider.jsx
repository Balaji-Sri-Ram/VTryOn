import { useRef, useState } from 'react';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.5;

export function BeforeAfterSlider({
  beforeSrc,
  afterSrc,
  beforeLabel = 'Before',
  afterLabel = 'After',
}) {
  const containerRef = useRef(null);
  const dragModeRef = useRef(null); // 'slider' | 'pan' | null
  const panStartRef = useRef({ clientX: 0, clientY: 0, panX: 0, panY: 0 });

  const [position, setPosition] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  function clampPan(nextX, nextY, targetZoom) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || targetZoom <= 1) return { x: 0, y: 0 };
    const maxX = ((targetZoom - 1) * rect.width) / 2;
    const maxY = ((targetZoom - 1) * rect.height) / 2;
    return {
      x: Math.min(maxX, Math.max(-maxX, nextX)),
      y: Math.min(maxY, Math.max(-maxY, nextY)),
    };
  }

  function applyZoom(nextZoom) {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoom.toFixed(2))));
    setZoom(clamped);
    setPan((prev) => clampPan(prev.x, prev.y, clamped));
  }

  function resetZoom() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function updatePositionFromClientX(clientX) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.min(100, Math.max(0, raw)));
  }

  function handleContainerPointerDown(e) {
    // Ignore clicks on zoom toolbar buttons
    if (e.target.closest('[data-zoom-controls]')) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);

    if (zoom > 1) {
      dragModeRef.current = 'pan';
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    } else {
      dragModeRef.current = 'slider';
      updatePositionFromClientX(e.clientX);
    }
  }

  function handleHandlePointerDown(e) {
    e.stopPropagation();
    containerRef.current?.setPointerCapture(e.pointerId);
    dragModeRef.current = 'slider';
    setIsDragging(true);
  }

  function handlePointerMove(e) {
    if (!isDragging) return;
    if (dragModeRef.current === 'pan') {
      const dx = e.clientX - panStartRef.current.clientX;
      const dy = e.clientY - panStartRef.current.clientY;
      setPan(clampPan(panStartRef.current.panX + dx, panStartRef.current.panY + dy, zoom));
    } else if (dragModeRef.current === 'slider') {
      updatePositionFromClientX(e.clientX);
    }
  }

  function handlePointerUp(e) {
    if (!isDragging) return;
    setIsDragging(false);
    dragModeRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  function handleWheel(e) {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    applyZoom(zoom + delta);
  }

  function handleKeyDown(e) {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setPosition((p) => Math.max(0, p - step));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setPosition((p) => Math.min(100, p + step));
    }
  }

  const imageTransformStyle = {
    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
    transformOrigin: 'center center',
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handleContainerPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      className={`group relative h-[460px] w-full touch-none select-none overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-inner dark:border-slate-800 ${
        zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-ew-resize'
      }`}
    >
      {/* After (Generated Result) - full base layer */}
      <img
        src={afterSrc}
        alt={afterLabel}
        draggable={false}
        style={imageTransformStyle}
        className="pointer-events-none absolute inset-0 h-full w-full object-contain p-2 transition-transform duration-75 ease-out"
      />

      {/* Before (Original Photo) - outer wrapper clips at divider, inner img shares zoom/pan */}
      <div
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        className="pointer-events-none absolute inset-0"
      >
        <img
          src={beforeSrc}
          alt={beforeLabel}
          draggable={false}
          style={imageTransformStyle}
          className="h-full w-full object-contain p-2 transition-transform duration-75 ease-out"
        />
      </div>

      {/* Zoom controls (top-right inside box) */}
      <div
        data-zoom-controls
        className="absolute top-3 right-3 z-20 flex items-center gap-1 rounded-xl bg-slate-900/75 p-1 text-xs font-medium text-white shadow-md backdrop-blur-sm"
      >
        <button
          type="button"
          onClick={() => applyZoom(zoom - ZOOM_STEP)}
          disabled={zoom <= MIN_ZOOM}
          aria-label="Zoom out"
          title="Zoom out"
          className="flex h-7 w-7 items-center justify-center rounded-lg transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16zM8 11h6" />
          </svg>
        </button>

        <button
          type="button"
          onClick={resetZoom}
          title="Reset zoom"
          className="min-w-[3rem] rounded-lg px-1.5 py-1 text-center text-xs font-semibold tabular-nums transition hover:bg-white/15"
        >
          {Math.round(zoom * 100)}%
        </button>

        <button
          type="button"
          onClick={() => applyZoom(zoom + ZOOM_STEP)}
          disabled={zoom >= MAX_ZOOM}
          aria-label="Zoom in"
          title="Zoom in"
          className="flex h-7 w-7 items-center justify-center rounded-lg transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16zM11 8v6M8 11h6" />
          </svg>
        </button>
      </div>

      {/* Corner pill labels */}
      <span className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute right-3 bottom-3 rounded-lg bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
        {afterLabel}
      </span>

      {/* Vertical divider line + interactive handle */}
      <div
        style={{ left: `${position}%` }}
        className="pointer-events-none absolute inset-y-0 z-10 -translate-x-1/2"
      >
        <div className="h-full w-0.5 bg-white/95 shadow-[0_0_8px_rgba(0,0,0,0.45)]" />

        <div
          role="slider"
          tabIndex={0}
          aria-label="Before and after comparison slider"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(position)}
          onPointerDown={handleHandlePointerDown}
          onKeyDown={handleKeyDown}
          className={`pointer-events-auto absolute top-1/2 left-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 border-white bg-slate-900/75 text-white shadow-lg backdrop-blur-sm transition-transform focus:ring-2 focus:ring-indigo-400 focus:outline-none ${
            isDragging && dragModeRef.current === 'slider'
              ? 'scale-110 bg-indigo-600/90'
              : 'group-hover:scale-105'
          }`}
        >
          <svg
            className="h-5 w-5"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M9.5 7.5L5 12l4.5 4.5v-9zm5 0v9L19 12l-4.5-4.5z" />
          </svg>
        </div>
      </div>
    </div>
  );
}
