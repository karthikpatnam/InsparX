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
  Low: { stroke: '#059669', fill: '#10b981' },
  Moderate: { stroke: '#1a56db', fill: '#3b82f6' },
  Elevated: { stroke: '#d97706', fill: '#f59e0b' },
  High: { stroke: '#dc2626', fill: '#ef4444' },
};

const riderMarkerIcon = L.divIcon({
  className: 'insparx-rider-pin',
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#003fb1;border:3px solid #ffffff;box-shadow:0 2px 10px rgba(0,63,177,0.45);"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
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
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Circle
        center={[lat, lon]}
        radius={3200}
        pathOptions={{
          color: palette.stroke,
          fillColor: palette.fill,
          fillOpacity: 0.22,
          weight: 2,
        }}
      />
      <Marker position={[lat, lon]} icon={riderMarkerIcon}>
        <Popup>
          <div className="text-xs font-sans">
            <p className="font-bold">{zoneLabel || city}</p>
            <p>
              Risk: {riskTier} ({numericRiskScore}/100)
            </p>
          </div>
        </Popup>
      </Marker>
    </MapContainer>
  );
};

export default ZoneMap;
