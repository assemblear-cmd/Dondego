'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import jsQR from 'jsqr';
import { Button, Card, Field, Select } from '@/components/ui';
import {
  SCAN_CROP_FRACTION,
  centeredCrop,
  holdMsForResult,
  toneForResult,
} from '@/lib/tickets/scan-ui';
import { formatDate } from '@/lib/format';
import { defaultLocale, type Locale } from '@/i18n/config';
import { getOrganizerCopy, scanResultMessage, scanResultTitle } from '@/i18n/organizer';

// Camera QR scanner with server-side verification. Decoding prefers the
// native BarcodeDetector API (Chrome/Android) and falls back to jsQR frame
// sampling elsewhere (Safari/iOS).

type ScannerEvent = {
  id: string;
  title: string;
  startsAt: string;
};

type ScanOutcome = {
  result: string;
  message: string;
  ticket?: {
    id: string;
    attendeeName: string | null;
    ticketTypeName: string;
    eventTitle: string;
    checkedInAt: string | null;
  };
};

// Minimal typing for the native BarcodeDetector (not in TS dom lib yet).
type NativeBarcodeDetector = {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue: string }>>;
};
declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => NativeBarcodeDetector;
  }
}

// Torch is behind a vendor-specific constraint that TS does not model.
type TorchConstraint = MediaTrackConstraintSet & { torch?: boolean };

const RESULT_TONES: Record<string, string> = {
  success: 'border-green-500 bg-green-50 dark:bg-green-900/30',
  warning: 'border-amber-500 bg-amber-50 dark:bg-amber-900/30',
  danger: 'border-red-500 bg-red-50 dark:bg-red-900/30',
};

const RESULT_TEXT_TONES: Record<string, string> = {
  success: 'text-green-700 dark:text-green-400',
  warning: 'text-amber-700 dark:text-amber-400',
  danger: 'text-red-700 dark:text-red-400',
};

/**
 * Audible and haptic confirmation. At a door the screen is rarely being
 * watched — the beep is what staff actually go by, so a valid ticket and a
 * rejected one have to sound different.
 */
function useScanFeedback() {
  const audioRef = useRef<AudioContext | null>(null);

  return useCallback((result: string) => {
    const tone = toneForResult(result);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(tone === 'success' ? 60 : tone === 'warning' ? [60, 90, 60] : 220);
    }

    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const context = (audioRef.current ??= new Ctor());
      // Autoplay policies suspend the context until a gesture; starting the
      // camera is one, so by the time we beep it can be resumed.
      if (context.state === 'suspended') void context.resume();

      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = tone === 'success' ? 1180 : tone === 'warning' ? 760 : 360;
      gain.gain.setValueAtTime(0.0001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.22, context.currentTime + 0.01);
      const duration = tone === 'success' ? 0.12 : 0.3;
      gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + duration);
    } catch {
      // No audio available — the vibration and the on-screen card still land.
    }
  }, []);
}

export function TicketScanner({
  events,
  locale = defaultLocale,
  autoStart = false,
  hideEventPicker = false,
}: {
  events: ScannerEvent[];
  locale?: Locale;
  autoStart?: boolean;
  hideEventPicker?: boolean;
}) {
  const t = getOrganizerCopy(locale).scanner;
  const [eventId, setEventId] = useState(events[0]?.id ?? '');
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [history, setHistory] = useState<Array<ScanOutcome & { at: string }>>([]);
  const [tally, setTally] = useState({ checkedIn: 0, rejected: 0 });
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const lastValueRef = useRef<{ value: string; at: number }>({ value: '', at: 0 });
  const busyRef = useRef(false);
  // A result on screen freezes decoding, so one ticket cannot be read twice
  // while staff are reading the answer.
  const holdingRef = useRef(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoStartAttemptedRef = useRef(false);
  const signal = useScanFeedback();

  const releaseHold = useCallback(() => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = null;
    holdingRef.current = false;
    lastValueRef.current = { value: '', at: 0 };
    setOutcome(null);
  }, []);

  const verify = useCallback(
    async (value: string) => {
      if (busyRef.current || holdingRef.current || !eventId) return;
      // Debounce: the camera sees the same QR ~10x/sec — verify once per 3s.
      const now = Date.now();
      if (lastValueRef.current.value === value && now - lastValueRef.current.at < 3000) return;
      lastValueRef.current = { value, at: now };

      busyRef.current = true;
      try {
        const res = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId, value }),
        });
        const data = await res.json();
        const result: ScanOutcome = res.ok
          ? data
          : { result: 'INVALID', message: data.error ?? t.scanFailed };

        setOutcome(result);
        setHistory((prev) => [{ ...result, at: new Date().toLocaleTimeString() }, ...prev].slice(0, 15));
        setTally((prev) =>
          result.result === 'VALID'
            ? { ...prev, checkedIn: prev.checkedIn + 1 }
            : { ...prev, rejected: prev.rejected + 1 }
        );
        signal(result.result);

        const hold = holdMsForResult(result.result);
        holdingRef.current = true;
        if (hold !== null) {
          holdTimerRef.current = setTimeout(releaseHold, hold);
        }
      } catch {
        setOutcome({ result: 'INVALID', message: t.networkError });
        holdingRef.current = true;
      } finally {
        busyRef.current = false;
      }
    },
    [eventId, releaseHold, signal, t]
  );

  // The frame loop is started once and reschedules itself, so it keeps the
  // `verify` it closed over at start — the one bound to the event selected
  // then. Switching events would leave the door checking tickets in against
  // the *previous* event. Reading the callback through a ref keeps the loop on
  // the current event without tearing the camera down and back up.
  const verifyRef = useRef(verify);
  useEffect(() => {
    verifyRef.current = verify;
  }, [verify]);

  // Bumped by every stop, so a getUserMedia that resolves after its start was
  // cancelled can tell, and hands the camera back instead of leaving a live
  // track with no preview and no way to stop it.
  const startGenRef = useRef(0);

  const stopCamera = useCallback(() => {
    startGenRef.current += 1;
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
    setTorchAvailable(false);
    setTorchOn(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    // Reveal the <video> before touching it. It lives in a `hidden` wrapper
    // until then, and a display:none video is one mobile browsers will not
    // decode frames from — play() either rejects or readyState never reaches
    // HAVE_ENOUGH_DATA, so the scanner sat there seeing nothing.
    setScanning(true);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const generation = startGenRef.current;

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      // Stop pressed (or the component torn down) while the permission prompt
      // was still open: nobody is going to read streamRef, so release the
      // camera here rather than lighting it up with the preview hidden.
      if (generation !== startGenRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const video = videoRef.current;
      if (!video) throw new Error('Video element is gone.');
      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();

      const track = stream.getVideoTracks()[0];
      setTorchAvailable(
        Boolean((track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch)
      );

      const detector = window.BarcodeDetector
        ? new window.BarcodeDetector({ formats: ['qr_code'] })
        : null;
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      let lastSample = 0;

      const tick = async (timestamp: number) => {
        if (!streamRef.current) return;
        // Sample ~4 frames per second; decoding every frame wastes CPU.
        if (
          timestamp - lastSample > 250 &&
          video.readyState === video.HAVE_ENOUGH_DATA &&
          !holdingRef.current &&
          !busyRef.current
        ) {
          lastSample = timestamp;
          try {
            if (detector) {
              const codes = await detector.detect(video);
              if (codes[0]?.rawValue) verifyRef.current(codes[0].rawValue);
            } else if (context) {
              // Sample only the reticle square: jsQR on a full 720p frame is
              // slow enough to drop the sample rate below usable.
              const crop = centeredCrop(video.videoWidth, video.videoHeight);
              canvas.width = crop.width;
              canvas.height = crop.height;
              context.drawImage(
                video,
                crop.x,
                crop.y,
                crop.width,
                crop.height,
                0,
                0,
                crop.width,
                crop.height
              );
              const image = context.getImageData(0, 0, crop.width, crop.height);
              const code = jsQR(image.data, image.width, image.height, {
                // Dark-mode tickets render the QR white-on-black.
                inversionAttempts: 'attemptBoth',
              });
              if (code?.data) verifyRef.current(code.data);
            }
          } catch {
            // Ignore per-frame decode errors and keep scanning.
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Hand the camera back rather than leaving a live track with no preview.
      stream?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setCameraError(t.cameraError);
      setScanning(false);
    }
    // `verify` is reached through verifyRef, so it is deliberately not a
    // dependency: rebuilding startCamera on every event switch would restart
    // the camera mid-shift.
  }, [t]);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as TorchConstraint] });
      setTorchOn(next);
    } catch {
      setTorchAvailable(false);
    }
  }, [torchOn]);

  useEffect(() => stopCamera, [stopCamera]);
  useEffect(() => {
    if (!autoStart || !eventId || autoStartAttemptedRef.current) return;
    // Defer one turn so React's development-only Strict Mode cleanup does not
    // immediately stop the camera that this effect just opened.
    const timer = window.setTimeout(() => {
      autoStartAttemptedRef.current = true;
      void startCamera();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoStart, eventId, startCamera]);
  useEffect(() => () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
  }, []);
  // Switching events invalidates the debounce so the same QR can be re-checked,
  // and the tally belongs to one door, not to the session.
  useEffect(() => {
    lastValueRef.current = { value: '', at: 0 };
    holdingRef.current = false;
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    setOutcome(null);
    setHistory([]);
    setTally({ checkedIn: 0, rejected: 0 });
  }, [eventId]);

  const selectedEvent = events.find((event) => event.id === eventId);

  if (events.length === 0) {
    return (
      <Card className="p-8 text-center text-muted">{t.noEvents}</Card>
    );
  }

  return (
    <div className="space-y-4">
      {!hideEventPicker && (
        <Card className="p-5">
          <Field label={t.event}>
            <Select value={eventId} onChange={(e) => setEventId(e.target.value)}>
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {event.title} — {formatDate(event.startsAt, locale)}
                </option>
              ))}
            </Select>
          </Field>
        </Card>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink">{t.camera}</h2>
          <div className="flex items-center gap-2">
            {scanning && torchAvailable && (
              <Button variant="secondary" size="sm" onClick={toggleTorch}>
                {torchOn ? t.lightOff : t.lightOn}
              </Button>
            )}
            {scanning ? (
              <Button variant="secondary" size="sm" onClick={stopCamera}>
                {t.stopCamera}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={startCamera}
                disabled={!selectedEvent}
              >
                {t.startCamera}
              </Button>
            )}
          </div>
        </div>

        <div className={clsx('relative mt-3', scanning ? 'block' : 'hidden')}>
          <video ref={videoRef} muted playsInline className="w-full rounded bg-black/80" />
          {/* Marks the square that is actually decoded, so staff aim at the
              region being read rather than at the whole frame. */}
          <div
            aria-hidden
            className={clsx(
              'pointer-events-none absolute left-1/2 top-1/2 aspect-square -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 transition-colors',
              outcome ? 'border-white/40' : 'border-white/80'
            )}
            // Sized off the height: the frame is landscape, so the shorter side
            // is what bounds the square the decoder samples.
            style={{ height: `${SCAN_CROP_FRACTION * 100}%` }}
          />
        </div>

        {scanning && (
          <div className="mt-3 flex flex-wrap gap-2 text-sm font-bold">
            <span className="rounded bg-green-500/10 px-2 py-1 text-green-700 dark:text-green-400">
              {t.tallyCheckedIn}: {tally.checkedIn}
            </span>
            <span className="rounded bg-red-500/10 px-2 py-1 text-red-700 dark:text-red-400">
              {t.tallyRejected}: {tally.rejected}
            </span>
          </div>
        )}

        {cameraError && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{cameraError}</p>}
      </Card>

      {outcome && (
        <Card className={clsx('border-2 p-5', RESULT_TONES[toneForResult(outcome.result)])}>
          <p className="text-xl font-extrabold text-ink">
            {scanResultTitle(outcome.result, locale)}
          </p>
          <p className="mt-1 text-sm text-body">
            {scanResultMessage(outcome.result, locale, outcome.message)}
          </p>
          {outcome.ticket && (
            <p className="mt-2 text-sm text-body">
              {outcome.ticket.ticketTypeName}
              {outcome.ticket.attendeeName ? ` · ${outcome.ticket.attendeeName}` : ''} ·{' '}
              {outcome.ticket.eventTitle}
            </p>
          )}
          <Button variant="secondary" size="sm" className="mt-3" onClick={releaseHold}>
            {t.scanAnother}
          </Button>
        </Card>
      )}

      {history.length > 0 && (
        <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
          {history.map((entry, index) => (
            <div key={index} className="flex items-center justify-between gap-3 p-3 text-sm">
              <span className="text-muted">{entry.at}</span>
              <span className="min-w-0 flex-1 truncate px-2 text-body">
                {entry.ticket
                  ? `${entry.ticket.ticketTypeName} · ${entry.ticket.attendeeName ?? ''}`
                  : scanResultMessage(entry.result, locale, entry.message)}
              </span>
              <span className={clsx('font-bold', RESULT_TEXT_TONES[toneForResult(entry.result)])}>
                {scanResultTitle(entry.result, locale)}
              </span>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
