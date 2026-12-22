-- ============================================================================
-- MAYOR O MENOR: TABLA DE PARTIDAS + RPC ATÓMICA 50% / 50% REAL
-- Ejecuta este script en el SQL Editor de Supabase (przzwhwkiqjsjimfnmgy).
--
-- Beneficios:
-- 1. Sorteo 100% justo 1..100 en el servidor (50% MAYOR >50 / 50% MENOR <=50).
-- 2. Descuento y pago atómicos con bloqueo de fila (evita doble gasto).
-- 3. Límite real de 10 partidas/día guardado en BD (no editable por localStorage).
-- 4. Registro automático en estadísticas diarias (user_quiz_completions).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.mayor_menor_plays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  play_date DATE NOT NULL DEFAULT CURRENT_DATE,
  choice TEXT NOT NULL CHECK (choice IN ('mayor', 'menor')),
  bet_amount INTEGER NOT NULL CHECK (bet_amount >= 1),
  final_num INTEGER NOT NULL CHECK (final_num BETWEEN 1 AND 100),
  won BOOLEAN NOT NULL,
  payout INTEGER NOT NULL CHECK (payout >= 0),
  net_change INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mayor_menor_plays_user_date
  ON public.mayor_menor_plays (user_id, play_date);

ALTER TABLE public.mayor_menor_plays ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Permitir lectura propia de mayor_menor_plays" ON public.mayor_menor_plays;
DROP POLICY IF EXISTS "Permitir service_role control total mayor_menor_plays" ON public.mayor_menor_plays;

CREATE POLICY "Permitir lectura propia de mayor_menor_plays"
ON public.mayor_menor_plays FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Permitir service_role control total mayor_menor_plays"
ON public.mayor_menor_plays FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.play_mayor_menor(
  p_choice TEXT,
  p_bet INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_choice TEXT;
  v_today DATE := CURRENT_DATE;
  v_daily_limit CONSTANT INTEGER := 10;
  v_plays_today INTEGER;
  v_current_points INTEGER;
  v_final_num INTEGER;
  v_won BOOLEAN;
  v_payout INTEGER;
  v_net_change INTEGER;
  v_new_points INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión con Twitch para jugar Mayor o Menor.';
  END IF;

  v_choice := lower(trim(COALESCE(p_choice, '')));
  IF v_choice NOT IN ('mayor', 'menor') THEN
    RAISE EXCEPTION 'Opción inválida. Elige mayor o menor.';
  END IF;

  IF p_bet IS NULL OR p_bet < 1 THEN
    RAISE EXCEPTION 'La apuesta mínima es 1 punto.';
  END IF;

  -- Bloquea la fila del usuario para serializar jugadas simultáneas (anti doble-clic / anti multi-pestaña)
  SELECT points
  INTO v_current_points
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró tu perfil de jugador.';
  END IF;

  SELECT count(*)::int
  INTO v_plays_today
  FROM public.mayor_menor_plays
  WHERE user_id = v_user_id
    AND play_date = v_today;

  IF v_plays_today >= v_daily_limit THEN
    RAISE EXCEPTION 'Alcanzaste el límite diario de % jugadas en Mayor o Menor. ¡Vuelve mañana!', v_daily_limit;
  END IF;

  IF v_current_points < p_bet THEN
    RAISE EXCEPTION 'No tienes suficientes puntos. Saldo actual: % Pts.', v_current_points;
  END IF;

  -- Sorteo uniforme real 1..100:
  -- MAYOR: 51..100 (50 valores = 50%)
  -- MENOR: 1..50   (50 valores = 50%)
  v_final_num := floor(random() * 100)::int + 1;

  IF v_choice = 'mayor' THEN
    v_won := (v_final_num > 50);
  ELSE
    v_won := (v_final_num <= 50);
  END IF;

  IF v_won THEN
    v_payout := p_bet * 2;
    v_net_change := p_bet;
  ELSE
    v_payout := 0;
    v_net_change := -p_bet;
  END IF;

  v_new_points := GREATEST(0, v_current_points + v_net_change);

  UPDATE public.profiles
  SET points = v_new_points,
      updated_at = now()
  WHERE id = v_user_id;

  INSERT INTO public.mayor_menor_plays (
    user_id,
    play_date,
    choice,
    bet_amount,
    final_num,
    won,
    payout,
    net_change
  )
  VALUES (
    v_user_id,
    v_today,
    v_choice,
    p_bet,
    v_final_num,
    v_won,
    v_payout,
    v_net_change
  );

  -- Actualizar estadísticas diarias (acumulado neto del día por usuario)
  INSERT INTO public.user_quiz_completions (
    user_id,
    quiz_type,
    completed_date,
    score
  )
  VALUES (
    v_user_id,
    'mayor_menor',
    v_today,
    v_net_change
  )
  ON CONFLICT (user_id, quiz_type, completed_date)
  DO UPDATE SET score = public.user_quiz_completions.score + EXCLUDED.score;

  RETURN jsonb_build_object(
    'won', v_won,
    'choice', v_choice,
    'final_num', v_final_num,
    'bet_amount', p_bet,
    'payout', v_payout,
    'net_change', v_net_change,
    'new_points', v_new_points,
    'plays_today', v_plays_today + 1
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.play_mayor_menor(TEXT, INTEGER) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.play_mayor_menor(TEXT, INTEGER) TO authenticated;
