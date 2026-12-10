import { useState, useEffect, useCallback } from 'react';
import { supabaseMinigames as supabase, supabaseTcg } from '../lib/supabase';
import { checkAndRotateMonthlyLeaderboard } from '../utils/monthlyRotation';
import { resolveAssetUrl } from '../utils/assets';
import {
  Sparkles,
  Trophy,
  Calendar,
  CheckCircle,
  MessageSquare,
  Mail,
  CornerDownRight,
  Gift,
  ExternalLink,
  AlertCircle,
  Loader2,
  Coins
} from 'lucide-react';
import { renderBadge } from '../components/UserRoleBadge';
import './TierList.css';
import './Perfil.css';

type TcgPackType = 'pack_1' | 'pack_3' | 'pack_5';

interface TcgPackOffer {
  type: TcgPackType;
  title: string;
  badge: string;
  desc: string;
  cost: number;
  accent: 'cyan' | 'pink' | 'gold';
  tierClass: 'tier-1' | 'tier-3' | 'tier-5';
}

const TOTAL_DAILY_TRIVIAS = 11;
const TCG_OPEN_URL = `${(import.meta.env.VITE_TCG_URL || 'https://tcg.eviltokkii.online').replace(/\/$/, '')}/AbrirSobre`;

// Economía basada en el máximo diario (~495 pts/día jugando las 11 trivias perfectas; ~180-250 pts promedio)
const TCG_PACK_OFFERS: TcgPackOffer[] = [
  {
    type: 'pack_1',
    title: 'Sobre de 1 Carta',
    badge: '1 CARTA',
    desc: 'Canje rápido para sumar cartas nuevas cada día.',
    cost: 150,
    accent: 'cyan',
    tierClass: 'tier-1',
  },
  {
    type: 'pack_3',
    title: 'Sobre de 3 Cartas',
    badge: '3 CARTAS • POPULAR',
    desc: 'Mejor relación puntos/carta para avanzar tu álbum.',
    cost: 400,
    accent: 'pink',
    tierClass: 'tier-3',
  },
  {
    type: 'pack_5',
    title: 'Sobre de 5 Cartas',
    badge: '5 CARTAS • PREMIUM',
    desc: 'El sobre más completo: 5 cartas en una sola apertura.',
    cost: 900,
    accent: 'gold',
    tierClass: 'tier-5',
  },
];

function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getEffectiveStreak(profile: any): number {
  const rawStreak = Number(profile?.current_streak || 0);
  if (rawStreak <= 0 || !profile?.last_streak_date) return 0;

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  const lastDate = String(profile.last_streak_date).slice(0, 10);
  if (lastDate === getLocalDateStr(today) || lastDate === getLocalDateStr(yesterday)) {
    return rawStreak;
  }
  return 0;
}

export default function Perfil() {
  const [profile, setProfile] = useState<any>(null);
  const [completions, setCompletions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [userReports, setUserReports] = useState<any[]>([]);

  // Estado del vínculo con el Visor TCG y canjes
  const [tcgUserId, setTcgUserId] = useState<string | null>(null);
  const [tcgPacks, setTcgPacks] = useState<{ pack_1: number; pack_3: number; pack_5: number }>({
    pack_1: 0,
    pack_3: 0,
    pack_5: 0,
  });
  const [tcgLoading, setTcgLoading] = useState(false);
  const [redeemingType, setRedeemingType] = useState<TcgPackType | null>(null);
  const [redeemFeedback, setRedeemFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [packQuantities, setPackQuantities] = useState<Record<TcgPackType, number>>({
    pack_1: 1,
    pack_3: 1,
    pack_5: 1,
  });

  const loadTcgAccount = useCallback(async (username?: string, twitchId?: string) => {
    if (!username && !twitchId) return;
    setTcgLoading(true);
    try {
      let matchedId: string | null = null;

      if (twitchId) {
        const { data: byTwitch } = await supabaseTcg
          .from('profiles')
          .select('id')
          .eq('twitch_id', String(twitchId))
          .maybeSingle();
        if (byTwitch?.id) matchedId = byTwitch.id;
      }

      if (!matchedId && username) {
        const cleanUser = username.trim().toLowerCase();
        const { data: byName } = await supabaseTcg
          .from('profiles')
          .select('id')
          .ilike('username', cleanUser)
          .maybeSingle();
        if (byName?.id) matchedId = byName.id;
      }

      setTcgUserId(matchedId);

      if (matchedId) {
        const { data: packsRows } = await supabaseTcg
          .from('user_packs')
          .select('pack_type, quantity')
          .eq('user_id', matchedId);

        const counts = { pack_1: 0, pack_3: 0, pack_5: 0 };
        (packsRows || []).forEach((row: any) => {
          if (row.pack_type === 'pack_1') counts.pack_1 = Number(row.quantity || 0);
          if (row.pack_type === 'pack_3') counts.pack_3 = Number(row.quantity || 0);
          if (row.pack_type === 'pack_5') counts.pack_5 += Number(row.quantity || 0);
          if (row.pack_type === 'pack_golden') counts.pack_5 += Number(row.quantity || 0);
        });
        setTcgPacks(counts);
      }
    } catch (err) {
      console.error('Error vinculando cuenta TCG:', err);
    } finally {
      setTcgLoading(false);
    }
  }, []);

  useEffect(() => {
    let reportsSub: any = null;
    let currentAuthUserId: string | null = null;

    const refreshPointsOnly = async () => {
      if (!currentAuthUserId) return;
      const { data } = await supabase
        .from('profiles')
        .select('points, current_streak, last_streak_date')
        .eq('id', currentAuthUserId)
        .maybeSingle();
      if (data) {
        setProfile((prev: any) => (prev ? { ...prev, ...data } : prev));
      }
    };

    const fetchProfileAndStats = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        setLoading(false);
        return;
      }

      const authUser = session.user;
      currentAuthUserId = authUser.id;

      // 1. Verificar rotación mensual ANTES de leer puntos para no mostrar saldo desactualizado
      try {
        await checkAndRotateMonthlyLeaderboard(supabase);
      } catch (e) {
        console.error('Monthly rotation check error:', e);
      }

      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      let resolvedProfile: any = null;

      if (profileData) {
        resolvedProfile = profileData;
        const metaAvatar = authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || authUser.user_metadata?.profile_image_url;
        const metaUsername = authUser.user_metadata?.preferred_username || authUser.user_metadata?.name || authUser.user_metadata?.full_name;

        const needsUpdate =
          (metaAvatar && profileData.avatar_url !== metaAvatar) ||
          (metaUsername && profileData.username !== metaUsername);

        if (needsUpdate) {
          const updates: any = {};
          if (metaAvatar) updates.avatar_url = metaAvatar;
          if (metaUsername) updates.username = metaUsername;

          const { data: updatedData } = await supabase
            .from('profiles')
            .update(updates)
            .eq('id', authUser.id)
            .select()
            .maybeSingle();

          if (updatedData) {
            resolvedProfile = updatedData;
            window.dispatchEvent(new Event('points-updated'));
          }
        }
        setProfile(resolvedProfile);
      } else {
        const metaAvatar = authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || authUser.user_metadata?.profile_image_url || '';
        const metaUsername = authUser.user_metadata?.preferred_username || authUser.user_metadata?.name || authUser.user_metadata?.full_name || 'Usuario';

        const { data: createdProfile } = await supabase
          .from('profiles')
          .upsert({
            id: authUser.id,
            username: metaUsername,
            avatar_url: metaAvatar,
            role: 'usuario',
            points: 0
          }, { onConflict: 'id' })
          .select()
          .maybeSingle();

        resolvedProfile = createdProfile || {
          id: authUser.id,
          username: metaUsername,
          avatar_url: metaAvatar,
          role: 'usuario',
          points: 0,
          created_at: new Date().toISOString()
        };
        setProfile(resolvedProfile);
      }

      const today = getLocalDateStr();
      const { data: completionsData } = await supabase
        .from('user_quiz_completions')
        .select('*')
        .eq('user_id', authUser.id)
        .eq('completed_date', today);

      if (completionsData) {
        // Deduplicar por quiz_type y contar solo trivias diarias reales (excluir bonus/hitos)
        const realDaily = completionsData.filter(
          (c: any) => typeof c.quiz_type === 'string' && !c.quiz_type.startsWith('streak_pack_') && c.quiz_type !== 'daily_full_bonus'
        );
        const uniqueToday = Array.from(
          new Map(realDaily.map((c: any) => [c.quiz_type, c])).values()
        );
        setCompletions(uniqueToday);
      }

      const fetchReports = async () => {
        const { data: rData } = await supabase
          .from('user_reports')
          .select('*')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false });

        if (rData) {
          setUserReports(rData);
        }
      };

      fetchReports();

      reportsSub = supabase
        .channel('my-reports-channel')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'user_reports', filter: `user_id=eq.${authUser.id}` }, () => {
          fetchReports();
        })
        .subscribe();

      // Vincular cuenta del Visor TCG por Twitch ID o username
      const twitchId = authUser.user_metadata?.provider_id || authUser.user_metadata?.sub;
      loadTcgAccount(resolvedProfile?.username, twitchId);

      setLoading(false);
    };

    fetchProfileAndStats();
    window.addEventListener('points-updated', refreshPointsOnly);

    return () => {
      window.removeEventListener('points-updated', refreshPointsOnly);
      if (reportsSub) {
        supabase.removeChannel(reportsSub);
      }
    };
  }, [loadTcgAccount]);

  const handleRedeemPack = async (offer: TcgPackOffer, requestedQty: number) => {
    const qty = Math.max(1, Math.floor(requestedQty || 1));
    const totalCost = offer.cost * qty;
    if (!profile?.id || !tcgUserId || redeemingType) return;

    const currentPoints = Number(profile.points || 0);
    if (currentPoints < totalCost) {
      setRedeemFeedback({
        type: 'error',
        text: `Te faltan ${totalCost - currentPoints} puntos para canjear x${qty} ${offer.title}.`,
      });
      return;
    }

    setRedeemingType(offer.type);
    setRedeemFeedback(null);

    try {
      // 1. Verificar saldo real en Supabase antes de descontar
      const { data: freshProfile, error: freshErr } = await supabase
        .from('profiles')
        .select('points')
        .eq('id', profile.id)
        .single();

      if (freshErr || !freshProfile) {
        throw new Error('No se pudo verificar tu saldo actual de puntos.');
      }

      const realPoints = Number(freshProfile.points || 0);
      if (realPoints < totalCost) {
        setProfile((prev: any) => (prev ? { ...prev, points: realPoints } : prev));
        setRedeemFeedback({
          type: 'error',
          text: `Saldo insuficiente. Tienes ${realPoints} Pts y necesitas ${totalCost} Pts.`,
        });
        return;
      }

      const newPoints = realPoints - totalCost;

      // 2. Descontar puntos en Web Supabase
      const { error: deductErr } = await supabase
        .from('profiles')
        .update({ points: newPoints })
        .eq('id', profile.id);

      if (deductErr) {
        throw new Error('Error al descontar tus puntos. Inténtalo de nuevo.');
      }

      // 3. Acreditar +qty sobres en TCG Supabase vía RPC seguro (increment_user_pack)
      try {
        const { error: rpcErr } = await supabaseTcg.rpc('increment_user_pack', {
          p_user_id: tcgUserId,
          p_pack_type: offer.type,
          p_quantity: qty,
        });

        if (rpcErr) {
          // Fallback solo si el RPC aún no fue ejecutado en Supabase TCG
          if (rpcErr.code === '42883' || rpcErr.code === 'PGRST202') {
            const { data: existingPack } = await supabaseTcg
              .from('user_packs')
              .select('id, quantity')
              .eq('user_id', tcgUserId)
              .eq('pack_type', offer.type)
              .maybeSingle();

            if (existingPack) {
              const { error: updErr } = await supabaseTcg
                .from('user_packs')
                .update({
                  quantity: Number(existingPack.quantity || 0) + qty,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', existingPack.id);
              if (updErr) throw updErr;
            } else {
              const { error: insErr } = await supabaseTcg
                .from('user_packs')
                .insert({
                  user_id: tcgUserId,
                  pack_type: offer.type,
                  quantity: qty,
                  updated_at: new Date().toISOString(),
                });
              if (insErr) throw insErr;
            }
          } else {
            throw rpcErr;
          }
        }
      } catch (tcgErr) {
        // Reembolso automático si falla la entrega del sobre en TCG
        await supabase
          .from('profiles')
          .update({ points: realPoints })
          .eq('id', profile.id);
        throw new Error('No se pudo acreditar el sobre en el TCG; tus puntos fueron devueltos.');
      }

      // 4. Actualizar estado local, resetear selector a x1 y refrescar Navbar
      setProfile((prev: any) => (prev ? { ...prev, points: newPoints } : prev));
      setTcgPacks((prev) => ({
        ...prev,
        [offer.type]: (prev[offer.type] || 0) + qty,
      }));
      setPackQuantities((prev) => ({ ...prev, [offer.type]: 1 }));
      window.dispatchEvent(new Event('points-updated'));

      setRedeemFeedback({
        type: 'success',
        text: `¡Canje exitoso! Se ${qty === 1 ? 'agregó 1' : `agregaron ${qty}`} ${offer.title} a tu cuenta del Visor TCG (-${totalCost} Pts).`,
      });
    } catch (err: any) {
      console.error('Error en canje de sobre:', err);
      setRedeemFeedback({
        type: 'error',
        text: err?.message || 'Ocurrió un error al procesar el canje.',
      });
    } finally {
      setRedeemingType(null);
    }
  };

  if (loading) {
    return (
      <div className="app-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <p style={{ color: 'var(--text-muted)' }}>Cargando estadísticas de perfil...</p>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="app-container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ padding: '3rem 2rem', background: '#20103a', border: '3.5px solid #000000', borderRadius: '22px', boxShadow: '6px 6px 0 #000000', maxWidth: '450px', textAlign: 'center' }}>
          <Trophy size={48} style={{ color: 'var(--yellow)', marginBottom: '1.5rem' }} />
          <h2 style={{ fontFamily: 'var(--font-display)', color: 'var(--yellow)', textShadow: '2px 2px 0 #000', fontSize: '1.75rem', fontWeight: 900, marginBottom: '1rem' }}>Inicia Sesión</h2>
          <p style={{ color: 'rgba(255, 255, 255, 0.85)', lineHeight: 1.6, marginBottom: '1.5rem' }}>
            Debes estar registrado para ver las estadísticas de tu perfil y canjear tus puntos por sobres del TCG.
          </p>
        </div>
      </div>
    );
  }

  const effectiveStreak = getEffectiveStreak(profile);
  const currentPoints = Number(profile.points ?? 0);

  return (
    <div className="app-container">
      <div className="wrap" style={{ maxWidth: '900px' }}>
        <header style={{
          display: 'flex',
          alignItems: 'center',
          gap: '24px',
          padding: '2.25rem 2rem',
          background: '#20103a',
          border: '3.5px solid #000000',
          borderRadius: '22px',
          boxShadow: '6px 6px 0 #000000',
          marginBottom: '2rem',
          flexWrap: 'wrap'
        }}>
          {profile.avatar_url && (
            <img
              src={profile.avatar_url}
              referrerPolicy="no-referrer"
              alt="Avatar"
              style={{ width: '90px', height: '90px', borderRadius: '50%', border: '3.5px solid #000000', display: 'block', boxShadow: '3px 3px 0 #000000', objectFit: 'cover' }}
            />
          )}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
            <span className="header-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '0.4rem' }}>
              <Sparkles size={12} />
              PERFIL DE USUARIO
            </span>
            <h1 className="header-title" style={{ fontSize: '2.5rem', fontWeight: 900, margin: 0, display: 'inline-flex', alignItems: 'center' }}>
              {profile.username}
              {renderBadge(profile.role, 'lg')}
            </h1>
            <p style={{ color: 'rgba(255, 255, 255, 0.85)', margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>
              Miembro desde: {new Date(profile.created_at || Date.now()).toLocaleDateString('es-ES')}
            </p>
          </div>
        </header>

        {/* ESTADÍSTICAS DEL PERFIL */}
        <div className="perfil-stats-grid">
          <div className="controls-bar" style={{ padding: '1.25rem 1rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem', textAlign: 'center' }}>
            <Trophy size={28} style={{ color: 'var(--highlight)' }} />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Puntos del Mes</span>
            <strong style={{ fontSize: '1.6rem', color: '#fff' }}>{currentPoints} Pts</strong>
          </div>
          <div className="controls-bar" style={{ padding: '1.25rem 1rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem', textAlign: 'center' }}>
            <Calendar size={28} style={{ color: '#ff7b00' }} />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Racha Actual</span>
            <strong style={{ fontSize: '1.6rem', color: '#fff' }}>{effectiveStreak} {effectiveStreak === 1 ? 'Día' : 'Días'}</strong>
          </div>
          <div className="controls-bar" style={{ padding: '1.25rem 1rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem', textAlign: 'center' }}>
            <CheckCircle size={28} style={{ color: '#00cc88' }} />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Completados Hoy</span>
            <strong style={{ fontSize: '1.6rem', color: '#fff' }}>{completions.length} / {TOTAL_DAILY_TRIVIAS}</strong>
          </div>
        </div>

        {/* SECCIÓN: CANJE DE PUNTOS POR SOBRES DEL TCG */}
        <section className="perfil-tcg-section" aria-label="Canje de sobres TCG">
          <div className="perfil-tcg-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: 'var(--yellow)',
                border: '2.5px solid #000000',
                boxShadow: '2px 2px 0 #000000',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#000000',
                flexShrink: 0
              }}>
                <Gift size={22} />
              </div>
              <div>
                <h2 style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 'clamp(1.2rem, 2.2vw, 1.55rem)',
                  fontWeight: 900,
                  color: 'var(--yellow)',
                  textShadow: '2px 2px 0 #000000',
                  margin: '0 0 2px 0',
                  letterSpacing: '-0.01em'
                }}>
                  Canje de Sobres TCG
                </h2>
                <p style={{ color: 'rgba(255, 255, 255, 0.85)', fontSize: '0.9rem', margin: 0, fontWeight: 500 }}>
                  Intercambia tus puntos de minijuegos por sobres para abrir en el Visor TCG.
                </p>
              </div>
            </div>

            {tcgUserId && (
              <div className="perfil-tcg-inventory">
                <span className="perfil-tcg-pill" style={{ color: 'var(--cyan)' }}>1c: {tcgPacks.pack_1}</span>
                <span className="perfil-tcg-pill" style={{ color: 'var(--hot-pink)' }}>3c: {tcgPacks.pack_3}</span>
                <span className="perfil-tcg-pill" style={{ color: 'var(--yellow)' }}>5c: {tcgPacks.pack_5}</span>
                <a
                  href={TCG_OPEN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="perfil-tcg-pill"
                  style={{
                    background: 'var(--hot-pink)',
                    color: '#ffffff',
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  Abrir TCG <ExternalLink size={13} />
                </a>
              </div>
            )}
          </div>

          {!tcgLoading && !tcgUserId && (
            <div style={{
              marginBottom: '1.25rem',
              padding: '1rem 1.25rem',
              borderRadius: '14px',
              background: '#2b1808',
              border: '2.5px solid #f59e0b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
              flexWrap: 'wrap'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#fde68a', fontSize: '0.88rem', fontWeight: 600 }}>
                <AlertCircle size={20} style={{ flexShrink: 0, color: '#fbbf24' }} />
                <span>
                  Aún no encontramos tu cuenta en el Visor TCG. Inicia sesión una vez con Twitch allí para vincular tus sobres.
                </span>
              </div>
              <a
                href={TCG_OPEN_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '10px',
                  background: '#fbbf24',
                  color: '#000000',
                  border: '2px solid #000000',
                  fontFamily: 'var(--font-display)',
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                Ir al Visor TCG <ExternalLink size={14} />
              </a>
            </div>
          )}

          {redeemFeedback && (
            <div style={{
              marginBottom: '1.25rem',
              padding: '0.95rem 1.2rem',
              borderRadius: '14px',
              background: redeemFeedback.type === 'success' ? '#0b2e1e' : '#320d16',
              border: `2.5px solid ${redeemFeedback.type === 'success' ? '#22c55e' : '#ef4444'}`,
              color: redeemFeedback.type === 'success' ? '#bbf7d0' : '#fecaca',
              fontSize: '0.9rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
              flexWrap: 'wrap'
            }}>
              <span>{redeemFeedback.text}</span>
              {redeemFeedback.type === 'success' && (
                <a
                  href={TCG_OPEN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    padding: '0.45rem 0.9rem',
                    borderRadius: '10px',
                    background: '#22c55e',
                    color: '#000000',
                    border: '2px solid #000000',
                    fontFamily: 'var(--font-display)',
                    fontSize: '0.75rem',
                    fontWeight: 900,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  Abrir sobre ahora <ExternalLink size={13} />
                </a>
              )}
            </div>
          )}

          <div className="perfil-tcg-grid">
            {TCG_PACK_OFFERS.map((offer) => {
              const maxAffordable = Math.floor(currentPoints / offer.cost);
              const rawQty = packQuantities[offer.type] || 1;
              const qty = maxAffordable > 0 ? Math.min(rawQty, maxAffordable) : 1;
              const totalCost = offer.cost * qty;
              const canAfford = currentPoints >= totalCost && maxAffordable >= 1;
              const isBusy = redeemingType === offer.type;
              const disabled = !tcgUserId || !canAfford || redeemingType !== null;
              const missingPts = Math.max(0, totalCost - currentPoints);

              const setQty = (next: number) => {
                const clamped = Math.max(1, Math.min(Math.max(1, maxAffordable), next));
                setPackQuantities((prev) => ({ ...prev, [offer.type]: clamped }));
              };

              return (
                <div key={offer.type} className={`perfil-pack-card ${offer.tierClass}`}>
                  <span className={`perfil-pack-badge ${offer.accent}`}>
                    {offer.badge}
                  </span>

                  <div className="perfil-pack-art">
                    <img
                      src={resolveAssetUrl('/Imagen_Sobre_3.png')}
                      alt={offer.title}
                      loading="lazy"
                    />
                  </div>

                  <h3 className="perfil-pack-title">{offer.title}</h3>
                  <p className="perfil-pack-desc">{offer.desc}</p>

                  <div className="perfil-pack-price">
                    <Coins size={16} />
                    <span>{totalCost} PTS</span>
                  </div>

                  <div className="perfil-pack-qty-row" aria-label={`Cantidad para ${offer.title}`}>
                    <button
                      type="button"
                      className="perfil-qty-btn"
                      disabled={qty <= 1 || redeemingType !== null}
                      onClick={() => setQty(qty - 1)}
                      aria-label="Restar cantidad"
                    >
                      −
                    </button>
                    <span className="perfil-qty-val">x{qty}</span>
                    <button
                      type="button"
                      className="perfil-qty-btn"
                      disabled={qty >= maxAffordable || redeemingType !== null}
                      onClick={() => setQty(qty + 1)}
                      aria-label="Sumar cantidad"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className="perfil-qty-max"
                      disabled={maxAffordable <= 1 || qty === maxAffordable || redeemingType !== null}
                      onClick={() => setQty(maxAffordable)}
                      title={maxAffordable > 1 ? `Seleccionar máximo (${maxAffordable})` : 'Acumula más puntos para canjear múltiples'}
                    >
                      MAX
                    </button>
                  </div>

                  <button
                    type="button"
                    className={`perfil-pack-btn ${offer.accent}`}
                    disabled={disabled}
                    onClick={() => handleRedeemPack(offer, qty)}
                  >
                    {isBusy ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        Canjeando...
                      </>
                    ) : !tcgUserId ? (
                      'Vincula el TCG'
                    ) : canAfford ? (
                      qty > 1 ? `Canjear x${qty} Sobres` : 'Canjear Sobre'
                    ) : (
                      `Faltan ${missingPts} Pts`
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* SECCIÓN: Buzón de Mensajes y Reportes del Usuario */}
        <div style={{
          padding: '2.25rem 2rem',
          background: '#20103a',
          border: '3.5px solid #000000',
          borderRadius: '22px',
          boxShadow: '6px 6px 0 #000000',
          marginTop: '2rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '1.5rem' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              background: 'var(--hot-pink)',
              border: '2px solid #000000',
              boxShadow: '2px 2px 0 #000000',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              flexShrink: 0
            }}>
              <Mail size={20} />
            </div>
            <div>
              <h2 style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(1.2rem, 2vw, 1.5rem)',
                fontWeight: 900,
                color: 'var(--yellow)',
                textShadow: '2px 2px 0 #000000',
                margin: '0 0 2px 0',
                letterSpacing: '-0.01em'
              }}>
                Buzón de Mensajes y Soporte
              </h2>
              <p style={{ color: 'rgba(255, 255, 255, 0.85)', fontSize: '0.9rem', margin: 0, fontWeight: 500 }}>
                Historial de reportes enviados y respuestas del equipo.
              </p>
            </div>
          </div>

          {userReports.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {userReports.map((report) => {
                const reportTypeLabels: Record<string, string> = {
                  bug: 'Bug / Error',
                  sugerencia: 'Sugerencia',
                  cambio: 'Cambio Propuesto'
                };
                const reportDate = new Date(report.created_at).toLocaleString('es-ES', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                });

                return (
                  <div
                    key={report.id}
                    style={{
                      background: '#180d2f',
                      border: '2.5px solid #000000',
                      boxShadow: '3px 3px 0 #000000',
                      borderRadius: '16px',
                      padding: '1.25rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.85rem'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{
                          padding: '3px 10px',
                          borderRadius: '8px',
                          border: '2px solid #000000',
                          boxShadow: '2px 2px 0 #000000',
                          fontSize: '0.75rem',
                          fontFamily: 'var(--font-display)',
                          fontWeight: 800,
                          textTransform: 'uppercase',
                          background: report.report_type === 'bug' ? '#ff4b4b' : 'var(--hot-pink)',
                          color: '#ffffff'
                        }}>
                          {reportTypeLabels[report.report_type] || report.report_type}
                        </span>
                        <span style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.6)', fontWeight: 600 }}>
                          {reportDate}
                        </span>
                      </div>

                      <span style={{
                        padding: '3px 10px',
                        borderRadius: '8px',
                        border: '2px solid #000000',
                        boxShadow: '2px 2px 0 #000000',
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-display)',
                        fontWeight: 800,
                        background: report.admin_response ? '#22c55e' : 'var(--yellow)',
                        color: '#000000'
                      }}>
                        {report.admin_response ? 'RESPONDIDO' : 'EN REVISIÓN'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: 'var(--yellow)', fontWeight: 700 }}>
                        <MessageSquare size={14} /> Tu mensaje:
                      </div>
                      <p style={{
                        margin: 0,
                        fontSize: '0.95rem',
                        color: 'rgba(255,255,255,0.95)',
                        lineHeight: 1.5,
                        background: '#110822',
                        padding: '0.75rem 1rem',
                        borderRadius: '12px',
                        border: '2px solid #000000'
                      }}>
                        {report.description}
                      </p>

                      {report.images && report.images.length > 0 && (
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
                          {report.images.map((imgUrl: string, idx: number) => (
                            <a key={idx} href={imgUrl} target="_blank" rel="noopener noreferrer">
                              <img
                                src={imgUrl}
                                alt={`Adjunto ${idx + 1}`}
                                style={{ width: '60px', height: '60px', borderRadius: '8px', objectFit: 'cover', border: '2px solid #000000', boxShadow: '2px 2px 0 #000000' }}
                              />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>

                    {report.admin_response ? (
                      <div style={{
                        marginTop: '4px',
                        padding: '0.85rem 1rem',
                        borderRadius: '12px',
                        background: '#110822',
                        border: '2px solid var(--hot-pink)',
                        boxShadow: '2px 2px 0 #000000',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: 'var(--hot-pink)', fontWeight: 800 }}>
                          <CornerDownRight size={16} /> Respuesta de Soporte EvilTokkii:
                        </div>
                        <p style={{ margin: 0, fontSize: '0.95rem', color: '#fff', lineHeight: 1.5 }}>
                          {report.admin_response}
                        </p>
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.5)', fontStyle: 'italic' }}>
                        ⏳ Un agente de soporte está procesando tu reporte. Recibirás respuesta aquí pronto.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{
              textAlign: 'center',
              padding: '2.5rem 1.5rem',
              background: '#180d2f',
              border: '2.5px solid #000000',
              boxShadow: '3px 3px 0 #000000',
              borderRadius: '16px',
              color: 'rgba(255, 255, 255, 0.85)'
            }}>
              <MessageSquare size={36} style={{ color: 'var(--yellow)', marginBottom: '0.75rem' }} />
              <p style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600 }}>Aún no has enviado ningún reporte o sugerencia.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
