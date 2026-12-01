import { useState } from 'react';
import { Radio, Radar, Satellite } from 'lucide-react';
import type { NavicFixTelemetry } from '../lib/navic';
import type { MapBackgroundMode } from './NavicMap';

interface MissionVisualStripProps {
  uavLat: number;
  uavLon: number;
  uavHeadingDeg: number;
  navicFix: NavicFixTelemetry;
  floodExtentKm2: number;
  floodedRoadCount: number;
  onSwitchToSar: (mode: MapBackgroundMode) => void;
}

export function MissionVisualStrip({
  uavLat,
  uavLon,
  uavHeadingDeg,
  navicFix,
  floodExtentKm2,
  floodedRoadCount,
  onSwitchToSar,
}: MissionVisualStripProps) {
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const markError = (key: string) => setImgErrors((prev) => ({ ...prev, [key]: true }));

  return (
    <section
      aria-label="Multi-source disaster reconnaissance feeds"
      className="grid grid-cols-1 gap-4 md:grid-cols-3"
    >
      {/* Card 1: UAV Tactical Reconnaissance */}
      <article className="group relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-slate-950 text-white">
        <div className="relative aspect-[16/9] w-full overflow-hidden">
          {!imgErrors.uav ? (
            <img
              src="/src/assets/images/uav_recon_drone_1796101293388.jpg"
              alt="Autonomous disaster-response quadcopter UAV with stabilized optical-thermal gimbal hovering over flooded urban terrain"
              referrerPolicy="no-referrer"
              onError={() => markError('uav')}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 via-sky-950 to-slate-900 p-4">
              <Radio className="h-10 w-10 text-amber-400" aria-hidden="true" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/45 to-slate-950/20" />

          {/* Dynamic SVG Artificial Horizon & Gimbal Reticle */}
          <svg
            viewBox="0 0 120 48"
            className="pointer-events-none absolute top-3 right-3 h-10 w-24 opacity-90"
            aria-hidden="true"
          >
            <rect x="1" y="1" width="118" height="46" rx="4" fill="rgba(15,23,42,0.72)" stroke="rgba(245,158,11,0.55)" />
            <line x1="14" y1="24" x2="46" y2="24" stroke="#f59e0b" strokeWidth="1.5" />
            <line x1="74" y1="24" x2="106" y2="24" stroke="#f59e0b" strokeWidth="1.5" />
            <circle cx="60" cy="24" r="6" fill="none" stroke="#38bdf8" strokeWidth="1.5" />
            <text x="60" y="13" textAnchor="middle" fontSize="8" fontFamily="monospace" fill="#e2e8f0">
              HDG {uavHeadingDeg}°
            </text>
          </svg>

          <div className="absolute inset-x-0 bottom-0 p-3.5">
            <div className="text-xs font-medium text-amber-300 font-mono-num">
              UAV-01 Edge Recon · 90 m AGL
            </div>
            <h2 className="mt-0.5 text-base font-bold leading-snug text-white">
              Onboard Optical &amp; Thermal Corridor Sweep
            </h2>
            <p className="mt-1 text-xs text-slate-200 font-mono-num">
              {uavLat.toFixed(5)}°N, {uavLon.toFixed(5)}°E · YOLOv8n-INT8 Active
            </p>
          </div>
        </div>
      </article>

      {/* Card 2: ISRO NavIC Space Constellation */}
      <article className="group relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-slate-950 text-white">
        <div className="relative aspect-[16/9] w-full overflow-hidden">
          {!imgErrors.navic ? (
            <img
              src="/src/assets/images/navic_orbit_sat_1796101293744.jpg"
              alt="Indian regional navigation satellite in geosynchronous orbit above the Indian subcontinent"
              referrerPolicy="no-referrer"
              onError={() => markError('navic')}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 p-4">
              <Satellite className="h-10 w-10 text-sky-400" aria-hidden="true" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/45 to-slate-950/20" />

          {/* Animated Dual-Frequency Signal Arc Graphic */}
          <svg
            viewBox="0 0 80 48"
            className="pointer-events-none absolute top-3 right-3 h-10 w-16"
            aria-hidden="true"
          >
            <circle cx="64" cy="14" r="3.5" fill="#f59e0b" />
            <path
              d="M52 22 A 16 16 0 0 1 64 28"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="1.8"
              className="dispatch-pulse-anim"
            />
            <path
              d="M44 26 A 24 24 0 0 1 64 36"
              fill="none"
              stroke="#34d399"
              strokeWidth="1.6"
              className="dispatch-pulse-anim"
            />
          </svg>

          <div className="absolute inset-x-0 bottom-0 p-3.5">
            <div className="text-xs font-medium text-sky-300 font-mono-num">
              ISRO NavIC (IRNSS) · {navicFix.satellitesUsed}/{navicFix.satellitesTracked} SVs Locked
            </div>
            <h2 className="mt-0.5 text-base font-bold leading-snug text-white">
              Dual-Band L5 + S Regional Positioning
            </h2>
            <p className="mt-1 text-xs text-slate-200 font-mono-num">
              HDOP {navicFix.hdop} · CEP {navicFix.estimatedCepMeters} m · Iono Corrected
            </p>
          </div>
        </div>
      </article>

      {/* Card 3: EOS-04 SAR Flood Intelligence */}
      <article className="group relative overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-slate-950 text-white">
        <div className="relative aspect-[16/9] w-full overflow-hidden">
          {!imgErrors.sar ? (
            <img
              src="/src/assets/images/sar_flood_radar_1796101294066.jpg"
              alt="Synthetic Aperture Radar satellite flood backscatter map highlighting submerged delta channels"
              referrerPolicy="no-referrer"
              onError={() => markError('sar')}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 p-4">
              <Radar className="h-10 w-10 text-teal-400" aria-hidden="true" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/50 to-slate-950/20" />

          <button
            type="button"
            onClick={() => {
              onSwitchToSar('sar');
              document.getElementById('map-section')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="absolute top-3 right-3 rounded-md border border-sky-400/50 bg-slate-950/80 px-2.5 py-1 text-xs font-semibold text-sky-200 hover:bg-sky-900/80 cursor-pointer whitespace-nowrap"
          >
            Inspect SAR Layer
          </button>

          <div className="absolute inset-x-0 bottom-0 p-3.5">
            <div className="text-xs font-medium text-teal-300 font-mono-num">
              All-Weather C-Band SAR · {floodedRoadCount} Corridors Cut Off
            </div>
            <h2 className="mt-0.5 text-base font-bold leading-snug text-white">
              Cloud-Penetrating Flood Inundation Mask
            </h2>
            <p className="mt-1 text-xs text-slate-200 font-mono-num">
              {floodExtentKm2.toFixed(1)} km² submerged · +{(floodExtentKm2 - 1.1).toFixed(1)} km² surge
            </p>
          </div>
        </div>
      </article>
    </section>
  );
}
