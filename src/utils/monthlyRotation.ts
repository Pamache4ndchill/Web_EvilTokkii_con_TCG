import { SupabaseClient } from '@supabase/supabase-js';

// Evita llamadas redundantes al RPC en la misma sesión dentro de 60 segundos
let lastCheckAt = 0;
const CHECK_THROTTLE_MS = 60 * 1000;

/**
 * Solicita al servidor de Supabase verificar si ya cerró el mes anterior
 * (corte exacto a las 00:00 del día 1, hora Chile: America/Santiago).
 *
 * Toda la validación de fecha, archivado del Top 10 en `monthly_leaderboards`
 * y reinicio de `profiles.points = 0` se ejecuta exclusivamente en PostgreSQL
 * (SECURITY DEFINER), sin confiar en el reloj del cliente ni permitir escritura
 * directa desde el navegador.
 */
export async function checkAndRotateMonthlyLeaderboard(supabase: SupabaseClient): Promise<boolean> {
  try {
    const now = Date.now();
    if (now - lastCheckAt < CHECK_THROTTLE_MS) {
      return false;
    }
    lastCheckAt = now;

    const { data, error } = await supabase.rpc('check_and_rotate_monthly_leaderboard');

    if (error) {
      console.warn('[MonthlyReset] RPC check_and_rotate_monthly_leaderboard error:', error.message);
      return false;
    }

    return Boolean(data);
  } catch (err) {
    console.error('[MonthlyReset] Error checking monthly rotation:', err);
    return false;
  }
}
