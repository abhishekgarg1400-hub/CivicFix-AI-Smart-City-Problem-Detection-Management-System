import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, MapPin, MessageSquare, PlusCircle, Search, ThumbsUp, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { issuesApi } from "../api";
import { resolveMediaUrl } from "../api/client";
import {
  AppLayout,
  CATEGORY_LABELS,
  CategoryBadge,
  IssueMap,
  PlaceSearchInput,
  PriorityBadge,
  SeverityMeter,
  StatusBadge,
} from "../components";
import type { IssueCategory, IssuePriority, IssueStatus, PlaceSearchItem } from "../types";

export function CitizenDashboard() {
  const queryClient = useQueryClient();
  const [viewScope, setViewScope] = useState<"mine" | "city">("city");
  const [statusFilter, setStatusFilter] = useState<IssueStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState<IssuePriority | "">("");
  const [categoryFilter, setCategoryFilter] = useState<IssueCategory | "">("");
  const [keyword, setKeyword] = useState("");
  const [geoFocus, setGeoFocus] = useState<{
    lat: number;
    lon: number;
    label: string;
  } | null>(null);
  const [radiusMeters, setRadiusMeters] = useState<number>(3000);

  const { data, isLoading, error } = useQuery({
    queryKey: [
      "issues",
      viewScope,
      statusFilter,
      priorityFilter,
      categoryFilter,
      keyword,
      geoFocus?.lat,
      geoFocus?.lon,
      radiusMeters,
    ],
    queryFn: () =>
      issuesApi.list({
        mine: viewScope === "mine",
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        category: categoryFilter || undefined,
        q: keyword.trim() || undefined,
        lat: geoFocus ? geoFocus.lat : undefined,
        lon: geoFocus ? geoFocus.lon : undefined,
        radius_m: geoFocus && radiusMeters > 0 ? radiusMeters : undefined,
        limit: 50,
      }),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: string) => issuesApi.toggleConfirm(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issues"] });
    },
  });

  const issues = data?.items ?? [];
  const resolvedCount = issues.filter((i) => i.status === "resolved").length;
  const activeCount = issues.filter((i) =>
    ["reported", "triaged", "assigned", "in_progress"].includes(i.status)
  ).length;
  const hasFilters = Boolean(
    statusFilter || priorityFilter || categoryFilter || keyword.trim() || geoFocus
  );

  const mapCenter: [number, number] = geoFocus
    ? [geoFocus.lat, geoFocus.lon]
    : issues.length > 0
      ? [issues[0].latitude, issues[0].longitude]
      : [22.7196, 75.8577];

  const handleSelectPlace = (place: PlaceSearchItem) => {
    setGeoFocus({
      lat: place.latitude,
      lon: place.longitude,
      label: place.short_name,
    });
    if (radiusMeters === 0) setRadiusMeters(3000);
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">Citizen Issue Portal</h1>
            <p className="text-sm text-slate-400">
              Search any neighborhood or street, inspect nearby civic issues, and report new ones.
            </p>
          </div>
          <Link
            to="/report"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-4 py-2.5 text-sm transition"
          >
            <PlusCircle className="w-4 h-4" />
            Report New Issue
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400 uppercase tracking-wider">Visible Reports</p>
            <p className="text-2xl font-bold text-white mt-1">{data?.total ?? 0}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400 uppercase tracking-wider">Active / Open</p>
            <p className="text-2xl font-bold text-amber-300 mt-1">{activeCount}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400 uppercase tracking-wider">Resolved</p>
            <p className="text-2xl font-bold text-emerald-300 mt-1">{resolvedCount}</p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-6">
              <PlaceSearchInput
                placeholder="Search any location (e.g. 60 Feet Road Kalani Nagar Indore)"
                onSelect={handleSelectPlace}
                onClear={() => setGeoFocus(null)}
                selectedLabel={geoFocus?.label ?? null}
              />
            </div>

            <div className="lg:col-span-3 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Filter by street, ward, keyword..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="lg:col-span-3">
              <select
                aria-label="Search radius"
                value={geoFocus ? radiusMeters : 0}
                disabled={!geoFocus}
                onChange={(e) => setRadiusMeters(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs sm:text-sm text-white disabled:opacity-50"
              >
                <option value={1000}>Within 1 km</option>
                <option value={3000}>Within 3 km</option>
                <option value={5000}>Within 5 km</option>
                <option value={10000}>Within 10 km</option>
                <option value={0}>Select a place for radius</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setViewScope("mine")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                  viewScope === "mine" ? "bg-cyan-500 text-slate-950" : "text-slate-300"
                }`}
              >
                My Reports
              </button>
              <button
                type="button"
                onClick={() => setViewScope("city")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                  viewScope === "city" ? "bg-cyan-500 text-slate-950" : "text-slate-300"
                }`}
              >
                All City Reports
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by status"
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
                aria-label="Filter by priority"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as IssuePriority | "")}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All Priorities</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>

              <select
                aria-label="Filter by category"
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

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter("");
                    setPriorityFilter("");
                    setCategoryFilter("");
                    setKeyword("");
                    setGeoFocus(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-cyan-300 hover:border-cyan-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        <IssueMap
          issues={issues}
          center={mapCenter}
          zoom={geoFocus ? 14 : 13}
          selectedPosition={geoFocus ? [geoFocus.lat, geoFocus.lon] : null}
          heightClass="h-72"
        />

        {isLoading ? (
          <div className="text-sm text-slate-400 py-8 text-center">Loading reports...</div>
        ) : error ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-300">
            Failed to load issues. Verify the backend server is running.
          </div>
        ) : issues.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center space-y-3">
            <p className="text-slate-300 text-sm">
              No civic issues found in this search area or filter.
            </p>
            <Link
              to="/report"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-cyan-400 hover:underline"
            >
              Report an issue at this location →
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {issues.map((issue) => {
              const thumb = issue.media.find((m) => m.media_type === "report_original");
              return (
                <div
                  key={issue.id}
                  className="group rounded-xl border border-slate-800 bg-slate-900 overflow-hidden hover:border-cyan-500/50 transition flex flex-col"
                >
                  <Link to={`/issues/${issue.id}`} className="block">
                    {thumb ? (
                      <img
                        src={resolveMediaUrl(thumb.file_path)}
                        alt={issue.title}
                        className="h-44 w-full object-cover bg-slate-950"
                      />
                    ) : (
                      <div className="h-44 w-full bg-slate-950 flex items-center justify-center text-xs text-slate-600">
                        No photo attached
                      </div>
                    )}
                  </Link>
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          title={`Filter by status: ${issue.status}`}
                          onClick={() =>
                            setStatusFilter((prev) => (prev === issue.status ? "" : issue.status))
                          }
                          className="cursor-pointer hover:opacity-85 transition"
                        >
                          <StatusBadge status={issue.status} />
                        </button>
                        <button
                          type="button"
                          title={`Filter by priority: ${issue.priority}`}
                          onClick={() =>
                            setPriorityFilter((prev) =>
                              prev === issue.priority ? "" : issue.priority
                            )
                          }
                          className="cursor-pointer hover:opacity-85 transition"
                        >
                          <PriorityBadge priority={issue.priority} />
                        </button>
                        <button
                          type="button"
                          title={`Filter by category: ${CATEGORY_LABELS[issue.category]}`}
                          onClick={() =>
                            setCategoryFilter((prev) =>
                              prev === issue.category ? "" : issue.category
                            )
                          }
                          className="cursor-pointer hover:opacity-85 transition"
                        >
                          <CategoryBadge category={issue.category} />
                        </button>
                      </div>
                      <Link to={`/issues/${issue.id}`} className="block space-y-1">
                        <h2 className="font-semibold text-white group-hover:text-cyan-300 transition line-clamp-1">
                          {issue.title}
                        </h2>
                        <p className="text-xs text-slate-400 line-clamp-2">
                          {issue.description || "No description provided."}
                        </p>
                      </Link>
                    </div>
                    <div className="space-y-2 pt-2 border-t border-slate-800/80">
                      <SeverityMeter score={issue.severity_score} />
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                        <span className="flex items-center gap-1 truncate">
                          <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span className="truncate">
                            {issue.address ||
                              `${issue.latitude.toFixed(4)}, ${issue.longitude.toFixed(4)}`}
                          </span>
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => confirmMutation.mutate(issue.id)}
                            title="Confirm / Upvote this issue"
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer transition ${
                              issue.confirmed_by_me
                                ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300"
                                : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                            }`}
                          >
                            <ThumbsUp className="w-3 h-3" />
                            {issue.confirmations_count}
                          </button>
                          <Link
                            to={`/issues/${issue.id}`}
                            className="inline-flex items-center gap-1 text-slate-400 hover:text-cyan-300 text-[11px]"
                          >
                            <MessageSquare className="w-3 h-3" />
                            {issue.comments.length}
                          </Link>
                          <Link
                            to={`/issues/${issue.id}`}
                            className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300 font-medium"
                          >
                            Details
                            <ArrowRight className="w-3 h-3" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
