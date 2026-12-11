import React from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Circle, MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';

interface ZoneMapProps {
  lat: number;
  lon: number;
  city: string;
  zoneLabel: string;
  riskTier: string;
  numericRiskScore: number;
}

const RISK_COLORS: Record<string, { stroke: string; fill: string }> = {
  Low: { stroke: 'var(--insparx-success)', fill: 'var(--insparx-success)' },
  Moderate: { stroke: 'var(--insparx-accent)', fill: 'var(--insparx-accent)' },
  Elevated: { stroke: 'var(--insparx-warning)', fill: 'var(--insparx-warning)' },
  High: { stroke: 'var(--insparx-error)', fill: 'var(--insparx-error)' },
};

const riderMarkerIcon = L.divIcon({
  className: 'insparx-rider-pin',
  html: '<div class="w-4 h-4 rounded-full bg-accent border-2 border-surface shadow-sm"></div>',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

export const ZoneMap: React.FC<ZoneMapProps> = ({
  lat,
  lon,
  city,
  zoneLabel,
  riskTier,
  numericRiskScore,
}) => {
  const palette = RISK_COLORS[riskTier] || RISK_COLORS.Moderate;

  return (
    <MapContainer
      key={`${lat.toFixed(3)}-${lon.toFixed(3)}`}
      center={[lat, lon]}
      zoom={12}
      scrollWheelZoom={false}
      className="w-full h-full min-h-[380px] z-0"
    >
      <TileLayer
        attribution="&copy; OpenStreetMap contributors"
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Circle
        center={[lat, lon]}
        radius={3200}
        pathOptions={{
          color: palette.stroke,
          fillColor: palette.fill,
          fillOpacity: 0.18,
          weight: 2,
        }}
      />
      <Marker position={[lat, lon]} icon={riderMarkerIcon}>
        <Popup>
          <div className="text-xs font-sans">
            <p className="font-bold">{zoneLabel || city}</p>
            <p className="tabular-nums">
              Risk: {riskTier} ({numericRiskScore}/100)
            </p>
          </div>
        </Popup>
      </Marker>
    </MapContainer>
  );
};

export default ZoneMap;
