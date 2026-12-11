import { Upload, X } from "lucide-react";
import { useEffect, useState, type ChangeEvent } from "react";

interface ImageDropzoneProps {
  file: File | null;
  onChange: (file: File | null) => void;
  label?: string;
}

export function ImageDropzone({
  file,
  onChange,
  label = "Upload issue photo (JPEG, PNG, WEBP up to 10 MB)",
}: ImageDropzoneProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null;
    onChange(selected);
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-slate-200">{label}</label>
      {previewUrl ? (
        <div className="relative rounded-xl border border-slate-700 bg-slate-900 overflow-hidden">
          <img src={previewUrl} alt="Selected preview" className="w-full max-h-64 object-cover" />
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Remove selected image"
            className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-950/80 text-slate-200 hover:bg-rose-600 transition"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="px-3 py-2 text-xs text-slate-400 border-t border-slate-800 flex justify-between">
            <span className="truncate">{file?.name}</span>
            <span>{file ? `${(file.size / 1024).toFixed(1)} KB` : ""}</span>
          </div>
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-700 bg-slate-900/60 p-6 cursor-pointer hover:border-cyan-500/70 hover:bg-slate-900 transition">
          <Upload className="w-7 h-7 text-cyan-400" />
          <span className="text-sm text-slate-300">Click to select an image</span>
          <span className="text-xs text-slate-500">JPG, PNG, or WEBP</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleFileChange}
          />
        </label>
      )}
    </div>
  );
}

