import { createClient, SupabaseClient } from '@supabase/supabase-js';
import mongoose from 'mongoose';

let mongoConnected = false;
let supabaseClient: SupabaseClient | null = null;
let supabaseReady = false;
let supabaseV2Ready = false;
let supabaseV3Ready = false;

function getSupabaseUrl(): string {
  return process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
}

function getSupabaseServiceKey(): string {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    ''
  );
}

export async function connectDatabase(): Promise<boolean> {
  if (process.env.NODE_ENV === 'test' && process.env.INSPARX_DATA_DIR) {
    supabaseClient = null;
    supabaseReady = false;
    supabaseV2Ready = false;
    supabaseV3Ready = false;
    mongoConnected = false;
    return false;
  }

  const supabaseUrl = getSupabaseUrl();
  const supabaseServiceKey = getSupabaseServiceKey();

  if (supabaseUrl && supabaseServiceKey) {
    try {
      const client = createClient(supabaseUrl, supabaseServiceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error } = await client.from('insparx_users').select('id').limit(1);
      supabaseClient = client;

      if (!error) {
        supabaseReady = true;
        console.log('[DB] Connected to Supabase Postgres (insparx_users schema verified).');

        // Detect migration 002 (v2 columns + notifications & audit logs tables)
        const [v2ColCheck, notifCheck, auditCheck] = await Promise.all([
          client.from('insparx_claims').select('trigger_key').limit(1),
          client.from('insparx_notifications').select('id').limit(1),
          client.from('insparx_audit_logs').select('id').limit(1),
        ]);
        if (!v2ColCheck.error && !notifCheck.error && !auditCheck.error) {
          supabaseV2Ready = true;
          console.log('[DB] Supabase migration 002 verified (v2 columns, notifications, audit logs ready).');
          const [v3ShiftCheck, v3WalletCheck] = await Promise.all([
            client.from('insparx_shifts').select('id').limit(1),
            client.from('insparx_wallet_entries').select('id').limit(1),
          ]);
          supabaseV3Ready = !v3ShiftCheck.error && !v3WalletCheck.error;
        } else {
          supabaseV2Ready = false;
          supabaseV3Ready = false;
          console.warn(
            '[DB] Supabase migration 002 not detected — omitting v2 columns from Supabase writes and storing notifications/audit logs locally until supabase/migrations/002_insparx_v2_features.sql is applied.'
          );
        }
        return true;
      }

      console.warn(
        '[DB] Supabase client configured, but schema not ready yet:',
        error.message,
        '— run supabase/migrations/001_insparx_schema.sql. Falling back until tables exist.'
      );
      supabaseReady = false;
      supabaseV2Ready = false;
    } catch (error) {
      console.warn('[DB] Supabase check failed:', (error as Error).message);
      supabaseReady = false;
      supabaseV2Ready = false;
    }
  }

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    console.log('[DB] Using local JSON persistence store (data/store.json).');
    mongoConnected = false;
    return false;
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 3000,
    });
    mongoConnected = true;
    console.log('[DB] Connected to MongoDB successfully.');
    return true;
  } catch (error) {
    console.warn('[DB] MongoDB connection failed, falling back to local JSON store:', (error as Error).message);
    mongoConnected = false;
    return false;
  }
}

export function isMongoConnected(): boolean {
  return mongoConnected && mongoose.connection.readyState === 1;
}

export function isSupabaseConnected(): boolean {
  return supabaseReady && supabaseClient !== null;
}

export function isSupabaseV2Connected(): boolean {
  return isSupabaseConnected() && supabaseV2Ready;
}

export function isSupabaseV3Connected(): boolean {
  return isSupabaseConnected() && supabaseV3Ready;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabaseServiceKey());
}

export function hasSupabaseClient(): boolean {
  return supabaseClient !== null;
}

export function getSupabaseClient(): SupabaseClient {
  if (!supabaseClient) {
    throw new Error('Supabase client is not initialized');
  }
  return supabaseClient;
}

export function createSupabaseAuthClient(): SupabaseClient {
  const url = getSupabaseUrl();
  const key =
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    getSupabaseServiceKey();
  if (!url || !key) {
    throw new Error('Supabase auth credentials are not configured');
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
