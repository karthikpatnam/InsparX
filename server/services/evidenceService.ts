import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import exifr from 'exifr';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { getSupabaseClient, isSupabaseConnected } from '../config/db.js';
import { AiVerificationResult, ClaimRecord, EvidencePhotoRecord } from '../models/schemas.js';
import { CityCoordinates, resolveCityCoordinates } from './weatherService.js';

export const MAX_EVIDENCE_PHOTOS = 3;
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_EVIDENCE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function getUploadsDir(): string {
  const custom = process.env.INSPARX_UPLOADS_DIR?.trim();
  if (custom) return path.resolve(custom);
  if (process.env.VERCEL) return path.join(os.tmpdir(), 'insparx-uploads');
  return path.join(process.cwd(), 'uploads');
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function evaluateExifFlags(
  exifTimestamp: string | undefined,
  exifLat: number | undefined,
  exifLon: number | undefined,
  claimCreatedAtIso: string,
  cityCoords: CityCoordinates
): string[] {
  const flags: string[] = [];

  if (exifTimestamp) {
    const photoMs = new Date(exifTimestamp).getTime();
    const claimMs = new Date(claimCreatedAtIso).getTime();
    if (Number.isFinite(photoMs) && Number.isFinite(claimMs)) {
      const ageHours = (claimMs - photoMs) / (1000 * 60 * 60);
      if (ageHours > 24) {
        flags.push('EXIF_STALE_TIMESTAMP');
      }
    }
  }

  if (
    typeof exifLat === 'number' &&
    typeof exifLon === 'number' &&
    Number.isFinite(exifLat) &&
    Number.isFinite(exifLon)
  ) {
    const distanceKm = haversineKm(exifLat, exifLon, cityCoords.lat, cityCoords.lon);
    if (distanceKm > 25) {
      flags.push('EXIF_GPS_MISMATCH');
    }
  }

  return flags;
}

export async function computePerceptualHash(buffer: Buffer): Promise<string> {
  try {
    const { default: sharp } = await import('sharp');
    const { data } = await sharp(buffer)
      .greyscale()
      .resize(9, 8, { fit: 'fill' })
      .raw()
      .toBuffer({ resolveWithObject: true });

    let bits = '';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const left = data[y * 9 + x];
        const right = data[y * 9 + x + 1];
        bits += left > right ? '1' : '0';
      }
    }
    let hex = '';
    for (let i = 0; i < 64; i += 4) {
      hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    }
    return hex;
  } catch {
    return crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 16);
  }
}

export function hammingDistanceHex(hexA: string, hexB: string): number {
  if (!hexA || !hexB || hexA.length !== hexB.length) return 64;
  let dist = 0;
  for (let i = 0; i < hexA.length; i++) {
    const xor = parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16);
    dist += (xor & 1) + ((xor >> 1) & 1) + ((xor >> 2) & 1) + ((xor >> 3) & 1);
  }
  return dist;
}

export async function extractExifMetadata(buffer: Buffer): Promise<{
  exifTimestamp?: string;
  exifLat?: number;
  exifLon?: number;
}> {
  try {
    const parsed = await exifr.parse(buffer, {
      tiff: true,
      exif: true,
      gps: true,
    });
    if (!parsed) return {};

    const rawDate = parsed.DateTimeOriginal || parsed.CreateDate || parsed.ModifyDate;
    let exifTimestamp: string | undefined;
    if (rawDate instanceof Date && Number.isFinite(rawDate.getTime())) {
      exifTimestamp = rawDate.toISOString();
    } else if (typeof rawDate === 'string') {
      const normalized = rawDate.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
      const d = new Date(normalized);
      if (Number.isFinite(d.getTime())) exifTimestamp = d.toISOString();
    }

    const exifLat = typeof parsed.latitude === 'number' && Number.isFinite(parsed.latitude) ? parsed.latitude : undefined;
    const exifLon = typeof parsed.longitude === 'number' && Number.isFinite(parsed.longitude) ? parsed.longitude : undefined;

    return { exifTimestamp, exifLat, exifLon };
  } catch {
    return {};
  }
}

export async function stripExifMetadata(buffer: Buffer, mimeType: string): Promise<Buffer> {
  try {
    const { default: sharp } = await import('sharp');
    const pipeline = sharp(buffer).rotate();
    if (mimeType === 'image/png') {
      return await pipeline.png().toBuffer();
    }
    if (mimeType === 'image/webp') {
      return await pipeline.webp({ quality: 88 }).toBuffer();
    }
    return await pipeline.jpeg({ quality: 88 }).toBuffer();
  } catch {
    return buffer;
  }
}

export async function storeEvidenceFiles(
  claimId: string,
  files: Array<{ originalname: string; mimetype: string; buffer: Buffer }>,
  workerCity: string,
  claimCreatedAtIso: string
): Promise<{
  photos: EvidencePhotoRecord[];
  strippedBuffers: Array<{ mimeType: string; buffer: Buffer }>;
}> {
  const cityCoords = await resolveCityCoordinates(workerCity || 'Mumbai');
  const photos: EvidencePhotoRecord[] = [];
  const strippedBuffers: Array<{ mimeType: string; buffer: Buffer }> = [];

  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim();

  for (let i = 0; i < Math.min(files.length, MAX_EVIDENCE_PHOTOS); i++) {
    const file = files[i];
    const exif = await extractExifMetadata(file.buffer);
    const flags = evaluateExifFlags(
      exif.exifTimestamp,
      exif.exifLat,
      exif.exifLon,
      claimCreatedAtIso,
      cityCoords
    );
    const phash = await computePerceptualHash(file.buffer);
    const stripped = await stripExifMetadata(file.buffer, file.mimetype);
    strippedBuffers.push({ mimeType: file.mimetype, buffer: stripped });

    const ext = file.mimetype === 'image/png' ? 'png' : file.mimetype === 'image/webp' ? 'webp' : 'jpg';
    const photoId = crypto.randomUUID();
    const safeFilename = `${photoId}.${ext}`;
    let url = `/uploads/${claimId}/${safeFilename}`;

    let uploadedToSupabase = false;
    if (bucket && isSupabaseConnected()) {
      try {
        const storagePath = `claims/${claimId}/${safeFilename}`;
        const { error } = await getSupabaseClient().storage
          .from(bucket)
          .upload(storagePath, stripped, { contentType: file.mimetype, upsert: true });
        if (!error) {
          const { data } = getSupabaseClient().storage.from(bucket).getPublicUrl(storagePath);
          if (data?.publicUrl) {
            url = data.publicUrl;
            uploadedToSupabase = true;
          }
        }
      } catch {
        // Fallback to local uploads/
      }
    }

    if (!uploadedToSupabase) {
      const claimDir = path.join(getUploadsDir(), claimId);
      fs.mkdirSync(claimDir, { recursive: true });
      fs.writeFileSync(path.join(claimDir, safeFilename), stripped);
    }

    photos.push({
      id: photoId,
      filename: file.originalname || safeFilename,
      url,
      mimeType: file.mimetype,
      sizeBytes: stripped.length,
      phash,
      exifTimestamp: exif.exifTimestamp,
      exifLat: exif.exifLat,
      exifLon: exif.exifLon,
      flags,
    });
  }

  return { photos, strippedBuffers };
}

export async function verifyEvidenceWithAI(
  photos: EvidencePhotoRecord[],
  strippedBuffers: Array<{ mimeType: string; buffer: Buffer }>,
  claimTitle: string,
  category: ClaimRecord['category']
): Promise<AiVerificationResult> {
  const checkedAt = new Date().toISOString();
  const anyFlags = photos.some((p) => p.flags.length > 0);

  const hazardByCategory: Record<ClaimRecord['category'], string> = {
    WEATHER: 'Water-logging / Heavy Rain Disruption',
    TRAFFIC: 'Road Congestion / Closure',
    HEALTH: 'Heat / Air Quality Stress',
    ACCIDENT: 'Road Incident / Vehicle Damage',
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey && apiKey !== 'MY_GEMINI_API_KEY' && strippedBuffers.length > 0) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [
        {
          text: `You are an insurance claim photo verifier for InsparX gig workers in India.
Claim title: "${claimTitle}"
Claim category: ${category}
Analyze the attached photo(s) and return strict JSON:
{
  "matchesClaim": boolean,
  "hazardType": string,
  "severity": number (0 to 10),
  "reasons": string[]
}`,
        },
        ...strippedBuffers.map((b) => ({
          inlineData: {
            data: b.buffer.toString('base64'),
            mimeType: b.mimeType,
          },
        })),
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: parts,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matchesClaim: { type: Type.BOOLEAN },
              hazardType: { type: Type.STRING },
              severity: { type: Type.NUMBER },
              reasons: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['matchesClaim', 'hazardType', 'severity', 'reasons'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}');
      return {
        matchesClaim: Boolean(parsed.matchesClaim),
        hazardType: String(parsed.hazardType || hazardByCategory[category]),
        severity: Math.max(0, Math.min(10, Number(parsed.severity ?? 6))),
        reasons:
          Array.isArray(parsed.reasons) && parsed.reasons.length > 0
            ? parsed.reasons.map(String)
            : ['Gemini vision evidence assessment completed.'],
        source: 'gemini',
        checkedAt,
      };
    } catch (err) {
      console.warn('[EvidenceAI] Gemini vision unavailable, using deterministic fallback:', (err as Error).message);
    }
  }

  // Deterministic fallback when Gemini is absent or no photos were attached
  const lower = claimTitle.toLowerCase();
  const hasHazardKeywords =
    /rain|flood|water|storm|wind|heat|aqi|smog|traffic|jam|accident|slip|crash|hospital/.test(lower);
  const matchesClaim = photos.length > 0 ? !anyFlags || hasHazardKeywords : hasHazardKeywords;
  const severity = photos.length > 0 ? (anyFlags ? 4 : hasHazardKeywords ? 7 : 5) : 4;
  const reasons: string[] = [];

  if (photos.length > 0) {
    reasons.push(`${photos.length} stripped evidence photo(s) attached (EXIF scrubbed).`);
  }
  if (anyFlags) {
    reasons.push('EXIF metadata flags detected (stale timestamp or GPS >25 km from city).');
  } else if (photos.length > 0) {
    reasons.push('Evidence metadata consistent with worker city and claim timeline.');
  }
  if (!hasHazardKeywords) {
    reasons.push('Claim title contains generic wording; manual verification recommended.');
  }

  return {
    matchesClaim,
    hazardType: hazardByCategory[category],
    severity,
    reasons,
    source: 'heuristic',
    checkedAt,
  };
}
