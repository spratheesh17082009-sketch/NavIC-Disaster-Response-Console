import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import type { GeoreferencedDetection } from '../lib/georeference';
import type { NavicFixTelemetry } from '../lib/navic';
import {
  FACILITIES,
  FLOOD_EXTENT_POLYGON,
  MAP_CENTER,
  ROAD_SEGMENTS,
  type RankedZone,
} from '../lib/planner';
import type { LanguageCode } from '../lib/i18n';
import { TRANSLATIONS } from '../lib/i18n';

export type MapBackgroundMode = 'map' | 'sat' | 'sar';

export type LegendLayerKey =
  | 'person'
  | 'vehicle'
  | 'building'
  | 'damaged'
  | 'froad'
  | 'hosp'
  | 'shel'
  | 'base'
  | 'top'
  | 'zone'
  | 'route'
  | 'drone';

type SymbolKind =
  | 'person'
  | 'vehicle'
  | 'building'
  | 'damaged'
  | 'floodWater'
  | 'floodRoad'
  | 'openRoad'
  | 'hosp'
  | 'shel'
  | 'base'
  | 'topZone'
  | 'otherZone'
  | 'route'
  | 'drone';

interface NavicMapProps {
  mode: MapBackgroundMode;
  onModeChange: (mode: MapBackgroundMode) => void;
  zones: RankedZone[];
  selectedZoneId: string | null;
  onSelectZone: (zoneId: string) => void;
  routeCoords: [number, number][];
  detections: GeoreferencedDetection[];
  uavLat: number;
  uavLon: number;
  uavHeadingDeg: number;
  uavTrail: [number, number][];
  navicFix: NavicFixTelemetry;
  hiddenLayers: Set<LegendLayerKey>;
  onToggleLayer: (key: LegendLayerKey) => void;
  lang: LanguageCode;
  highContrast: boolean;
}

function LegendSymbol({ kind }: { kind: SymbolKind }) {
  switch (kind) {
    case 'person':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" fill="#d97706" stroke="#0f172a" strokeWidth="1.6" />
        </svg>
      );
    case 'vehicle':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 1.5L14.5 8L8 14.5L1.5 8Z" fill="#0284c7" stroke="#0f172a" strokeWidth="1.6" />
        </svg>
      );
    case 'building':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="2.5" y="2.5" width="11" height="11" fill="#ffffff" stroke="#0f172a" strokeWidth="1.6" />
        </svg>
      );
    case 'damaged':
      return (
        <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
          <rect x="2" y="2" width="14" height="14" fill="#c93a22" stroke="#0f172a" strokeWidth="1.6" />
          <path d="M5 5L13 13M13 5L5 13" stroke="#ffffff" strokeWidth="1.8" />
        </svg>
      );
    case 'floodWater':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="#bae6fd" stroke="#0369a1" strokeWidth="1.5" />
        </svg>
      );
    case 'floodRoad':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M1 8H15" stroke="#c93a22" strokeWidth="3" strokeDasharray="3 2" />
        </svg>
      );
    case 'openRoad':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M1 8H15" stroke="#475569" strokeWidth="3" />
        </svg>
      );
    case 'hosp':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="7" fill="#15803d" />
          <text x="8" y="11.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#ffffff">
            H
          </text>
        </svg>
      );
    case 'shel':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="7" fill="#6d28d9" />
          <text x="8" y="11.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#ffffff">
            S
          </text>
        </svg>
      );
    case 'base':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="7" fill="#0f172a" />
          <text x="8" y="11.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#ffffff">
            R
          </text>
        </svg>
      );
    case 'topZone':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="6" fill="none" stroke="#c93a22" strokeWidth="2.5" />
        </svg>
      );
    case 'otherZone':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="6" fill="none" stroke="#475569" strokeWidth="1.6" strokeDasharray="2 2" />
        </svg>
      );
    case 'route':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 13L14 3" stroke="#15803d" strokeWidth="2.6" strokeDasharray="4 2" />
        </svg>
      );
    case 'drone':
      return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="2" y="2" width="12" height="12" fill="none" stroke="#0369a1" strokeDasharray="2 2" />
          <circle cx="8" cy="8" r="2.5" fill="#0f172a" />
        </svg>
      );
  }
}

function createProceduralFallbackTileLayer(variant: 'map' | 'sat' | 'sar'): L.GridLayer {
  const LayerClass = L.GridLayer.extend({
    createTile(coords: L.Coords) {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');
      if (!ctx) return tile;

      if (variant === 'sar') {
        ctx.fillStyle = '#333a40';
        ctx.fillRect(0, 0, size.x, size.y);
        let seed = ((coords.x * 73856093) ^ (coords.y * 19349663) ^ (coords.z * 83492791)) >>> 0;
        const rand = () => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        for (let i = 0; i < 320; i++) {
          const lum = 24 + Math.floor(rand() * 44);
          ctx.fillStyle = `rgba(${lum},${lum + 4},${lum + 6},0.45)`;
          ctx.fillRect(rand() * size.x, rand() * size.y, 4 + rand() * 14, 3 + rand() * 10);
        }
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, 0, size.x, size.y);
        for (let i = 0; i < 400; i++) {
          ctx.fillStyle = `rgba(255,255,255,${(rand() * 0.2).toFixed(2)})`;
          ctx.fillRect(rand() * size.x, rand() * size.y, 1.5, 1.5);
        }
      } else if (variant === 'sat') {
        ctx.fillStyle = '#476148';
        ctx.fillRect(0, 0, size.x, size.y);
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.12)';
        ctx.strokeRect(0, 0, size.x, size.y);
      } else {
        ctx.fillStyle = '#eef2f5';
        ctx.fillRect(0, 0, size.x, size.y);
        ctx.strokeStyle = '#d5dfe6';
        ctx.lineWidth = 1;
        ctx.strokeRect(0, 0, size.x, size.y);
      }
      return tile;
    },
  });
  return new (LayerClass as unknown as new () => L.GridLayer)();
}

function createDetectionMarkerElement(cls: 'person' | 'vehicle' | 'building', damaged: boolean): HTMLElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', damaged ? '18' : '16');
  svg.setAttribute('height', damaged ? '18' : '16');
  svg.setAttribute('viewBox', damaged ? '0 0 18 18' : '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');

  if (damaged) {
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', '2');
    rect.setAttribute('y', '2');
    rect.setAttribute('width', '14');
    rect.setAttribute('height', '14');
    rect.setAttribute('fill', '#c93a22');
    rect.setAttribute('stroke', '#0f172a');
    rect.setAttribute('stroke-width', '1.6');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M5 5L13 13M13 5L5 13');
    path.setAttribute('stroke', '#ffffff');
    path.setAttribute('stroke-width', '1.8');
    svg.append(rect, path);
  } else if (cls === 'person') {
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '8');
    circle.setAttribute('cy', '8');
    circle.setAttribute('r', '5.5');
    circle.setAttribute('fill', '#d97706');
    circle.setAttribute('stroke', '#0f172a');
    circle.setAttribute('stroke-width', '1.6');
    svg.append(circle);
  } else if (cls === 'vehicle') {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M8 1.5L14.5 8L8 14.5L1.5 8Z');
    path.setAttribute('fill', '#0284c7');
    path.setAttribute('stroke', '#0f172a');
    path.setAttribute('stroke-width', '1.6');
    svg.append(path);
  } else {
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', '2.5');
    rect.setAttribute('y', '2.5');
    rect.setAttribute('width', '11');
    rect.setAttribute('height', '11');
    rect.setAttribute('fill', '#ffffff');
    rect.setAttribute('stroke', '#0f172a');
    rect.setAttribute('stroke-width', '1.6');
    svg.append(rect);
  }

  return svg as unknown as HTMLElement;
}

function createZoneChipElement(labelText: string, isTop: boolean): HTMLElement {
  const span = document.createElement('span');
  span.textContent = labelText;
  span.style.display = 'inline-block';
  span.style.background = isTop ? '#c93a22' : '#0f172a';
  span.style.color = '#ffffff';
  span.style.font = "700 11px/1.2 'Plus Jakarta Sans',sans-serif";
  span.style.padding = '3px 7px';
  span.style.borderRadius = '4px';
  span.style.whiteSpace = 'nowrap';
  span.style.border = '1.5px solid #ffffff';
  span.style.boxShadow = '0 1px 3px rgba(0,0,0,0.35)';
  return span;
}

function createFacilityBadgeElement(code: string, bg: string): HTMLElement {
  const div = document.createElement('div');
  div.textContent = code;
  div.style.width = '24px';
  div.style.height = '24px';
  div.style.borderRadius = '999px';
  div.style.background = bg;
  div.style.color = '#ffffff';
  div.style.border = '2px solid #ffffff';
  div.style.display = 'flex';
  div.style.alignItems = 'center';
  div.style.justifyContent = 'center';
  div.style.font = "700 11px 'Plus Jakarta Sans',sans-serif";
  div.style.boxShadow = '0 1px 4px rgba(0,0,0,0.35)';
  return div;
}

export function NavicMap({
  mode,
  onModeChange,
  zones,
  selectedZoneId,
  onSelectZone,
  routeCoords,
  detections,
  uavLat,
  uavLon,
  uavHeadingDeg,
  uavTrail,
  navicFix,
  hiddenLayers,
  onToggleLayer,
  lang,
  highContrast,
}: NavicMapProps) {
  const t = TRANSLATIONS[lang];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const staticLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const zonesRouteGroupRef = useRef<L.LayerGroup | null>(null);
  const detectionsGroupRef = useRef<L.LayerGroup | null>(null);
  const detectionMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const droneGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectZoneRef = useRef(onSelectZone);
  onSelectZoneRef.current = onSelectZone;

  const counts = useMemo(() => {
    let person = 0;
    let vehicle = 0;
    let building = 0;
    let damaged = 0;
    for (const d of detections) {
      if (d.damaged) damaged++;
      else if (d.cls === 'person') person++;
      else if (d.cls === 'vehicle') vehicle++;
      else building++;
    }
    return { person, vehicle, building, damaged };
  }, [detections]);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: MAP_CENTER,
      zoom: 13,
      minZoom: 11,
      maxZoom: 18,
      zoomControl: true,
      attributionControl: true,
    });

    baseLayerGroupRef.current = L.layerGroup().addTo(map);
    staticLayerGroupRef.current = L.layerGroup().addTo(map);
    zonesRouteGroupRef.current = L.layerGroup().addTo(map);
    detectionsGroupRef.current = L.layerGroup().addTo(map);
    droneGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const markersMap = detectionMarkersRef.current;
    const timer = setTimeout(() => map.invalidateSize(), 150);

    return () => {
      clearTimeout(timer);
      markersMap.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Switch open-source map tiles cleanly without API keys
  useEffect(() => {
    const baseGroup = baseLayerGroupRef.current;
    if (!baseGroup) return;
    baseGroup.clearLayers();

    if (mode === 'sar') {
      createProceduralFallbackTileLayer('sar').addTo(baseGroup);
      return;
    }

    createProceduralFallbackTileLayer(mode).addTo(baseGroup);

    if (mode === 'map') {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors · NavIC Regional Frame',
        crossOrigin: true,
      }).addTo(baseGroup);
    } else if (mode === 'sat') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          attribution: 'Esri World Imagery (Open Access) · NavIC Georeferenced',
          crossOrigin: true,
        },
      ).addTo(baseGroup);
    }
  }, [mode]);

  // Static geospatial overlays (flood polygon, roads, critical facilities) — only redraw on mode/layer/contrast changes
  useEffect(() => {
    const group = staticLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    L.polygon(FLOOD_EXTENT_POLYGON as [number, number][], {
      color: mode === 'sar' ? '#38bdf8' : '#0369a1',
      weight: 2,
      fillColor: mode === 'sar' ? '#020617' : '#0284c7',
      fillOpacity: mode === 'sar' ? 0.72 : 0.28,
    })
      .bindTooltip('Flood inundation extent (NavIC + SAR boundary)', { sticky: true })
      .addTo(group);

    for (const seg of ROAD_SEGMENTS) {
      if (seg.flooded && hiddenLayers.has('froad')) continue;
      L.polyline(seg.coords, {
        color: seg.flooded ? '#c93a22' : highContrast ? '#111827' : '#475569',
        weight: seg.flooded ? 5 : 3.5,
        dashArray: seg.flooded ? '6 8' : undefined,
        opacity: 0.9,
      })
        .bindTooltip(seg.name, { sticky: true })
        .addTo(group);
    }

    for (const fac of FACILITIES) {
      const layerKey = fac.kind === 'hospital' ? 'hosp' : fac.kind === 'shelter' ? 'shel' : 'base';
      if (hiddenLayers.has(layerKey)) continue;

      const bg =
        fac.kind === 'hospital' ? '#15803d' : fac.kind === 'shelter' ? '#6d28d9' : '#0f172a';
      L.marker([fac.lat, fac.lon], {
        icon: L.divIcon({
          className: 'navic-marker-icon',
          html: createFacilityBadgeElement(fac.code, bg),
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      })
        .bindTooltip(`${fac.name} (${fac.lat.toFixed(4)}°N, ${fac.lon.toFixed(4)}°E)`)
        .addTo(group);
    }
  }, [mode, hiddenLayers, highContrast]);

  // Priority zones & safe response corridor
  useEffect(() => {
    const group = zonesRouteGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const topZoneId = zones[0]?.id;
    for (const z of zones) {
      const isTop = z.id === topZoneId;
      if (isTop && hiddenLayers.has('top')) continue;
      if (!isTop && hiddenLayers.has('zone')) continue;

      const isSelected = z.id === selectedZoneId;
      const circle = L.circle([z.lat, z.lon], {
        radius: z.radiusM,
        color: isTop ? '#c93a22' : isSelected ? '#0369a1' : '#334155',
        weight: isTop || isSelected ? 3.5 : 2,
        dashArray: isTop ? undefined : '6 5',
        fillColor: isTop ? '#c93a22' : '#0284c7',
        fillOpacity: isSelected ? 0.16 : 0.08,
      }).addTo(group);

      circle.on('click', () => onSelectZoneRef.current(z.id));
      circle.bindTooltip(
        `${z.id}: ${z.name} · Score ${z.priorityPercent} · ${z.peopleFound} people`,
        { direction: 'top' },
      );

      L.marker([z.lat + 0.0046, z.lon], {
        interactive: true,
        alt: `${z.id}: ${z.name}`,
        icon: L.divIcon({
          className: 'navic-marker-icon',
          html: createZoneChipElement(`${z.id}: ${z.name.split(' ')[0]}`, isTop),
          iconSize: [96, 22],
          iconAnchor: [48, 11],
        }),
      })
        .on('click', () => onSelectZoneRef.current(z.id))
        .addTo(group);
    }

    if (!hiddenLayers.has('route') && routeCoords.length >= 2) {
      L.polyline(routeCoords, {
        color: '#15803d',
        weight: 4.5,
        dashArray: '10 8',
        className: 'navic-route-anim',
      })
        .bindTooltip('Suggested flood-free response corridor from Relief Base', { sticky: true })
        .addTo(group);
    }
  }, [zones, selectedZoneId, routeCoords, hiddenLayers]);

  // Incremental detection marker updates (avoids tearing down 120 DOM nodes every tick)
  useEffect(() => {
    const group = detectionsGroupRef.current;
    if (!group) return;

    const visibleSlice = detections.slice(-120);
    const keepIds = new Set<string>();

    for (const d of visibleSlice) {
      const key: LegendLayerKey = d.damaged ? 'damaged' : d.cls;
      if (hiddenLayers.has(key)) continue;
      keepIds.add(d.id);

      if (!detectionMarkersRef.current.has(d.id)) {
        const marker = L.marker([d.lat, d.lon], {
          icon: L.divIcon({
            className: 'navic-marker-icon',
            html: createDetectionMarkerElement(d.cls, d.damaged),
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          }),
        }).bindTooltip(
          `${d.damaged ? 'Damaged building' : d.cls} · ${(d.confidence * 100).toFixed(
            0,
          )}% conf · Err ${d.errorMeters.toFixed(1)} m · NavIC ${d.lat.toFixed(5)}, ${d.lon.toFixed(
            5,
          )}`,
        );
        marker.addTo(group);
        detectionMarkersRef.current.set(d.id, marker);
      }
    }

    for (const [id, marker] of detectionMarkersRef.current.entries()) {
      if (!keepIds.has(id)) {
        group.removeLayer(marker);
        detectionMarkersRef.current.delete(id);
      }
    }
  }, [detections, hiddenLayers]);

  // Update live UAV marker, camera footprint & post-mission NavIC flight path trail
  useEffect(() => {
    const dGroup = droneGroupRef.current;
    if (!dGroup) return;
    dGroup.clearLayers();
    if (hiddenLayers.has('drone')) return;

    if (uavTrail.length >= 2) {
      L.polyline(uavTrail, {
        color: '#0ea5e9',
        weight: 2.5,
        opacity: 0.75,
        dashArray: '4 4',
      })
        .bindTooltip('UAV-01 Post-Mission NavIC Flight Path', { sticky: true })
        .addTo(dGroup);
    }

    const dLat = 0.0022;
    const dLon = 0.0034;
    L.rectangle(
      [
        [uavLat - dLat, uavLon - dLon],
        [uavLat + dLat, uavLon + dLon],
      ],
      {
        color: '#0369a1',
        weight: 2,
        dashArray: '5 4',
        fillColor: '#0284c7',
        fillOpacity: 0.1,
      },
    ).addTo(dGroup);

    const droneDot = document.createElement('div');
    droneDot.style.width = '16px';
    droneDot.style.height = '16px';
    droneDot.style.borderRadius = '999px';
    droneDot.style.background = '#0f172a';
    droneDot.style.border = '2.5px solid #ffffff';
    droneDot.style.boxShadow = '0 0 0 2px #0369a1';
    droneDot.style.transform = `rotate(${uavHeadingDeg}deg)`;

    L.marker([uavLat, uavLon], {
      alt: 'UAV-01 live location',
      icon: L.divIcon({
        className: 'navic-marker-icon',
        html: droneDot,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      }),
    })
      .bindTooltip(
        `UAV-01 · NavIC Fix (${uavLat.toFixed(5)}°N, ${uavLon.toFixed(5)}°E) · HDOP ${
          navicFix.hdop
        }`,
      )
      .addTo(dGroup);
  }, [uavLat, uavLon, uavHeadingDeg, uavTrail, hiddenLayers, navicFix.hdop]);

  const activeZone = zones.find((z) => z.id === selectedZoneId) || zones[0];
  const topZone = zones[0];

  const legendGroups: Array<{
    title: string;
    items: Array<{
      key?: LegendLayerKey;
      label: string;
      count?: number;
      symbol: SymbolKind;
    }>;
  }> = [
    {
      title: t.grpDetected,
      items: [
        { key: 'person', label: t.personFound, count: counts.person, symbol: 'person' },
        { key: 'vehicle', label: t.vehicleFound, count: counts.vehicle, symbol: 'vehicle' },
        { key: 'building', label: t.buildingLabel, count: counts.building, symbol: 'building' },
        { key: 'damaged', label: t.damagedBuilding, count: counts.damaged, symbol: 'damaged' },
      ],
    },
    {
      title: t.grpWaterRoads,
      items: [
        { label: t.floodWater, symbol: 'floodWater' },
        { key: 'froad', label: t.floodedRoad, symbol: 'floodRoad' },
        { label: t.openRoad, symbol: 'openRoad' },
      ],
    },
    {
      title: t.grpFacilities,
      items: [
        { key: 'hosp', label: t.hospital, symbol: 'hosp' },
        { key: 'shel', label: t.shelter, symbol: 'shel' },
        { key: 'base', label: t.reliefBase, symbol: 'base' },
      ],
    },
    {
      title: t.grpResponse,
      items: [
        { key: 'top', label: t.topZone, symbol: 'topZone' },
        { key: 'zone', label: t.otherZone, symbol: 'otherZone' },
        { key: 'route', label: t.suggestedRoute, symbol: 'route' },
        { key: 'drone', label: t.droneFov, symbol: 'drone' },
      ],
    },
  ];

  return (
    <section
      id="map-section"
      aria-labelledby="map-heading"
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 lg:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="map-heading" className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
            {t.liveMap}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)] font-mono-num">
            OpenStreetMap / Leaflet (Zero API Key) · NavIC {navicFix.satellitesUsed}/{navicFix.satellitesTracked} SVs ·
            HDOP {navicFix.hdop} · UAV {uavLat.toFixed(5)}°N, {uavLon.toFixed(5)}°E
          </p>
        </div>

        <div
          className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1"
          role="group"
          aria-label="Map background layer"
        >
          {(
            [
              ['map', t.mapView],
              ['sat', t.satView],
              ['sar', t.sarView],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onModeChange(id)}
              aria-pressed={mode === id}
              className={`min-h-[34px] rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                mode === id
                  ? 'bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                  : 'text-[var(--ink-primary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2.1fr)_minmax(240px,1fr)]">
        <div>
          <div
            ref={containerRef}
            data-testid="navic-leaflet-map"
            className="h-[420px] w-full overflow-hidden rounded-lg border border-[var(--border-hairline)]"
            aria-label="Interactive open-source Leaflet map showing NavIC georeferenced flood zones, roads, UAV flight trail, and detections"
          />
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <span>
              Regional Datum: WGS84 / NavIC IRNSS L5+S · Open-source Leaflet tile engine (no external key required)
            </span>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick zone focus">
              {zones.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => {
                    onSelectZone(z.id);
                    mapRef.current?.panTo([z.lat, z.lon], { animate: true });
                  }}
                  className={`rounded-md border px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    selectedZoneId === z.id || (!selectedZoneId && z.id === topZone?.id)
                      ? 'border-[var(--accent-hydro)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {z.id}: {z.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <aside
          aria-label={t.mapLegend}
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5"
        >
          <h3 className="text-sm font-bold text-[var(--ink-primary)]">{t.mapLegend}</h3>
          <div className="mt-2 space-y-3">
            {legendGroups.map((grp) => (
              <div key={grp.title}>
                <div className="mb-1 text-xs font-semibold text-[var(--ink-muted)]">{grp.title}</div>
                <div className="space-y-1">
                  {grp.items.map((item) => (
                    <label
                      key={item.label}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded px-1 py-0.5 text-xs hover:bg-[var(--bg-surface)]"
                    >
                      <span className="flex items-center gap-2">
                        {item.key ? (
                          <input
                            type="checkbox"
                            checked={!hiddenLayers.has(item.key)}
                            onChange={() => onToggleLayer(item.key!)}
                            className="h-4 w-4 accent-[var(--accent-hydro)]"
                          />
                        ) : (
                          <span className="inline-block h-4 w-4" aria-hidden="true" />
                        )}
                        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
                          <LegendSymbol kind={item.symbol} />
                        </span>
                        <span className="text-[var(--ink-primary)]">{item.label}</span>
                      </span>
                      {typeof item.count === 'number' && (
                        <span className="font-mono-num text-xs font-semibold text-[var(--ink-muted)]">
                          {item.count}
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {activeZone && (
        <div
          className="mt-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)]"
          role="region"
          aria-label="Selected zone briefing"
        >
          <span className="font-bold">
            {activeZone.id === topZone?.id ? 'Needs Help First' : 'Selected Zone'}: {activeZone.name}
          </span>
          <span className="mx-2 text-[var(--ink-muted)]">·</span>
          <span className="font-mono-num">
            {activeZone.peopleFound} people found, {activeZone.damagePercent}% building damage, road access{' '}
            {activeZone.isolationFactor > 0.6 ? 'mostly cut off' : 'partly open'}, nearest hospital/shelter{' '}
            {activeZone.nearestFacilityKm} km away
          </span>
          <span className="mx-2 text-[var(--ink-muted)]">·</span>
          <span className="font-semibold text-[var(--accent-hydro)]">
            Dispatch: {activeZone.allocation.boat} boat, {activeZone.allocation.ambulance} ambulance,{' '}
            {activeZone.allocation.medical} medical, {activeZone.allocation.supply} supply
          </span>
        </div>
      )}
    </section>
  );
}
