export type SimulatedWeatherEvent = 'HEAVY_RAIN' | 'HEATWAVE' | 'SEVERE_AQI' | 'STORM' | 'CLEAR';

export interface CityCoordinates {
  city: string;
  lat: number;
  lon: number;
  zoneLabel: string;
}

export interface WeatherSnapshot {
  city: string;
  zoneLabel: string;
  lat: number;
  lon: number;
  temperatureC: number;
  apparentTemperatureC: number;
  precipitationMmH: number;
  weatherCode: number;
  condition: string;
  windSpeedKmh: number;
  humidityPct: number;
  visibilityKm: number;
  usAqi: number;
  pm25: number;
  isDay: boolean;
  source: 'open-meteo' | 'simulated' | 'simulated_event';
  observedAt: string;
  activeEvent?: SimulatedWeatherEvent;
  simulationExpiresAt?: string;
}

export const INDIAN_CITY_COORDINATES: Record<string, CityCoordinates> = {
  mumbai: { city: 'Mumbai', lat: 19.076, lon: 72.8777, zoneLabel: 'Andheri East, Mumbai' },
  delhi: { city: 'Delhi', lat: 28.6139, lon: 77.209, zoneLabel: 'Connaught Place, New Delhi' },
  'new delhi': { city: 'New Delhi', lat: 28.6139, lon: 77.209, zoneLabel: 'Connaught Place, New Delhi' },
  gurgaon: { city: 'Gurgaon', lat: 28.4595, lon: 77.0266, zoneLabel: 'Cyber City, Gurugram' },
  gurugram: { city: 'Gurugram', lat: 28.4595, lon: 77.0266, zoneLabel: 'Cyber City, Gurugram' },
  noida: { city: 'Noida', lat: 28.5355, lon: 77.391, zoneLabel: 'Sector 18, Noida' },
  bengaluru: { city: 'Bengaluru', lat: 12.9716, lon: 77.5946, zoneLabel: 'Koramangala, Bengaluru' },
  bangalore: { city: 'Bengaluru', lat: 12.9716, lon: 77.5946, zoneLabel: 'Koramangala, Bengaluru' },
  hyderabad: { city: 'Hyderabad', lat: 17.385, lon: 78.4867, zoneLabel: 'Madhapur, Hyderabad' },
  chennai: { city: 'Chennai', lat: 13.0827, lon: 80.2707, zoneLabel: 'T. Nagar, Chennai' },
  kolkata: { city: 'Kolkata', lat: 22.5726, lon: 88.3639, zoneLabel: 'Salt Lake, Kolkata' },
  pune: { city: 'Pune', lat: 18.5204, lon: 73.8567, zoneLabel: 'Kothrud, Pune' },
  ahmedabad: { city: 'Ahmedabad', lat: 23.0225, lon: 72.5714, zoneLabel: 'Navrangpura, Ahmedabad' },
  jaipur: { city: 'Jaipur', lat: 26.9124, lon: 75.7873, zoneLabel: 'MI Road, Jaipur' },
  lucknow: { city: 'Lucknow', lat: 26.8467, lon: 80.9462, zoneLabel: 'Gomti Nagar, Lucknow' },
  surat: { city: 'Surat', lat: 21.1702, lon: 72.8311, zoneLabel: 'Adajan, Surat' },
  chandigarh: { city: 'Chandigarh', lat: 30.7333, lon: 76.7794, zoneLabel: 'Sector 17, Chandigarh' },
  kochi: { city: 'Kochi', lat: 9.9312, lon: 76.2673, zoneLabel: 'Edappally, Kochi' },
  indore: { city: 'Indore', lat: 22.7196, lon: 75.8577, zoneLabel: 'Vijay Nagar, Indore' },
  bhopal: { city: 'Bhopal', lat: 23.2599, lon: 77.4126, zoneLabel: 'MP Nagar, Bhopal' },
  nagpur: { city: 'Nagpur', lat: 21.1458, lon: 79.0882, zoneLabel: 'Dharampeth, Nagpur' },
  patna: { city: 'Patna', lat: 25.5941, lon: 85.1376, zoneLabel: 'Kankarbagh, Patna' },
  visakhapatnam: { city: 'Visakhapatnam', lat: 17.6868, lon: 83.2185, zoneLabel: 'MVP Colony, Visakhapatnam' },
  coimbatore: { city: 'Coimbatore', lat: 11.0168, lon: 76.9558, zoneLabel: 'RS Puram, Coimbatore' },
  kurnool: { city: 'Kurnool', lat: 15.8281, lon: 78.0373, zoneLabel: 'Budhwarpet, Kurnool' },
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4500;

interface CachedWeather {
  snapshot: WeatherSnapshot;
  expiresAt: number;
}

interface SimulatedEventEntry {
  city: string;
  event: SimulatedWeatherEvent;
  expiresAt: number;
}

const weatherCache = new Map<string, CachedWeather>();
const geocodeCache = new Map<string, CityCoordinates>();
const simulatedEvents = new Map<string, SimulatedEventEntry>();

export function normalizeCityKey(city: string): string {
  return (city || 'Mumbai').trim().toLowerCase() || 'mumbai';
}

export function describeWeatherCode(code: number): string {
  if (code === 0) return 'Clear Sky';
  if (code >= 1 && code <= 3) return 'Partly Cloudy';
  if (code === 45 || code === 48) return 'Haze & Fog';
  if (code >= 51 && code <= 57) return 'Light Drizzle';
  if (code >= 61 && code <= 67) return code >= 65 ? 'Heavy Rain' : 'Moderate Rain';
  if (code >= 80 && code <= 82) return code === 82 ? 'Torrential Showers' : 'Rain Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Overcast';
}

function deterministicHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function isOfflineWeatherMode(): boolean {
  if (process.env.LIVE_WEATHER === 'false') return true;
  if (process.env.NODE_ENV === 'test' && process.env.LIVE_WEATHER !== 'true') return true;
  return false;
}

export async function resolveCityCoordinates(city: string): Promise<CityCoordinates> {
  const key = normalizeCityKey(city);
  const direct = INDIAN_CITY_COORDINATES[key];
  if (direct) return direct;

  for (const [knownKey, coords] of Object.entries(INDIAN_CITY_COORDINATES)) {
    if (key.includes(knownKey)) {
      return { ...coords, city: city.trim() || coords.city };
    }
  }

  const cachedGeo = geocodeCache.get(key);
  if (cachedGeo) return cachedGeo;

  const cleanCity = (city || 'Mumbai').trim();
  if (!isOfflineWeatherMode()) {
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        cleanCity
      )}&count=1&countryCode=IN`;
      const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (res.ok) {
        const json = (await res.json()) as {
          results?: Array<{ name?: string; latitude?: number; longitude?: number }>;
        };
        const hit = json.results?.[0];
        if (hit && typeof hit.latitude === 'number' && typeof hit.longitude === 'number') {
          const resolved: CityCoordinates = {
            city: hit.name || cleanCity,
            lat: hit.latitude,
            lon: hit.longitude,
            zoneLabel: `${hit.name || cleanCity} Central Zone`,
          };
          geocodeCache.set(key, resolved);
          return resolved;
        }
      }
    } catch {
      // Fallback to deterministic coordinates below
    }
  }

  const h = deterministicHash(key);
  const lat = 12 + (h % 1800) / 100;
  const lon = 72 + ((h >> 4) % 1400) / 100;
  const fallback: CityCoordinates = {
    city: cleanCity,
    lat: Number(lat.toFixed(4)),
    lon: Number(lon.toFixed(4)),
    zoneLabel: `${cleanCity} Central Zone`,
  };
  geocodeCache.set(key, fallback);
  return fallback;
}

function buildSimulatedBaseline(coords: CityCoordinates): WeatherSnapshot {
  const key = normalizeCityKey(coords.city);
  const h = deterministicHash(key);

  // Calibrated baseline per city so offline demos remain realistic and deterministic
  let temperatureC = 28 + (h % 8);
  let precipitationMmH = (h % 10) < 3 ? 1.8 : 0.2;
  let windSpeedKmh = 12 + (h % 15);
  let visibilityKm = 7.5 + ((h % 5) * 0.5);
  let usAqi = 75 + (h % 65);
  let weatherCode = precipitationMmH > 1 ? 61 : 2;

  if (key.includes('mumbai') || key.includes('kochi')) {
    temperatureC = 29.4;
    precipitationMmH = 3.2;
    windSpeedKmh = 21.5;
    visibilityKm = 6.2;
    usAqi = 82;
    weatherCode = 61;
  } else if (key.includes('delhi') || key.includes('noida') || key.includes('gurgaon') || key.includes('gurugram')) {
    temperatureC = 36.2;
    precipitationMmH = 0;
    windSpeedKmh = 14.0;
    visibilityKm = 4.2;
    usAqi = 185;
    weatherCode = 45;
  } else if (key.includes('bengaluru') || key.includes('bangalore')) {
    temperatureC = 25.8;
    precipitationMmH = 1.2;
    windSpeedKmh = 16.4;
    visibilityKm = 8.4;
    usAqi = 68;
    weatherCode = 2;
  } else if (key.includes('kurnool')) {
    temperatureC = 35.4;
    precipitationMmH = 0;
    windSpeedKmh = 17.0;
    visibilityKm = 8.8;
    usAqi = 94;
    weatherCode = 1;
  }

  return {
    city: coords.city,
    zoneLabel: coords.zoneLabel,
    lat: coords.lat,
    lon: coords.lon,
    temperatureC,
    apparentTemperatureC: Number((temperatureC + 2.1).toFixed(1)),
    precipitationMmH,
    weatherCode,
    condition: describeWeatherCode(weatherCode),
    windSpeedKmh,
    humidityPct: precipitationMmH > 1 ? 82 : 56,
    visibilityKm,
    usAqi,
    pm25: Number((usAqi * 0.52).toFixed(1)),
    isDay: true,
    source: 'simulated',
    observedAt: new Date().toISOString(),
  };
}

function applySimulatedEvent(base: WeatherSnapshot, entry: SimulatedEventEntry): WeatherSnapshot {
  const expiresAtIso = new Date(entry.expiresAt).toISOString();
  switch (entry.event) {
    case 'HEAVY_RAIN':
      return {
        ...base,
        precipitationMmH: 18.4,
        weatherCode: 95,
        condition: 'Heavy Rain & Thunderstorm',
        windSpeedKmh: Math.max(base.windSpeedKmh, 34),
        humidityPct: 94,
        visibilityKm: 2.1,
        source: 'simulated_event',
        activeEvent: 'HEAVY_RAIN',
        simulationExpiresAt: expiresAtIso,
        observedAt: new Date().toISOString(),
      };
    case 'STORM':
      return {
        ...base,
        windSpeedKmh: 62.5,
        precipitationMmH: Math.max(base.precipitationMmH, 6.2),
        weatherCode: 95,
        condition: 'Severe Wind Squall & Storm',
        visibilityKm: 2.5,
        source: 'simulated_event',
        activeEvent: 'STORM',
        simulationExpiresAt: expiresAtIso,
        observedAt: new Date().toISOString(),
      };
    case 'HEATWAVE':
      return {
        ...base,
        temperatureC: 43.2,
        apparentTemperatureC: 46.8,
        precipitationMmH: 0,
        weatherCode: 0,
        condition: 'Extreme Heatwave',
        humidityPct: 24,
        visibilityKm: 6.5,
        source: 'simulated_event',
        activeEvent: 'HEATWAVE',
        simulationExpiresAt: expiresAtIso,
        observedAt: new Date().toISOString(),
      };
    case 'SEVERE_AQI':
      return {
        ...base,
        usAqi: 345,
        pm25: 214.0,
        weatherCode: 45,
        condition: 'Severe Hazardous Smog',
        visibilityKm: 1.4,
        source: 'simulated_event',
        activeEvent: 'SEVERE_AQI',
        simulationExpiresAt: expiresAtIso,
        observedAt: new Date().toISOString(),
      };
    case 'CLEAR':
    default:
      return {
        ...base,
        temperatureC: 27.5,
        apparentTemperatureC: 28.2,
        precipitationMmH: 0,
        weatherCode: 0,
        condition: 'Clear Sky',
        windSpeedKmh: 11.2,
        visibilityKm: 10,
        usAqi: 54,
        pm25: 18.4,
        source: 'simulated_event',
        activeEvent: 'CLEAR',
        simulationExpiresAt: expiresAtIso,
        observedAt: new Date().toISOString(),
      };
  }
}

export function setSimulatedEvent(
  city: string,
  event: SimulatedWeatherEvent,
  minutes = 60
): SimulatedEventEntry | null {
  const key = normalizeCityKey(city);
  weatherCache.delete(key);

  if (event === 'CLEAR' && minutes <= 0) {
    simulatedEvents.delete(key);
    return null;
  }

  const entry: SimulatedEventEntry = {
    city: city.trim() || 'Mumbai',
    event,
    expiresAt: Date.now() + Math.max(1, minutes) * 60 * 1000,
  };
  if (event === 'CLEAR') {
    simulatedEvents.delete(key);
    return entry;
  }
  simulatedEvents.set(key, entry);
  return entry;
}

export function getActiveSimulations(): Array<{ city: string; event: SimulatedWeatherEvent; expiresAt: string }> {
  const now = Date.now();
  const active: Array<{ city: string; event: SimulatedWeatherEvent; expiresAt: string }> = [];
  for (const [key, entry] of simulatedEvents.entries()) {
    if (entry.expiresAt <= now) {
      simulatedEvents.delete(key);
    } else {
      active.push({
        city: entry.city,
        event: entry.event,
        expiresAt: new Date(entry.expiresAt).toISOString(),
      });
    }
  }
  return active;
}

export function clearWeatherCache(): void {
  weatherCache.clear();
  simulatedEvents.clear();
}

export async function getWeatherForCity(city: string): Promise<WeatherSnapshot> {
  const coords = await resolveCityCoordinates(city);
  const key = normalizeCityKey(coords.city);

  const simEntry = simulatedEvents.get(key);
  if (simEntry) {
    if (simEntry.expiresAt > Date.now()) {
      const base = buildSimulatedBaseline(coords);
      return applySimulatedEvent(base, simEntry);
    }
    simulatedEvents.delete(key);
  }

  const cached = weatherCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.snapshot;
  }

  if (isOfflineWeatherMode()) {
    const simulated = buildSimulatedBaseline(coords);
    weatherCache.set(key, { snapshot: simulated, expiresAt: Date.now() + CACHE_TTL_MS });
    return simulated;
  }

  try {
    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}` +
      `&current=temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,relative_humidity_2m,visibility,is_day`;
    const aqiUrl =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${coords.lat}&longitude=${coords.lon}` +
      `&current=us_aqi,pm2_5`;

    const [forecastRes, aqiRes] = await Promise.all([
      fetch(forecastUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
      fetch(aqiUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }).catch(() => null),
    ]);

    if (!forecastRes.ok) {
      throw new Error(`Open-Meteo forecast HTTP ${forecastRes.status}`);
    }

    const forecastJson = (await forecastRes.json()) as {
      current?: {
        interval?: number;
        temperature_2m?: number;
        apparent_temperature?: number;
        precipitation?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        relative_humidity_2m?: number;
        visibility?: number;
        is_day?: number;
      };
    };

    const current = forecastJson.current;
    if (!current) {
      throw new Error('Missing current block in Open-Meteo response');
    }

    const intervalSeconds = Number(current.interval ?? 900);
    const rawPrecip = Number(current.precipitation ?? 0);
    const precipitationMmH =
      intervalSeconds > 0 ? Number((rawPrecip * (3600 / intervalSeconds)).toFixed(2)) : rawPrecip;

    let usAqi = 85;
    let pm25 = 28;
    if (aqiRes && aqiRes.ok) {
      const aqiJson = (await aqiRes.json()) as {
        current?: { us_aqi?: number; pm2_5?: number };
      };
      if (aqiJson.current) {
        usAqi = Number(aqiJson.current.us_aqi ?? usAqi);
        pm25 = Number(aqiJson.current.pm2_5 ?? pm25);
      }
    }

    const weatherCode = Number(current.weather_code ?? 0);
    const visibilityMeters = Number(current.visibility ?? 10000);

    const snapshot: WeatherSnapshot = {
      city: coords.city,
      zoneLabel: coords.zoneLabel,
      lat: coords.lat,
      lon: coords.lon,
      temperatureC: Number(current.temperature_2m ?? 28),
      apparentTemperatureC: Number(current.apparent_temperature ?? current.temperature_2m ?? 29),
      precipitationMmH,
      weatherCode,
      condition: describeWeatherCode(weatherCode),
      windSpeedKmh: Number(current.wind_speed_10m ?? 12),
      humidityPct: Number(current.relative_humidity_2m ?? 60),
      visibilityKm: Number((visibilityMeters / 1000).toFixed(1)),
      usAqi,
      pm25,
      isDay: current.is_day !== 0,
      source: 'open-meteo',
      observedAt: new Date().toISOString(),
    };

    weatherCache.set(key, { snapshot, expiresAt: Date.now() + CACHE_TTL_MS });
    return snapshot;
  } catch (err) {
    console.warn('[WeatherService] Open-Meteo fetch failed, using simulated fallback:', (err as Error).message);
    const simulated = buildSimulatedBaseline(coords);
    weatherCache.set(key, { snapshot: simulated, expiresAt: Date.now() + CACHE_TTL_MS });
    return simulated;
  }
}
