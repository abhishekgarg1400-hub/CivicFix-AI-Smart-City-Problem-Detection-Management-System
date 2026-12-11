import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, MapPin, Play } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { assignmentsApi } from "../api";
import { extractErrorMessage, resolveMediaUrl } from "../api/client";
import {
  AppLayout,
  CategoryBadge,
  ImageDropzone,
  PriorityBadge,
  SeverityMeter,
  StatusBadge,
} from "../components";
import type { Assignment } from "../types";

export function WorkerDashboard() {
  const queryClient = useQueryClient();
  const [activeOnly, setActiveOnly] = useState(true);
  const [resolvingTask, setResolvingTask] = useState<Assignment | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const { data: assignments = [], isLoading } = useQuery({
    queryKey: ["assignments", "mine", activeOnly],
    queryFn: () => assignmentsApi.mine(activeOnly),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, formData }: { id: string; formData: FormData }) =>
      assignmentsApi.updateStatus(id, formData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["assignments"] });
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      setResolvingTask(null);
      setResolutionNotes("");
      setProofFile(null);
      setFeedback({ type: "ok", text: "Assignment status updated and citizen notified." });
    },
    onError: (err) => setFeedback({ type: "err", text: extractErrorMessage(err) }),
  });

  const handleStartWork = (assignmentId: string) => {
    const fd = new FormData();
    fd.append("status", "in_progress");
    fd.append("resolution_notes", "Field crew arrived on site");
    statusMutation.mutate({ id: assignmentId, formData: fd });
  };

  const handleResolveSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!resolvingTask) return;
    const fd = new FormData();
    fd.append("status", "resolved");
    if (resolutionNotes.trim()) fd.append("resolution_notes", resolutionNotes.trim());
    if (proofFile) fd.append("proof_image", proofFile);
    statusMutation.mutate({ id: resolvingTask.id, formData: fd });
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">Field Crew Task Queue</h1>
            <p className="text-sm text-slate-400">
              Start assigned repairs and upload completion proof photos to notify citizens.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => setActiveOnly(true)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                activeOnly ? "bg-cyan-500 text-slate-950" : "text-slate-300"
              }`}
            >
              Active Tasks
            </button>
            <button
              type="button"
              onClick={() => setActiveOnly(false)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                !activeOnly ? "bg-cyan-500 text-slate-950" : "text-slate-300"
              }`}
            >
              All History
            </button>
          </div>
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

        {isLoading ? (
          <div className="text-sm text-slate-400 py-8 text-center">Loading assigned tasks...</div>
        ) : assignments.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
            No field tasks in this queue.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {assignments.map((task) => {
              const issue = task.issue;
              const thumb = issue?.media.find((m) => m.media_type === "report_original");
              return (
                <div
                  key={task.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    {thumb && (
                      <img
                        src={resolveMediaUrl(thumb.file_path)}
                        alt={issue?.title ?? "Issue"}
                        className="h-44 w-full object-cover bg-slate-950"
                      />
                    )}
                    <div className="p-5 space-y-3">
                      {issue && (
                        <>
                          <div className="flex flex-wrap gap-1.5">
                            <StatusBadge status={issue.status} />
                            <PriorityBadge priority={issue.priority} />
                            <CategoryBadge category={issue.category} />
                          </div>
                          <Link
                            to={`/issues/${issue.id}`}
                            className="block text-lg font-semibold text-white hover:text-cyan-300"
                          >
                            {issue.title}
                          </Link>
                          <div className="flex items-center gap-1.5 text-xs text-slate-400">
                            <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                            <span>
                              {issue.address ||
                                `${issue.latitude.toFixed(4)}, ${issue.longitude.toFixed(4)}`}
                            </span>
                          </div>
                          <SeverityMeter score={issue.severity_score} />
                        </>
                      )}

                      {task.notes && (
                        <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs text-slate-300">
                          <span className="font-semibold text-cyan-400">Admin notes: </span>
                          {task.notes}
                        </div>
                      )}
                    </div>
                  </div>

                  {task.is_active && issue && (
                    <div className="px-5 py-3 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-950/40">
                      {issue.status === "assigned" && (
                        <button
                          type="button"
                          disabled={statusMutation.isPending}
                          onClick={() => handleStartWork(task.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Start Work
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setResolvingTask(task)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 text-slate-950 px-3 py-1.5 text-xs font-semibold hover:bg-emerald-400 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Resolved
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {resolvingTask && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
            <h3 className="text-lg font-semibold text-white">Complete Repair &amp; Notify</h3>
            <p className="text-xs text-slate-400">{resolvingTask.issue?.title}</p>

            <form onSubmit={handleResolveSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">
                  Resolution Summary
                </label>
                <textarea
                  required
                  rows={3}
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Describe the repair completed..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              <ImageDropzone
                file={proofFile}
                onChange={setProofFile}
                label="Resolution Proof Photo (optional)"
              />

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResolvingTask(null)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={statusMutation.isPending}
                  className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs cursor-pointer"
                >
                  {statusMutation.isPending ? "Submitting..." : "Submit Resolution"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

