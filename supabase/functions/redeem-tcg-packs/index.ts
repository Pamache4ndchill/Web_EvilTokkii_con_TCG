// Supabase Edge Function: redeem-tcg-packs
// Proyecto: przzwhwkiqjsjimfnmgy (Web EvilTokkii)
//
// Secrets requeridos en Supabase (Project Settings -> Edge Functions -> Secrets):
//   - TCG_SUPABASE_SERVICE_ROLE_KEY  (service_role / secret key de uawyiubcubczmujetczo)
//   (SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY ya vienen inyectados automáticamente por Supabase)
//
// Nota de despliegue:
//   Desactivar "Verify JWT with legacy secret" en Settings porque esta función
//   valida el JWT real de Twitch directamente con supabaseAdmin.auth.getUser(token).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const TCG_SUPABASE_URL = 'https://uawyiubcubczmujetczo.supabase.co';

const ALLOWED_ORIGINS = new Set([
  'https://eviltokkii.online',
  'https://www.eviltokkii.online',
  'https://tokkii.online',
  'https://www.tokkii.online',
  'https://pamache4ndchill.github.io',
  'http://localhost:5173',
  'http://localhost:4173',
]);

// Precios oficiales fijados EN EL SERVIDOR (nadie puede alterarlos desde el navegador)
const PACK_COSTS: Record<string, number> = {
  pack_1: 150,
  pack_3: 400,
  pack_5: 900,
};

// Hitos de racha oficiales fijados EN EL SERVIDOR (sin sobres con carta dorada)
const STREAK_MILESTONES: Record<number, { key: string; packType: 'pack_3' | 'pack_5'; packs: number }> = {
  7: { key: 'streak_pack_7', packType: 'pack_3', packs: 3 },
  14: { key: 'streak_pack_14', packType: 'pack_3', packs: 6 },
  21: { key: 'streak_pack_21', packType: 'pack_3', packs: 9 },
  30: { key: 'streak_pack_30', packType: 'pack_5', packs: 5 },
};

function getCorsHeaders(origin: string | null): Record<string, string> {
  const allowOrigin = origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://eviltokkii.online';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function jsonResponse(data: unknown, status: number, corsHeaders: Record<string, string>) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function getChileMonthAnchor(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || String(new Date().getFullYear());
  const m = parts.find((p) => p.type === 'month')?.value || String(new Date().getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método no permitido.' }, 405, corsHeaders);
  }

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return jsonResponse({ error: 'Origen no autorizado.' }, 403, corsHeaders);
  }

  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse({ error: 'Debes iniciar sesión con Twitch.' }, 401, corsHeaders);
    }

    const webUrl = Deno.env.get('SUPABASE_URL') || '';
    const webServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const tcgServiceKey = Deno.env.get('TCG_SUPABASE_SERVICE_ROLE_KEY') || '';

    if (!webUrl || !webServiceKey || !tcgServiceKey) {
      return jsonResponse({ error: 'Configuración de servidor incompleta (faltan secrets).' }, 500, corsHeaders);
    }

    const webAdmin = createClient(webUrl, webServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 1. Verificar JWT real del usuario en Web Supabase
    const { data: userData, error: userErr } = await webAdmin.auth.getUser(token);
    if (userErr || !userData?.user) {
      return jsonResponse({ error: 'Sesión inválida o expirada. Vuelve a iniciar sesión.' }, 401, corsHeaders);
    }

    const user = userData.user;
    const twitchId = user.user_metadata?.provider_id || user.user_metadata?.sub || null;
    const metaUsername = (
      user.user_metadata?.preferred_username ||
      user.user_metadata?.user_name ||
      user.user_metadata?.name ||
      ''
    )
      .toString()
      .trim()
      .toLowerCase();

    // Obtener perfil real del usuario en Web Supabase
    const { data: webProfile, error: profErr } = await webAdmin
      .from('profiles')
      .select('id, username, points, current_streak')
      .eq('id', user.id)
      .single();

    if (profErr || !webProfile) {
      return jsonResponse({ error: 'No se encontró tu perfil en la web.' }, 404, corsHeaders);
    }

    const tcgAdmin = createClient(TCG_SUPABASE_URL, tcgServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // 2. Resolver cuenta vinculada del MISMO usuario en Supabase TCG (nunca confiamos en un tcgUserId del cliente)
    let tcgUserId: string | null = null;
    if (twitchId) {
      const { data: byTwitch } = await tcgAdmin
        .from('profiles')
        .select('id')
        .eq('twitch_id', String(twitchId))
        .maybeSingle();
      if (byTwitch?.id) tcgUserId = byTwitch.id;
    }

    const candidateUsername = (webProfile.username || metaUsername || '').trim().toLowerCase();
    if (!tcgUserId && candidateUsername) {
      const { data: byName } = await tcgAdmin
        .from('profiles')
        .select('id')
        .ilike('username', candidateUsername)
        .maybeSingle();
      if (byName?.id) tcgUserId = byName.id;
    }

    if (!tcgUserId) {
      return jsonResponse(
        {
          error:
            'Primero inicia sesión una vez con Twitch en el Visor TCG (tcg.eviltokkii.online) para vincular tu inventario.',
        },
        400,
        corsHeaders
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || (body.mode !== 'points' && body.mode !== 'streak')) {
      return jsonResponse({ error: 'Modo de canje inválido.' }, 400, corsHeaders);
    }

    // =========================================================================
    // MODO A: CANJE DE PUNTOS POR SOBRES (Perfil.tsx)
    // =========================================================================
    if (body.mode === 'points') {
      const packType = String(body.packType || '');
      const unitCost = PACK_COSTS[packType];
      if (!unitCost) {
        return jsonResponse({ error: 'Tipo de sobre no permitido.' }, 400, corsHeaders);
      }

      const quantity = Math.floor(Number(body.quantity || 1));
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > 20) {
        return jsonResponse({ error: 'Cantidad inválida (entre 1 y 20 sobres por canje).' }, 400, corsHeaders);
      }

      const totalCost = unitCost * quantity;
      const currentPoints = Number(webProfile.points || 0);
      if (currentPoints < totalCost) {
        return jsonResponse(
          { error: `Saldo insuficiente. Tienes ${currentPoints} Pts y necesitas ${totalCost} Pts.`, currentPoints },
          400,
          corsHeaders
        );
      }

      const newPoints = currentPoints - totalCost;

      // Descuento atómico con chequeo optimista (evita doble gasto en clics paralelos)
      const { data: updatedRows, error: deductErr } = await webAdmin
        .from('profiles')
        .update({ points: newPoints })
        .eq('id', user.id)
        .gte('points', totalCost)
        .select('points');

      if (deductErr || !updatedRows || updatedRows.length === 0) {
        return jsonResponse({ error: 'No se pudo descontar tu saldo. Inténtalo nuevamente.' }, 409, corsHeaders);
      }

      // Acreditar sobres en TCG usando service_role
      const { error: rpcErr } = await tcgAdmin.rpc('increment_user_pack', {
        p_user_id: tcgUserId,
        p_pack_type: packType,
        p_quantity: quantity,
      });

      if (rpcErr) {
        // Reembolso automático si falla el TCG
        await webAdmin.from('profiles').update({ points: currentPoints }).eq('id', user.id);
        console.error('TCG pack credit error:', rpcErr);
        return jsonResponse({ error: 'Error al acreditar sobres en el TCG. Tus puntos fueron devueltos.' }, 502, corsHeaders);
      }

      return jsonResponse({ ok: true, newPoints, packType, quantity }, 200, corsHeaders);
    }

    // =========================================================================
    // MODO B: RECLAMO DE SOBRES POR RACHA DE DÍAS (Minijuegos.tsx)
    // =========================================================================
    const milestoneDays = Math.floor(Number(body.milestoneDays || 0));
    const milestone = STREAK_MILESTONES[milestoneDays];
    if (!milestone) {
      return jsonResponse({ error: 'Hito de racha inválido.' }, 400, corsHeaders);
    }

    const realStreak = Number(webProfile.current_streak || 0);
    if (realStreak < milestoneDays) {
      return jsonResponse(
        { error: `Necesitas al menos ${milestoneDays} días de racha (actual: ${realStreak}).` },
        400,
        corsHeaders
      );
    }

    const monthAnchor = getChileMonthAnchor();

    // Verificar si ya lo reclamó este mes
    const { data: existingClaim } = await webAdmin
      .from('user_quiz_completions')
      .select('id')
      .eq('user_id', user.id)
      .eq('quiz_type', milestone.key)
      .eq('completed_date', monthAnchor)
      .maybeSingle();

    if (existingClaim) {
      return jsonResponse({ error: 'Ya reclamaste este premio de racha este mes.', alreadyClaimed: true }, 409, corsHeaders);
    }

    // Insertar lock mensual antes de entregar sobres
    const { error: lockErr } = await webAdmin.from('user_quiz_completions').insert({
      user_id: user.id,
      quiz_type: milestone.key,
      score: 0,
      completed_date: monthAnchor,
    });

    if (lockErr) {
      if ((lockErr as { code?: string }).code === '23505') {
        return jsonResponse({ error: 'Ya reclamaste este premio de racha este mes.', alreadyClaimed: true }, 409, corsHeaders);
      }
      console.error('Streak lock error:', lockErr);
      return jsonResponse({ error: 'No se pudo registrar el reclamo de racha.' }, 500, corsHeaders);
    }

    // Acreditar sobres normales (pack_3 o pack_5) en TCG
    const { error: rpcErr } = await tcgAdmin.rpc('increment_user_pack', {
      p_user_id: tcgUserId,
      p_pack_type: milestone.packType,
      p_quantity: milestone.packs,
    });

    if (rpcErr) {
      // Revertir lock si falla el TCG
      await webAdmin
        .from('user_quiz_completions')
        .delete()
        .eq('user_id', user.id)
        .eq('quiz_type', milestone.key)
        .eq('completed_date', monthAnchor);
      console.error('TCG streak pack credit error:', rpcErr);
      return jsonResponse({ error: 'No se pudo acreditar el sobre en el TCG. Inténtalo de nuevo.' }, 502, corsHeaders);
    }

    return jsonResponse(
      { ok: true, milestoneKey: milestone.key, packs: milestone.packs, days: milestoneDays },
      200,
      corsHeaders
    );
  } catch (err) {
    console.error('redeem-tcg-packs error:', err);
    return jsonResponse({ error: 'Error interno al procesar el canje.' }, 500, corsHeaders);
  }
});
