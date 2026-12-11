import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Wrench } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { analyticsApi, assignmentsApi, authApi, issuesApi } from "../api";
import { extractErrorMessage } from "../api/client";
import {
  AppLayout,
  CATEGORY_LABELS,
  CategoryBadge,
  IssueMap,
  PlaceSearchInput,
  PriorityBadge,
  StatusBadge,
  formatEnumLabel,
} from "../components";
import type { Issue, IssueCategory, IssuePriority, IssueStatus, PlaceSearchItem } from "../types";

export function AdminDashboard() {
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<IssueStatus | "">("");
  const [categoryFilter, setCategoryFilter] = useState<IssueCategory | "">("");
  const [priorityFilter, setPriorityFilter] = useState<IssuePriority | "">("");
  const [keyword, setKeyword] = useState("");
  const [geoFocus, setGeoFocus] = useState<{ lat: number; lon: number; label: string } | null>(
    null
  );

  const [assignTarget, setAssignTarget] = useState<Issue | null>(null);
  const [selectedWorkerId, setSelectedWorkerId] = useState("");
  const [dispatchNotes, setDispatchNotes] = useState("");

  const [workerModalOpen, setWorkerModalOpen] = useState(false);
  const [newWorkerName, setNewWorkerName] = useState("");
  const [newWorkerEmail, setNewWorkerEmail] = useState("");
  const [newWorkerPassword, setNewWorkerPassword] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const { data: analytics } = useQuery({
    queryKey: ["analytics"],
    queryFn: () => analyticsApi.summary(),
  });

  const { data: issuesData, isLoading } = useQuery({
    queryKey: [
      "issues",
      "admin",
      statusFilter,
      categoryFilter,
      priorityFilter,
      keyword,
      geoFocus?.lat,
      geoFocus?.lon,
    ],
    queryFn: () =>
      issuesApi.list({
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
        priority: priorityFilter || undefined,
        q: keyword.trim() || undefined,
        lat: geoFocus?.lat,
        lon: geoFocus?.lon,
        radius_m: geoFocus ? 5000 : undefined,
        limit: 100,
      }),
  });

  const { data: workers = [] } = useQuery({
    queryKey: ["workers"],
    queryFn: () => authApi.listWorkers(),
  });

  const triageMutation = useMutation({
    mutationFn: ({
      id,
      priority,
      status,
    }: {
      id: string;
      priority?: IssuePriority;
      status?: IssueStatus;
    }) => issuesApi.triage(id, { priority, status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
      setFeedback({ type: "ok", text: "Issue triage updated." });
    },
    onError: (err) => setFeedback({ type: "err", text: extractErrorMessage(err) }),
  });

  const assignMutation = useMutation({
    mutationFn: () =>
      assignmentsApi.assign({
        issue_id: assignTarget!.id,
        worker_id: selectedWorkerId,
        notes: dispatchNotes || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
      setAssignTarget(null);
      setDispatchNotes("");
      setFeedback({ type: "ok", text: "Field worker assigned and notified." });
    },
    onError: (err) => setFeedback({ type: "err", text: extractErrorMessage(err) }),
  });

  const createWorkerMutation = useMutation({
    mutationFn: () =>
      authApi.createUser({
        full_name: newWorkerName,
        email: newWorkerEmail,
        password: newWorkerPassword,
        role: "field_worker",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["workers"] });
      setWorkerModalOpen(false);
      setNewWorkerName("");
      setNewWorkerEmail("");
      setNewWorkerPassword("");
      setFeedback({ type: "ok", text: "New field worker provisioned." });
    },
    onError: (err) => setFeedback({ type: "err", text: extractErrorMessage(err) }),
  });

  const issues = issuesData?.items ?? [];

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">City Operations Command Center</h1>
            <p className="text-sm text-slate-400">
              Monitor live geospatial hotspots, triage priority, and dispatch field crews.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setWorkerModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 hover:border-cyan-500 text-slate-200 px-4 py-2 text-sm font-medium transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4 text-cyan-400" />
            Add Field Worker
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm ${
              feedback.type === "ok"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/40 bg-rose-500/10 text-rose-300"
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {[
            { label: "Total Issues", value: analytics?.total_issues ?? 0 },
            { label: "Open Queue", value: analytics?.open_issues ?? 0 },
            { label: "Resolved", value: analytics?.resolved_issues ?? 0 },
            { label: "Duplicates", value: analytics?.duplicate_issues ?? 0 },
            { label: "Avg Severity", value: analytics?.avg_severity_score ?? 0 },
            {
              label: "Avg Resolution (h)",
              value: analytics?.avg_resolution_hours ?? "—",
            },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-xl border border-slate-800 bg-slate-900 p-3.5">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">{kpi.label}</p>
              <p className="text-xl font-bold text-white mt-1 tabular-nums">{kpi.value}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7">
            <PlaceSearchInput
              placeholder="Jump to place or road (e.g. 60 Feet Road Kalani Nagar Indore)"
              onSelect={(place: PlaceSearchItem) =>
                setGeoFocus({ lat: place.latitude, lon: place.longitude, label: place.short_name })
              }
              onClear={() => setGeoFocus(null)}
              selectedLabel={geoFocus?.label ?? null}
            />
          </div>
          <div className="lg:col-span-5">
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Filter queue by road, ward, or issue title..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        <IssueMap
          issues={issues}
          center={
            geoFocus
              ? [geoFocus.lat, geoFocus.lon]
              : issues[0]
                ? [issues[0].latitude, issues[0].longitude]
                : [22.7196, 75.8577]
          }
          zoom={geoFocus ? 14 : 13}
          selectedPosition={geoFocus ? [geoFocus.lat, geoFocus.lon] : null}
          heightClass="h-80"
        />

        {analytics && (analytics.by_category.length > 0 || analytics.by_priority.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Issues by Category
              </h3>
              <div className="space-y-2">
                {analytics.by_category.map((item) => {
                  const pct = analytics.total_issues
                    ? Math.round((item.count / analytics.total_issues) * 100)
                    : 0;
                  return (
                    <div key={item.category} className="space-y-1">
                      <div className="flex justify-between text-xs text-slate-200">
                        <span>{formatEnumLabel(item.category)}</span>
                        <span className="font-mono text-cyan-300">{item.count}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div className="h-full bg-cyan-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Status Pipeline
              </h3>
              <div className="space-y-2">
                {analytics.by_status.map((item) => {
                  const pct = analytics.total_issues
                    ? Math.round((item.count / analytics.total_issues) * 100)
                    : 0;
                  return (
                    <div key={item.status} className="space-y-1">
                      <div className="flex justify-between text-xs text-slate-200">
                        <span>{formatEnumLabel(item.status)}</span>
                        <span className="font-mono text-indigo-300">{item.count}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Priority Distribution
              </h3>
              <div className="space-y-2">
                {analytics.by_priority.map((item) => {
                  const pct = analytics.total_issues
                    ? Math.round((item.count / analytics.total_issues) * 100)
                    : 0;
                  const barColor =
                    item.priority === "critical"
                      ? "bg-rose-500"
                      : item.priority === "high"
                        ? "bg-orange-500"
                        : item.priority === "medium"
                          ? "bg-amber-400"
                          : "bg-slate-400";
                  return (
                    <div key={item.priority} className="space-y-1">
                      <div className="flex justify-between text-xs text-slate-200">
                        <span>{item.priority.toUpperCase()}</span>
                        <span className="font-mono text-slate-200">{item.count}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-4">
          <div className="flex flex-wrap gap-3 items-center justify-between">
            <h2 className="text-base font-semibold text-white">Triage &amp; Dispatch Queue</h2>
            <div className="flex flex-wrap gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as IssueStatus | "")}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All Statuses</option>
                <option value="reported">Reported</option>
                <option value="triaged">Triaged</option>
                <option value="assigned">Assigned</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="duplicate">Duplicate</option>
                <option value="rejected">Rejected</option>
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as IssueCategory | "")}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All Categories</option>
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as IssuePriority | "")}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All Priorities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>

          {isLoading ? (
            <p className="text-sm text-slate-400 py-6 text-center">Loading queue...</p>
          ) : issues.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">No issues match filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="py-3 pr-4">Issue</th>
                    <th className="py-3 pr-4">Category</th>
                    <th className="py-3 pr-4">Severity</th>
                    <th className="py-3 pr-4">Priority</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {issues.map((issue) => (
                    <tr key={issue.id} className="hover:bg-slate-800/30">
                      <td className="py-3 pr-4">
                        <Link
                          to={`/issues/${issue.id}`}
                          className="font-medium text-white hover:text-cyan-300"
                        >
                          {issue.title}
                        </Link>
                        <div className="text-xs text-slate-400">
                          {issue.address || `${issue.latitude.toFixed(4)}, ${issue.longitude.toFixed(4)}`}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <CategoryBadge category={issue.category} />
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-200">
                        {Math.round(issue.severity_score)}/100
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <PriorityBadge priority={issue.priority} />
                          <select
                            aria-label={`Change priority for ${issue.title}`}
                            value={issue.priority}
                            onChange={(e) =>
                              triageMutation.mutate({
                                id: issue.id,
                                priority: e.target.value as IssuePriority,
                              })
                            }
                            className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-300"
                          >
                            <option value="low">low</option>
                            <option value="medium">medium</option>
                            <option value="high">high</option>
                            <option value="critical">critical</option>
                          </select>
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <StatusBadge status={issue.status} />
                          {issue.status !== "resolved" && (
                            <select
                              aria-label={`Change status for ${issue.title}`}
                              value={issue.status}
                              onChange={(e) =>
                                triageMutation.mutate({
                                  id: issue.id,
                                  status: e.target.value as IssueStatus,
                                })
                              }
                              className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-xs text-slate-300"
                            >
                              <option value="reported">reported</option>
                              <option value="triaged">triaged</option>
                              <option value="duplicate">duplicate</option>
                              <option value="rejected">rejected</option>
                            </select>
                          )}
                        </div>
                      </td>
                      <td className="py-3 text-right space-x-2 whitespace-nowrap">
                        {issue.status !== "resolved" && (
                          <button
                            type="button"
                            onClick={() => {
                              setAssignTarget(issue);
                              setSelectedWorkerId(workers[0]?.id ?? "");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 px-2.5 py-1 text-xs font-medium text-cyan-300 hover:bg-cyan-500/25 cursor-pointer"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            Assign
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Assign Worker Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">Assign Field Worker</h3>
            <p className="text-xs text-slate-400">{assignTarget.title}</p>

            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                assignMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Field Crew</label>
                <select
                  required
                  value={selectedWorkerId}
                  onChange={(e) => setSelectedWorkerId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  {workers.length === 0 ? (
                    <option value="">No active field workers found</option>
                  ) : (
                    workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.full_name} ({w.email})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Dispatch Instructions
                </label>
                <textarea
                  rows={3}
                  value={dispatchNotes}
                  onChange={(e) => setDispatchNotes(e.target.value)}
                  placeholder="Bring asphalt patch kit / safety cones..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAssignTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!selectedWorkerId || assignMutation.isPending}
                  className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs disabled:opacity-60 cursor-pointer"
                >
                  {assignMutation.isPending ? "Assigning..." : "Confirm Dispatch"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Provision Field Worker Modal */}
      {workerModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">Provision Field Worker</h3>
            <form
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                createWorkerMutation.mutate();
              }}
              className="space-y-3"
            >
              <input
                type="text"
                required
                minLength={2}
                placeholder="Full Name"
                value={newWorkerName}
                onChange={(e) => setNewWorkerName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <input
                type="email"
                required
                placeholder="worker@civicfix.dev"
                value={newWorkerEmail}
                onChange={(e) => setNewWorkerEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Password (min 8 chars)"
                value={newWorkerPassword}
                onChange={(e) => setNewWorkerPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWorkerModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createWorkerMutation.isPending}
                  className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs cursor-pointer"
                >
                  {createWorkerMutation.isPending ? "Creating..." : "Create Worker"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

