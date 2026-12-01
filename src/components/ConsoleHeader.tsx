import { Download } from 'lucide-react';

export type ConsoleExtensionId = 'map' | 'uav' | 'navic' | 'dispatch' | 'all';

interface ConsoleHeaderProps {
  activeExtension: ConsoleExtensionId;
  onSelectExtension: (ext: ConsoleExtensionId) => void;
  exportLabel: string;
  onExportGeoJson: () => void;
}

export function ConsoleHeader({
  activeExtension,
  onSelectExtension,
  exportLabel,
  onExportGeoJson,
}: ConsoleHeaderProps) {
  return (
    <header className="border-b border-slate-800 bg-[var(--bg-command)] text-white">
      <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3 px-4 py-3 md:gap-8 lg:px-6">
        <a
          href="#main-content"
          className="flex min-w-0 items-center gap-2 text-base font-extrabold tracking-tight text-white sm:text-lg whitespace-nowrap shrink-0"
        >
          <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
            <rect width="64" height="64" rx="14" fill="#1e293b" stroke="#38bdf8" strokeWidth="2" />
            <path d="M4 46c8-6 14 6 22 0s14 6 22 0 10 4 12 2v14H4z" fill="#0284c7" />
            <circle cx="32" cy="22" r="5" fill="#f59e0b" />
            <path
              d="M20 14l8 6M44 14l-8 6M20 30l8-6M44 30l-8-6"
              stroke="#ffffff"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
          <span className="truncate">Disaster Console</span>
        </a>

        <nav
          aria-label="Primary sections"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300"
        >
          {(
            [
              ['map', 'Live Map'],
              ['uav', 'UAV Feed'],
              ['navic', 'NavIC & Accuracy'],
              ['dispatch', 'Response Plan'],
            ] as const
          ).map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={(e) => {
                e.preventDefault();
                onSelectExtension(id);
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                activeExtension === id
                  ? 'border-b-2 border-amber-400 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportGeoJson}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 sm:px-3.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{exportLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
