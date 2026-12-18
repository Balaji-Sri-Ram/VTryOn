import { useEffect, useRef, useState } from 'react';

export function GeneratingMatrix({ statusText = 'Generating...', elapsedSeconds = 0 }) {
  const canvasRef = useRef(null);
  const pointerRef = useRef({ x: -1, y: -1, active: false });
  const [progress, setProgress] = useState(5);

  // Smoothly advance simulated progress up to 95% while waiting
  useEffect(() => {
    const target = Math.min(95, Math.round(8 + 87 * (1 - Math.exp(-elapsedSeconds / 14))));
    setProgress(target);
  }, [elapsedSeconds]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animationId;
    let startTime = performance.now();

    function resize() {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = window.devicePixelRatio || 1;
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener('resize', resize);

    function draw(now) {
      const t = (now - startTime) / 1000;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      ctx.clearRect(0, 0, width, height);

      const spacing = 16;
      const cols = Math.floor(width / spacing);
      const rows = Math.floor(height / spacing);
      const offsetX = (width - (cols - 1) * spacing) / 2;
      const offsetY = (height - (rows - 1) * spacing) / 2;

      // Ambient drifting focal point when pointer isn't hovering
      const autoX = width * (0.5 + 0.24 * Math.cos(t * 0.9));
      const autoY = height * (0.5 + 0.24 * Math.sin(t * 1.1));
      const focusX = pointerRef.current.active ? pointerRef.current.x : autoX;
      const focusY = pointerRef.current.active ? pointerRef.current.y : autoY;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = offsetX + c * spacing;
          const y = offsetY + r * spacing;

          const dx = x - focusX;
          const dy = y - focusY;
          const dist = Math.sqrt(dx * dx + dy * dy);

          // Radial wave + gentle diagonal shimmer
          const radialGlow = Math.exp(-(dist * dist) / (2 * 85 * 85));
          const wave = 0.5 + 0.5 * Math.sin(dist * 0.065 - t * 3.4);
          const intensity = Math.min(1, radialGlow * 0.85 + wave * radialGlow * 0.35 + 0.06);

          const radius = 1.1 + intensity * 1.5;

          // Blend from soft slate (#cbd5e1) to vibrant sky/indigo (#3b82f6 -> #6366f1)
          const rCol = Math.round(203 + (59 - 203) * intensity);
          const gCol = Math.round(213 + (130 - 213) * intensity);
          const bCol = Math.round(225 + (246 - 225) * intensity);
          const alpha = 0.35 + intensity * 0.65;

          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${rCol}, ${gCol}, ${bCol}, ${alpha})`;
          ctx.fill();
        }
      }

      animationId = requestAnimationFrame(draw);
    }

    animationId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  function handlePointerMove(e) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    pointerRef.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    };
  }

  function handlePointerLeave() {
    pointerRef.current.active = false;
  }

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative h-full w-full overflow-hidden bg-slate-50"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Subtle status pill bottom-left */}
      <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-slate-600 shadow-sm ring-1 ring-slate-200/80 backdrop-blur-sm">
        {statusText} {elapsedSeconds > 0 ? `• ${elapsedSeconds}s` : ''}
      </span>

      {/* Progress percentage pill bottom-right */}
      <span className="pointer-events-none absolute right-3 bottom-3 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-indigo-600 tabular-nums shadow-sm ring-1 ring-slate-200/80 backdrop-blur-sm">
        {progress}%
      </span>
    </div>
  );
}
