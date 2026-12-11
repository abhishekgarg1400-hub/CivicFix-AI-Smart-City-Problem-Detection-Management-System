import { useEffect } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { Link } from "react-router-dom";
import type { Issue, IssuePriority } from "../types";
import { CATEGORY_LABELS } from "./Badges";

const PRIORITY_COLORS: Record<IssuePriority, string> = {
  low: "#94a3b8",
  medium: "#f59e0b",
  high: "#f97316",
  critical: "#f43f5e",
};

function RecenterMap({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center);
  }, [center, map]);
  return null;
}

function MapClickPicker({
  onSelect,
}: {
  onSelect: (lat: number, lon: number) => void;
}) {
  useMapEvents({
    click(e) {
      onSelect(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    },
  });
  return null;
}

interface IssueMapProps {
  issues?: Issue[];
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  selectedPosition?: [number, number] | null;
  onPickLocation?: (lat: number, lon: number) => void;
}

export function IssueMap({
  issues = [],
  center = [22.7196, 75.8577],
  zoom = 13,
  heightClass = "h-80",
  selectedPosition = null,
  onPickLocation,
}: IssueMapProps) {
  return (
    <div className={`w-full ${heightClass} rounded-xl overflow-hidden border border-slate-800`}>
      <MapContainer center={center} zoom={zoom} className="w-full h-full z-0">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <RecenterMap center={center} />
        {onPickLocation && <MapClickPicker onSelect={onPickLocation} />}

        {selectedPosition && (
          <CircleMarker
            center={selectedPosition}
            radius={10}
            pathOptions={{ color: "#22d3ee", fillColor: "#06b6d4", fillOpacity: 0.85, weight: 3 }}
          >
            <Popup>
              <div className="text-xs font-medium text-slate-900">
                Selected Report Location ({selectedPosition[0].toFixed(4)},{" "}
                {selectedPosition[1].toFixed(4)})
              </div>
            </Popup>
          </CircleMarker>
        )}

        {issues.map((issue) => (
          <CircleMarker
            key={issue.id}
            center={[issue.latitude, issue.longitude]}
            radius={9}
            pathOptions={{
              color: "#0f172a",
              fillColor: PRIORITY_COLORS[issue.priority],
              fillOpacity: 0.9,
              weight: 2,
            }}
          >
            <Popup>
              <div className="space-y-1 text-slate-900 min-w-44">
                <p className="font-semibold text-sm leading-snug">{issue.title}</p>
                <p className="text-xs text-slate-600">
                  {CATEGORY_LABELS[issue.category]} · {issue.status.replace("_", " ")} ·{" "}
                  {issue.priority.toUpperCase()}
                </p>
                <Link
                  to={`/issues/${issue.id}`}
                  className="inline-block text-xs font-semibold text-cyan-700 hover:underline pt-1"
                >
                  View details →
                </Link>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}

