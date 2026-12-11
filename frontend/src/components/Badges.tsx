import type { IssueCategory, IssuePriority, IssueStatus } from "../types";

const STATUS_STYLES: Record<IssueStatus, string> = {
  reported: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  triaged: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  duplicate: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  assigned: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  in_progress: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  resolved: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  rejected: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

const PRIORITY_STYLES: Record<IssuePriority, string> = {
  low: "bg-slate-500/20 text-slate-300 border-slate-500/30",
  medium: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  high: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  critical: "bg-rose-500/20 text-rose-300 border-rose-500/40",
};

export const CATEGORY_LABELS: Record<IssueCategory, string> = {
  pothole: "Pothole",
  garbage_dump: "Garbage Dump",
  broken_streetlight: "Broken Streetlight",
  water_leak: "Water Leak",
  damaged_sign: "Damaged Sign",
  drainage_blockage: "Drainage Blockage",
  other: "Other",
};

export function formatEnumLabel(value: string): string {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function StatusBadge({ status }: { status: IssueStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${STATUS_STYLES[status]}`}
    >
      {formatEnumLabel(status)}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: IssuePriority }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wide border ${PRIORITY_STYLES[priority]}`}
    >
      {priority}
    </span>
  );
}

export function CategoryBadge({ category }: { category: IssueCategory }) {
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700">
      {CATEGORY_LABELS[category] ?? formatEnumLabel(category)}
    </span>
  );
}

export function SeverityMeter({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const barColor =
    clamped >= 85
      ? "bg-rose-500"
      : clamped >= 65
        ? "bg-orange-500"
        : clamped >= 35
          ? "bg-amber-400"
          : "bg-emerald-400";

  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-slate-300">
        <span>Severity Score</span>
        <span className="font-semibold tabular-nums">{clamped} / 100</span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
        <div className={`h-full transition-all ${barColor}`} style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}

