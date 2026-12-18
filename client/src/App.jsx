import { useEffect, useRef, useState } from 'react';
import {
  fetchHealth,
  fetchTryonImageBlobUrl,
  pollTryonStatus,
  startTryon,
} from './api/tryonApi.js';
import { ResultView } from './components/ResultView.jsx';
import { UploadBox } from './components/UploadBox.jsx';

const MODES = [
  { id: 'clothes', label: 'Clothes' },
  { id: 'mix_match', label: 'Mix & Match + Accessories' },
  { id: 'jewelry', label: 'Jewellery, Watches & Glasses' },
];

const CLOTHES_CATEGORIES = [
  { value: 'auto', label: 'Auto (Recommended)' },
  { value: 'full_body', label: 'Full Body' },
  { value: 'upper_body', label: 'Upper Body' },
  { value: 'lower_body', label: 'Lower Body' },
  { value: 'outer', label: 'Outerwear' },
  { value: 'shoes', label: 'Shoes' },
];

const MIX_MATCH_CATEGORIES = [
  { value: 'upper_body', label: 'Upper Body' },
  { value: 'lower_body', label: 'Lower Body' },
  { value: 'full_body', label: 'Full Body' },
  { value: 'outer', label: 'Outerwear' },
  { value: 'shoes', label: 'Shoes' },
  { value: 'bag', label: 'Bag' },
  { value: 'headwear', label: 'Headwear' },
  { value: 'accessory', label: 'Accessory (Glasses, Belt, Scarf...)' },
];

const JEWELRY_TYPES = [
  { value: 'earring', label: 'Earring' },
  { value: 'necklace', label: 'Necklace' },
  { value: 'ring', label: 'Ring' },
  { value: 'bracelet', label: 'Bracelet' },
  { value: 'watch', label: 'Watch' },
  { value: 'glasses', label: 'Spectacles / Glasses' },
];

const MAX_POLL_DURATION_MS = 3 * 60 * 1000;
const DEFAULT_POLL_INTERVAL_MS = 4000;

export default function App() {
  const [health, setHealth] = useState({
    checked: false,
    youcamConfigured: true,
  });

  const [mode, setMode] = useState('clothes'); // 'clothes' | 'mix_match' | 'jewelry'
  const [person, setPerson] = useState(null);
  const [outfit, setOutfit] = useState(null);
  const [category, setCategory] = useState('auto');
  const [jewelryType, setJewelryType] = useState('earring');

  const [mixSlots, setMixSlots] = useState([
    { id: 1, category: 'upper_body', upload: null },
    { id: 2, category: 'lower_body', upload: null },
  ]);
  const [stylingNote, setStylingNote] = useState('');
  const nextSlotIdRef = useRef(3);

  const [consent, setConsent] = useState(false);

  const [jobState, setJobState] = useState('idle'); // idle | uploading | polling | success | error
  const [statusText, setStatusText] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const [resultUrl, setResultUrl] = useState('');

  const cancelledRef = useRef(false);

  useEffect(() => {
    loadHealth();
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  useEffect(() => {
    if (jobState !== 'uploading' && jobState !== 'polling') return;
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [jobState]);

  async function loadHealth() {
    try {
      const h = await fetchHealth();
      setHealth({ checked: true, youcamConfigured: h.youcamConfigured });
    } catch {
      setHealth({ checked: true, youcamConfigured: false });
    }
  }

  function handleAddMixSlot() {
    if (mixSlots.length >= 6) return;
    const id = nextSlotIdRef.current++;
    setMixSlots((prev) => [...prev, { id, category: 'accessory', upload: null }]);
  }

  function handleRemoveMixSlot(id) {
    if (mixSlots.length <= 1) return;
    setMixSlots((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target?.upload?.previewUrl) {
        URL.revokeObjectURL(target.upload.previewUrl);
      }
      return prev.filter((s) => s.id !== id);
    });
  }

  function handleMixSlotChange(id, patch) {
    setMixSlots((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
    );
  }

  const readyMixItems = mixSlots
    .filter((s) => s.upload?.file)
    .map((s) => ({
      file: s.upload.file,
      previewUrl: s.upload.previewUrl,
      category: s.category,
    }));

  const isRunning = jobState === 'uploading' || jobState === 'polling';
  const hasRequiredInputs =
    mode === 'mix_match'
      ? Boolean(person?.file && readyMixItems.length >= 1)
      : Boolean(person?.file && outfit?.file);
  const canGenerate = Boolean(hasRequiredInputs && consent && !isRunning);

  async function handleGenerate() {
    if (!canGenerate) return;

    cancelledRef.current = false;
    if (resultUrl) {
      URL.revokeObjectURL(resultUrl);
      setResultUrl('');
    }

    setErrorMessage('');
    setElapsedSeconds(0);
    setJobState('uploading');
    setStatusText('Uploading...');

    try {
      const { taskId } = await startTryon({
        mode,
        personFile: person.file,
        outfitFile: outfit?.file,
        category,
        jewelryType,
        mixItems: readyMixItems,
        stylingNote,
      });

      if (cancelledRef.current) return;
      setJobState('polling');
      setStatusText('Generating...');

      const startedAt = Date.now();
      while (!cancelledRef.current) {
        const pollRes = await pollTryonStatus(taskId);
        if (cancelledRef.current) return;

        if (pollRes.status === 'success') {
          setStatusText('Downloading result...');
          const blobUrl = await fetchTryonImageBlobUrl(taskId);
          if (cancelledRef.current) {
            URL.revokeObjectURL(blobUrl);
            return;
          }
          setResultUrl(blobUrl);
          setJobState('success');
          return;
        }

        if (pollRes.status === 'error') {
          setJobState('error');
          setErrorMessage(pollRes.message || 'Try-on generation failed.');
          return;
        }

        if (Date.now() - startedAt >= MAX_POLL_DURATION_MS) {
          setJobState('error');
          setErrorMessage(
            'Generation timed out after 3 minutes. Please try again with different photos.'
          );
          return;
        }

        const waitMs =
          typeof pollRes.pollingInterval === 'number' && pollRes.pollingInterval > 0
            ? Math.min(Math.max(pollRes.pollingInterval * 1000, 3000), 10000)
            : DEFAULT_POLL_INTERVAL_MS;

        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    } catch (err) {
      if (cancelledRef.current) return;
      setJobState('error');
      setErrorMessage(err.message || 'Something went wrong. Please try again.');
    }
  }

  function handleTryAnother() {
    if (resultUrl) {
      URL.revokeObjectURL(resultUrl);
      setResultUrl('');
    }
    setJobState('idle');
    setErrorMessage('');
    setStatusText('');
    setElapsedSeconds(0);
  }

  const resultItemPreviews =
    mode === 'mix_match'
      ? readyMixItems.map((item) => ({
          previewUrl: item.previewUrl,
          label:
            MIX_MATCH_CATEGORIES.find((c) => c.value === item.category)?.label ||
            item.category,
        }))
      : outfit?.previewUrl
      ? [
          {
            previewUrl: outfit.previewUrl,
            label:
              mode === 'jewelry'
                ? JEWELRY_TYPES.find((j) => j.value === jewelryType)?.label ||
                  jewelryType
                : 'Outfit',
          },
        ]
      : [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              VTryOn Lab
            </h1>
            <p className="text-sm text-slate-500">
              Virtual Try-On for Clothes, Mix &amp; Match Accessories, and Jewellery
            </p>
          </div>
        </header>

        {health.checked && !health.youcamConfigured && (
          <div
            role="status"
            className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <p className="font-semibold">Setup notice</p>
            <p className="mt-1 text-xs">
              <code>YOUCAM_API_KEY</code> is missing in <code>server/.env</code>. Copy{' '}
              <code>server/.env.example</code> to <code>server/.env</code> and add your key to run
              try-on generations.
            </p>
          </div>
        )}

        {isRunning || (jobState === 'success' && resultUrl) ? (
          <ResultView
            personPreviewUrl={person?.previewUrl}
            itemPreviews={resultItemPreviews}
            resultUrl={resultUrl}
            isGenerating={isRunning}
            statusText={statusText}
            elapsedSeconds={elapsedSeconds}
            onTryAnother={handleTryAnother}
          />
        ) : (
          <main className="flex flex-col gap-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            {/* Mode Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-4">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    setMode(m.id);
                    setErrorMessage('');
                  }}
                  className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                    mode === m.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  } disabled:opacity-50`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {mode === 'mix_match' ? (
              <div className="flex flex-col gap-6">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                  <div>
                    <UploadBox
                      id="person-upload"
                      label="Your photo"
                      helperText="Clear, well-lit, one person, full body works best."
                      value={person}
                      onChange={setPerson}
                      disabled={isRunning}
                      enableCamera
                    />
                  </div>

                  <div className="flex flex-col gap-3 lg:col-span-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-800">
                        Outfit &amp; Accessory Items ({readyMixItems.length}/{mixSlots.length})
                      </span>
                      {mixSlots.length < 6 && (
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={handleAddMixSlot}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                        >
                          + Add item
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {mixSlots.map((slot, idx) => (
                        <div
                          key={slot.id}
                          className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <select
                              value={slot.category}
                              disabled={isRunning}
                              onChange={(e) =>
                                handleMixSlotChange(slot.id, { category: e.target.value })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                            >
                              {MIX_MATCH_CATEGORIES.map((c) => (
                                <option key={c.value} value={c.value}>
                                  {c.label}
                                </option>
                              ))}
                            </select>

                            {mixSlots.length > 1 && (
                              <button
                                type="button"
                                disabled={isRunning}
                                onClick={() => handleRemoveMixSlot(slot.id)}
                                className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-red-50 hover:text-red-600"
                                title="Remove slot"
                              >
                                ✕
                              </button>
                            )}
                          </div>

                          <UploadBox
                            id={`mix-item-${slot.id}`}
                            label={`Item ${idx + 1}`}
                            helperText="Plain background or clear product shot."
                            value={slot.upload}
                            onChange={(upload) => handleMixSlotChange(slot.id, { upload })}
                            disabled={isRunning}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="styling-note"
                    className="text-sm font-semibold text-slate-800"
                  >
                    Styling note (optional)
                  </label>
                  <input
                    id="styling-note"
                    type="text"
                    maxLength={300}
                    disabled={isRunning}
                    value={stylingNote}
                    onChange={(e) => setStylingNote(e.target.value)}
                    placeholder='e.g. "wear the jacket open, tuck the shirt in"'
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <UploadBox
                  id="person-upload"
                  label="Your photo"
                  helperText={
                    mode === 'jewelry'
                      ? 'Use a clear close-up showing your ear, neck, hand, or wrist.'
                      : 'Clear, well-lit, one person, full body works best.'
                  }
                  value={person}
                  onChange={setPerson}
                  disabled={isRunning}
                  enableCamera
                />
                <UploadBox
                  id="outfit-upload"
                  label={mode === 'jewelry' ? 'Jewellery / Watch / Glasses photo' : 'Outfit photo'}
                  helperText={
                    mode === 'jewelry'
                      ? 'Clear front-facing product photo on a plain background.'
                      : 'A clear photo of the outfit on a plain background or on a person.'
                  }
                  value={outfit}
                  onChange={setOutfit}
                  disabled={isRunning}
                />
              </div>
            )}

            <div className="flex flex-col gap-4 border-t border-slate-100 pt-5">
              {mode === 'clothes' && (
                <div className="flex flex-col gap-2 sm:max-w-xs">
                  <label
                    htmlFor="category-select"
                    className="text-sm font-semibold text-slate-800"
                  >
                    Category (optional)
                  </label>
                  <select
                    id="category-select"
                    value={category}
                    disabled={isRunning}
                    onChange={(e) => setCategory(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                  >
                    {CLOTHES_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {mode === 'jewelry' && (
                <div className="flex flex-col gap-2 sm:max-w-xs">
                  <label
                    htmlFor="jewelry-select"
                    className="text-sm font-semibold text-slate-800"
                  >
                    Type
                  </label>
                  <select
                    id="jewelry-select"
                    value={jewelryType}
                    disabled={isRunning}
                    onChange={(e) => setJewelryType(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                  >
                    {JEWELRY_TYPES.map((j) => (
                      <option key={j.value} value={j.value}>
                        {j.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <label className="flex items-start gap-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={consent}
                  disabled={isRunning}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  I agree to upload my photo for this demo. It is not stored by this app.
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={!canGenerate}
                    onClick={handleGenerate}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isRunning && (
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    )}
                    {isRunning ? statusText : 'Generate'}
                  </button>

                  {isRunning && (
                    <span className="text-xs font-medium text-slate-500">
                      Elapsed: {elapsedSeconds}s
                    </span>
                  )}
                </div>

                <span className="text-xs text-slate-500">
                  Each try-on uses API units.
                </span>
              </div>

              {jobState === 'error' && errorMessage && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                >
                  <span>{errorMessage}</span>
                  <button
                    type="button"
                    onClick={handleGenerate}
                    disabled={!canGenerate}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
                  >
                    Try again
                  </button>
                </div>
              )}
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
