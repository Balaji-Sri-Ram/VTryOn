import { useRef, useState } from 'react';
import { prepareImageFile } from '../utils/imageUtils.js';
import { CameraModal } from './CameraModal.jsx';

export function UploadBox({
  label,
  helperText,
  value,
  onChange,
  disabled,
  id,
  enableCamera = false,
}) {
  const inputRef = useRef(null);
  const [dragActive, setDragActive] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [error, setError] = useState('');
  const [resizedNote, setResizedNote] = useState(false);

  async function handleFile(file) {
    if (!file || disabled) return;
    setError('');
    setResizedNote(false);
    try {
      const prepared = await prepareImageFile(file);
      if (value?.previewUrl) {
        URL.revokeObjectURL(value.previewUrl);
      }
      setResizedNote(prepared.resized);
      onChange({ file: prepared.file, previewUrl: prepared.previewUrl });
    } catch (err) {
      setError(err.message || 'Invalid image file.');
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragActive(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  }

  function handleRemove(e) {
    e.stopPropagation();
    if (value?.previewUrl) {
      URL.revokeObjectURL(value.previewUrl);
    }
    setError('');
    setResizedNote(false);
    onChange(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="text-sm font-semibold text-slate-800"
        >
          {label}
        </label>
        <div className="flex items-center gap-2">
          {resizedNote && (
            <span className="text-xs text-amber-600">
              Resized to fit 4096px limit
            </span>
          )}
          {enableCamera && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setCameraOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z"
                />
              </svg>
              Use Camera
            </button>
          )}
        </div>
      </div>

      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`relative flex h-72 w-full flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed transition-colors ${
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
        } ${
          dragActive
            ? 'border-indigo-500 bg-indigo-50/70'
            : value
            ? 'border-slate-300 bg-slate-100'
            : 'border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50'
        }`}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept="image/jpeg,image/png"
          disabled={disabled}
          onChange={(e) => handleFile(e.target.files?.[0])}
          className="hidden"
        />

        {value?.previewUrl ? (
          <>
            <img
              src={value.previewUrl}
              alt={label}
              className="h-full w-full object-contain p-2"
            />
            {!disabled && (
              <button
                type="button"
                onClick={handleRemove}
                aria-label={`Remove ${label}`}
                className="absolute top-3 right-3 rounded-full bg-slate-900/75 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm transition hover:bg-red-600"
              >
                Remove
              </button>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center px-6 text-center">
            <svg
              className="mb-3 h-10 w-10 text-slate-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
              />
            </svg>
            <p className="text-sm font-medium text-slate-700">
              Drag &amp; drop or click to upload
            </p>
            <p className="mt-1 text-xs text-slate-400">
              JPG or PNG, under 10 MB
            </p>
          </div>
        )}
      </div>

      <p className="text-xs text-slate-500">{helperText}</p>
      {error && (
        <p role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      )}

      {enableCamera && (
        <CameraModal
          isOpen={cameraOpen}
          onClose={() => setCameraOpen(false)}
          onCapture={handleFile}
        />
      )}
    </div>
  );
}
