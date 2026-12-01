import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AlertTriangle, CheckCircle2, Film, RotateCcw, Sparkles, Upload, Video } from 'lucide-react';
import type { GeoreferencedDetection } from '../lib/georeference';
import type { LanguageCode } from '../lib/i18n';
import { TRANSLATIONS } from '../lib/i18n';
import type { GeminiAssessmentResult } from './PriorityAndAgentsPanel';

interface DroneFeedPanelProps {
  uavLat: number;
  uavLon: number;
  uavHeadingDeg: number;
  detections: GeoreferencedDetection[];
  paused: boolean;
  floodExtentKm2: number;
  lang: LanguageCode;
  onCaptureFrameForAi: (imageBase64: string) => void;
  aiLoading: boolean;
  geminiReport?: GeminiAssessmentResult | null;
  geminiError?: string | null;
  onOpenDispatch?: () => void;
}

const BOX_COLORS = {
  person: '#f59e0b',
  vehicle: '#38bdf8',
  building: '#ffffff',
  damaged: '#ef4444',
};

function drawBeforeAfterCanvas(canvas: HTMLCanvasElement, flooded: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  // Deterministic terrain seed
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

  ctx.fillStyle = '#435e3c';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 650; i++) {
    const v = rand();
    ctx.fillStyle = `hsla(${86 + v * 40}, ${26 + v * 18}%, ${22 + v * 16}%, 0.55)`;
    ctx.fillRect(rand() * w, rand() * h, 6 + rand() * 18, 5 + rand() * 14);
  }

  // City blocks & arterial roads
  ctx.strokeStyle = '#d6d0c0';
  ctx.lineWidth = 5;
  const roads: [number, number, number, number][] = [
    [16, 54, 624, 54],
    [195, 14, 195, 346],
    [435, 14, 435, 346],
    [16, 322, 624, 322],
  ];
  for (const [x1, y1, x2, y2] of roads) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Secondary streets
  ctx.strokeStyle = 'rgba(214, 208, 192, 0.45)';
  ctx.lineWidth = 2;
  for (let x = 75; x < w; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 16);
    ctx.lineTo(x, 344);
    ctx.stroke();
  }

  // Rooftop footprints with shadows
  for (let i = 0; i < 240; i++) {
    const bx = 22 + rand() * 596;
    const by = 22 + rand() * 316;
    const bw = 5 + rand() * 8;
    const bh = 5 + rand() * 7;
    const inFloodBand = by > 118 + 25 * Math.sin(bx / 95) && by < 288 + 16 * Math.sin(bx / 70 + 1);
    if (flooded && inFloodBand && rand() < 0.48) continue;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(bx - bw / 2 + 2, by - bh / 2 + 2, bw, bh);
    ctx.fillStyle = bw > 9.5 ? '#e2dcd0' : rand() < 0.4 ? '#93c5fd' : '#b86f52';
    ctx.fillRect(bx - bw / 2, by - bh / 2, bw, bh);
  }

  // River / Flood surge polygon
  ctx.beginPath();
  for (let x = 0; x <= w; x += 14) {
    const top = flooded ? 116 + 25 * Math.sin(x / 95) : 185 + 12 * Math.sin(x / 95);
    if (x === 0) ctx.moveTo(x, top);
    else ctx.lineTo(x, top);
  }
  for (let x = w; x >= 0; x -= 14) {
    const bot = flooded ? 290 + 16 * Math.sin(x / 70 + 1) : 208 + 12 * Math.sin(x / 95);
    ctx.lineTo(x, bot);
  }
  ctx.closePath();
  ctx.fillStyle = flooded ? 'rgba(28, 92, 130, 0.84)' : 'rgba(34, 96, 138, 0.94)';
  ctx.fill();
  ctx.strokeStyle = flooded ? 'rgba(125, 211, 252, 0.7)' : 'rgba(147, 197, 253, 0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  if (flooded) {
    // Rescue boat beacons on floodwater
    const boats: [number, number][] = [
      [145, 212],
      [310, 192],
      [480, 235],
    ];
    for (const [bx, by] of boats) {
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.ellipse(bx, by, 6, 2.8, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx - 12, by + 3);
      ctx.lineTo(bx - 6, by);
      ctx.stroke();
    }
  }
}

export function DroneFeedPanel({
  uavLat,
  uavLon,
  uavHeadingDeg,
  detections,
  paused,
  floodExtentKm2,
  lang,
  onCaptureFrameForAi,
  aiLoading,
  geminiReport,
  geminiError,
  onOpenDispatch,
}: DroneFeedPanelProps) {
  const t = TRANSLATIONS[lang];
  const droneCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const beforeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const afterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [customVideoUrl, setCustomVideoUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordNote, setRecordNote] = useState<string | null>(null);
  const [sliderPct, setSliderPct] = useState(50);

  const stateRef = useRef({ uavLat, uavLon, uavHeadingDeg, detections, paused });
  stateRef.current = { uavLat, uavLon, uavHeadingDeg, detections, paused };
  const customVideoUrlRef = useRef<string | null>(null);
  customVideoUrlRef.current = customVideoUrl;

  useEffect(() => {
    return () => {
      if (customVideoUrlRef.current) URL.revokeObjectURL(customVideoUrlRef.current);
    };
  }, []);

  // Render Before / After comparison canvases once
  useEffect(() => {
    if (beforeCanvasRef.current) drawBeforeAfterCanvas(beforeCanvasRef.current, false);
    if (afterCanvasRef.current) drawBeforeAfterCanvas(afterCanvasRef.current, true);
  }, []);

  // Annotated UAV onboard canvas feed synchronized with NavIC coordinates (stops RAF cleanly when paused)
  useEffect(() => {
    const canvas = droneCanvasRef.current;
    if (!canvas || customVideoUrl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastDraw = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderFrame = (ts: number) => {
      if (!stateRef.current.paused) {
        rafId = requestAnimationFrame(renderFrame);
      }
      if (lastDraw > 0 && ts - lastDraw < (reducedMotion ? 300 : 80)) return;
      lastDraw = ts;

      const { uavLat: lat, uavLon: lon, uavHeadingDeg: hdg, detections: dets } = stateRef.current;
      const w = canvas.width;
      const h = canvas.height;

      // Synthetic aerial nadir imagery matching current NavIC coordinate neighborhood
      ctx.fillStyle = '#334d39';
      ctx.fillRect(0, 0, w, h);

      const phaseX = ((lon - 80.2) * 1400) % 64;
      const phaseY = ((13.04 - lat) * 1400) % 64;

      // Floodwater channel across frame with subtle water shimmer
      ctx.fillStyle = 'rgba(30, 86, 122, 0.86)';
      ctx.beginPath();
      ctx.moveTo(0, 118 + Math.sin(ts * 0.0005) * 10);
      ctx.bezierCurveTo(220, 92, 420, 206, w, 148);
      ctx.lineTo(w, 294);
      ctx.bezierCurveTo(420, 314, 200, 242, 0, 272);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(125, 211, 252, 0.32)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Road & rooftop grid texture moving smoothly under drone
      ctx.strokeStyle = 'rgba(215, 209, 194, 0.52)';
      ctx.lineWidth = 6;
      for (let gx = -64; gx < w + 64; gx += 160) {
        ctx.beginPath();
        ctx.moveTo(gx - phaseX, 0);
        ctx.lineTo(gx - phaseX, h);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1;
      for (let gy = -64; gy < h + 64; gy += 64) {
        ctx.beginPath();
        ctx.moveTo(0, gy + phaseY);
        ctx.lineTo(w, gy + phaseY);
        ctx.stroke();
      }

      // Project recent detections within ~550m of UAV nadir onto video frame
      const near = dets.filter(
        (d) => Math.abs(d.lat - lat) < 0.0052 && Math.abs(d.lon - lon) < 0.0072,
      );

      ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
      for (const d of near.slice(-14)) {
        const bx = w / 2 + ((d.lon - lon) / 0.0072) * (w / 2);
        const by = h / 2 - ((d.lat - lat) / 0.0052) * (h / 2);
        const half = d.cls === 'person' ? 14 : d.cls === 'vehicle' ? 20 : 24;
        const color = d.damaged ? BOX_COLORS.damaged : BOX_COLORS[d.cls];

        if (d.cls === 'building') {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
          ctx.fillRect(bx - 11, by - 9, 26, 22);
          ctx.fillStyle = d.damaged ? '#991b1b' : '#e2e8f0';
          ctx.fillRect(bx - 13, by - 11, 26, 22);
        } else if (d.cls === 'vehicle') {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(bx - 10, by - 5, 20, 10);
        } else {
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Crisp tactical corner-bracket bounding box
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        const cl = 8;
        ctx.beginPath();
        ctx.moveTo(bx - half, by - half + cl);
        ctx.lineTo(bx - half, by - half);
        ctx.lineTo(bx - half + cl, by - half);
        ctx.moveTo(bx + half - cl, by - half);
        ctx.lineTo(bx + half, by - half);
        ctx.lineTo(bx + half, by - half + cl);
        ctx.moveTo(bx - half, by + half - cl);
        ctx.lineTo(bx - half, by + half);
        ctx.lineTo(bx - half + cl, by + half);
        ctx.moveTo(bx + half - cl, by + half);
        ctx.lineTo(bx + half, by + half);
        ctx.lineTo(bx + half, by + half - cl);
        ctx.stroke();

        const label = `${d.damaged ? 'damaged' : d.cls} ${Math.round(d.confidence * 100)}%`;
        const tw = ctx.measureText(label).width + 8;
        ctx.fillStyle = color;
        ctx.fillRect(bx - half, by - half - 18, tw, 18);
        ctx.fillStyle = '#0f172a';
        ctx.fillText(label, bx - half + 4, by - half - 5);
      }

      // HUD Crosshair & Telemetry Scrim
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(w / 2 - 12, h / 2);
      ctx.lineTo(w / 2 + 12, h / 2);
      ctx.moveTo(w / 2, h / 2 - 12);
      ctx.lineTo(w / 2, h / 2 + 12);
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(0, 0, w, 30);
      ctx.fillRect(0, h - 30, w, 30);

      if (Math.floor(ts / 600) % 2 === 0 && !stateRef.current.paused) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(16, 15, 5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillText('ONBOARD EDGE CV · NAVIC L5+S', 28, 19);
      ctx.textAlign = 'right';
      ctx.fillText(new Date().toLocaleTimeString([], { hour12: false }), w - 12, 19);

      ctx.textAlign = 'left';
      ctx.fillText(
        `ALT 90m  HDG ${hdg}°  NAVIC ${lat.toFixed(5)}N ${lon.toFixed(5)}E`,
        12,
        h - 11,
      );
      ctx.textAlign = 'right';
      ctx.fillText(`${near.length} in FOV`, w - 12, h - 11);
      ctx.textAlign = 'left';
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [customVideoUrl, paused]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setUploadError('Please select a valid video file (MP4, WebM, or MOV).');
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setUploadError('Selected video exceeds the 100 MB onboard limit.');
      return;
    }
    setUploadError(null);
    if (customVideoUrl) URL.revokeObjectURL(customVideoUrl);
    setCustomVideoUrl(URL.createObjectURL(file));
  };

  const handleRecordAnnotatedClip = () => {
    const canvas = droneCanvasRef.current;
    if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      setRecordNote('Annotated clip recording requires MediaRecorder support in this browser.');
      return;
    }
    setIsRecording(true);
    setRecordNote('Recording 4s annotated UAV clip (.webm)...');
    const stream = canvas.captureStream(20);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `navic-annotated-uav-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setIsRecording(false);
      setRecordNote('Annotated UAV clip downloaded (.webm).');
    };
    recorder.start();
    setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop();
    }, 4000);
  };

  const handleAnalyzeSnapshot = () => {
    if (!droneCanvasRef.current) return;
    const dataUrl = droneCanvasRef.current.toDataURL('image/png');
    onCaptureFrameForAi(dataUrl);
  };

  const latestRecords = detections.slice(-6).reverse();

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            {t.droneVideo}
          </h2>
          <span className="text-xs font-mono-num text-[var(--ink-muted)]">
            24 mm · 1920×1080 · Edge YOLOv8n-INT8
          </span>
        </div>

        <div className="relative overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-slate-950">
          {customVideoUrl ? (
            <video
              src={customVideoUrl}
              controls
              autoPlay
              playsInline
              aria-label="Uploaded local drone video playback"
              className="aspect-video w-full object-cover"
            />
          ) : (
            <canvas
              ref={droneCanvasRef}
              width={640}
              height={360}
              data-testid="drone-video-canvas"
              className="block aspect-video w-full"
              aria-label="Annotated UAV video feed displaying bounding boxes and NavIC telemetry"
            />
          )}
        </div>

        {uploadError && (
          <div role="alert" className="mt-2 text-xs font-medium text-[var(--accent-alert)]">
            {uploadError}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] whitespace-nowrap cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Play local video
          </button>

          {customVideoUrl && (
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(customVideoUrl);
                setCustomVideoUrl(null);
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Return to live UAV feed
            </button>
          )}

          {!customVideoUrl && (
            <>
              <button
                type="button"
                onClick={handleAnalyzeSnapshot}
                disabled={aiLoading}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--accent-hydro)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {aiLoading ? 'Analyzing frame...' : 'Assess frame with Gemini AI'}
              </button>

              <button
                type="button"
                onClick={handleRecordAnnotatedClip}
                disabled={isRecording}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <Video className="h-3.5 w-3.5" aria-hidden="true" />
                {isRecording ? 'Recording clip...' : 'Export Annotated Clip'}
              </button>
            </>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Choose local drone video file"
          />
        </div>

        <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
          <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Live detections are projected from UAV NavIC pose into ground coordinates in real time.
        </p>

        {recordNote && (
          <p aria-live="polite" className="mt-1.5 text-xs font-medium text-[var(--accent-hydro)]">
            {recordNote}
          </p>
        )}

        {geminiError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--accent-alert)]/40 bg-[var(--bg-subtle)] p-2.5 text-xs text-[var(--accent-alert)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{geminiError}</span>
          </div>
        )}

        {geminiReport && (
          <div
            aria-live="polite"
            className="mt-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 text-xs space-y-1.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-[var(--ink-primary)]">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-ok)]" aria-hidden="true" />
                Frame Assessment ({geminiReport.model})
              </span>
              {onOpenDispatch && (
                <button
                  type="button"
                  onClick={onOpenDispatch}
                  className="text-xs font-semibold text-[var(--accent-hydro)] hover:underline cursor-pointer"
                >
                  Open Dispatch Plan
                </button>
              )}
            </div>
            <p className="text-[var(--ink-primary)]">{geminiReport.imageInterpretation}</p>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            {t.beforeAfter}
          </h2>
          <span className="text-xs font-mono-num text-[var(--ink-muted)]">
            Multi-temporal EOS-04 / Optical · {sliderPct}% split
          </span>
        </div>

        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-slate-900">
          <canvas
            ref={beforeCanvasRef}
            width={640}
            height={360}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <canvas
            ref={afterCanvasRef}
            width={640}
            height={360}
            style={{ clipPath: `inset(0 0 0 ${sliderPct}%)` }}
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div
            style={{ left: `${sliderPct}%` }}
            className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
            aria-hidden="true"
          />
          <span className="absolute top-2.5 left-2.5 rounded bg-slate-950/80 px-2 py-0.5 text-xs font-semibold text-white">
            {t.before}
          </span>
          <span className="absolute top-2.5 right-2.5 rounded bg-slate-950/80 px-2 py-0.5 text-xs font-semibold text-white">
            {t.after}
          </span>
        </div>

        <div className="mt-3">
          <label htmlFor="before-after-slider" className="sr-only">
            Drag to compare flood extent before and after event
          </label>
          <input
            id="before-after-slider"
            type="range"
            min={0}
            max={100}
            value={sliderPct}
            onChange={(e) => setSliderPct(Number(e.target.value))}
            className="w-full accent-[var(--accent-hydro)] cursor-pointer"
          />
        </div>

        <p className="mt-2 text-xs text-[var(--ink-muted)] font-mono-num">
          Flood inundation covers <strong className="text-[var(--ink-primary)]">{floodExtentKm2.toFixed(1)} km²</strong>, up
          from 1.1 km² baseline river channel.
        </p>
      </div>
    </section>

      {/* Georeferenced Detection Records Table */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ink-primary)]">
            Latest Georeferenced Detection Records
          </h3>
          <span className="text-xs font-mono-num text-[var(--ink-muted)]">
            Object Class · Bounding Box (px) · NavIC WGS84 · Error Target ≤ 10 m
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs font-mono-num">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[var(--ink-muted)]">
                <th className="py-1.5 pr-3">ID</th>
                <th className="py-1.5 pr-3">Class</th>
                <th className="py-1.5 pr-3">Bounding Box [u, v, w, h]</th>
                <th className="py-1.5 pr-3">WGS84 Location</th>
                <th className="py-1.5 pr-3 text-right">Error (m)</th>
                <th className="py-1.5 text-right">Timestamp (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {latestRecords.map((rec) => (
                <tr key={rec.id} className="border-b border-[var(--border-hairline)]/60 last:border-0">
                  <td className="py-1.5 pr-3 font-semibold text-[var(--ink-primary)]">{rec.id}</td>
                  <td className="py-1.5 pr-3 font-sans font-medium text-[var(--ink-primary)]">
                    {rec.damaged ? 'Damaged building' : rec.cls}
                  </td>
                  <td className="py-1.5 pr-3 text-[var(--ink-muted)]">
                    [{rec.bboxPx.join(', ')}]
                  </td>
                  <td className="py-1.5 pr-3 text-[var(--ink-primary)]">
                    {rec.lat.toFixed(5)}°N, {rec.lon.toFixed(5)}°E
                  </td>
                  <td
                    className={`py-1.5 pr-3 text-right font-semibold ${
                      rec.errorMeters <= 10 ? 'text-[var(--accent-ok)]' : 'text-[var(--accent-alert)]'
                    }`}
                  >
                    {rec.errorMeters.toFixed(1)} m
                  </td>
                  <td className="py-1.5 text-right text-[var(--ink-muted)]">
                    {rec.timestamp.slice(11, 19)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
