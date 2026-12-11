import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Cpu, Crosshair, Send, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { aiApi, geoApi, issuesApi } from "../api";
import { extractErrorMessage } from "../api/client";
import {
  AppLayout,
  CATEGORY_LABELS,
  CategoryBadge,
  ImageDropzone,
  IssueMap,
  PlaceSearchInput,
  PriorityBadge,
  SeverityMeter,
} from "../components";
import type { AIPreviewResponse, IssueCategory, PlaceSearchItem } from "../types";

const CATEGORIES: IssueCategory[] = [
  "other",
  "pothole",
  "garbage_dump",
  "broken_streetlight",
  "water_leak",
  "damaged_sign",
  "drainage_blockage",
];

export function ReportIssuePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<IssueCategory>("other");
  const [description, setDescription] = useState("");
  const [address, setAddress] = useState("");
  const [ward, setWard] = useState("");
  const [latitude, setLatitude] = useState(22.723959);
  const [longitude, setLongitude] = useState(75.82435);
  const [selectedPlaceLabel, setSelectedPlaceLabel] = useState<string | null>(
    "Kalani Nagar, Indore"
  );
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<AIPreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const previewMutation = useMutation({
    mutationFn: (formData: FormData) => aiApi.analyzePreview(formData),
    onSuccess: (res) => {
      setPreview(res);
      if (category === "other" && res.predicted_category) {
        setCategory(res.predicted_category);
      }
    },
    onError: (err) => {
      setError(extractErrorMessage(err, "AI preview failed"));
    },
  });

  const createMutation = useMutation({
    mutationFn: (formData: FormData) => issuesApi.create(formData),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["issues"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      navigate(`/issues/${created.id}`);
    },
    onError: (err) => {
      setError(extractErrorMessage(err, "Failed to submit issue"));
    },
  });

  const runPreview = (file: File, lat = latitude, lon = longitude, cat = category) => {
    const fd = new FormData();
    fd.append("image", file);
    fd.append("latitude", String(lat));
    fd.append("longitude", String(lon));
    if (cat !== "other") fd.append("category", cat);
    previewMutation.mutate(fd);
  };

  const handleImageChange = (file: File | null) => {
    setImageFile(file);
    setPreview(null);
    setError(null);
    if (file) {
      runPreview(file);
    }
  };

  const handleLoadSamplePothole = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 420;
    canvas.height = 280;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Textured asphalt background
    ctx.fillStyle = "#8a8d93";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < 4500; i++) {
      const shade = 110 + ((i * 37) % 60);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect((i * 73) % 420, (i * 41) % 280, 2, 2);
    }
    // Pothole depression with bright edge rim
    ctx.beginPath();
    ctx.ellipse(210, 145, 92, 54, 0.1, 0, Math.PI * 2);
    ctx.fillStyle = "#16181d";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#d5d8de";
    ctx.stroke();

    canvas.toBlob((blob) => {
      if (!blob) return;
      const sampleFile = new File([blob], "sample_pothole.png", { type: "image/png" });
      if (!title.trim()) setTitle("Deep pothole on MG Road lane");
      if (!description.trim()) {
        setDescription("Road surface crater detected by CivicFix AI sample test.");
      }
      if (!address.trim()) setAddress("MG Road, Metro Junction");
      handleImageChange(sampleFile);
    }, "image/png");
  };

  const handleSelectPlace = (place: PlaceSearchItem) => {
    setLatitude(place.latitude);
    setLongitude(place.longitude);
    setAddress(place.short_name);
    if (place.area) setWard(place.area);
    setSelectedPlaceLabel(place.display_name);
    if (imageFile) runPreview(imageFile, place.latitude, place.longitude);
  };

  const applyCoordinatesWithReverse = async (lat: number, lon: number) => {
    setLatitude(lat);
    setLongitude(lon);
    if (imageFile) runPreview(imageFile, lat, lon);
    try {
      const rev = await geoApi.reverse(lat, lon);
      if (rev) {
        setAddress(rev.address);
        if (rev.ward) setWard(rev.ward);
        setSelectedPlaceLabel(rev.display_name);
      }
    } catch {
      // keep manual address if offline
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported by your browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLon = Number(pos.coords.longitude.toFixed(6));
        void applyCoordinatesWithReverse(nextLat, nextLon);
      },
      () => setError("Unable to access GPS location. Please search or click on the map instead.")
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const formData = new FormData();
    formData.append("title", title);
    formData.append("description", description);
    formData.append("category", category);
    formData.append("latitude", String(latitude));
    formData.append("longitude", String(longitude));
    if (address.trim()) formData.append("address", address.trim());
    if (ward.trim()) formData.append("ward", ward.trim());
    if (imageFile) formData.append("image", imageFile);

    createMutation.mutate(formData);
  };

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Report a Civic Issue</h1>
          <p className="text-sm text-slate-400">
            Upload a photo and pin the location. YOLO + OpenCV analysis classifies defects, scores
            severity, and checks nearby duplicates before dispatch.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            {error}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 lg:grid-cols-2 gap-6 rounded-2xl border border-slate-800 bg-slate-900 p-6"
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-200" htmlFor="issue-title">
                Issue Title
              </label>
              <input
                id="issue-title"
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Deep pothole near Metro Station Gate 2"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-200" htmlFor="issue-category">
                Problem Category (leave &quot;Auto / Other&quot; for AI classification)
              </label>
              <select
                id="issue-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as IssueCategory)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === "other" ? "Auto-detect / Other" : CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-200" htmlFor="issue-desc">
                Description
              </label>
              <textarea
                id="issue-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe hazard size, traffic impact, or landmarks..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-200" htmlFor="issue-address">
                  Street / Landmark
                </label>
                <input
                  id="issue-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="MG Road"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-slate-200" htmlFor="issue-ward">
                  Ward / Zone
                </label>
                <input
                  id="issue-ward"
                  type="text"
                  value={ward}
                  onChange={(e) => setWard(e.target.value)}
                  placeholder="Ward 110"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Need an image to test AI detection?</span>
                <button
                  type="button"
                  onClick={handleLoadSamplePothole}
                  className="text-xs font-medium text-cyan-400 hover:text-cyan-300 underline cursor-pointer"
                >
                  Load sample pothole image
                </button>
              </div>
              <ImageDropzone file={imageFile} onChange={handleImageChange} />
            </div>

            {previewMutation.isPending && (
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-300 flex items-center gap-2">
                <Cpu className="w-4 h-4 animate-pulse" />
                Running YOLO + OpenCV defect analysis...
              </div>
            )}

            {preview && (
              <div className="rounded-xl border border-cyan-500/30 bg-slate-950 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    AI Detection Preview ({preview.engine})
                  </span>
                  <PriorityBadge priority={preview.priority} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <CategoryBadge category={preview.resolved_category} />
                  {preview.confidence != null && (
                    <span className="text-xs text-slate-400">
                      Confidence: {Math.round(preview.confidence * 100)}%
                    </span>
                  )}
                </div>

                <SeverityMeter score={preview.severity_score} />

                {preview.potential_duplicate_id && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      Similar open issue detected within 50m.
                    </span>
                    <Link
                      to={`/issues/${preview.potential_duplicate_id}`}
                      className="font-semibold text-amber-300 hover:underline whitespace-nowrap"
                    >
                      View →
                    </Link>
                  </div>
                )}

                {preview.annotated_image_base64 && (
                  <div className="space-y-1">
                    <p className="text-[11px] text-slate-400">Annotated Detections</p>
                    <img
                      src={`data:image/png;base64,${preview.annotated_image_base64}`}
                      alt="AI bounding boxes"
                      className="w-full max-h-56 object-cover rounded-lg border border-slate-800"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-4 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-200">
                  Find Place or Click Map
                </span>
                <button
                  type="button"
                  onClick={handleUseGps}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-cyan-300 hover:border-cyan-500 transition cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Use My GPS
                </button>
              </div>

              <PlaceSearchInput
                onSelect={handleSelectPlace}
                selectedLabel={selectedPlaceLabel}
              />

              <IssueMap
                center={[latitude, longitude]}
                zoom={15}
                heightClass="h-64"
                selectedPosition={[latitude, longitude]}
                onPickLocation={(lat, lon) => {
                  void applyCoordinatesWithReverse(lat, lon);
                }}
              />

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs text-slate-400" htmlFor="issue-lat">
                    Latitude
                  </label>
                  <input
                    id="issue-lat"
                    type="number"
                    step="0.000001"
                    min={-90}
                    max={90}
                    required
                    value={latitude}
                    onChange={(e) => setLatitude(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-slate-400" htmlFor="issue-lon">
                    Longitude
                  </label>
                  <input
                    id="issue-lon"
                    type="number"
                    step="0.000001"
                    min={-180}
                    max={180}
                    required
                    value={longitude}
                    onChange={(e) => setLongitude(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={createMutation.isPending}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-semibold py-3 text-sm transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {createMutation.isPending ? "Analyzing & Submitting..." : "Submit Issue Report"}
            </button>
          </div>
        </form>
      </div>
    </AppLayout>
  );
}
