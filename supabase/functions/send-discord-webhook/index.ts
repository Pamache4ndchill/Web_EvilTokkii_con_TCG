// Supabase Edge Function: send-discord-webhook
// Proyecto: przzwhwkiqjsjimfnmgy (Web EvilTokkii)
//
// Secrets requeridos en Supabase (Project Settings -> Edge Functions -> Secrets):
//   - DISCORD_WEBHOOK_REPORTES       (Webhook del canal de Reportes / Ayuda)
//   - DISCORD_WEBHOOK_POSTULACIONES  (Webhook del canal de Postulaciones / Trabaja con nosotros)
//
// Nota de despliegue:
//   Desactivar "Enforce JWT Verification" en la Edge Function porque:
//   - type = "report" valida el JWT real de Twitch directamente con supabase.auth.getUser()
//   - type = "application" es público (con validación de origen, honeypot y rate-limit)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = new Set([
  'https://eviltokkii.online',
  'https://www.eviltokkii.online',
  'https://tcg.eviltokkii.online',
  'https://tokkii.online',
  'https://www.tokkii.online',
  'https://pamache4ndchill.github.io',
  'https://bustosbrayan42-bot.github.io',
  'http://localhost:5173',
  'http://localhost:4173',
]);

const ALLOWED_REPORT_TYPES: Record<string, { label: string; color: number }> = {
  bug: { label: '🐛 Bug / Error del Sistema', color: 0xff4b4b },
  sugerencia: { label: '💡 Sugerencia / Idea', color: 0xf50b8c },
  cambio: { label: '🔄 Cambio Propuesto', color: 0xffaa00 },
};

const ALLOWED_ROLES = new Set([
  'Moderador de Twitch',
  'Moderador de Discord',
  'Ambos (Twitch y Discord)',
]);

const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB por archivo

// Rate limit en memoria por instancia (3 envíos cada 10 minutos por clave)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 3;
const rateBuckets = new Map<string, number[]>();

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const prev = (rateBuckets.get(key) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(key, prev);
    return true;
  }
  prev.push(now);
  rateBuckets.set(key, prev);
  return false;
}

function getCorsHeaders(origin: string | null): Record<string, string> {
  const allowOrigin = origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://eviltokkii.online';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  // Evitar saltos nulos y recortar longitud máxima
  return value.replace(/\u0000/g, '').trim().slice(0, maxLen);
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('cf-connecting-ip') || 'unknown';
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Método no permitido' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // Bloquear peticiones desde dominios no autorizados
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return new Response(JSON.stringify({ error: 'Origen no autorizado' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const clientIp = getClientIp(req);

  try {
    const contentType = req.headers.get('content-type') || '';

    // =========================================================================
    // FLUJO 1: REPORTE / AYUDA (multipart/form-data con imágenes opcionales)
    // =========================================================================
    if (contentType.includes('multipart/form-data')) {
      const webhookUrl = Deno.env.get('DISCORD_WEBHOOK_REPORTES');
      if (!webhookUrl) {
        return new Response(JSON.stringify({ error: 'Webhook de reportes no configurado en el servidor.' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Verificar sesión real de usuario en Supabase Auth
      const authHeader = req.headers.get('authorization') || '';
      const token = authHeader.replace(/^Bearer\s+/i, '').trim();
      if (!token) {
        return new Response(JSON.stringify({ error: 'Debes iniciar sesión con Twitch para enviar un reporte.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
      const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
      const supabase = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
      });

      const { data: userData, error: userError } = await supabase.auth.getUser(token);
      if (userError || !userData?.user) {
        return new Response(JSON.stringify({ error: 'Sesión inválida o expirada. Vuelve a iniciar sesión.' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const user = userData.user;
      if (isRateLimited(`report:${user.id}`) || isRateLimited(`ip:${clientIp}`)) {
        return new Response(JSON.stringify({ error: 'Has enviado demasiados reportes seguidos. Espera unos minutos.' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const form = await req.formData();
      const type = sanitizeText(form.get('type'), 30);
      if (type !== 'report') {
        return new Response(JSON.stringify({ error: 'Tipo de envío inválido.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const reportType = sanitizeText(form.get('reportType'), 30);
      const reportConfig = ALLOWED_REPORT_TYPES[reportType];
      if (!reportConfig) {
        return new Response(JSON.stringify({ error: 'Categoría de reporte inválida.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const description = sanitizeText(form.get('description'), 2000);
      if (description.length < 10) {
        return new Response(JSON.stringify({ error: 'La descripción debe tener al menos 10 caracteres.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Recolectar y validar imágenes adjuntas
      const validFiles: File[] = [];
      for (const [key, value] of form.entries()) {
        if (key.startsWith('files[') && value instanceof File) {
          if (validFiles.length >= MAX_IMAGES) break;
          if (!ALLOWED_IMAGE_TYPES.has(value.type)) {
            return new Response(JSON.stringify({ error: 'Solo se permiten imágenes PNG, JPG, WEBP o GIF.' }), {
              status: 400,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
          if (value.size > MAX_IMAGE_BYTES) {
            return new Response(JSON.stringify({ error: 'Cada imagen debe pesar máximo 5 MB.' }), {
              status: 400,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
          validFiles.push(value);
        }
      }

      const userDisplayName = sanitizeText(
        user.user_metadata?.name ||
          user.user_metadata?.full_name ||
          user.user_metadata?.user_name ||
          form.get('username') ||
          'Usuario de Twitch',
        80
      );
      const userAvatar = sanitizeText(
        user.user_metadata?.avatar_url || user.user_metadata?.picture || '',
        500
      );

      const embed = {
        title: `🚨 Nuevo Reporte: ${reportConfig.label}`,
        color: reportConfig.color,
        fields: [
          {
            name: '👤 Usuario de Twitch',
            value: `**${userDisplayName}**\n*(ID: \`${user.id}\`)*`,
            inline: true,
          },
          {
            name: '📌 Categoría',
            value: reportConfig.label,
            inline: true,
          },
          {
            name: '📎 Capturas Adjuntas',
            value: validFiles.length > 0 ? `📁 ${validFiles.length} imagen(es) subida(s)` : 'Ninguna',
            inline: true,
          },
          {
            name: '📝 Descripción del Reporte',
            value: description,
            inline: false,
          },
        ],
        thumbnail: userAvatar ? { url: userAvatar } : undefined,
        footer: {
          text: 'EvilTokkii Web • Centro de Ayuda & Reportes',
          icon_url: 'https://tcg.eviltokkii.online/cards/Icono.png',
        },
        timestamp: new Date().toISOString(),
      };

      const discordForm = new FormData();
      discordForm.append(
        'payload_json',
        JSON.stringify({
          username: 'EvilTokkii Soporte Web',
          avatar_url: 'https://tcg.eviltokkii.online/cards/Icono.png',
          allowed_mentions: { parse: [] },
          embeds: [embed],
        })
      );

      validFiles.forEach((file, index) => {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60) || `captura_${index + 1}.png`;
        discordForm.append(`files[${index}]`, file, safeName);
      });

      const discordRes = await fetch(webhookUrl, {
        method: 'POST',
        body: discordForm,
      });

      if (!discordRes.ok) {
        console.error('Discord report webhook error:', discordRes.status);
        return new Response(JSON.stringify({ error: 'No se pudo entregar el reporte a Discord.' }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // =========================================================================
    // FLUJO 2 y 3: JSON (Postulación Web o Solicitud TokkiiPass Premium TCG)
    // =========================================================================
    const body = await req.json().catch(() => null);
    if (!body || (body.type !== 'application' && body.type !== 'tokkiipass')) {
      return new Response(JSON.stringify({ error: 'Solicitud inválida.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Honeypot anti-bot: si un bot llena el campo oculto, responde OK sin enviar nada
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // -------------------------------------------------------------------------
    // FLUJO 3: SOLICITUD TOKKIIPASS PREMIUM (Visor TCG)
    // -------------------------------------------------------------------------
    if (body.type === 'tokkiipass') {
      if (isRateLimited(`tokkiipass:${clientIp}`)) {
        return new Response(JSON.stringify({ error: 'Has enviado demasiadas solicitudes recientes. Intenta en unos minutos.' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const webhookUrl = Deno.env.get('DISCORD_WEBHOOK_TOKKIIPASS');
      if (!webhookUrl) {
        return new Response(JSON.stringify({ error: 'Webhook de TokkiiPass no configurado en el servidor.' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const discordUsername = sanitizeText(body.discordUsername, 80);
      const twitchUserLabel = sanitizeText(body.twitchUserLabel, 100) || 'No conectado en Twitch';

      if (discordUsername.length < 2) {
        return new Response(JSON.stringify({ error: 'Por favor escribe tu usuario de Discord.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const payload = {
        content: '👑 **¡Nueva Solicitud de TokkiiPass Premium recibida!**',
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: '👑 Solicitud de Membresía: TokkiiPass Premium',
            description: 'Un usuario ha solicitado la membresía oficial **TokkiiPass Premium (30 Días)** mediante la plataforma web.',
            color: 16763904,
            fields: [
              {
                name: '💬 Usuario de Discord para Contactar',
                value: `**${discordUsername}**`,
                inline: true,
              },
              {
                name: '🎮 Usuario en Web / Twitch',
                value: twitchUserLabel,
                inline: true,
              },
              {
                name: '💰 Valor de Membresía',
                value: '$2 USD (Oferta de Lanzamiento)',
                inline: true,
              },
              {
                name: '⏳ Duración',
                value: '30 Días Continuos',
                inline: true,
              },
              {
                name: '📌 Instrucciones para el Staff',
                value: 'Enviar mensaje directo o solicitud de amistad en Discord al usuario para acordar medio de pago (o conversión de moneda local) y realizar la activación manual.',
                inline: false,
              },
            ],
            footer: {
              text: 'EvilTokkii TCG • Sistema Oficial de Membresías',
            },
            timestamp: new Date().toISOString(),
          },
        ],
      };

      const discordRes = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!discordRes.ok) {
        console.error('Discord tokkiipass webhook error:', discordRes.status);
        return new Response(JSON.stringify({ error: 'No se pudo entregar la solicitud a Discord.' }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // -------------------------------------------------------------------------
    // FLUJO 2: POSTULACIÓN (Trabaja con nosotros)
    // -------------------------------------------------------------------------
    if (isRateLimited(`app:${clientIp}`)) {
      return new Response(JSON.stringify({ error: 'Demasiadas postulaciones recientes. Intenta más tarde.' }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const webhookUrl = Deno.env.get('DISCORD_WEBHOOK_POSTULACIONES');
    if (!webhookUrl) {
      return new Response(JSON.stringify({ error: 'Webhook de postulaciones no configurado en el servidor.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const selectedRole = sanitizeText(body.selectedRole, 60);
    const discordUid = sanitizeText(body.discordUid, 80);
    const twitchUid = sanitizeText(body.twitchUid, 80);
    const followTime = sanitizeText(body.followTime, 120);
    const additionalNotes = sanitizeText(body.additionalNotes, 1000);

    if (!ALLOWED_ROLES.has(selectedRole)) {
      return new Response(JSON.stringify({ error: 'Puesto seleccionado inválido.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (discordUid.length < 2 || twitchUid.length < 2 || followTime.length < 2) {
      return new Response(JSON.stringify({ error: 'Completa todos los campos obligatorios.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const fields = [
      { name: '🎯 Puesto al que postula', value: selectedRole, inline: false },
      { name: '💬 UID de Discord', value: discordUid, inline: true },
      { name: '🎮 UID de Twitch', value: twitchUid, inline: true },
      { name: '⏱️ Tiempo de seguimiento del canal', value: followTime, inline: false },
    ];

    if (additionalNotes) {
      fields.push({ name: '📝 Comentario / Disponibilidad', value: additionalNotes, inline: false });
    }

    const payload = {
      username: 'Postulaciones EvilTokkii 🐾',
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: '💗 Nueva Postulación — Equipo de Moderación',
          description: 'Se ha recibido una nueva solicitud desde la web oficial (**Trabaja con nosotros**).',
          color: 0xff32b8,
          fields,
          footer: {
            text: 'EvilTokkii Web · Formulario Trabaja con nosotros',
          },
          timestamp: new Date().toISOString(),
        },
      ],
    };

    const discordRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!discordRes.ok) {
      console.error('Discord application webhook error:', discordRes.status);
      return new Response(JSON.stringify({ error: 'No se pudo entregar la postulación a Discord.' }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Edge function error:', err);
    return new Response(JSON.stringify({ error: 'Error interno al procesar la solicitud.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
