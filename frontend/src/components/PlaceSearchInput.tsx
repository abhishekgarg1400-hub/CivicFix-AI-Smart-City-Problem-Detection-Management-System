import { Loader2, MapPin, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { geoApi } from "../api";
import type { PlaceSearchItem } from "../types";

interface PlaceSearchInputProps {
  placeholder?: string;
  onSelect: (place: PlaceSearchItem) => void;
  onClear?: () => void;
  selectedLabel?: string | null;
}

export function PlaceSearchInput({
  placeholder = "Search place, road, or area (e.g. 60 Feet Road Kalani Nagar Indore)",
  onSelect,
  onClear,
  selectedLabel,
}: PlaceSearchInputProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setResults([]);
      setOpen(false);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const hits = await geoApi.search(trimmed, 6);
        setResults(hits);
        setOpen(true);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [query]);

  const handleManualSearch = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    setLoading(true);
    try {
      const hits = await geoApi.search(trimmed, 6);
      setResults(hits);
      setOpen(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative w-full">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleManualSearch();
              }
            }}
            placeholder={placeholder}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-8 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
          {loading && (
            <Loader2 className="w-4 h-4 text-cyan-400 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2" />
          )}
        </div>
        <button
          type="button"
          onClick={handleManualSearch}
          className="rounded-lg border border-slate-700 bg-slate-900 hover:border-cyan-500 px-3 py-2 text-xs font-medium text-cyan-300 transition cursor-pointer shrink-0"
        >
          Find Place
        </button>
        {selectedLabel && onClear && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
              setOpen(false);
              onClear();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            Reset
          </button>
        )}
      </div>

      {selectedLabel && (
        <p className="mt-1.5 text-[11px] text-cyan-300 flex items-center gap-1">
          <MapPin className="w-3 h-3 shrink-0" />
          Centered on: <span className="font-medium truncate">{selectedLabel}</span>
        </p>
      )}

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 rounded-xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden z-50 max-h-64 overflow-y-auto divide-y divide-slate-800">
          {results.length === 0 ? (
            <div className="p-3 text-xs text-slate-400">
              No map matches found. Try adding the city name (e.g. &quot;Kalani Nagar Indore&quot;).
            </div>
          ) : (
            results.map((item, idx) => (
              <button
                key={`${item.latitude}-${item.longitude}-${idx}`}
                type="button"
                onClick={() => {
                  setQuery(item.short_name);
                  setOpen(false);
                  onSelect(item);
                }}
                className="w-full text-left px-3 py-2.5 hover:bg-slate-800/80 transition cursor-pointer flex items-start gap-2"
              >
                <MapPin className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-white truncate">{item.short_name}</p>
                  <p className="text-[11px] text-slate-400 truncate">{item.display_name}</p>
                </div>
                <span className="text-[10px] uppercase text-slate-500 shrink-0">{item.source}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

