import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Clock, MapPin, MessageSquare, Send, ThumbsUp } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { issuesApi } from "../api";
import { extractErrorMessage, resolveMediaUrl } from "../api/client";
import {
  AppLayout,
  CategoryBadge,
  IssueMap,
  PriorityBadge,
  SeverityMeter,
  StatusBadge,
  formatEnumLabel,
} from "../components";

export function IssueDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [commentBody, setCommentBody] = useState("");
  const [commentError, setCommentError] = useState<string | null>(null);

  const { data: issue, isLoading, error } = useQuery({
    queryKey: ["issue", id],
    queryFn: () => issuesApi.getById(id!),
    enabled: Boolean(id),
  });

  const confirmMutation = useMutation({
    mutationFn: () => issuesApi.toggleConfirm(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["issue", id] });
      queryClient.invalidateQueries({ queryKey: ["issues"] });
    },
  });

  const commentMutation = useMutation({
    mutationFn: (body: string) => issuesApi.addComment(id!, body),
    onSuccess: () => {
      setCommentBody("");
      setCommentError(null);
      queryClient.invalidateQueries({ queryKey: ["issue", id] });
    },
    onError: (err) => setCommentError(extractErrorMessage(err, "Failed to post comment")),
  });

  if (isLoading) {
    return (
      <AppLayout>
        <div className="py-12 text-center text-slate-400">Loading issue details...</div>
      </AppLayout>
    );
  }

  if (error || !issue) {
    return (
      <AppLayout>
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-rose-300">
          Issue not found or failed to load.
        </div>
      </AppLayout>
    );
  }

  const originalMedia = issue.media.filter((m) => m.media_type === "report_original");
  const annotatedMedia = issue.media.filter((m) => m.media_type === "ai_annotated");
  const proofMedia = issue.media.filter((m) => m.media_type === "resolution_proof");

  const breakdown = (issue.ai_detections?.severity_breakdown ?? null) as {
    base_score?: number;
    confidence_boost?: number;
    area_boost?: number;
    cluster_boost?: number;
  } | null;

  const handleCommentSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (commentBody.trim().length < 2) return;
    commentMutation.mutate(commentBody.trim());
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-cyan-300 transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        {issue.duplicate_of_id && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>This report was flagged as a duplicate of an existing open issue.</span>
            </div>
            <Link
              to={`/issues/${issue.duplicate_of_id}`}
              className="text-xs font-semibold text-amber-300 hover:underline whitespace-nowrap"
            >
              View Original →
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <StatusBadge status={issue.status} />
                  <PriorityBadge priority={issue.priority} />
                  <CategoryBadge category={issue.category} />
                </div>

                <button
                  type="button"
                  disabled={confirmMutation.isPending}
                  onClick={() => confirmMutation.mutate()}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition ${
                    issue.confirmed_by_me
                      ? "border-cyan-500/60 bg-cyan-500/20 text-cyan-300"
                      : "border-slate-700 bg-slate-950 text-slate-200 hover:border-cyan-500/40"
                  }`}
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  {issue.confirmed_by_me ? "Confirmed" : "Confirm Issue"} ({issue.confirmations_count})
                </button>
              </div>

              <h1 className="text-2xl font-bold text-white">{issue.title}</h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                {issue.description || "No additional description provided."}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                <SeverityMeter score={issue.severity_score} />
                <div className="space-y-1 text-xs text-slate-300">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                    <span>
                      {issue.address || "Pinned coordinates"}
                      {issue.ward ? ` · ${issue.ward}` : ""}
                    </span>
                  </div>
                  <div className="text-slate-500">
                    Lat {issue.latitude.toFixed(5)}, Lon {issue.longitude.toFixed(5)}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {originalMedia.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden"
                >
                  <div className="px-3 py-2 border-b border-slate-800 text-xs font-medium text-slate-300">
                    Reported Photo
                  </div>
                  <img
                    src={resolveMediaUrl(m.file_path)}
                    alt="Citizen report"
                    className="w-full h-64 object-cover bg-slate-950"
                  />
                </div>
              ))}

              {annotatedMedia.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-cyan-500/40 bg-slate-900 overflow-hidden"
                >
                  <div className="px-3 py-2 border-b border-slate-800 text-xs font-medium text-cyan-300">
                    AI Annotated Detection
                  </div>
                  <img
                    src={resolveMediaUrl(m.file_path)}
                    alt="AI annotated detection"
                    className="w-full h-64 object-cover bg-slate-950"
                  />
                </div>
              ))}

              {proofMedia.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-emerald-500/40 bg-slate-900 overflow-hidden"
                >
                  <div className="px-3 py-2 border-b border-slate-800 text-xs font-medium text-emerald-300">
                    Resolution Proof Photo
                  </div>
                  <img
                    src={resolveMediaUrl(m.file_path)}
                    alt="Resolution proof"
                    className="w-full h-64 object-cover bg-slate-950"
                  />
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-3">
              <h2 className="text-sm font-semibold text-white">Location on Map</h2>
              <IssueMap
                issues={[issue]}
                center={[issue.latitude, issue.longitude]}
                zoom={15}
                heightClass="h-64"
              />
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-cyan-400" />
                Community &amp; Field Updates ({issue.comments.length})
              </h2>

              {commentError && (
                <p className="text-xs text-rose-300">{commentError}</p>
              )}

              <form onSubmit={handleCommentSubmit} className="flex gap-2">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Add an update, landmark note, or field observation..."
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={commentMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-4 py-2 text-xs cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  Post
                </button>
              </form>

              <div className="space-y-3">
                {issue.comments.length === 0 ? (
                  <p className="text-xs text-slate-500">No comments yet.</p>
                ) : (
                  issue.comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-white">
                          {c.author_name}{" "}
                          <span className="text-[10px] uppercase tracking-wider text-cyan-400 ml-1">
                            {c.author_role.replace("_", " ")}
                          </span>
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {new Date(c.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{c.body}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">AI Diagnosis Summary</h2>
              <div className="text-xs text-slate-300 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-400">Engine</span>
                  <span className="font-mono">
                    {String(issue.ai_detections?.engine ?? "baseline-v1")}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Confidence</span>
                  <span>
                    {issue.ai_confidence != null
                      ? `${Math.round(issue.ai_confidence * 100)}%`
                      : "N/A"}
                  </span>
                </div>
                {breakdown && (
                  <div className="pt-2 border-t border-slate-800 space-y-1.5">
                    <span className="text-slate-400 block">Severity Breakdown</span>
                    {[
                      { label: "Category Base", val: breakdown.base_score ?? 0, max: 70 },
                      { label: "AI Confidence", val: breakdown.confidence_boost ?? 0, max: 12 },
                      { label: "Defect Area", val: breakdown.area_boost ?? 0, max: 15 },
                      { label: "Nearby Cluster", val: breakdown.cluster_boost ?? 0, max: 20 },
                    ].map((row) => (
                      <div key={row.label} className="space-y-0.5">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">{row.label}</span>
                          <span className="font-mono text-slate-200">+{row.val}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-cyan-500"
                            style={{
                              width: `${Math.min(100, Math.round((row.val / row.max) * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {Array.isArray(issue.ai_detections?.objects) &&
                  issue.ai_detections.objects.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-1">
                      <span className="text-slate-400 block">Detected Regions</span>
                      {(
                        issue.ai_detections.objects as {
                          raw_label: string;
                          confidence: number;
                          source: string;
                        }[]
                      ).map((obj, idx) => (
                        <div key={idx} className="flex justify-between text-[11px]">
                          <span>
                            {obj.raw_label} ({obj.source})
                          </span>
                          <span className="font-mono text-cyan-300">
                            {Math.round(obj.confidence * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                <div className="flex justify-between pt-2 border-t border-slate-800">
                  <span className="text-slate-400">Reported At</span>
                  <span>{new Date(issue.created_at).toLocaleString()}</span>
                </div>
                {issue.resolved_at && (
                  <div className="flex justify-between text-emerald-300">
                    <span>Resolved At</span>
                    <span>{new Date(issue.resolved_at).toLocaleString()}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-4">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-cyan-400" />
                Status Timeline
              </h2>
              <ol className="space-y-4 border-l border-slate-700 ml-2 pl-4">
                {issue.status_history.map((entry) => (
                  <li key={entry.id} className="relative space-y-1">
                    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-cyan-400 ring-4 ring-slate-900" />
                    <p className="text-xs font-semibold text-white">
                      {formatEnumLabel(entry.to_status)}
                    </p>
                    {entry.comment && <p className="text-xs text-slate-300">{entry.comment}</p>}
                    <p className="text-[11px] text-slate-500">
                      {new Date(entry.created_at).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
