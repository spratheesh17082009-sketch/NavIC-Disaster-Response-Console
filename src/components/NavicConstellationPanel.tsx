import { useState } from 'react';
import { Compass, Crosshair, Satellite } from 'lucide-react';
import type { AccuracyMetrics, GeoreferencedDetection } from '../lib/georeference';
import type { NavicFixTelemetry } from '../lib/navic';
import type { LanguageCode } from '../lib/i18n';
import { TRANSLATIONS } from '../lib/i18n';

interface NavicConstellationPanelProps {
  navicFix: NavicFixTelemetry;
  accuracy: AccuracyMetrics;
  recentErrors: number[];
  detections: GeoreferencedDetection[];
  floodHistory: number[];
  edgeStats: {
    fps: number;
    latencyMs: number;
    gpuPct: number;
    frames: number;
    tempC: number;
    uptime: string;
  };
  uavLat: number;
  uavLon: number;
  uavHeadingDeg: number;
  lang: LanguageCode;
}

export function NavicConstellationPanel({
  navicFix,
  accuracy,
  recentErrors,
  detections,
  floodHistory,
  edgeStats,
  uavLat,
  uavLon,
  uavHeadingDeg,
  lang,
}: NavicConstellationPanelProps) {
  const t = TRANSLATIONS[lang];
  const [testPixelU, setTestPixelU] = useState(960);
  const [testPixelV, setTestPixelV] = useState(540);
  const [testPitch, setTestPitch] = useState(-4);
  const [projectedCoords, setProjectedCoords] = useState<{
    lat: number;
    lon: number;
    groundEastM: number;
    groundNorthM: number;
  } | null>(null);
  const [projLoading, setProjLoading] = useState(false);

  const runGeorefProbe = async () => {
    setProjLoading(true);
    try {
      const res = await fetch('/api/georeference', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uPx: testPixelU,
          vPx: testPixelV,
          pose: {
            latDeg: uavLat,
            lonDeg: uavLon,
            altAglMeters: 90,
            rollDeg: 1.2,
            pitchDeg: testPitch,
            yawDeg: uavHeadingDeg,
          },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setProjectedCoords(data);
      }
    } finally {
      setProjLoading(false);
    }
  };

  // Detection breakdown donut math
  let ppl = 0;
  let veh = 0;
  let bldClean = 0;
  let bldDam = 0;
  for (const d of detections) {
    if (d.damaged) bldDam++;
    else if (d.cls === 'person') ppl++;
    else if (d.cls === 'vehicle') veh++;
    else bldClean++;
  }
  const donutVals = [
    { label: t.personFound, count: ppl, color: '#d97706' },
    { label: t.vehicleFound, count: veh, color: '#0284c7' },
    { label: t.buildingLabel, count: bldClean, color: '#64748b' },
    { label: t.damagedBuilding, count: bldDam, color: '#c93a22' },
  ];
  const totalDet = detections.length || 1;
  const circ = 2 * Math.PI * 38;
  let arcOffset = 0;

  // Flood sparkline points
  const minF = floodHistory.length ? Math.min(...floodHistory) - 0.2 : 11;
  const maxF = floodHistory.length ? Math.max(...floodHistory) + 0.2 : 14;
  const sparkPoints = floodHistory
    .map((v, i) => {
      const x = floodHistory.length > 1 ? (i * 280) / (floodHistory.length - 1) : 0;
      const y = 44 - ((v - minF) / Math.max(0.1, maxF - minF)) * 38;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Left: NavIC Constellation Skyplot & Georeferencing Accuracy */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--ink-primary)]">
              <Satellite className="h-4.5 w-4.5 text-[var(--accent-hydro)]" aria-hidden="true" />
              {t.navicTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              {navicFix.region} · {navicFix.activeBands.join(' + ')}
            </p>
          </div>
          <span
            className={`text-xs font-semibold font-mono-num ${
              navicFix.dualFreqLock ? 'text-[var(--accent-ok)]' : 'text-[var(--accent-amber)]'
            }`}
          >
            {navicFix.dualFreqLock ? 'L5+S Dual-Freq Lock' : 'Single-Freq Lock'}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-[170px_minmax(0,1fr)] items-center">
          {/* Polar Skyplot of NavIC Satellites */}
          <svg
            viewBox="0 0 180 180"
            className="mx-auto h-[170px] w-[170px]"
            role="img"
            aria-label="NavIC satellite elevation and azimuth skyplot"
          >
            <circle cx="90" cy="90" r="76" fill="var(--bg-subtle)" stroke="var(--border-hairline)" />
            <circle cx="90" cy="90" r="50" fill="none" stroke="var(--border-hairline)" strokeDasharray="3 3" />
            <circle cx="90" cy="90" r="25" fill="none" stroke="var(--border-hairline)" strokeDasharray="3 3" />
            <line x1="90" y1="14" x2="90" y2="166" stroke="var(--border-hairline)" />
            <line x1="14" y1="90" x2="166" y2="90" stroke="var(--border-hairline)" />
            <text x="90" y="11" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--ink-muted)">
              N
            </text>
            <text x="172" y="93" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--ink-muted)">
              E
            </text>
            <text x="90" y="177" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--ink-muted)">
              S
            </text>
            <text x="8" y="93" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--ink-muted)">
              W
            </text>

            {navicFix.observations.map((obs) => {
              const r = ((90 - Math.max(0, obs.elevationDeg)) / 90) * 76;
              const azRad = (obs.azimuthDeg * Math.PI) / 180;
              const sx = 90 + r * Math.sin(azRad);
              const sy = 90 - r * Math.cos(azRad);
              const labelDy = obs.prn === 'I10' ? -8 : obs.prn === 'I07' ? 11 : 3;
              const labelDx = obs.prn === 'I10' || obs.prn === 'I07' ? -18 : 7;
              return (
                <g key={obs.prn}>
                  <circle
                    cx={sx}
                    cy={sy}
                    r={obs.orbitType === 'GEO' ? 5 : 4.5}
                    fill={obs.usedInFix ? '#0369a1' : '#94a3b8'}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                  <text
                    x={sx + labelDx}
                    y={sy + labelDy}
                    fontSize="8.5"
                    fontWeight="700"
                    fill="var(--ink-primary)"
                  >
                    {obs.prn}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Compact NavIC Metrics & Satellite List */}
          <div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg bg-[var(--bg-subtle)] p-2">
                <span className="block text-[var(--ink-muted)]">HDOP / PDOP</span>
                <strong className="font-mono-num text-sm text-[var(--ink-primary)]">
                  {navicFix.hdop} / {navicFix.pdop}
                </strong>
              </div>
              <div className="rounded-lg bg-[var(--bg-subtle)] p-2">
                <span className="block text-[var(--ink-muted)]">NavIC CEP</span>
                <strong className="font-mono-num text-sm text-[var(--accent-ok)]">
                  {navicFix.estimatedCepMeters} m
                </strong>
              </div>
              <div className="rounded-lg bg-[var(--bg-subtle)] p-2">
                <span className="block text-[var(--ink-muted)]">SVs Active</span>
                <strong className="font-mono-num text-sm text-[var(--ink-primary)]">
                  {navicFix.satellitesUsed} / {navicFix.satellitesTracked}
                </strong>
              </div>
            </div>

            <div className="mt-2.5 overflow-x-auto">
              <table className="w-full text-left text-xs font-mono-num">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] text-[var(--ink-muted)]">
                    <th className="py-1 pr-2 font-semibold">SV</th>
                    <th className="py-1 pr-2 font-semibold">Orbit</th>
                    <th className="py-1 pr-2 font-semibold">El / Az</th>
                    <th className="py-1 pr-2 font-semibold">C/N0</th>
                    <th className="py-1 font-semibold">Bands</th>
                  </tr>
                </thead>
                <tbody>
                  {navicFix.observations.map((obs) => (
                    <tr
                      key={obs.prn}
                      className="border-b border-[var(--border-hairline)]/60 last:border-0"
                    >
                      <td className="py-1 pr-2 font-semibold text-[var(--ink-primary)]">
                        {obs.name}
                      </td>
                      <td className="py-1 pr-2 text-[var(--ink-muted)]">{obs.orbitType}</td>
                      <td className="py-1 pr-2">
                        {obs.elevationDeg}° / {obs.azimuthDeg}°
                      </td>
                      <td className="py-1 pr-2">{obs.cn0DbHz} dB</td>
                      <td className="py-1 text-[var(--accent-hydro)]">{obs.bands.join('+')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Georeferencing Accuracy Gauge */}
        <div className="mt-4 border-t border-[var(--border-hairline)] pt-3">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--ink-primary)]">{t.accuracyTitle}</h3>
              <div className="mt-0.5 flex items-baseline gap-2.5">
                <span className="font-display text-2xl font-extrabold font-mono-num text-[var(--ink-primary)]">
                  {accuracy.meanErrorM.toFixed(1)} m
                </span>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    accuracy.meetsTarget ? 'text-[var(--accent-ok)]' : 'text-[var(--accent-alert)]'
                  }`}
                >
                  {accuracy.meetsTarget ? 'Within <= 10 m target' : 'Exceeds 10 m target'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap shrink-0 gap-4 text-xs font-mono-num">
              <div className="whitespace-nowrap">
                <span className="block text-[var(--ink-muted)]">Median</span>
                <strong>{accuracy.medianErrorM.toFixed(1)} m</strong>
              </div>
              <div className="whitespace-nowrap">
                <span className="block text-[var(--ink-muted)]">P95</span>
                <strong>{accuracy.p95ErrorM.toFixed(1)} m</strong>
              </div>
              <div className="whitespace-nowrap">
                <span className="block text-[var(--ink-muted)]">RMSE</span>
                <strong>{accuracy.rmseMeters.toFixed(1)} m</strong>
              </div>
              <div className="whitespace-nowrap">
                <span className="block text-[var(--ink-muted)]">Within 10 m</span>
                <strong>{accuracy.within10mPct}%</strong>
              </div>
            </div>
          </div>

          <div className="relative mt-2 h-2.5 w-full rounded-full bg-[var(--bg-subtle)]">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${Math.min(100, (accuracy.meanErrorM / 20) * 100)}%`,
                backgroundColor: accuracy.meetsTarget ? 'var(--accent-ok)' : 'var(--accent-alert)',
              }}
            />
            <div
              className="absolute -top-1 -bottom-1 left-1/2 w-0.5 bg-[var(--ink-primary)]"
              title="10 m Target Threshold"
            />
          </div>

          <svg
            viewBox="0 0 320 68"
            className="mt-2.5 h-16 w-full"
            role="img"
            aria-label="Positional error distribution of last 40 detections against 10 m target"
          >
            <line
              x1="0"
              x2="320"
              y1="34"
              y2="34"
              stroke="var(--ink-muted)"
              strokeDasharray="4 3"
              strokeWidth="1"
            />
            {recentErrors.slice(-40).map((err, idx) => {
              const barH = Math.min(66, (err / 20) * 66);
              return (
                <rect
                  key={idx}
                  x={idx * 8}
                  y={68 - barH}
                  width="6"
                  height={barH}
                  rx="1"
                  fill={err > 10 ? 'var(--accent-alert)' : 'var(--accent-hydro)'}
                />
              );
            })}
          </svg>
        </div>
      </div>

      {/* Right: Detections Breakdown + Edge Pipeline + Interactive Camera Intrinsics Probe */}
      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            Detection Breakdown &amp; Flood Trend
          </h2>

          <div className="mt-3 flex flex-wrap items-center gap-5">
            <svg
              viewBox="0 0 100 100"
              className="h-28 w-28 shrink-0"
              role="img"
              aria-label="Share of detections by object class"
            >
              {donutVals.map((item) => {
                const len = (item.count / totalDet) * circ;
                const el = (
                  <circle
                    key={item.label}
                    r="38"
                    cx="50"
                    cy="50"
                    fill="none"
                    stroke={item.color}
                    strokeWidth="14"
                    strokeDasharray={`${len} ${circ - len}`}
                    strokeDashoffset={-arcOffset}
                    transform="rotate(-90 50 50)"
                  />
                );
                arcOffset += len;
                return el;
              })}
              <text
                x="50"
                y="55"
                textAnchor="middle"
                fontSize="16"
                fontWeight="800"
                fill="var(--ink-primary)"
              >
                {detections.length}
              </text>
            </svg>

            <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 text-xs">
              {donutVals.map((item) => (
                <div key={item.label} className="flex items-center gap-2">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="text-[var(--ink-muted)]">{item.label}:</span>
                  <strong className="font-mono-num text-[var(--ink-primary)]">{item.count}</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--ink-primary)]">
                Flood Extent Trend (km²)
              </span>
              <span className="font-mono-num text-[var(--ink-muted)]">
                {floodHistory[floodHistory.length - 1]?.toFixed(1) ?? '11.8'} km²
              </span>
            </div>
            <svg
              viewBox="0 0 280 48"
              className="h-12 w-full rounded bg-[var(--bg-subtle)] p-1"
              role="img"
              aria-label="Flood extent sparkline"
            >
              {sparkPoints && (
                <polyline
                  fill="none"
                  stroke="var(--accent-hydro)"
                  strokeWidth="2.5"
                  points={sparkPoints}
                />
              )}
            </svg>
          </div>
        </div>

        {/* Edge Inference Pipeline Stats */}
        <div className="border-t border-[var(--border-hairline)] pt-3">
          <h3 className="text-sm font-bold text-[var(--ink-primary)]">{t.edgePipeline}</h3>
          <div className="mt-2 grid grid-cols-3 gap-2 text-xs sm:grid-cols-6">
            <div className="rounded bg-[var(--bg-subtle)] p-2">
              <span className="block text-[var(--ink-muted)]">FPS</span>
              <strong className="font-mono-num text-sm">{edgeStats.fps}</strong>
            </div>
            <div className="rounded bg-[var(--bg-subtle)] p-2">
              <span className="block text-[var(--ink-muted)]">Latency</span>
              <strong className="font-mono-num text-sm">{edgeStats.latencyMs} ms</strong>
            </div>
            <div className="rounded bg-[var(--bg-subtle)] p-2">
              <span className="block text-[var(--ink-muted)]">GPU Load</span>
              <strong className="font-mono-num text-sm">{edgeStats.gpuPct}%</strong>
            </div>
            <div className="rounded bg-[var(--bg-subtle)] p-2">
              <span className="block text-[var(--ink-muted)]">Frames</span>
              <strong className="font-mono-num text-sm">{edgeStats.frames}</strong>
            </div>
            <div className="rounded bg-[var(--bg-subtle)] p-2">
              <span className="block text-[var(--ink-muted)]">Temp</span>
              <strong className="font-mono-num text-sm">{edgeStats.tempC}°C</strong>
            </div>
            <div className="rounded bg-[var(--bg-subtle)] p-2">
              <span className="block text-[var(--ink-muted)]">Uptime</span>
              <strong className="font-mono-num text-sm">{edgeStats.uptime}</strong>
            </div>
          </div>
        </div>

        {/* Interactive Camera Intrinsics + NavIC Ray-Ground Georeferencing Probe */}
        <div className="border-t border-[var(--border-hairline)] pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink-primary)]">
              <Crosshair className="h-4 w-4 text-[var(--accent-hydro)]" aria-hidden="true" />
              Camera Intrinsics Ray-Ground Probe
            </h3>
            <button
              type="button"
              onClick={runGeorefProbe}
              disabled={projLoading}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md bg-[var(--ink-primary)] px-3 py-1 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-90 whitespace-nowrap cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              {projLoading ? 'Projecting...' : 'Project Pixel to NavIC WGS84'}
            </button>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
            <label className="block">
              <span className="text-[var(--ink-muted)]">Pixel U (0–1920)</span>
              <input
                type="number"
                min={0}
                max={1920}
                value={testPixelU}
                onChange={(e) => setTestPixelU(Number(e.target.value))}
                className="mt-1 w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 font-mono-num"
              />
            </label>
            <label className="block">
              <span className="text-[var(--ink-muted)]">Pixel V (0–1080)</span>
              <input
                type="number"
                min={0}
                max={1080}
                value={testPixelV}
                onChange={(e) => setTestPixelV(Number(e.target.value))}
                className="mt-1 w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 font-mono-num"
              />
            </label>
            <label className="block">
              <span className="text-[var(--ink-muted)]">Pitch (deg)</span>
              <input
                type="number"
                min={-35}
                max={35}
                value={testPitch}
                onChange={(e) => setTestPitch(Number(e.target.value))}
                className="mt-1 w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 font-mono-num"
              />
            </label>
          </div>

          {projectedCoords && (
            <p className="mt-2 rounded bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-mono-num text-[var(--ink-primary)]">
              Projected Ground Target: <strong>{projectedCoords.lat.toFixed(6)}°N</strong>,{' '}
              <strong>{projectedCoords.lon.toFixed(6)}°E</strong> · Offset ({projectedCoords.groundEastM} m E,{' '}
              {projectedCoords.groundNorthM} m N)
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
