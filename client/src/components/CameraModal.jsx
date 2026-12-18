import { useEffect, useRef, useState } from 'react';

export function CameraModal({ isOpen, onClose, onCapture }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);

  const [facingMode, setFacingMode] = useState('user');
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setError('');
    setReady(false);

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera is not supported in this browser or requires HTTPS.');
        return;
      }

      stopStream();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 1280 },
            height: { ideal: 1920 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setReady(true);
      } catch (err) {
        if (cancelled) return;
        if (err?.name === 'NotAllowedError') {
          setError('Camera permission was denied. Please allow camera access and try again.');
        } else if (err?.name === 'NotFoundError') {
          setError('No camera was found on this device.');
        } else {
          setError('Unable to access camera. Make sure no other app is using it.');
        }
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      clearInterval(timerRef.current);
      setCountdown(0);
      stopStream();
    };
  }, [isOpen, facingMode]);

  function stopStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  function captureFrame() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');

    // Mirror front-facing capture to match natural selfie preview
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('Failed to capture photo. Please try again.');
          return;
        }
        const file = new File([blob], `camera-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        stopStream();
        onCapture(file);
        onClose();
      },
      'image/jpeg',
      0.92
    );
  }

  function handleTimedCapture() {
    if (countdown > 0 || !ready) return;
    setCountdown(5);
    let remaining = 5;
    timerRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(timerRef.current);
        setCountdown(0);
        captureFrame();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  }

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Take a photo with camera"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
    >
      <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-base font-semibold text-slate-900">Take Your Photo</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            Close
          </button>
        </div>

        <div className="relative flex h-96 items-center justify-center bg-slate-950">
          {error ? (
            <p className="px-6 text-center text-sm text-red-300">{error}</p>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-contain ${
                facingMode === 'user' ? '-scale-x-100' : ''
              }`}
            />
          )}

          {countdown > 0 && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/35">
              <span className="text-6xl font-bold text-white drop-shadow-lg">
                {countdown}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
          <button
            type="button"
            disabled={countdown > 0}
            onClick={() =>
              setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))
            }
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Flip Camera
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={!ready || Boolean(error) || countdown > 0}
              onClick={handleTimedCapture}
              className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
            >
              {countdown > 0 ? `Capturing in ${countdown}s...` : '5s Timer'}
            </button>

            <button
              type="button"
              disabled={!ready || Boolean(error) || countdown > 0}
              onClick={captureFrame}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-50"
            >
              Capture
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
