import { Activity, AlertTriangle, Building2, Car, Users, Waves } from 'lucide-react';
import { TRANSLATIONS, type LanguageCode } from '../lib/i18n';
import type { MissionTotals } from '../lib/telemetry';

interface KpiStripProps {
  totals: MissionTotals;
  floodExtentKm2: number;
  lang: LanguageCode;
}

export function KpiStrip({ totals, floodExtentKm2, lang }: KpiStripProps) {
  const t = TRANSLATIONS[lang];
  const cards = [
    {
      label: t.detections,
      value: totals.total.toLocaleString(),
      pct: Math.min(100, totals.total * 1.4),
      barColor: 'var(--accent-hydro)',
      Icon: Activity,
    },
    {
      label: t.people,
      value: totals.people.toLocaleString(),
      pct: Math.min(100, totals.people * 4),
      barColor: 'var(--accent-amber)',
      Icon: Users,
    },
    {
      label: t.vehicles,
      value: totals.vehicles.toLocaleString(),
      pct: Math.min(100, totals.vehicles * 5),
      barColor: 'var(--accent-hydro)',
      Icon: Car,
    },
    {
      label: t.buildings,
      value: totals.buildings.toLocaleString(),
      pct: Math.min(100, totals.buildings * 3.5),
      barColor: '#64748b',
      Icon: Building2,
    },
    {
      label: t.damagedBuildings,
      value: `${totals.damagePct}%`,
      pct: totals.damagePct,
      barColor: 'var(--accent-alert)',
      Icon: AlertTriangle,
    },
    {
      label: t.floodExtent,
      value: floodExtentKm2.toFixed(1),
      pct: Math.min(100, (floodExtentKm2 / 18) * 100),
      barColor: 'var(--accent-hydro)',
      Icon: Waves,
    },
  ];

  return (
    <section aria-label="Mission totals" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {cards.map(({ label, value, pct, barColor, Icon }) => (
        <div
          key={label}
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5"
        >
          <div className="flex items-center justify-between gap-1 text-xs font-medium text-[var(--ink-muted)]">
            <span className="truncate">{label}</span>
            <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: barColor }} aria-hidden="true" />
          </div>
          <div className="mt-0.5 font-display text-2xl font-extrabold font-mono-num text-[var(--ink-primary)]">
            {value}
          </div>
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${pct}%`, backgroundColor: barColor }}
            />
          </div>
        </div>
      ))}
    </section>
  );
}
