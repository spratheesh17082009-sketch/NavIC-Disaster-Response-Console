import { Bot, CheckCircle2, AlertTriangle } from 'lucide-react';
import { computeZoneBreakdown, type RankedZone } from '../lib/planner';
import type { LanguageCode } from '../lib/i18n';
import { TRANSLATIONS } from '../lib/i18n';

export interface AgentStage {
  name: string;
  summary: string;
  active: boolean;
}

export interface GeminiAssessmentResult {
  generatedAt: string;
  model: string;
  executiveSummary: string;
  imageInterpretation: string;
  damageAndFloodAnalysis: string;
  spatialAndNavicRouting: string;
  dispatchOrders: string[];
}

export interface MissionLogEntry {
  id: string;
  time: string;
  text: string;
}

interface PriorityAndAgentsPanelProps {
  rankedZones: RankedZone[];
  selectedZoneId: string | null;
  onSelectZone: (zoneId: string) => void;
  agentStages: AgentStage[];
  geminiReport: GeminiAssessmentResult | null;
  geminiError: string | null;
  geminiLoading: boolean;
  onRunGeminiAssessment: () => void;
  eventLog: MissionLogEntry[];
  lang: LanguageCode;
  onOpenMap?: () => void;
}

export function PriorityAndAgentsPanel({
  rankedZones,
  selectedZoneId,
  onSelectZone,
  agentStages,
  geminiReport,
  geminiError,
  geminiLoading,
  onRunGeminiAssessment,
  eventLog,
  lang,
  onOpenMap,
}: PriorityAndAgentsPanelProps) {
  const t = TRANSLATIONS[lang];
  const explainedZone = rankedZones.find((z) => z.id === selectedZoneId) || rankedZones[0];
  const breakdown = explainedZone ? computeZoneBreakdown(explainedZone) : null;

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* Priority Zones & Resource Allocation Table */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
              {t.priorityTitle}
            </h2>
            <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)]">
              <span>Click any zone row to inspect route &amp; details</span>
              {onOpenMap && (
                <button
                  type="button"
                  onClick={onOpenMap}
                  className="font-semibold text-[var(--accent-hydro)] hover:underline whitespace-nowrap cursor-pointer"
                >
                  View on Live Map
                </button>
              )}
            </div>
          </div>

          {rankedZones[0] && (
            <div className="mb-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2.5">
              <svg
                viewBox="0 0 600 58"
                className="h-14 w-full"
                role="img"
                aria-label={`Live dispatch corridor from NDRF Relief Base to ${rankedZones[0].name}`}
              >
                <rect x="6" y="13" width="132" height="32" rx="6" fill="#0f172a" />
                <text x="72" y="33" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">
                  NDRF Base (R)
                </text>

                <line
                  x1="142"
                  y1="29"
                  x2="438"
                  y2="29"
                  stroke="#15803d"
                  strokeWidth="3"
                  strokeDasharray="8 6"
                  className="navic-route-anim"
                />

                <rect x="195" y="9" width="190" height="40" rx="6" fill="#ffffff" stroke="#cbd5e1" />
                <text x="290" y="25" textAnchor="middle" fontSize="10" fontWeight="700" fill="#0369a1">
                  Flood-Free NavIC Corridor
                </text>
                <text
                  x="290"
                  y="40"
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="monospace"
                  fill="#0f172a"
                >
                  {rankedZones[0].allocation.boat} Boat · {rankedZones[0].allocation.ambulance} Amb ·{' '}
                  {rankedZones[0].allocation.medical} Med · {rankedZones[0].allocation.supply} Sup
                </text>

                <rect x="442" y="13" width="152" height="32" rx="6" fill="#c93a22" />
                <text x="518" y="33" textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff">
                  #1: {rankedZones[0].name.split(' ')[0]} ({rankedZones[0].priorityPercent})
                </text>
              </svg>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--ink-muted)]">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-3">Zone</th>
                  <th className="py-2 pr-3">Priority Score</th>
                  <th className="py-2 pr-3 text-right">People</th>
                  <th className="py-2 pr-3 text-right">Damage</th>
                  <th className="py-2 pr-2 text-right">Boat</th>
                  <th className="py-2 pr-2 text-right">Amb.</th>
                  <th className="py-2 pr-2 text-right">Med.</th>
                  <th className="py-2 text-right">Supply</th>
                </tr>
              </thead>
              <tbody className="font-mono-num">
                {rankedZones.map((z, idx) => {
                  const isSelected = selectedZoneId === z.id || (!selectedZoneId && idx === 0);
                  return (
                    <tr
                      key={z.id}
                      onClick={() => onSelectZone(z.id)}
                      className={`cursor-pointer border-b border-[var(--border-hairline)]/70 transition-colors hover:bg-[var(--bg-subtle)] ${
                        isSelected ? 'bg-[var(--bg-subtle)]' : ''
                      }`}
                    >
                      <td className="py-2.5 pr-2 font-bold text-[var(--ink-primary)]">{idx + 1}</td>
                      <td className="py-2.5 pr-3 font-sans font-semibold text-[var(--ink-primary)]">
                        <button
                          type="button"
                          onClick={() => onSelectZone(z.id)}
                          className="text-left hover:underline cursor-pointer"
                        >
                          {z.name}
                        </button>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <div className="h-3 w-24 overflow-hidden rounded bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                            <div
                              className="h-full bg-[var(--accent-hydro)]"
                              style={{ width: `${z.priorityPercent}%` }}
                            />
                          </div>
                          <span className="text-xs font-bold">{z.priorityPercent}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-right">{z.peopleFound}</td>
                      <td className="py-2.5 pr-3 text-right">{z.damagePercent}%</td>
                      <td className="py-2.5 pr-2 text-right font-semibold">{z.allocation.boat}</td>
                      <td className="py-2.5 pr-2 text-right font-semibold">
                        {z.allocation.ambulance}
                      </td>
                      <td className="py-2.5 pr-2 text-right font-semibold">
                        {z.allocation.medical}
                      </td>
                      <td className="py-2.5 text-right font-semibold">{z.allocation.supply}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-xs text-[var(--ink-muted)]">
            Score = 30% people found + 25% building damage + 20% population + 15% isolation + 10%
            distance to nearest hospital/shelter.
          </p>

          {explainedZone && breakdown && (
            <div
              aria-label="Explainable priority score breakdown"
              className="mt-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 text-xs"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-semibold text-[var(--ink-primary)]">
                <span>Explainable Score Breakdown: {explainedZone.name}</span>
                <span className="font-mono-num text-[var(--accent-hydro)]">
                  Total {breakdown.totalPts} / 100
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 font-mono-num">
                <div className="rounded bg-[var(--bg-surface)] px-2 py-1.5">
                  <span className="block text-[var(--ink-muted)] font-sans">People (30%)</span>
                  <strong>{breakdown.peoplePts}</strong>
                </div>
                <div className="rounded bg-[var(--bg-surface)] px-2 py-1.5">
                  <span className="block text-[var(--ink-muted)] font-sans">Damage (25%)</span>
                  <strong>{breakdown.damagePts}</strong>
                </div>
                <div className="rounded bg-[var(--bg-surface)] px-2 py-1.5">
                  <span className="block text-[var(--ink-muted)] font-sans">Pop. (20%)</span>
                  <strong>{breakdown.populationPts}</strong>
                </div>
                <div className="rounded bg-[var(--bg-surface)] px-2 py-1.5">
                  <span className="block text-[var(--ink-muted)] font-sans">Isolation (15%)</span>
                  <strong>{breakdown.isolationPts}</strong>
                </div>
                <div className="rounded bg-[var(--bg-surface)] px-2 py-1.5">
                  <span className="block text-[var(--ink-muted)] font-sans">Hospital (10%)</span>
                  <strong>{breakdown.facilityPts}</strong>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Agentic AI Pipeline + Server-Side Gemini Assessment */}
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--ink-primary)]">
                <Bot className="h-4.5 w-4.5 text-[var(--accent-hydro)]" aria-hidden="true" />
                {t.agentsTitle}
              </h2>
              <button
                type="button"
                onClick={onRunGeminiAssessment}
                disabled={geminiLoading}
                className="min-h-[34px] rounded-lg bg-[var(--accent-hydro)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {geminiLoading ? 'Running agents...' : t.runAiAssess}
              </button>
            </div>

            <div className="space-y-2.5">
              {agentStages.map((stage) => (
                <div
                  key={stage.name}
                  className="flex items-start gap-2.5 border-b border-[var(--border-hairline)]/60 pb-2 last:border-0"
                >
                  <span
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                      stage.active ? 'bg-[var(--accent-ok)]' : 'bg-[var(--border-hairline)]'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <div className="text-xs font-bold text-[var(--ink-primary)]">{stage.name}</div>
                    <div className="text-xs text-[var(--ink-muted)]">{stage.summary}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {geminiError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[var(--accent-alert)]/40 bg-[var(--bg-subtle)] p-2.5 text-xs text-[var(--accent-alert)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{geminiError}</span>
            </div>
          )}

          {geminiReport && (
            <div
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 text-xs space-y-1.5"
              aria-live="polite"
            >
              <div className="flex items-center justify-between font-bold text-[var(--ink-primary)]">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-ok)]" aria-hidden="true" />
                  Commander Briefing ({geminiReport.model})
                </span>
                <span className="font-mono-num text-[var(--ink-muted)]">
                  {new Date(geminiReport.generatedAt).toLocaleTimeString([], { hour12: false })}
                </span>
              </div>
              <p className="text-[var(--ink-primary)]">{geminiReport.executiveSummary}</p>
              <p className="text-[var(--ink-muted)]">
                <strong>Routing &amp; NavIC:</strong> {geminiReport.spatialAndNavicRouting}
              </p>
              {geminiReport.dispatchOrders?.length > 0 && (
                <ul className="list-disc pl-4 text-[var(--ink-primary)] space-y-0.5">
                  {geminiReport.dispatchOrders.map((order, i) => (
                    <li key={i}>{order}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Event Log */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
        <h2 className="mb-2 text-lg font-bold tracking-tight text-[var(--ink-primary)]">
          {t.eventLog}
        </h2>
        <ul className="divide-y divide-[var(--border-hairline)] text-xs">
          {eventLog.length === 0 ? (
            <li className="py-2 text-[var(--ink-muted)]">Waiting for incoming telemetry...</li>
          ) : (
            eventLog.map((entry) => (
              <li key={entry.id} className="flex items-baseline gap-3 py-2">
                <time className="shrink-0 font-mono-num font-semibold text-[var(--ink-muted)]">
                  {entry.time}
                </time>
                <span className="text-[var(--ink-primary)]">{entry.text}</span>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
