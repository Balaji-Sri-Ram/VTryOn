import { useState } from 'react';
import { BeforeAfterSlider } from './BeforeAfterSlider.jsx';
import { GeneratingMatrix } from './GeneratingMatrix.jsx';

export function ResultView({
  personPreviewUrl,
  itemPreviews = [],
  resultUrl,
  isGenerating = false,
  statusText = '',
  elapsedSeconds = 0,
  onTryAnother,
}) {
  const [viewMode, setViewMode] = useState('side-by-side'); // 'side-by-side' | 'compare'

  const activeView = isGenerating ? 'side-by-side' : viewMode;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {isGenerating ? 'Creating Virtual Try-On...' : 'Virtual Try-On Result'}
          </h2>
          <p className="text-xs text-slate-500">
            {isGenerating
              ? `${statusText || 'Generating...'} (${elapsedSeconds}s)`
              : elapsedSeconds > 0
              ? `Generated in ${elapsedSeconds}s — compare or download below`
              : 'Compare or download below'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => setViewMode('compare')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                activeView === 'compare'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Before / After
            </button>
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => setViewMode('side-by-side')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                activeView === 'side-by-side'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Side by Side
            </button>
          </div>

          {isGenerating || !resultUrl ? (
            <button
              type="button"
              disabled
              className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white opacity-50 shadow-sm"
            >
              Download
            </button>
          ) : (
            <a
              href={resultUrl}
              download="vtryon-result.png"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
            >
              Download
            </a>
          )}

          <button
            type="button"
            disabled={isGenerating}
            onClick={onTryAnother}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Try another
          </button>
        </div>
      </div>

      {activeView === 'compare' && resultUrl ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
          <div className="lg:col-span-3">
            <BeforeAfterSlider
              beforeSrc={personPreviewUrl}
              afterSrc={resultUrl}
              beforeLabel="Original"
              afterLabel="Try-On"
            />
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              {itemPreviews.length > 1 ? `Items used (${itemPreviews.length})` : 'Item used'}
            </span>
            {itemPreviews.length <= 1 ? (
              <div className="flex h-56 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 lg:h-[460px]">
                {itemPreviews[0] && (
                  <img
                    src={itemPreviews[0].previewUrl}
                    alt={itemPreviews[0].label || 'Item reference'}
                    className="h-full w-full object-contain p-2"
                  />
                )}
              </div>
            ) : (
              <div className="grid max-h-[460px] grid-cols-2 gap-2 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-2">
                {itemPreviews.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5"
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.label}
                      className="h-28 w-full object-contain"
                    />
                    <span className="text-[11px] font-medium text-slate-600">
                      {item.label}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Your photo
            </span>
            <div className="flex h-80 items-center justify-center overflow-hidden rounded-xl bg-slate-100">
              <img
                src={personPreviewUrl}
                alt="Original person"
                className="h-full w-full object-contain p-2"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              {itemPreviews.length > 1 ? 'Items used' : 'Item photo'}
            </span>
            {itemPreviews.length <= 1 ? (
              <div className="flex h-80 items-center justify-center overflow-hidden rounded-xl bg-slate-100">
                {itemPreviews[0] && (
                  <img
                    src={itemPreviews[0].previewUrl}
                    alt={itemPreviews[0].label || 'Item reference'}
                    className="h-full w-full object-contain p-2"
                  />
                )}
              </div>
            ) : (
              <div className="grid h-80 grid-cols-2 gap-2 overflow-y-auto rounded-xl bg-slate-100 p-2">
                {itemPreviews.map((item, idx) => (
                  <img
                    key={idx}
                    src={item.previewUrl}
                    alt={item.label}
                    className="h-32 w-full rounded-lg bg-white object-contain p-1"
                  />
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Result
            </span>
            <div className="relative flex h-80 items-center justify-center overflow-hidden rounded-xl border-2 border-indigo-200 bg-slate-100">
              {isGenerating || !resultUrl ? (
                <GeneratingMatrix
                  statusText={statusText || 'Generating...'}
                  elapsedSeconds={elapsedSeconds}
                />
              ) : (
                <img
                  src={resultUrl}
                  alt="Virtual try-on result"
                  className="gemini-reveal h-full w-full object-contain p-2"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
