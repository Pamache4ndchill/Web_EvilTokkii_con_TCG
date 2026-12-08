-- ============================================================================
-- REINICIO MENSUAL AUTOMÁTICO Y BLINDADO (HORA CHILE: America/Santiago)
-- Ejecutar en el SQL Editor de Supabase: https://przzwhwkiqjsjimfnmgy.supabase.co
--
-- Qué hace este script:
-- 1. Asegura la tabla public.monthly_leaderboards en modo SOLO LECTURA pública.
-- 2. Elimina el RPC antiguo inseguro rotate_monthly_leaderboard(TEXT).
-- 3. Crea el RPC seguro check_and_rotate_monthly_leaderboard() (sin parámetros)
--    que usa el reloj real del servidor en America/Santiago:
--      - Al terminar el último día del mes (23:59:59 Chile) y pasar al día 1
--        (00:00:00 Chile), guarda el Top 10 del mes que cerró y reinicia todos
--        los puntos de public.profiles a 0.
--      - Es idempotente y usa pg_advisory_xact_lock (cero condiciones de carrera).
--      - Funciona aunque nadie entre justo el día 1 (se dispara en la primera
--        visita del mes nuevo o automáticamente vía pg_cron).
-- 4. Archiva el ranking acumulado actual bajo el mes anterior y reinicia todos
--    los puntos a 0 hoy para empezar el mes actual completamente limpio.
-- 5. Si pg_cron está disponible, programa la ejecución automática cada día 1
--    a las 00:05 hora Chile (cubre horario de verano UTC-3 e invierno UTC-4).
-- ============================================================================

-- 1. Tabla de historial mensual
CREATE TABLE IF NOT EXISTS public.monthly_leaderboards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year_month VARCHAR(7) UNIQUE NOT NULL, -- Ej: '2026-11'
  leaderboard_data JSONB NOT NULL,       -- Top 10: [{username, avatar_url, points, role}]
  created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

-- 2. RLS estricto: SOLO LECTURA pública (nadie puede insertar rankings falsos)
ALTER TABLE public.monthly_leaderboards ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'monthly_leaderboards'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.monthly_leaderboards', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "monthly_leaderboards_public_read_only"
  ON public.monthly_leaderboards
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- 3. Eliminar la función anterior vulnerable (que aceptaba parámetros del cliente)
DROP FUNCTION IF EXISTS public.rotate_monthly_leaderboard(TEXT);

-- 4. Nueva función segura 100% controlada por el reloj del servidor (Chile)
CREATE OR REPLACE FUNCTION public.check_and_rotate_monthly_leaderboard()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now_chile TIMESTAMP;
  v_prev_month TEXT;
  v_already_rotated BOOLEAN;
  v_top_users JSONB;
BEGIN
  -- Bloqueo transaccional para evitar ejecuciones simultáneas duplicadas
  PERFORM pg_advisory_xact_lock(982451653);

  -- Hora oficial de Chile (maneja automáticamente UTC-3 / UTC-4)
  v_now_chile := NOW() AT TIME ZONE 'America/Santiago';

  -- Mes anterior que acaba de cerrar (ej: el 1 de Enero 2027 00:00 -> '2026-12')
  v_prev_month := to_char(date_trunc('month', v_now_chile) - interval '1 month', 'YYYY-MM');

  -- Si el mes anterior ya fue archivado y reiniciado, no hacer nada
  SELECT EXISTS(
    SELECT 1 FROM public.monthly_leaderboards WHERE year_month = v_prev_month
  ) INTO v_already_rotated;

  IF v_already_rotated THEN
    RETURN FALSE;
  END IF;

  -- Guardar snapshot del Top 10 con puntos > 0
  SELECT COALESCE(jsonb_agg(u), '[]'::jsonb)
  INTO v_top_users
  FROM (
    SELECT username, avatar_url, points, role
    FROM public.profiles
    WHERE COALESCE(points, 0) > 0
    ORDER BY points DESC, updated_at ASC
    LIMIT 10
  ) u;

  INSERT INTO public.monthly_leaderboards (year_month, leaderboard_data)
  VALUES (v_prev_month, v_top_users)
  ON CONFLICT (year_month) DO NOTHING;

  -- Reiniciar todos los puntos a 0 para el nuevo mes
  UPDATE public.profiles
  SET points = 0
  WHERE COALESCE(points, 0) <> 0;

  RETURN TRUE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_and_rotate_monthly_leaderboard() TO anon, authenticated;

-- 5. LIMPIEZA INMEDIATA DE PUNTOS ACUMULADOS ANTERIORES
-- Ejecuta la rotación ahora mismo: archiva el acumulado previo bajo el mes anterior
-- y deja a todos los usuarios en 0 puntos para partir limpio este mes.
SELECT public.check_and_rotate_monthly_leaderboard() AS reinicio_inicial_ejecutado;

-- Por si el mes anterior ya existía y quedaban puntos residuales, forzar 0 hoy:
UPDATE public.profiles
SET points = 0
WHERE COALESCE(points, 0) <> 0;

-- 6. (Opcional automático) Programar cron en Supabase si pg_cron está habilitado
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'tokkii_monthly_points_reset';

    -- Corre el día 1 de cada mes a las 03:05 y 04:05 UTC (= 00:05 Chile en verano UTC-3 e invierno UTC-4)
    -- Al ser idempotente, solo resetea una vez exactamente al cruzar las 00:00 de Chile.
    PERFORM cron.schedule(
      'tokkii_monthly_points_reset',
      '5 3,4 1 * *',
      'SELECT public.check_and_rotate_monthly_leaderboard();'
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron no disponible o sin permisos; el respaldo automático al visitar la web sigue activo.';
END $$;
