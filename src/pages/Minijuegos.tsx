import { resolveAssetUrl } from '../utils/assets';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Sparkles, Volume2, VolumeX, ChevronLeft, Flame, Gift, ExternalLink, CheckCircle2, Lock } from 'lucide-react';
import md5 from 'blueimp-md5';
import { supabaseMinigames as supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../lib/supabase';
import { checkAndRotateMonthlyLeaderboard } from '../utils/monthlyRotation';
import { OVERWATCH_QUESTIONS } from '../data/OverwatchQuestions';
import { GAMES_QUESTIONS } from '../data/GamesQuestions';
import { MUSIC_HITS_QUESTIONS } from '../data/MusicHitsQuestions';
import { FLAG_QUESTIONS } from '../data/FlagQuestions';
import { SCRAMBLE_WORDS } from '../data/ScrambleWords';
import { DBD_PERKS } from '../data/DbdPerks';
import { DISNEY_QUESTIONS } from '../data/DisneyQuestions';
import { COVERS_QUESTIONS } from '../data/CoversQuestions';
import { POKEMON_QUESTIONS } from '../data/PokemonQuestions';
import { BRAND_QUESTIONS } from '../data/BrandQuestions';
import { HISTORY_QUESTIONS } from '../data/HistoryQuestions';
import { DOWNLOADED_PERKS } from '../data/DbdPerksDownloaded';
import './SharedGlass.css'; // Reuse existing glass styles
import './Minijuegos.css';
import { renderBadge } from '../components/UserRoleBadge';

const QUIZ_TYPES = [
  'overwatch',
  'games',
  'audio_music',
  'flags',
  'word_scramble',
  'dbd_perks',
  'disney',
  'covers',
  'pokemon',
  'brands',
  'history'
] as const;

type QuizType = typeof QUIZ_TYPES[number];

const DAILY_CHALLENGE_TYPES: QuizType[] = [...QUIZ_TYPES];
const DAILY_QUIZ_BLOCK_SIZE = 15;
const STREAK_DAILY_GOAL = 5; // 5 minijuegos diarios para activar/mantener la racha
const DAILY_FULL_BONUS_POINTS = 50; // Bonus extra por completar los 11/11 minijuegos en el día
const DAILY_BET_LIMIT = 10; // Límite diario de jugadas en Ruleta y Mayor o Menor
const TCG_OPEN_URL = `${(import.meta.env.VITE_TCG_URL || 'https://tcg.eviltokkii.online').replace(/\/$/, '')}/AbrirSobre`;

const STREAK_MILESTONE_POINTS: Record<number, number> = {
  3: 25,
  7: 75,
  14: 150,
  21: 200,
  30: 400,
};

const STREAK_PACK_MILESTONES = [
  { days: 7, packs: 3, packType: 'pack_3', packLabel: 'Sobre de 3 Cartas', key: 'streak_pack_7', label: '7 Días' },
  { days: 14, packs: 6, packType: 'pack_3', packLabel: 'Sobre de 3 Cartas', key: 'streak_pack_14', label: '14 Días' },
  { days: 21, packs: 9, packType: 'pack_3', packLabel: 'Sobre de 3 Cartas', key: 'streak_pack_21', label: '21 Días' },
  { days: 30, packs: 5, packType: 'pack_5', packLabel: 'Sobre de 5 Cartas', key: 'streak_pack_30', label: '30 Días' },
] as const;

const getDailyStreakRewardPoints = (streakDays: number): number => {
  const base = Math.min(50, 10 + Math.max(0, streakDays - 1) * 5);
  const milestoneBonus = STREAK_MILESTONE_POINTS[streakDays] || 0;
  return base + milestoneBonus;
};

const GAME_NAMES: Record<string, string> = {
  overwatch: 'Overwatch Quiz',
  games: 'Videojuegos Trivia',
  flags: 'Adivina la Bandera',
  word_scramble: 'Word Scramble',
  dbd_perks: 'Perks de DBD',
  disney: 'Personajes Disney',
  covers: 'Caratulas de Juegos',
  audio_music: 'Adivina la Cancion',
  pokemon: 'Adivina el Pokemon',
  brands: 'Adivina la Marca',
  history: 'Eventos Mundiales',
  ruleta: 'Ruleta de la Suerte',
  mayor_menor: 'Mayor o Menor'
};

const hashString = (value: string): number => {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
};

const createSeededRandom = (seed: number) => {
  let seedVal = seed || 1;
  return () => {
    let t = seedVal += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffleWithRandom = <T,>(items: T[], random: () => number): T[] => {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const temp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = temp;
  }
  return shuffled;
};

const getMonthlyCycleIndex = (date: Date = new Date()): number => {
  return Math.max(0, date.getDate() - 1); // 0..30 (soporta meses de 28, 29, 30 y 31 días sin repetir el día 30)
};

const getStableQuestionKey = (item: any, fallbackIndex: number): string => {
  if (item?.id !== undefined && item?.id !== null) return String(item.id);
  if (item?.scrambleWord) return String(item.scrambleWord);
  if (item?.word) return String(item.word);
  if (item?.name) return String(item.name);
  if (item?.brandName) return String(item.brandName);
  if (item?.flagCode) return String(item.flagCode);
  if (item?.pokemonImage) return String(item.pokemonImage);
  if (item?.logoUrl) return String(item.logoUrl);
  if (item?.image) return String(item.image);
  if (item?.audioUrl) return String(item.audioUrl);
  if (item?.youtubeId) return String(item.youtubeId);
  if (item?.text) return String(item.text);
  return `fallback-${fallbackIndex}`;
};

const getMonthlyQuestionBlock = <T,>(
  items: T[],
  date: Date = new Date(),
  blockSize = DAILY_QUIZ_BLOCK_SIZE,
  scopeKey = 'default'
): T[] => {
  if (items.length <= blockSize) return [...items];

  const sortedItems = [...items].sort((a: any, b: any) => {
    return getStableQuestionKey(a, 0).localeCompare(getStableQuestionKey(b, 0), undefined, {
      numeric: true,
      sensitivity: 'base'
    });
  });

  // Mezcla determinista por mes (YYYY-MM + minijuego) para que cada mes tenga un orden distinto
  const monthSeedStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${scopeKey}`;
  const monthlyPool = shuffleWithRandom(sortedItems, createSeededRandom(hashString(monthSeedStr)));

  const dayIndex = getMonthlyCycleIndex(date);
  const fullBlocksCount = Math.floor(monthlyPool.length / blockSize);

  // Si el día cae dentro de los bloques completos del mes, entregar bloque único sin repetición
  if (dayIndex < fullBlocksCount) {
    const startIndex = dayIndex * blockSize;
    return monthlyPool.slice(startIndex, startIndex + blockSize);
  }

  // Para días extra (ej: día 31 o pools con menos de 30 bloques completos),
  // generar un bloque con semilla diaria propia evitando repetir el bloque del día anterior
  const prevBlockStart = fullBlocksCount > 0 ? ((dayIndex - 1) % fullBlocksCount) * blockSize : -1;
  const prevKeys = new Set(
    prevBlockStart >= 0
      ? monthlyPool.slice(prevBlockStart, prevBlockStart + blockSize).map((it, idx) => getStableQuestionKey(it, idx))
      : []
  );

  const daySeedStr = `${monthSeedStr}-day-${date.getDate()}`;
  const dayShuffled = shuffleWithRandom(monthlyPool, createSeededRandom(hashString(daySeedStr)));
  const nonAdjacent = dayShuffled.filter((it, idx) => !prevKeys.has(getStableQuestionKey(it, idx)));

  if (nonAdjacent.length >= blockSize) {
    return nonAdjacent.slice(0, blockSize);
  }
  return dayShuffled.slice(0, blockSize);
};


function getDbdPerkImageUrl(apiPath: string) {
  if (!apiPath) return '';
  const parts = apiPath.split('/');
  const rawBaseName = parts[parts.length - 1].replace('.png', '');
  
  if (DOWNLOADED_PERKS.has(rawBaseName)) {
    return resolveAssetUrl(`/Imagenes/Perks/${rawBaseName}.png`);
  }
  
  let baseName = rawBaseName;
  if (baseName.startsWith('iconPerks_')) {
    const perkPart = baseName.substring(10);
    const formattedPerkPart = perkPart.charAt(0).toLowerCase() + perkPart.slice(1);
    baseName = 'IconPerks_' + formattedPerkPart + '.png';
  } else {
    baseName = baseName.charAt(0).toUpperCase() + baseName.slice(1) + '.png';
  }
  
  const hash = md5(baseName);
  const f = hash.charAt(0);
  const s = hash.substring(0, 2);
  
  return `https://static.wikia.nocookie.net/deadbydaylight_gamepedia_en/images/${f}/${s}/${baseName}`;
}

// Helper to get local date string YYYY-MM-DD in user's local timezone
function getLocalDateStr(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Uniform random integer 1..100 (real 50/50 split: 1..50 vs 51..100)
function getRandom1To100(): number {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    const maxValid = Math.floor(0x100000000 / 100) * 100; // rejection sampling sin sesgo módulo
    let val = 0;
    do {
      window.crypto.getRandomValues(arr);
      val = arr[0];
    } while (val >= maxValid);
    return (val % 100) + 1;
  }
  return Math.floor(Math.random() * 100) + 1;
}

interface QuizQuestion {
  text?: string;
  flagCode?: string;
  youtubeId?: string;
  audioUrl?: string;
  scrambleWord?: string;
  scrambleHint?: string;
  scrambleJumbled?: string;
  dbdPerkImage?: string;
  image?: string;
  pokemonImage?: string;
  brandLogo?: string;
  brandName?: string;
  logoUrl?: string;
  options: string[];
  answerIndex: number;
}


export default function Minijuegos() {
  const [currentView, setCurrentView] = useState<'hub' | 'quiz' | 'ruleta' | 'mayor_menor'>('hub');
  const [quizType, setQuizType] = useState<QuizType>('overwatch');

  // Mayor o Menor States
  const [mmChoice, setMmChoice] = useState<'mayor' | 'menor'>('mayor');
  const [mmBetInput, setMmBetInput] = useState<string>('10');
  const mmBetAmount = Math.floor(Number(mmBetInput) || 0);
  const [mmIsPlaying, setMmIsPlaying] = useState<boolean>(false);
  const [mmCurrentNumber, setMmCurrentNumber] = useState<number>(50);
  const [mmError, setMmError] = useState<string | null>(null);
  const [mmResult, setMmResult] = useState<{
    win: boolean;
    betAmount: number;
    payout: number;
    netChange: number;
    finalNum: number;
    choice: 'mayor' | 'menor';
  } | null>(null);
  const mmBusyRef = useRef<boolean>(false);
  const mmIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mmTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef<boolean>(true);
  
  // Quiz play states
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState<number>(0);
  const [userScore, setUserScore] = useState<number>(0);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(null);
  const [quizTimeLeft, setQuizTimeLeft] = useState<number>(15);
  const [quizFinished, setQuizFinished] = useState<boolean>(false);
  const [isAnswerRevealed, setIsAnswerRevealed] = useState<boolean>(false);
  const [quizStarted, setQuizStarted] = useState<boolean>(false);
  const [scrambleGuess, setScrambleGuess] = useState<string>('');

  // Audio Play states
  const [ytPlayer, setYtPlayer] = useState<any>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState<boolean>(false);
  const playerRef = useRef<HTMLDivElement | null>(null);
  const localAudioRef = useRef<HTMLAudioElement | null>(null);

  // User state
  const [userId, setUserId] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [completionsToday, setCompletionsToday] = useState<string[]>([]);
  const [userStreak, setUserStreak] = useState<number>(0);
  const [streakCompletedToday, setStreakCompletedToday] = useState<boolean>(false);
  const [claimedStreakPacks, setClaimedStreakPacks] = useState<string[]>([]);
  const [claimingMilestoneKey, setClaimingMilestoneKey] = useState<string | null>(null);
  const [streakClaimMsg, setStreakClaimMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [ruletaPlaysToday, setRuletaPlaysToday] = useState<number>(0);
  const [mmPlaysToday, setMmPlaysToday] = useState<number>(0);
  const [streakAwardInfo, setStreakAwardInfo] = useState<{ show: boolean; days: number; points: number; extraNote?: string } | null>(null);
  const [showExitConfirm, setShowExitConfirm] = useState<boolean>(false);
  const [abandonedQuizInfo, setAbandonedQuizInfo] = useState<string | null>(null);
  const isExitingRef = useRef<boolean>(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Database custom minigames config
  const [dbMinigames, setDbMinigames] = useState<Record<string, any>>({});

  // Volume states for music quiz
  const [audioVolume, setAudioVolume] = useState<number>(0.2);
  const [showVolumeSlider, setShowVolumeSlider] = useState<boolean>(false);

  // Roulette states & variables
  const [betAmount, setBetAmount] = useState<10 | 50 | 100 | 500>(10);
  const [ruletaRotation, setRuletaRotation] = useState<number>(0);
  const [isRuletaSpinning, setIsRuletaSpinning] = useState<boolean>(false);
  const [ruletaResult, setRuletaResult] = useState<{ type: string; label: string; change: number } | null>(null);
  const [userPoints, setUserPoints] = useState<number>(0);

  const fetchUserPoints = useCallback(async () => {
    if (!userId) {
      setUserPoints(0);
      setUserStreak(0);
      setStreakCompletedToday(false);
      setClaimedStreakPacks([]);
      return;
    }
    const { data } = await supabase
      .from('profiles')
      .select('points, current_streak, last_streak_date')
      .eq('id', userId)
      .single();
    if (data) {
      setUserPoints(data.points ?? 0);
      const today = new Date();
      const todayStr = getLocalDateStr(today);
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const yesterdayStr = getLocalDateStr(yesterday);
      const lastDate = data.last_streak_date ? String(data.last_streak_date).slice(0, 10) : '';
      const isStreakAlive = lastDate === todayStr || lastDate === yesterdayStr;
      setUserStreak(isStreakAlive ? Number(data.current_streak || 0) : 0);
      setStreakCompletedToday(lastDate === todayStr);
    }

    const now = new Date();
    const monthAnchor = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    const { data: claimedRows } = await supabase
      .from('user_quiz_completions')
      .select('quiz_type')
      .eq('user_id', userId)
      .eq('completed_date', monthAnchor)
      .in('quiz_type', STREAK_PACK_MILESTONES.map(m => m.key));
    if (claimedRows) {
      setClaimedStreakPacks(claimedRows.map((r: any) => r.quiz_type));
    }

    const todayKey = getLocalDateStr();
    try {
      const savedRuleta = parseInt(localStorage.getItem(`tokkii_ruleta_plays_${userId}_${todayKey}`) || '0', 10);
      const savedMm = parseInt(localStorage.getItem(`tokkii_mm_plays_${userId}_${todayKey}`) || '0', 10);
      setRuletaPlaysToday(isNaN(savedRuleta) ? 0 : savedRuleta);
      setMmPlaysToday(isNaN(savedMm) ? 0 : savedMm);
    } catch {}
  }, [userId]);

  // Scoreboard & Daily Stats States
  const [scoreboard, setScoreboard] = useState<any[]>([]);
  const [dailyStats, setDailyStats] = useState<{
    pointsToday: number;
    minigamesCompletedToday: number;
    popularGameName: string;
    popularGameCount: number;
  }>({
    pointsToday: 0,
    minigamesCompletedToday: 0,
    popularGameName: 'Cargando...',
    popularGameCount: 0
  });

  const fetchScoreboardAndStats = useCallback(async () => {
    try {
      await checkAndRotateMonthlyLeaderboard(supabase);
    } catch (e) {
      console.error("Monthly rotation check error:", e);
    }
    // 1. Fetch general leaderboard (only profiles with points > 0, ordered by points)
    const { data: boardData } = await supabase
      .from('profiles')
      .select('id, username, avatar_url, points, role')
      .gt('points', 0)
      .order('points', { ascending: false });

    if (boardData) {
      setScoreboard(boardData);
    }

    // 2. Fetch daily statistics (user_quiz_completions for today)
    const todayStr = getLocalDateStr();
    const { data: completionsTodayData } = await supabase
      .from('user_quiz_completions')
      .select('quiz_type, score')
      .eq('completed_date', todayStr);

    if (completionsTodayData) {
      // Filtrar solo minijuegos reales (excluir registros internos de bonus/hitos de racha)
      const realGameCompletions = completionsTodayData.filter(
        (c: any) => (DAILY_CHALLENGE_TYPES as readonly string[]).includes(c.quiz_type) || c.quiz_type === 'ruleta' || c.quiz_type === 'mayor_menor'
      );
      const minigamesCompletedToday = realGameCompletions.length;
      const pointsToday = completionsTodayData.reduce((acc, curr) => acc + (curr.score || 0), 0);

      // Calculate most popular minigame today
      const gameCounts: Record<string, number> = {};
      realGameCompletions.forEach((c: any) => {
        gameCounts[c.quiz_type] = (gameCounts[c.quiz_type] || 0) + 1;
      });

      const gameNamesMap: Record<string, string> = {
        overwatch: 'Overwatch Quiz',
        games: 'Videojuegos Trivia',
        flags: 'Adivina la Bandera',
        word_scramble: 'Word Scramble',
        dbd_perks: 'Perks de DBD',
        disney: 'Personajes Disney',
        covers: 'Carátulas de Juegos',
        audio_music: 'Adivina la Canción',
        pokemon: 'Adivina el Pokémon',
        brands: 'Adivina la Marca',
        history: 'Eventos Mundiales',
        ruleta: 'Ruleta de la Suerte',
        mayor_menor: 'Mayor o Menor'
      };

      let mostPopularKey = '';
      let maxCount = 0;
      Object.entries(gameCounts).forEach(([gKey, count]) => {
        if (count > maxCount) {
          maxCount = count;
          mostPopularKey = gKey;
        }
      });

      const popularGameName = mostPopularKey ? (GAME_NAMES[mostPopularKey] || mostPopularKey) : 'Sin registros hoy';

      setDailyStats({
        pointsToday,
        minigamesCompletedToday,
        popularGameName,
        popularGameCount: maxCount
      });
    }
  }, []);

  useEffect(() => {
    fetchScoreboardAndStats();

    // Realtime channel for profiles and quiz completions updates
    const profilesChannel = supabase
      .channel('minijuegos-realtime-scoreboard')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        () => {
          fetchScoreboardAndStats();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_quiz_completions' },
        () => {
          fetchScoreboardAndStats();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(profilesChannel);
    };
  }, [fetchScoreboardAndStats]);

  useEffect(() => {
    supabase
      .from('minigames_content')
      .select('*')
      .then(({ data, error }) => {
        if (!error && data) {
          const dict: Record<string, any> = {};
          data.forEach(row => {
            dict[row.game_type] = row.data;
          });
          setDbMinigames(dict);
        }
      });
  }, []);

  const triggerStreakAward = async () => {
    if (!userId) return;

    const { data: profile, error } = await supabase
      .from('profiles')
      .select('points, current_streak, last_streak_date')
      .eq('id', userId)
      .single();

    if (error || !profile) return;

    const todayStr = getLocalDateStr();
    if (profile.last_streak_date === todayStr) {
      setStreakCompletedToday(true);
      return;
    }

    let newStreak = 1;
    if (profile.last_streak_date) {
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = getLocalDateStr(yesterday);

      if (profile.last_streak_date === yesterdayStr) {
        newStreak = Number(profile.current_streak || 0) + 1;
      }
    }

    // Recompensa diaria escalada: +10 base + 5 por día consecutivo (tope +50/día) + bonus por hito (3, 7, 14, 21, 30)
    const streakReward = getDailyStreakRewardPoints(newStreak);
    const packMilestone = STREAK_PACK_MILESTONES.find(m => m.days === newStreak);

    const { error: updateError } = await supabase
      .from('profiles')
      .update({
        points: (profile.points || 0) + streakReward,
        current_streak: newStreak,
        last_streak_date: todayStr
      })
      .eq('id', userId);

    if (!updateError) {
      setUserStreak(newStreak);
      setStreakCompletedToday(true);
      setUserPoints((profile.points || 0) + streakReward);
      window.dispatchEvent(new Event('points-updated'));
    }

    setStreakAwardInfo({
      show: true,
      days: newStreak,
      points: streakReward,
      extraNote: packMilestone
        ? `🎁 ¡Desbloqueaste ${packMilestone.packs}× ${packMilestone.packLabel} TCG! Reclámalos en el panel de racha.`
        : STREAK_MILESTONE_POINTS[newStreak]
        ? `✨ Incluye bonus especial de hito (+${STREAK_MILESTONE_POINTS[newStreak]} pts).`
        : undefined
    });
  };

  const triggerDailyFullBonus = async () => {
    if (!userId) return;
    const todayStr = getLocalDateStr();
    const { error: insErr } = await supabase
      .from('user_quiz_completions')
      .insert({
        user_id: userId,
        quiz_type: 'daily_full_bonus',
        score: DAILY_FULL_BONUS_POINTS,
        completed_date: todayStr
      });

    if (insErr) return; // Ya cobró el pleno diario hoy

    const { data: profile } = await supabase
      .from('profiles')
      .select('points')
      .eq('id', userId)
      .single();

    if (profile) {
      const nextPts = (profile.points || 0) + DAILY_FULL_BONUS_POINTS;
      await supabase.from('profiles').update({ points: nextPts }).eq('id', userId);
      setUserPoints(nextPts);
      window.dispatchEvent(new Event('points-updated'));
      setStreakClaimMsg({
        type: 'success',
        text: `🏆 ¡PLENO DIARIO (11/11)! Ganaste +${DAILY_FULL_BONUS_POINTS} puntos extra.`
      });
    }
  };

  const handleClaimStreakPack = async (milestone: typeof STREAK_PACK_MILESTONES[number]) => {
    if (!userId || claimingMilestoneKey) return;
    if (userStreak < milestone.days) return;
    if (claimedStreakPacks.includes(milestone.key)) return;

    setClaimingMilestoneKey(milestone.key);
    setStreakClaimMsg(null);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (!accessToken) {
        throw new Error('Tu sesión expiró. Vuelve a iniciar sesión con Twitch.');
      }

      const res = await fetch(`${SUPABASE_URL}/functions/v1/redeem-tcg-packs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          apikey: SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          mode: 'streak',
          milestoneDays: milestone.days,
        }),
      });

      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        if (payload?.alreadyClaimed) {
          setClaimedStreakPacks(prev => prev.includes(milestone.key) ? prev : [...prev, milestone.key]);
        }
        throw new Error(payload?.error || `No se pudo reclamar el sobre (HTTP ${res.status})`);
      }

      setClaimedStreakPacks(prev => prev.includes(milestone.key) ? prev : [...prev, milestone.key]);
      setStreakClaimMsg({
        type: 'success',
        text: `🎁 ¡Reclamado! Se acreditaron ${milestone.packs}× ${milestone.packLabel} en tu cuenta del Visor TCG por tu racha de ${milestone.days} días.`
      });
    } catch (err: any) {
      console.error('Error reclamando sobre por racha:', err);
      setStreakClaimMsg({
        type: 'error',
        text: err?.message || 'No se pudo reclamar el sobre. Inténtalo nuevamente.'
      });
    } finally {
      setClaimingMilestoneKey(null);
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUserId(session?.user?.id ?? null);
      if (session?.user) {
        const name = session.user.user_metadata?.preferred_username || session.user.user_metadata?.name || session.user.user_metadata?.full_name || '';
        setUsername(name);
      } else {
        setUsername(null);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
      if (session?.user) {
        const name = session.user.user_metadata?.preferred_username || session.user.user_metadata?.name || session.user.user_metadata?.full_name || '';
        setUsername(name);
      } else {
        setUsername(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) {
      setCompletionsToday([]);
      return;
    }
    const todayStr = getLocalDateStr();
    supabase
      .from('user_quiz_completions')
      .select('quiz_type')
      .eq('user_id', userId)
      .eq('completed_date', todayStr)
      .then(({ data, error }) => {
        if (!error && data) {
          setCompletionsToday(data.map(d => d.quiz_type));
        }
      });
  }, [userId]);

  useEffect(() => {
    fetchUserPoints();
  }, [userId, fetchUserPoints]);


  // Load YouTube Iframe API Script
  useEffect(() => {
    if ((window as any).YT) return;
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    const firstScriptTag = document.getElementsByTagName('script')[0];
    firstScriptTag.parentNode?.insertBefore(tag, firstScriptTag);
  }, []);

  const initYoutubePlayer = () => {
    if (ytPlayer || !playerRef.current) return;
    try {
      new (window as any).YT.Player(playerRef.current, {
        height: '200',
        width: '320',
        videoId: '',
        playerVars: {
          autoplay: 1,
          mute: 0,
          playsinline: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0
        },
        events: {
          onReady: (event: any) => {
            setYtPlayer(event.target);
            const currentQ = quizQuestions[currentQuestionIdx];
            if (quizStarted && currentQ && currentQ.youtubeId) {
              event.target.loadVideoById({
                videoId: currentQ.youtubeId,
                startSeconds: 30
              });
              event.target.playVideo();
            }
          },
          onStateChange: (event: any) => {
            if (event.data === 1) {
              setIsAudioPlaying(true);
            } else {
              setIsAudioPlaying(false);
            }
          }
        }
      });
    } catch (e) {
      console.error('Failed to init YT player:', e);
    }
  };

    // Auto scroll to top on any view or state transition
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [currentView, quizStarted]);

useEffect(() => {
    if (currentView === 'quiz' && quizType === 'audio_music') {
      const timer = setTimeout(() => {
        if ((window as any).YT && (window as any).YT.Player) {
          initYoutubePlayer();
        } else {
          const checkAPI = setInterval(() => {
            if ((window as any).YT && (window as any).YT.Player) {
              initYoutubePlayer();
              clearInterval(checkAPI);
            }
          }, 100);
          setTimeout(() => clearInterval(checkAPI), 5000);
        }
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [currentView, quizType]);

  const playCurrentQuestionAudio = (index: number) => {
    const question = quizQuestions[index];
    if (!question) return;

    // Si tiene audioUrl directa (iTunes), la reproducimos usando HTML5 Audio
    if (question.audioUrl) {
      if (localAudioRef.current) {
        localAudioRef.current.pause();
      }
      const audio = new Audio(question.audioUrl);
      audio.volume = audioVolume;
      audio.play().then(() => {
        setIsAudioPlaying(true);
      }).catch((e) => console.error("Error playing audio stream:", e));
      
      audio.onended = () => {
        setIsAudioPlaying(false);
      };
      localAudioRef.current = audio;
      return;
    }

    // Fallback heredado a YouTube
    if (!question.youtubeId) return;

    if (!ytPlayer) {
      initYoutubePlayer();
      setTimeout(() => {
        if (ytPlayer) {
          try {
            ytPlayer.loadVideoById({
              videoId: question.youtubeId,
              startSeconds: 30
            });
            ytPlayer.playVideo();
          } catch (e) {}
        }
      }, 1000);
      return;
    }

    try {
      ytPlayer.loadVideoById({
        videoId: question.youtubeId,
        startSeconds: 30
      });
      ytPlayer.playVideo();
    } catch (err) {
      console.error('Error playing YT video:', err);
    }
  };

  const stopCurrentQuestionAudio = () => {
    if (localAudioRef.current) {
      try {
        localAudioRef.current.pause();
        setIsAudioPlaying(false);
      } catch (e) {}
    }
    if (ytPlayer && typeof ytPlayer.stopVideo === 'function') {
      try {
        ytPlayer.stopVideo();
      } catch (e) {}
    }
  };

  const createMinigameCompletion = useCallback(async (gameType: QuizType) => {
    if (!userId) return false;

    const todayStr = getLocalDateStr();
    const { error } = await supabase
      .from('user_quiz_completions')
      .insert({
        user_id: userId,
        quiz_type: gameType,
        score: 0,
        completed_date: todayStr
      });

    if (error) {
      if ((error as any).code === '23505') {
        alert(`Ya realizaste ${GAME_NAMES[gameType] || 'este minijuego'} hoy. Vuelve manana.`);
        setCompletionsToday(prev => prev.includes(gameType) ? prev : [...prev, gameType]);
      } else {
        console.error('Error creating daily minigame completion:', error);
        alert('No se pudo registrar el intento diario. Intenta nuevamente en unos segundos.');
      }
      return false;
    }

    setCompletionsToday(prev => prev.includes(gameType) ? prev : [...prev, gameType]);
    fetchScoreboardAndStats();
    return true;
  }, [fetchScoreboardAndStats, userId]);

  const updateMinigameCompletionScore = useCallback(async (gameType: QuizType, score: number = 0) => {
    if (!userId) return false;

    const todayStr = getLocalDateStr();
    const { data, error } = await supabase
      .from('user_quiz_completions')
      .update({ score })
      .eq('user_id', userId)
      .eq('quiz_type', gameType)
      .eq('completed_date', todayStr)
      .select('id')
      .maybeSingle();

    if (error) {
      console.error('Error updating daily minigame score:', error);
      return false;
    }

    if (!data) {
      const created = await createMinigameCompletion(gameType);
      if (!created) return false;
      return updateMinigameCompletionScore(gameType, score);
    }

    setCompletionsToday(prev => {
      const nextCompletions = prev.includes(gameType) ? prev : [...prev, gameType];
      const dailyCompletedCount = DAILY_CHALLENGE_TYPES.filter(req => nextCompletions.includes(req)).length;
      if (dailyCompletedCount >= STREAK_DAILY_GOAL) {
        triggerStreakAward();
      }
      if (dailyCompletedCount >= DAILY_CHALLENGE_TYPES.length) {
        triggerDailyFullBonus();
      }
      return nextCompletions;
    });
    fetchScoreboardAndStats();
    return true;
  }, [createMinigameCompletion, fetchScoreboardAndStats, userId]);

  const getDailyQuestions = (type: QuizType) => {
    const today = new Date();
    const dateStr = getLocalDateStr(today);
    const random = createSeededRandom(hashString(`${type}-${dateStr}`));

    if (type === 'dbd_perks') {
      const activeDbdPerks = (dbMinigames['dbd'] || DBD_PERKS).filter((perk: any) => {
        if (!perk?.image || !perk?.name || !perk?.role) return false;
        const parts = perk.image.split('/');
        const imgName = parts[parts.length - 1].replace('.png', '');
        return DOWNLOADED_PERKS.has(imgName);
      });
      const dayBlock = getMonthlyQuestionBlock<any>(activeDbdPerks, today, DAILY_QUIZ_BLOCK_SIZE, 'dbd_perks');

      const selectedPerks: QuizQuestion[] = [];
      const tempPerks = shuffleWithRandom<any>(dayBlock, random);
      
      for (let i = 0; i < DAILY_QUIZ_BLOCK_SIZE; i++) {
        const perk = tempPerks[i];
        if (perk) {
          const incorrectOptions = [];
          const potentialIncorrect = activeDbdPerks.filter((p: any) => p.role === perk.role && p.name !== perk.name);
          const tempIncorrect = [...potentialIncorrect];
          for (let j = 0; j < 3; j++) {
            const randIncIdx = Math.floor(random() * tempIncorrect.length);
            const incPerk = tempIncorrect.splice(randIncIdx, 1)[0];
            if (incPerk) {
              incorrectOptions.push(incPerk.name);
            }
          }
          const options = [perk.name, ...incorrectOptions];
          for (let s = options.length - 1; s > 0; s--) {
            const r = Math.floor(random() * (s + 1));
            const tmp = options[s];
            options[s] = options[r];
            options[r] = tmp;
          }
          selectedPerks.push({
            dbdPerkImage: perk.image,
            options: options,
            answerIndex: options.indexOf(perk.name)
          });
        }
      }
      return selectedPerks;
    }

    const sourceQuestions = 
      type === 'flags' ? (dbMinigames['flags'] || FLAG_QUESTIONS) :
      type === 'overwatch' ? (dbMinigames['overwatch'] || OVERWATCH_QUESTIONS) : 
      type === 'games' ? (dbMinigames['games'] || GAMES_QUESTIONS) : 
      type === 'history' ? (dbMinigames['history'] || HISTORY_QUESTIONS) :
      type === 'word_scramble' ? (dbMinigames['scramble'] || SCRAMBLE_WORDS.map(w => ({
        scrambleWord: w.word,
        scrambleHint: w.hint,
        options: [],
        answerIndex: 0
      }))) :
      type === 'disney' ? (dbMinigames['disney'] || DISNEY_QUESTIONS) :
      type === 'covers' ? (dbMinigames['covers'] || COVERS_QUESTIONS) :
      type === 'pokemon' ? (dbMinigames['pokemon'] || POKEMON_QUESTIONS) :
      type === 'brands' ? (dbMinigames['brands'] || BRAND_QUESTIONS) :
      (dbMinigames['music'] || MUSIC_HITS_QUESTIONS);

    // Sanitize sourceQuestions: automatically exclude questions with empty/missing image or audio URLs
    const sanitizedQuestions = sourceQuestions.filter((q: any) => {
      if (type === 'brands') {
        return Boolean(q.logoUrl && typeof q.logoUrl === 'string' && q.logoUrl.trim().length > 0);
      }
      if (type === 'pokemon') {
        return Boolean(q.pokemonImage && typeof q.pokemonImage === 'string' && q.pokemonImage.trim().length > 0);
      }
      if (type === 'flags') {
        return Boolean(q.flagCode && typeof q.flagCode === 'string' && q.flagCode.trim().length > 0);
      }
      if (type === 'covers' || type === 'disney') {
        return Boolean(q.image && typeof q.image === 'string' && q.image.trim().length > 0);
      }
      if (type === 'audio_music') {
        return Boolean(q.audioUrl && typeof q.audioUrl === 'string' && q.audioUrl.trim().length > 0);
      }
      return true;
    });

    const dayBlock = getMonthlyQuestionBlock<any>(sanitizedQuestions, today, DAILY_QUIZ_BLOCK_SIZE, type);
    const shuffled = shuffleWithRandom<QuizQuestion>(JSON.parse(JSON.stringify(dayBlock)), random);

    for (const q of shuffled) {
      if (q.options && q.options.length > 0) {
        const correctText = q.options[q.answerIndex];
        for (let i = q.options.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          const temp = q.options[i];
          q.options[i] = q.options[j];
          q.options[j] = temp;
        }
        q.answerIndex = q.options.indexOf(correctText);
      }
    }

    return shuffled;
  };

  const startQuiz = (type: QuizType) => {
    if (!userId) {
      alert("Inicia sesión con Twitch para realizar las trivias diarias.");
      return;
    }
    if (completionsToday.includes(type)) {
      alert("Ya has realizado esta trivia hoy. ¡Vuelve mañana!");
      return;
    }
    setQuizType(type);
    const questions = getDailyQuestions(type);
    
    // Pre-scramble letters for Word Scramble
    if (type === 'word_scramble') {
      const random = createSeededRandom(hashString(`scramble-letters-${getLocalDateStr()}`));
      questions.forEach((q: any) => {
        if (q.scrambleWord) {
          const arr = q.scrambleWord.split('');
          for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            const temp = arr[i];
            arr[i] = arr[j];
            arr[j] = temp;
          }
          let jumbled = arr.join('');
          if (jumbled === q.scrambleWord) {
            jumbled = arr.reverse().join('');
          }
          q.scrambleJumbled = jumbled;
        }
      });
    }

    setQuizQuestions(questions);
    setCurrentQuestionIdx(0);
    setUserScore(0);
    setSelectedOptionIdx(null);
    setQuizTimeLeft(type === 'word_scramble' || type === 'brands' ? 30 : 15);
    setQuizFinished(false);
    setIsAnswerRevealed(false);
    setQuizStarted(false);
    setCurrentView('quiz');
  };

  const beginQuiz = async () => {
    setQuizStarted(true);
    if (quizType === 'audio_music') {
      playCurrentQuestionAudio(0);
    }

    // Intercept navigation by pushing a dummy state in browser history
    window.history.pushState({ inQuiz: true }, '');

    // Set flag in localStorage to detect refresh/abandonment
    localStorage.setItem('active_quiz_abandoned', quizType);

    const created = await createMinigameCompletion(quizType);
    if (!created) {
      stopCurrentQuestionAudio();
      localStorage.removeItem('active_quiz_abandoned');
      setQuizStarted(false);
      setCurrentView('hub');
    }
  };

  const handleCheckBrand = () => {
    if (isAnswerRevealed) return;
    setIsAnswerRevealed(true);

    const question = quizQuestions[currentQuestionIdx];
    const userAns = scrambleGuess.trim().toLowerCase();
    const correctAns = (question.brandName || '').trim().toLowerCase();

    // Normalise strings (remove special characters like apostrophes, hyphens or spaces for user leniency if needed)
    const normalize = (str: string) => str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

    if (normalize(userAns) === normalize(correctAns) && userAns.length > 0) {
      setUserScore(prev => prev + 3);
      if (userId) {
        supabase
          .rpc('increment_points', { user_id: userId, amount: 3 })
          .then(({ error }) => {
            if (error) {
              supabase
                .from('profiles')
                .select('points')
                .eq('id', userId)
                .single()
                .then(({ data }) => {
                  if (data) {
                    supabase
                      .from('profiles')
                      .update({ points: (data.points || 0) + 3 })
                      .eq('id', userId)
                      .then(() => {
                        window.dispatchEvent(new Event('points-updated'));
                      });
                  }
                });
            } else {
              window.dispatchEvent(new Event('points-updated'));
            }
          });
      }
    }
  };

  const handleCheckScramble = () => {
    if (isAnswerRevealed) return;
    setIsAnswerRevealed(true);

    const question = quizQuestions[currentQuestionIdx];
    const userAns = scrambleGuess.trim().toUpperCase();
    const correctAns = question.scrambleWord || '';

    if (userAns === correctAns) {
      setUserScore(prev => prev + 3);
      if (userId) {
        supabase
          .rpc('increment_points', { user_id: userId, amount: 3 })
          .then(({ error }) => {
            if (error) {
              supabase
                .from('profiles')
                .select('points')
                .eq('id', userId)
                .single()
                .then(({ data }) => {
                  if (data) {
                    supabase
                      .from('profiles')
                      .update({ points: (data.points || 0) + 3 })
                      .eq('id', userId)
                      .then(() => {
                        window.dispatchEvent(new Event('points-updated'));
                      });
                  }
                });
            } else {
              window.dispatchEvent(new Event('points-updated'));
            }
          });
      }
    }
  };

  const handleRefreshScramble = () => {
    if (isAnswerRevealed) return;
    const question = quizQuestions[currentQuestionIdx];
    if (question && question.scrambleWord) {
      const arr = question.scrambleWord.split('');
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const temp = arr[i];
        arr[i] = arr[j];
        arr[j] = temp;
      }
      let jumbled = arr.join('');
      if (jumbled === question.scrambleWord) {
        jumbled = arr.reverse().join('');
      }
      setQuizQuestions(prev => prev.map((q, idx) => 
        idx === currentQuestionIdx ? { ...q, scrambleJumbled: jumbled } : q
      ));
    }
  };

  const handleSelectOption = (optionIdx: number) => {
    if (isAnswerRevealed) return;
    setSelectedOptionIdx(optionIdx);
    setIsAnswerRevealed(true);
    stopCurrentQuestionAudio();

    const question = quizQuestions[currentQuestionIdx];
    if (optionIdx === question.answerIndex) {
      setUserScore(prev => prev + 3);
      if (userId) {
        // Increment points in Supabase using raw update query
        supabase
          .rpc('increment_points', { user_id: userId, amount: 3 })
          .then(({ error }) => {
            if (error) {
              // Fallback to basic increment if RPC not created
              supabase
                .from('profiles')
                .select('points')
                .eq('id', userId)
                .single()
                .then(({ data }) => {
                  if (data) {
                    supabase
                      .from('profiles')
                      .update({ points: (data.points || 0) + 3 })
                      .eq('id', userId)
                      .then(() => {
                        window.dispatchEvent(new Event('points-updated'));
                      });
                  }
                });
            } else {
              window.dispatchEvent(new Event('points-updated'));
            }
          });
      }
    }
  };

  const nextQuestion = () => {
    const nextIdx = currentQuestionIdx + 1;
    if (nextIdx < quizQuestions.length) {
      setCurrentQuestionIdx(nextIdx);
      setSelectedOptionIdx(null);
      setScrambleGuess('');
      setQuizTimeLeft(quizType === 'word_scramble' || quizType === 'brands' ? 30 : 15);
      setIsAnswerRevealed(false);
      if (quizType === 'audio_music') {
        playCurrentQuestionAudio(nextIdx);
      }
    } else {
      setQuizFinished(true);
      stopCurrentQuestionAudio();

      // Clean up browser history state
      isExitingRef.current = true;
      if (window.history.state && window.history.state.inQuiz) {
        window.history.back();
      }
      localStorage.removeItem('active_quiz_abandoned');

      if (userId) {
        updateMinigameCompletionScore(quizType, userScore);
      }
    }
  };

  const confirmExitQuiz = async () => {
    setShowExitConfirm(false);
    stopCurrentQuestionAudio();

    // Clean up browser history state
    isExitingRef.current = true;
    if (window.history.state && window.history.state.inQuiz) {
      window.history.back();
    }
    localStorage.removeItem('active_quiz_abandoned');

    if (userId) {
      await updateMinigameCompletionScore(quizType, userScore);
    }

    setQuizStarted(false);
    setQuizFinished(false);
    setCurrentView('hub');
  };

  // Roulette constant & handlers
  const RULETA_SECTORS = [
    { label: 'Pierde', type: 'pierde', factor: 0, color: '#1a102f', textColor: '#a0aec0' },
    { label: 'x1', type: 'x1', factor: 1, color: '#7c3aed', textColor: '#fff' },
    { label: 'x2', type: 'x2', factor: 2, color: '#ec4899', textColor: '#fff' },
    { label: 'Pierde', type: 'pierde', factor: 0, color: '#1a102f', textColor: '#a0aec0' },
    { label: '+100 Pts', type: 'flat', add: 100, color: '#3b82f6', textColor: '#fff' },
    { label: 'x1', type: 'x1', factor: 1, color: '#7c3aed', textColor: '#fff' },
    { label: 'Pierde', type: 'pierde', factor: 0, color: '#1a102f', textColor: '#a0aec0' },
    { label: 'x5', type: 'x5', factor: 5, color: '#f59e0b', textColor: '#fff' },
    { label: 'Pierde', type: 'pierde', factor: 0, color: '#1a102f', textColor: '#a0aec0' },
    { label: '+300 Pts', type: 'flat', add: 300, color: '#10b981', textColor: '#fff' },
    { label: 'x2', type: 'x2', factor: 2, color: '#ec4899', textColor: '#fff' },
    { label: 'Pierde', type: 'pierde', factor: 0, color: '#1a102f', textColor: '#a0aec0' },
    { label: '+500 Pts', type: 'flat', add: 500, color: '#8b5cf6', textColor: '#fff' },
    { label: 'x1', type: 'x1', factor: 1, color: '#7c3aed', textColor: '#fff' },
    { label: 'Pierde', type: 'pierde', factor: 0, color: '#1a102f', textColor: '#a0aec0' },
    { label: '+1500 Pts', type: 'flat', add: 1500, color: '#e11d48', textColor: '#fff' }
  ];

  const audioContextRef = useRef<AudioContext | null>(null);

  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }
    return audioContextRef.current;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (mmIntervalRef.current) {
        clearInterval(mmIntervalRef.current);
        mmIntervalRef.current = null;
      }
      if (mmTimeoutRef.current) {
        clearTimeout(mmTimeoutRef.current);
        mmTimeoutRef.current = null;
      }
      mmBusyRef.current = false;
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    };
  }, []);

  useEffect(() => {
    if (currentView !== 'mayor_menor' || !userId) return;
    let cancelled = false;
    const localTodayKey = getLocalDateStr();
    const utcTodayKey = new Date().toISOString().slice(0, 10);
    supabase
      .from('mayor_menor_plays')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('play_date', utcTodayKey)
      .then(({ count, error }) => {
        if (cancelled || error || typeof count !== 'number') return;
        setMmPlaysToday(count);
        try {
          localStorage.setItem(`tokkii_mm_plays_${userId}_${localTodayKey}`, String(count));
        } catch {}
      });
    return () => {
      cancelled = true;
    };
  }, [currentView, userId]);

  const recordMayorMenorDailyStat = async (targetUserId: string, netChange: number) => {
    const todayStr = getLocalDateStr();
    try {
      const { data: existing } = await supabase
        .from('user_quiz_completions')
        .select('score')
        .eq('user_id', targetUserId)
        .eq('quiz_type', 'mayor_menor')
        .eq('completed_date', todayStr)
        .maybeSingle();

      if (existing) {
        await supabase
          .from('user_quiz_completions')
          .update({ score: (Number(existing.score) || 0) + netChange })
          .eq('user_id', targetUserId)
          .eq('quiz_type', 'mayor_menor')
          .eq('completed_date', todayStr);
      } else {
        await supabase
          .from('user_quiz_completions')
          .insert({
            user_id: targetUserId,
            quiz_type: 'mayor_menor',
            completed_date: todayStr,
            score: netChange
          });
      }
    } catch (e) {
      console.error('No se pudo registrar estadística de Mayor o Menor:', e);
    }
  };

  const playMayorMenor = async () => {
    if (mmBusyRef.current || mmIsPlaying) return;

    const chosenOption = mmChoice;
    const safeBet = Math.floor(Number(mmBetInput) || 0);

    if (!userId) {
      setMmError('Inicia sesión con Twitch para jugar Mayor o Menor.');
      return;
    }
    if (safeBet < 1) {
      setMmError('Ingresa una apuesta válida (mínimo 1 punto).');
      return;
    }
    if (mmPlaysToday >= DAILY_BET_LIMIT) {
      setMmError(`Alcanzaste el límite diario de ${DAILY_BET_LIMIT} jugadas en Mayor o Menor. ¡Vuelve mañana!`);
      return;
    }

    // Bloqueo inmediato ANTES de cualquier llamada async (evita doble clic y cambio de opción)
    mmBusyRef.current = true;
    setMmIsPlaying(true);
    setMmResult(null);
    setMmError(null);

    const releaseLock = () => {
      mmBusyRef.current = false;
      if (isMountedRef.current) {
        setMmIsPlaying(false);
      }
    };

    try {
      const todayKey = getLocalDateStr();
      let finalNum = 50;
      let userWins = false;
      let payout = 0;
      let netChange = 0;
      let beforeBetPoints = userPoints;
      let finalPoints = userPoints;
      let updatedPlaysToday = mmPlaysToday;

      // 1) Intentar RPC atómica en servidor (sorteo real 50/50 + límite diario en BD + bloqueo de fila)
      const { data: rpcData, error: rpcError } = await supabase.rpc('play_mayor_menor', {
        p_choice: chosenOption,
        p_bet: safeBet
      });

      const isMissingRpc = Boolean(
        rpcError && (
          rpcError.code === 'PGRST202' ||
          rpcError.code === '42883' ||
          /could not find the function|does not exist/i.test(rpcError.message || '')
        )
      );

      if (!rpcError && rpcData) {
        const res = rpcData as {
          won: boolean;
          final_num: number;
          bet_amount: number;
          payout: number;
          net_change: number;
          new_points: number;
          plays_today: number;
        };
        userWins = Boolean(res.won);
        finalNum = Number(res.final_num);
        payout = Number(res.payout);
        netChange = Number(res.net_change);
        finalPoints = Number(res.new_points);
        beforeBetPoints = finalPoints - netChange;
        updatedPlaysToday = Number(res.plays_today);
      } else if (rpcError && !isMissingRpc) {
        // Error real de negocio devuelto por la RPC (saldo insuficiente, límite diario, etc.)
        const { data: syncProf } = await supabase
          .from('profiles')
          .select('points')
          .eq('id', userId)
          .maybeSingle();
        if (syncProf && isMountedRef.current) {
          setUserPoints(Number(syncProf.points || 0));
        }
        if (isMountedRef.current) {
          setMmError(rpcError.message || 'No se pudo procesar la apuesta. Intenta nuevamente.');
        }
        releaseLock();
        return;
      } else {
        // 2) Fallback endurecido en cliente mientras no se haya ejecutado fix_mayor_menor_rpc.sql
        const { data: freshProf, error: freshErr } = await supabase
          .from('profiles')
          .select('points')
          .eq('id', userId)
          .single();

        if (freshErr || !freshProf) {
          if (isMountedRef.current) {
            setMmError('No se pudo verificar tu saldo actual. Intenta nuevamente.');
          }
          releaseLock();
          return;
        }

        const realPoints = Number(freshProf.points || 0);
        beforeBetPoints = realPoints;
        if (realPoints < safeBet) {
          if (isMountedRef.current) {
            setUserPoints(realPoints);
            setMmError(`No tienes suficientes puntos. Saldo actual: ${realPoints} Pts.`);
          }
          releaseLock();
          return;
        }

        // Sorteo real 1..100 (50% / 50% exacto)
        finalNum = getRandom1To100();
        userWins = chosenOption === 'mayor' ? finalNum > 50 : finalNum <= 50;
        payout = userWins ? safeBet * 2 : 0;
        netChange = userWins ? safeBet : -safeBet;
        finalPoints = Math.max(0, realPoints + netChange);

        // Actualización atómica única ANTES de animar (evita perder un premio si se recarga la página)
        const { error: incErr } = await supabase.rpc('increment_points', {
          user_id: userId,
          amount: netChange
        });

        if (incErr) {
          const { data: updatedProf, error: updErr } = await supabase
            .from('profiles')
            .update({ points: finalPoints })
            .eq('id', userId)
            .eq('points', realPoints)
            .select('points')
            .maybeSingle();

          if (updErr || !updatedProf) {
            const { data: latestProf } = await supabase
              .from('profiles')
              .select('points')
              .eq('id', userId)
              .maybeSingle();
            if (latestProf && isMountedRef.current) {
              setUserPoints(Number(latestProf.points || 0));
            }
            if (isMountedRef.current) {
              setMmError('No se pudo actualizar tu saldo (posible cambio simultáneo). Intenta nuevamente.');
            }
            releaseLock();
            return;
          }
          finalPoints = Number(updatedProf.points);
        }

        updatedPlaysToday = mmPlaysToday + 1;
        void recordMayorMenorDailyStat(userId, netChange);
      }

      if (isMountedRef.current) {
        setMmPlaysToday(updatedPlaysToday);
        try {
          localStorage.setItem(`tokkii_mm_plays_${userId}_${todayKey}`, String(updatedPlaysToday));
        } catch {}

        // Descuento visual inmediato mientras gira el número
        const visualDuringSpin = Math.max(0, beforeBetPoints - safeBet);
        setUserPoints(visualDuringSpin);
        window.dispatchEvent(new CustomEvent('points-updated', { detail: { points: visualDuringSpin } }));
      }

      // Animación de cambio rápido de números
      if (mmIntervalRef.current) clearInterval(mmIntervalRef.current);
      if (mmTimeoutRef.current) clearTimeout(mmTimeoutRef.current);

      mmIntervalRef.current = setInterval(() => {
        if (isMountedRef.current) {
          setMmCurrentNumber(Math.floor(Math.random() * 100) + 1);
        }
      }, 60);

      // Revelar número final a los 2.5 segundos
      mmTimeoutRef.current = setTimeout(() => {
        if (mmIntervalRef.current) {
          clearInterval(mmIntervalRef.current);
          mmIntervalRef.current = null;
        }
        mmTimeoutRef.current = null;

        if (!isMountedRef.current) {
          mmBusyRef.current = false;
          return;
        }

        setMmCurrentNumber(finalNum);
        setUserPoints(finalPoints);
        window.dispatchEvent(new CustomEvent('points-updated', { detail: { points: finalPoints } }));
        playSynthWinSound(userWins);
        setMmResult({
          win: userWins,
          betAmount: safeBet,
          payout,
          netChange,
          finalNum,
          choice: chosenOption
        });
        releaseLock();
      }, 2500);
    } catch (err: any) {
      console.error('Error en Mayor o Menor:', err);
      if (isMountedRef.current) {
        setMmError(err?.message || 'Ocurrió un error inesperado al jugar. Intenta nuevamente.');
      }
      releaseLock();
    }
  };

  const playSynthWinSound = (isWin: boolean) => {
    try {
      const audioCtx = getAudioContext();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      const now = audioCtx.currentTime;

      if (isWin) {
        osc.type = 'sine';
        // Happy fast arpeggio
        osc.frequency.setValueAtTime(523.25, now); // C5
        osc.frequency.setValueAtTime(659.25, now + 0.08); // E5
        osc.frequency.setValueAtTime(783.99, now + 0.16); // G5
        osc.frequency.setValueAtTime(1046.50, now + 0.24); // C6
        osc.frequency.setValueAtTime(1318.51, now + 0.32); // E6

        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.12, now + 0.3);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

        osc.start();
        osc.stop(now + 0.7);
      } else {
        osc.type = 'sawtooth';
        // Buzz/disappointment pitch drop
        osc.frequency.setValueAtTime(220, now); // A3
        osc.frequency.linearRampToValueAtTime(147, now + 0.35); // D3

        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

        osc.start();
        osc.stop(now + 0.45);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const spinRuleta = async () => {
    if (isRuletaSpinning || !userId || userPoints < betAmount) return;
    if (ruletaPlaysToday >= DAILY_BET_LIMIT) {
      alert(`Has alcanzado el límite diario de ${DAILY_BET_LIMIT} giros en la Ruleta. ¡Vuelve mañana!`);
      return;
    }

    // Verificar saldo fresco en Supabase antes de girar (evita doble gasto en múltiples pestañas)
    const { data: freshProfile, error: freshErr } = await supabase
      .from('profiles')
      .select('points')
      .eq('id', userId)
      .single();

    if (freshErr || !freshProfile) {
      alert('No se pudo verificar tu saldo actual. Intenta nuevamente.');
      return;
    }

    const realPoints = Number(freshProfile.points || 0);
    if (realPoints < betAmount) {
      setUserPoints(realPoints);
      alert(`Saldo insuficiente. Tienes ${realPoints} puntos.`);
      return;
    }

    const nextPlays = ruletaPlaysToday + 1;
    setRuletaPlaysToday(nextPlays);
    try {
      localStorage.setItem(`tokkii_ruleta_plays_${userId}_${getLocalDateStr()}`, String(nextPlays));
    } catch {}

    setIsRuletaSpinning(true);
    setRuletaResult(null);

    // Descuento visual inmediato
    const afterBetPts = Math.max(0, realPoints - betAmount);
    setUserPoints(afterBetPts);
    window.dispatchEvent(new CustomEvent('points-updated', { detail: { points: afterBetPts } }));

    // Probabilidades balanceadas (mantiene emoción de jackpots sin permitir farmeo infinito a 10 pts)
    const rand = Math.random() * 100;
    let targetType = 'pierde';

    if (rand < 0.1) {
      targetType = 'flat_1500';
    } else if (rand < 0.5) {
      targetType = 'flat_500';
    } else if (rand < 1.3) {
      targetType = 'flat_300';
    } else if (rand < 3.5) {
      targetType = 'flat_100';
    } else if (rand < 7.0) {
      targetType = 'x5';
    } else if (rand < 25.0) {
      targetType = 'x2';
    } else if (rand < 47.0) {
      targetType = 'x1';
    } else {
      targetType = 'pierde';
    }

    let matchingSectors: number[] = [];
    RULETA_SECTORS.forEach((sec, idx) => {
      if (targetType === 'flat_1500' && sec.type === 'flat' && sec.add === 1500) matchingSectors.push(idx);
      else if (targetType === 'flat_500' && sec.type === 'flat' && sec.add === 500) matchingSectors.push(idx);
      else if (targetType === 'flat_300' && sec.type === 'flat' && sec.add === 300) matchingSectors.push(idx);
      else if (targetType === 'flat_100' && sec.type === 'flat' && sec.add === 100) matchingSectors.push(idx);
      else if (targetType === 'x5' && sec.type === 'x5') matchingSectors.push(idx);
      else if (targetType === 'x2' && sec.type === 'x2') matchingSectors.push(idx);
      else if (targetType === 'x1' && sec.type === 'x1') matchingSectors.push(idx);
      else if (targetType === 'pierde' && sec.type === 'pierde') matchingSectors.push(idx);
    });

    const chosenSectorIdx = matchingSectors[Math.floor(Math.random() * matchingSectors.length)];
    const sector = RULETA_SECTORS[chosenSectorIdx];

    let finalWinAmount = 0;
    if (sector.type === 'x1') finalWinAmount = betAmount;
    else if (sector.type === 'x2') finalWinAmount = betAmount * 2;
    else if (sector.type === 'x5') finalWinAmount = betAmount * 5;
    else if (sector.type === 'flat') finalWinAmount = betAmount + (sector.add || 0); // Devuelve apuesta + premio plano
    else finalWinAmount = 0;

    const netChange = finalWinAmount - betAmount;
    const expectedFinalPoints = Math.max(0, realPoints + netChange);

    // Transacción en BD en segundo plano
    const dbUpdatePromise = (async () => {
      const { error } = await supabase
        .rpc('increment_points', { user_id: userId, amount: netChange });

      if (error) {
        await supabase
          .from('profiles')
          .update({ points: expectedFinalPoints })
          .eq('id', userId);
      }
    })();

    const targetAngle = (270 - (chosenSectorIdx * 22.5 + 11.25) + 360) % 360;
    const currentSpins = Math.floor(ruletaRotation / 360);
    const newRotation = (currentSpins + 8) * 360 + targetAngle;
    setRuletaRotation(newRotation);

    setTimeout(async () => {
      await dbUpdatePromise;

      setIsRuletaSpinning(false);
      setRuletaResult({
        type: sector.type,
        label: sector.label,
        change: netChange
      });

      setUserPoints(expectedFinalPoints);
      window.dispatchEvent(new CustomEvent('points-updated', { detail: { points: expectedFinalPoints } }));

      playSynthWinSound(netChange > 0);
    }, 5000);
  };

  useEffect(() => {
    if (currentView !== 'quiz' || !quizStarted || quizFinished) return;

    if (quizType === 'audio_music' && !isAudioPlaying && !isAnswerRevealed) {
      return;
    }

    if (quizTimeLeft === 0) {
      setIsAnswerRevealed(true);
      stopCurrentQuestionAudio();
      const autoNextTimeout = setTimeout(() => {
        nextQuestion();
      }, 2000);
      return () => clearTimeout(autoNextTimeout);
    }

    const timer = setInterval(() => {
      if (!isAnswerRevealed) {
        setQuizTimeLeft(prev => prev - 1);
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [currentView, quizStarted, currentQuestionIdx, quizTimeLeft, quizFinished, isAnswerRevealed, isAudioPlaying, quizType]);

  useEffect(() => {
    return () => {
      if (ytPlayer && typeof ytPlayer.stopVideo === 'function') {
        try {
          ytPlayer.stopVideo();
        } catch (e) {}
      }
    };
  }, [ytPlayer]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (quizStarted && !quizFinished) {
        e.preventDefault();
        e.returnValue = 'Si sales o recargas perderás la oportunidad de realizar el minijuego y se registrará con la puntuación actual.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [quizStarted, quizFinished]);

  useEffect(() => {
    const handlePopState = () => {
      if (isExitingRef.current) {
        isExitingRef.current = false;
        return;
      }
      if (quizStarted && !quizFinished) {
        // Push the state again to block the navigation and show the modal
        window.history.pushState({ inQuiz: true }, '');
        setShowExitConfirm(true);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [quizStarted, quizFinished]);

  // Synchronize volume adjustments to active players
  useEffect(() => {
    if (localAudioRef.current) {
      localAudioRef.current.volume = audioVolume;
    }
    if (ytPlayer && typeof ytPlayer.setVolume === 'function') {
      try {
        ytPlayer.setVolume(audioVolume * 100);
      } catch (e) {}
    }
  }, [audioVolume, ytPlayer]);

  // RequestAnimationFrame tick-sound synchronization based on physical SVG rotation
  useEffect(() => {
    if (!isRuletaSpinning || !svgRef.current) return;

    let lastSector = -1;
    let animFrame: number;

    const playTickSound = () => {
      try {
        const audioCtx = getAudioContext();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        
        osc.type = 'triangle';
        // Rapid pitch drop to simulate a mechanical click peg
        osc.frequency.setValueAtTime(150, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(10, audioCtx.currentTime + 0.015);
        
        gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.015);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.02);
      } catch (e) {}
    };

    const checkTick = () => {
      if (!svgRef.current) return;
      const style = window.getComputedStyle(svgRef.current);
      const transform = style.transform;
      if (transform && transform !== 'none') {
        const values = transform.split('(')[1].split(')')[0].split(',');
        const a = parseFloat(values[0]);
        const b = parseFloat(values[1]);
        let angle = Math.round(Math.atan2(b, a) * (180 / Math.PI));
        if (angle < 0) angle += 360;

        const currentSector = Math.floor(((270 - angle + 360) % 360) / 22.5);
        if (currentSector !== lastSector) {
          playTickSound();
          lastSector = currentSector;
        }
      }
      animFrame = requestAnimationFrame(checkTick);
    };

    animFrame = requestAnimationFrame(checkTick);
    return () => {
      cancelAnimationFrame(animFrame);
    };
  }, [isRuletaSpinning]);

  return (
    <div className="app-container" style={{ minHeight: '80vh', padding: '2rem 1rem' }}>
      {currentView === 'hub' ? (
        <div className="home-dashboard" style={{ padding: '1rem 0', display: 'flex', flexDirection: 'column', gap: '2.5rem' }}>
          <div className="section-head-arcade minijuegos-hero">
            <div>
              <div className="section-tag-badge"><span>🎮</span> MINIJUEGOS INTERACTIVOS</div>
              <h1 className="section-title-arcade" style={{ fontSize: 'clamp(2rem, 3.5vw, 3rem)' }}>DESAFÍOS DIARIOS</h1>
              <p style={{ margin: '0.75rem auto 0', maxWidth: '650px', color: 'rgba(255, 255, 255, 0.85)', fontSize: '1.05rem', lineHeight: 1.6, fontWeight: 500 }}>
                Pon a prueba tus conocimientos en nuestras trivias y juegos diarios con sistema de puntuación.
              </p>
            </div>
          </div>

          {!userId && (
            <div style={{ display: 'flex', justifyContent: 'center', width: '100%', marginBottom: '1rem' }}>
              <div className="minijuegos-auth-warning">
                <span>⚠️</span> LOGEA PARA PODER REALIZAR LOS MINIJUEGOS
              </div>
            </div>
          )}

          {/* PANEL DE PROGRESO DE RACHA DIARIA Y RECLAMO DE SOBRES TCG (3 CARTAS) */}
          {userId && (() => {
            const dailyCompletedCount = DAILY_CHALLENGE_TYPES.filter(t => completionsToday.includes(t)).length;
            const streakPct = Math.min(100, Math.round((dailyCompletedCount / STREAK_DAILY_GOAL) * 100));
            const nextStreakDay = streakCompletedToday ? userStreak + 1 : Math.max(1, userStreak + 1);
            const nextRewardPts = getDailyStreakRewardPoints(nextStreakDay);

            return (
              <div style={{
                background: '#20103a',
                border: '3.5px solid #000000',
                borderRadius: '22px',
                boxShadow: '6px 6px 0 #000000',
                padding: '1.5rem 1.75rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1.15rem',
              }}>
                {/* Fila superior: Racha + Progreso diario + Pleno 11/11 */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      background: streakCompletedToday ? '#22c55e' : 'var(--yellow)',
                      border: '2.5px solid #000000',
                      boxShadow: '2px 2px 0 #000000',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#000000',
                      flexShrink: 0,
                    }}>
                      <Flame size={22} />
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <h2 style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: '1.2rem',
                          fontWeight: 900,
                          color: 'var(--yellow)',
                          textShadow: '2px 2px 0 #000000',
                          margin: 0,
                        }}>
                          RACHA ACTUAL: {userStreak} {userStreak === 1 ? 'DÍA' : 'DÍAS'} 🔥
                        </h2>
                        <span style={{
                          padding: '2px 10px',
                          borderRadius: '999px',
                          background: streakCompletedToday ? '#14532d' : '#140928',
                          border: `2px solid ${streakCompletedToday ? '#22c55e' : '#000000'}`,
                          color: streakCompletedToday ? '#bbf7d0' : 'var(--cyan)',
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          fontFamily: 'var(--font-display)',
                        }}>
                          {streakCompletedToday ? 'RACHA DE HOY ACTIVA ✓' : `PRÓXIMA RACHA: +${nextRewardPts} PTS`}
                        </span>
                      </div>
                      <p style={{ margin: '3px 0 0', fontSize: '0.86rem', color: 'rgba(255,255,255,0.82)', fontWeight: 500 }}>
                        Completa <strong>{STREAK_DAILY_GOAL} minijuegos hoy</strong> para mantener tu racha ({dailyCompletedCount}/{STREAK_DAILY_GOAL}) · Pleno diario 11/11: <strong>+{DAILY_FULL_BONUS_POINTS} pts extra</strong> ({dailyCompletedCount}/11).
                      </p>
                    </div>
                  </div>
                </div>

                {/* Barra de progreso hacia los 5 minijuegos diarios */}
                <div style={{
                  width: '100%',
                  height: '12px',
                  borderRadius: '999px',
                  background: '#110822',
                  border: '2px solid #000000',
                  overflow: 'hidden',
                }}>
                  <div style={{
                    width: `${streakPct}%`,
                    height: '100%',
                    background: streakCompletedToday
                      ? 'linear-gradient(90deg, #22c55e, #34d399)'
                      : 'linear-gradient(90deg, var(--hot-pink), var(--yellow))',
                    transition: 'width 0.35s ease',
                  }} />
                </div>

                {/* Mensajes de reclamo */}
                {streakClaimMsg && (
                  <div style={{
                    padding: '0.8rem 1rem',
                    borderRadius: '12px',
                    background: streakClaimMsg.type === 'success' ? '#0b2e1e' : '#320d16',
                    border: `2px solid ${streakClaimMsg.type === 'success' ? '#22c55e' : '#ef4444'}`,
                    color: streakClaimMsg.type === 'success' ? '#bbf7d0' : '#fecaca',
                    fontSize: '0.86rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                  }}>
                    <span>{streakClaimMsg.text}</span>
                    {streakClaimMsg.type === 'success' && (
                      <a
                        href={TCG_OPEN_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          padding: '4px 10px',
                          borderRadius: '8px',
                          background: '#22c55e',
                          color: '#000000',
                          border: '2px solid #000000',
                          fontFamily: 'var(--font-display)',
                          fontSize: '0.74rem',
                          fontWeight: 900,
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                        }}
                      >
                        Abrir TCG <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                )}

                {/* Hitos de Sobres TCG por Racha */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.78rem', fontFamily: 'var(--font-display)', fontWeight: 800, color: 'var(--cyan)', letterSpacing: '0.04em' }}>
                    <Gift size={14} /> SOBRES TCG POR RACHA (RECLAMO MENSUAL)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
                    {STREAK_PACK_MILESTONES.map((m) => {
                      const isClaimed = claimedStreakPacks.includes(m.key);
                      const isUnlocked = userStreak >= m.days;
                      const isClaiming = claimingMilestoneKey === m.key;
                      const remainingDays = Math.max(0, m.days - userStreak);

                      return (
                        <div
                          key={m.key}
                          style={{
                            background: isClaimed ? '#12261e' : isUnlocked ? '#2b1046' : '#150a28',
                            border: `2.5px solid ${isClaimed ? '#22c55e' : isUnlocked ? 'var(--hot-pink)' : '#000000'}`,
                            borderRadius: '14px',
                            boxShadow: '3px 3px 0 #000000',
                            padding: '0.85rem 0.9rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.5rem',
                            alignItems: 'center',
                            textAlign: 'center',
                          }}
                        >
                          <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.76rem', fontWeight: 900, color: 'var(--yellow)' }}>
                            🔥 {m.label}
                          </span>
                          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#ffffff' }}>
                            {m.packs}× {m.packLabel}
                          </span>
                          {isClaimed ? (
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '0.74rem',
                              fontWeight: 800,
                              color: '#4ade80',
                            }}>
                              <CheckCircle2 size={14} /> Reclamado
                            </span>
                          ) : isUnlocked ? (
                            <button
                              type="button"
                              disabled={isClaiming}
                              onClick={() => handleClaimStreakPack(m)}
                              style={{
                                width: '100%',
                                padding: '0.45rem 0.7rem',
                                borderRadius: '9px',
                                border: '2px solid #000000',
                                boxShadow: '2px 2px 0 #000000',
                                background: 'var(--hot-pink)',
                                color: '#ffffff',
                                fontFamily: 'var(--font-display)',
                                fontSize: '0.74rem',
                                fontWeight: 900,
                                cursor: 'pointer',
                              }}
                            >
                              {isClaiming ? 'Enviando...' : '🎁 Reclamar Sobre'}
                            </button>
                          ) : (
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '0.72rem',
                              fontWeight: 600,
                              color: 'rgba(255,255,255,0.55)',
                            }}>
                              <Lock size={12} /> Faltan {remainingDays} {remainingDays === 1 ? 'día' : 'días'}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="game-tabs-grid">
              {[
                { id: 'overwatch', name: 'Overwatch Quiz', desc: '15 Preguntas Diarias sobre Lore y mecánicas de Overwatch. Tienes 15 segundos por pregunta. +3 puntos por acierto.', color: '#f08226', bg: '/Imagenes/minijuego_overwatch.png?v=2' },
                { id: 'games', name: 'Videojuegos Trivia', desc: 'Preguntas aleatorias de la cultura gamer desde los 90s hasta la actualidad.', color: '#33ecc0', bg: '/Imagenes/minijuego_games.png?v=2' },
                { id: 'flags', name: 'Adivina la Bandera', desc: 'Trivia de geografía mundial para identificar las banderas de diferentes países.', color: '#ff4d4d', bg: '/Imagenes/minijuego_flags.png?v=2' },
                { id: 'word_scramble', name: 'Word Scramble', desc: 'Adivina la palabra desordenada con la ayuda de una pista. 15 palabras diarias. +3 puntos por acierto.', color: '#d833ff', bg: '/Imagenes/minijuego_scramble.png?v=2' },
                { id: 'dbd_perks', name: 'Perks de DBD', desc: 'Identifica la perk de Dead by Daylight a partir de su icono. 15 preguntas diarias. +3 puntos por acierto.', color: '#00d27f', bg: '/Imagenes/minijuego_dbd.png?v=2' },
                { id: 'disney', name: 'Personajes Disney', desc: 'Adivina qué personaje de Disney es a partir de su imagen. 15 preguntas diarias. +3 puntos por acierto.', color: '#ffdd00', bg: '/Imagenes/minijuego_disney.png?v=2' },
                { id: 'covers', name: 'Carátulas de Juegos', desc: 'Adivina el videojuego a partir de su carátula o box art limpio y sin logos. 15 preguntas diarias. +3 puntos por acierto.', color: '#a855f7', bg: '/Imagenes/minijuego_covers.png?v=2' },
                { id: 'audio_music', name: 'Adivina la Canción', desc: 'Escucha el fragmento de audio y adivina a qué éxito musical pertenece. 15 canciones diarias. +3 puntos por acierto.', color: '#e233ff', bg: '/Imagenes/minijuego_music.png?v=2' },
                { id: 'pokemon', name: 'Adivina el Pokémon', desc: 'Identifica el Pokémon de la silueta. 15 preguntas diarias. +3 puntos por acierto.', color: '#3b82f6', bg: '/Imagenes/minijuego_pokemon.png' },
                { id: 'brands', name: 'Adivina la Marca', desc: 'Identifica los logos de marcas reconocidas del mercado (Nike, Coca-Cola, etc.). 15 preguntas diarias. +3 puntos por acierto.', color: '#ff4081', bg: '/Imagenes/minijuego_marcas.png' },
                { id: 'history', name: 'Eventos Mundiales', desc: 'Preguntas de historia universal, guerras mundiales e hitos históricos. 15 preguntas diarias. +3 puntos por acierto.', color: '#ef4444', bg: '/Imagenes/minijuego_historia.png' },
                { id: 'mayor_menor', name: 'Mayor o Menor', desc: 'Apuesta tus puntos adivinando si el número final (1-100) será Mayor (>50) o Menor (≤50). Multiplica tu apuesta x2.', color: '#00e5ff', bg: '/Imagenes/minijuego_mayormenor.png?v=1' },
                { id: 'ruleta', name: 'Ruleta de la Suerte', desc: '¡Apuesta tus puntos y prueba tu suerte! Multiplica tu apuesta hasta x5 o gana premios planos de hasta 1500 puntos.', color: '#ffaa00', bg: '/Imagenes/minijuego_ruleta.png?v=2' }
              ].map((g) => {
                  const isBettingGame = g.id === 'ruleta' || g.id === 'mayor_menor';
                  const isCompleted = !isBettingGame && completionsToday.includes(g.id);
                  const isLocked = !userId;
                  const canClick = !isLocked && !isCompleted;
                  return (
                      <div
                          key={g.id}
                          onClick={canClick ? (g.id === 'ruleta' ? () => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); setCurrentView('ruleta'); } : g.id === 'mayor_menor' ? () => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); setCurrentView('mayor_menor'); } : () => { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); startQuiz(g.id as any); }) : undefined}
                          className={`arcade-game-card ${isLocked ? 'is-locked' : ''} ${isCompleted ? 'is-completed' : ''}`}
                      >
                          {/* Background image underlay */}
                          {g.bg && (
                              <div className="arcade-game-card-bg">
                                  <img 
                                      src={resolveAssetUrl(g.bg)} 
                                      alt={g.name}
                                      onError={(e) => (e.currentTarget.style.display = 'none')}
                                  />
                              </div>
                          )}

                          {/* Locked overlay */}
                          {isLocked && (
                              <div className="arcade-game-card-overlay">
                                  <span className="arcade-game-card-badge locked">
                                      🔒 BLOQUEADO
                                  </span>
                              </div>
                          )}

                          {/* Completed overlay */}
                          {isCompleted && (
                              <div className="arcade-game-card-overlay">
                                  <span className="arcade-game-card-badge completed">
                                      ✓ COMPLETADO
                                  </span>
                              </div>
                          )}

                          <div className="arcade-game-card-content">
                              <h3 className="arcade-game-card-title">
                                  {g.name}
                              </h3>
                              <p className="arcade-game-card-desc">
                                  {g.desc}
                              </p>
                          </div>
                      </div>
                  );
              })}
          </div>

          {/* Sección de Marcador General de Puntuación (Estilo Arcade) */}
          <div style={{ marginTop: '3.5rem', marginBottom: '2rem' }}>
            <div className="section-head-arcade" style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <div>
                <div className="section-tag-badge"><span>🏆</span> SCOREBOARD</div>
                <h2 className="section-title-arcade">MARCADOR GENERAL DE PUNTOS</h2>
              </div>
            </div>
            
            <div className="arcade-master-card" style={{
              maxWidth: '900px',
              margin: '0 auto',
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}>
              {scoreboard.length > 0 ? (
                scoreboard.map((userScore, index) => (
                  <div 
                    key={userScore.id || index}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.85rem 1.25rem',
                      borderRadius: '14px',
                      background: '#180d2f',
                      border: index === 0 ? '2.5px solid var(--yellow)' : index === 1 ? '2.5px solid var(--cyan)' : index === 2 ? '2.5px solid var(--hot-pink)' : '2px solid #000000',
                      boxShadow: '3px 3px 0 #000000',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      <span style={{ 
                        fontFamily: 'var(--font-display)',
                        fontWeight: 900, 
                        color: index === 0 ? 'var(--yellow)' : index === 1 ? 'var(--cyan)' : index === 2 ? 'var(--hot-pink)' : 'rgba(255,255,255,0.6)',
                        fontSize: '1.05rem',
                        width: '32px',
                        textAlign: 'center'
                      }}>
                        #{index + 1}
                      </span>
                      {userScore.avatar_url ? (
                        <img src={userScore.avatar_url} referrerPolicy="no-referrer" 
                          alt={userScore.username}
                          style={{ width: '38px', height: '38px', borderRadius: '50%', border: '2px solid #000000' }}
                        />
                      ) : (
                        <div style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '50%',
                          background: 'var(--purple-dark)',
                          border: '2px solid #000000',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontFamily: 'var(--font-display)',
                          fontWeight: 'bold',
                          color: 'var(--yellow)'
                        }}>
                          {(userScore.username || '?').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span style={{ fontWeight: 800, color: '#ffffff', fontSize: '1rem', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        {userScore.username}
                        {renderBadge(userScore.role)}
                      </span>
                    </div>
                    <span style={{ fontFamily: 'var(--font-display)', fontWeight: 900, color: 'var(--yellow)', fontSize: '1.1rem', textShadow: '1.5px 1.5px 0 #000000' }}>
                      {userScore.points} PTS
                    </span>
                  </div>
                ))
              ) : (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'rgba(255,255,255,0.7)', fontFamily: 'var(--font-display)' }}>
                  ✦ CARGANDO TABLA GENERAL...
                </div>
              )}
            </div>
          </div>

          {/* Sección de Estadísticas Generales del Día */}
          <div style={{ marginTop: '2.5rem', marginBottom: '3rem' }}>
            <div className="section-head-arcade" style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              <div>
                <div className="section-tag-badge"><span>⚡</span> TIEMPO REAL</div>
                <h2 className="section-title-arcade">ESTADÍSTICAS DEL DÍA</h2>
                <p style={{ color: 'rgba(255,255,255,0.75)', fontSize: '0.95rem', marginTop: '6px', fontWeight: 600 }}>
                  Revisa la actividad de la comunidad hoy e ¡incentívate a conseguir más puntos!
                </p>
              </div>
            </div>

            <div style={{
              maxWidth: '900px',
              margin: '0 auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '1.25rem'
            }}>
              {/* Stat Card 1: Puntos ganados hoy */}
              <div className="arcade-stat-card">
                <span className="arcade-stat-title">
                  PUNTOS GANADOS HOY
                </span>
                <span className="arcade-stat-num" style={{ color: 'var(--yellow)' }}>
                  +{dailyStats.pointsToday} PTS
                </span>
                <span className="arcade-stat-sub">
                  Puntos otorgados a los jugadores hoy
                </span>
              </div>

              {/* Stat Card 2: Minijuegos realizados hoy */}
              <div className="arcade-stat-card">
                <span className="arcade-stat-title" style={{ color: 'var(--cyan)' }}>
                  MINIJUEGOS JUGADOS HOY
                </span>
                <span className="arcade-stat-num" style={{ color: 'var(--cyan)' }}>
                  {dailyStats.minigamesCompletedToday}
                </span>
                <span className="arcade-stat-sub">
                  Partidas completadas hoy por la comunidad
                </span>
              </div>

              {/* Stat Card 3: Minijuego más popular hoy */}
              <div className="arcade-stat-card">
                <span className="arcade-stat-title" style={{ color: 'var(--hot-pink)' }}>
                  🔥 MÁS POPULAR HOY
                </span>
                <span className="arcade-stat-num" style={{ fontSize: '1.35rem', minHeight: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--hot-pink)' }}>
                  {dailyStats.popularGameName}
                </span>
                <span className="arcade-stat-sub">
                  {dailyStats.popularGameCount > 0 ? `${dailyStats.popularGameCount} partidas jugadas hoy` : '¡Sé el primero en jugar!'}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : currentView === 'mayor_menor' ? (() => {
        const mmLimitReached = mmPlaysToday >= DAILY_BET_LIMIT;
        const mmInvalidBet = mmBetAmount < 1;
        const mmInsufficientPoints = Boolean(userId && mmBetAmount >= 1 && userPoints < mmBetAmount);
        const mmDisabled = mmIsPlaying || mmInvalidBet || mmLimitReached || mmInsufficientPoints;
        return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', width: '100%', maxWidth: '1000px', margin: '0 auto' }}>
          {/* Header Bar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button
              type="button"
              onClick={() => {
                window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                setCurrentView('hub');
                setMmResult(null);
                setMmError(null);
              }}
              disabled={mmIsPlaying}
              className="arcade-back-btn"
            >
              &larr; Volver a Minijuegos
            </button>

            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '6px 18px',
              borderRadius: '999px',
              background: '#180d2f',
              border: '2.5px solid #000000',
              boxShadow: '2px 2px 0 #000000',
              color: 'var(--cyan)',
              fontFamily: 'var(--font-display)',
              fontSize: '0.85rem'
            }}>
              🪙 Puntos Disponibles: <span style={{ color: '#fff', fontSize: '1.15rem' }}>{userPoints}</span>
            </div>
          </div>

          {/* Grid Principal del Minijuego */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '2rem', alignItems: 'stretch' }}>
            
            {/* Casilla de Apuesta (Izquierda) */}
            <div style={{
              background: '#20103a',
              border: '3.5px solid #000000',
              boxShadow: '8px 8px 0 #000000',
              padding: '2rem',
              borderRadius: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.5rem'
            }}>
              <div style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '1rem' }}>
                <h2 style={{
                  fontSize: '1.8rem',
                  fontWeight: 900,
                  color: 'var(--yellow)',
                  fontFamily: 'var(--font-display)',
                  textShadow: '2px 2px 0 #000000',
                  margin: 0
                }}>
                  🎲 Mayor o Menor
                </h2>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '6px', margin: 0 }}>
                  Elige tu pronóstico y apuesta tus puntos.
                </p>
              </div>

              {/* Recuadrito de Alerta del Rango */}
              <div style={{
                background: 'rgba(0, 229, 255, 0.08)',
                border: '1px solid rgba(0, 229, 255, 0.3)',
                padding: '12px 16px',
                borderRadius: '14px',
                color: '#00e5ff',
                fontSize: '0.85rem',
                lineHeight: 1.5,
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px'
              }}>
                <span style={{ fontSize: '1.3rem', lineHeight: 1 }}>💡</span>
                <div>
                  Número aleatorio del <strong>1 al 100</strong> (<strong>50% / 50% real</strong>).<br/>
                  • <strong>MAYOR:</strong> número resultante &gt; 50 (51–100)<br/>
                  • <strong>MENOR:</strong> número resultante ≤ 50 (1–50)
                </div>
              </div>

              {/* 1. Selección Mayor o Menor */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
                  1. Pronóstico (Mayor o Menor)
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <button
                    type="button"
                    disabled={mmIsPlaying}
                    onClick={() => { setMmChoice('mayor'); setMmError(null); }}
                    style={{
                      padding: '14px',
                      borderRadius: '14px',
                      border: mmChoice === 'mayor' ? '2px solid #00d27f' : '1px solid rgba(255, 255, 255, 0.1)',
                      background: mmChoice === 'mayor' ? 'rgba(0, 210, 127, 0.2)' : 'rgba(255, 255, 255, 0.03)',
                      color: mmChoice === 'mayor' ? '#00d27f' : 'var(--muted)',
                      fontWeight: 900,
                      fontSize: '1rem',
                      cursor: mmIsPlaying ? 'not-allowed' : 'pointer',
                      transition: 'all 0.2s ease',
                      boxShadow: mmChoice === 'mayor' ? '0 0 15px rgba(0, 210, 127, 0.3)' : 'none'
                    }}
                  >
                    📈 MAYOR (&gt;50)
                  </button>
                  <button
                    type="button"
                    disabled={mmIsPlaying}
                    onClick={() => { setMmChoice('menor'); setMmError(null); }}
                    style={{
                      padding: '14px',
                      borderRadius: '14px',
                      border: mmChoice === 'menor' ? '2px solid #ff4d4d' : '1px solid rgba(255, 255, 255, 0.1)',
                      background: mmChoice === 'menor' ? 'rgba(255, 77, 77, 0.2)' : 'rgba(255, 255, 255, 0.03)',
                      color: mmChoice === 'menor' ? '#ff4d4d' : 'var(--muted)',
                      fontWeight: 900,
                      fontSize: '1rem',
                      cursor: mmIsPlaying ? 'not-allowed' : 'pointer',
                      transition: 'all 0.2s ease',
                      boxShadow: mmChoice === 'menor' ? '0 0 15px rgba(255, 77, 77, 0.3)' : 'none'
                    }}
                  >
                    📉 MENOR (≤50)
                  </button>
                </div>
              </div>

              {/* 2. Cantidad de puntos a apostar */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
                    2. Puntos a Apostar
                  </label>
                  <button
                    type="button"
                    disabled={mmIsPlaying || userPoints <= 0 || mmLimitReached}
                    onClick={() => { setMmBetInput(String(userPoints)); setMmError(null); }}
                    style={{
                      background: 'rgba(255, 170, 0, 0.15)',
                      border: '1px solid rgba(255, 170, 0, 0.4)',
                      color: '#ffaa00',
                      padding: '3px 10px',
                      borderRadius: '8px',
                      fontSize: '0.75rem',
                      fontWeight: 'bold',
                      opacity: (mmIsPlaying || userPoints <= 0 || mmLimitReached) ? 0.5 : 1,
                      cursor: (mmIsPlaying || userPoints <= 0 || mmLimitReached) ? 'not-allowed' : 'pointer'
                    }}
                  >
                    🔥 Apostar Todo ({userPoints})
                  </button>
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={userPoints > 0 ? userPoints : undefined}
                  step={1}
                  disabled={mmIsPlaying || mmLimitReached}
                  value={mmBetInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      setMmBetInput('');
                    } else {
                      const digitsOnly = raw.replace(/[^0-9]/g, '');
                      setMmBetInput(digitsOnly);
                    }
                    setMmError(null);
                  }}
                  onBlur={() => {
                    const parsed = Math.floor(Number(mmBetInput) || 0);
                    if (parsed < 1) {
                      setMmBetInput('1');
                    } else {
                      setMmBetInput(String(parsed));
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '14px',
                    borderRadius: '14px',
                    background: 'rgba(15, 23, 42, 0.7)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    color: '#fff',
                    fontSize: '1.2rem',
                    fontWeight: 800,
                    outline: 'none',
                    opacity: (mmIsPlaying || mmLimitReached) ? 0.6 : 1
                  }}
                />
              </div>

              {mmError && (
                <div style={{
                  padding: '10px 14px',
                  borderRadius: '12px',
                  background: 'rgba(255, 77, 77, 0.14)',
                  border: '1px solid rgba(255, 77, 77, 0.4)',
                  color: '#ff6b6b',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  textAlign: 'center'
                }}>
                  ⚠️ {mmError}
                </div>
              )}

              {/* Botón de Comenzar */}
              <div style={{ textAlign: 'center', fontSize: '0.8rem', color: mmLimitReached ? '#ffaa00' : 'var(--cyan)', fontWeight: 700, marginBottom: '0.5rem' }}>
                Jugadas hoy en Mayor o Menor: {mmPlaysToday} / {DAILY_BET_LIMIT}
              </div>
              <button
                type="button"
                disabled={mmDisabled}
                onClick={playMayorMenor}
                style={{
                  width: '100%',
                  padding: '16px',
                  borderRadius: '16px',
                  background: mmIsPlaying
                    ? 'rgba(255, 255, 255, 0.1)'
                    : mmLimitReached
                    ? 'rgba(255, 170, 0, 0.15)'
                    : mmInsufficientPoints
                    ? 'rgba(255, 77, 77, 0.2)'
                    : mmInvalidBet
                    ? 'rgba(255, 255, 255, 0.08)'
                    : 'linear-gradient(135deg, #00e5ff 0%, #0088ff 100%)',
                  border: mmLimitReached
                    ? '1px solid rgba(255, 170, 0, 0.4)'
                    : mmInsufficientPoints
                    ? '1px solid rgba(255, 77, 77, 0.4)'
                    : 'none',
                  color: mmLimitReached ? '#ffaa00' : mmInsufficientPoints ? '#ff4d4d' : mmInvalidBet ? 'var(--muted)' : '#fff',
                  fontSize: '1.1rem',
                  fontWeight: 900,
                  cursor: mmDisabled ? 'not-allowed' : 'pointer',
                  boxShadow: mmDisabled ? 'none' : '0 0 25px rgba(0, 229, 255, 0.4)',
                  transition: 'all 0.3s ease',
                  textTransform: 'uppercase',
                  letterSpacing: '1px'
                }}
              >
                {mmIsPlaying
                  ? '🎲 Girando...'
                  : mmLimitReached
                  ? `⏳ Límite Diario (${mmPlaysToday}/${DAILY_BET_LIMIT})`
                  : mmInsufficientPoints
                  ? '❌ Puntos Insuficientes'
                  : mmInvalidBet
                  ? 'Ingresa una apuesta válida'
                  : '🚀 Comenzar'}
              </button>
            </div>

            {/* Contador de Número Aleatorio (Derecha) */}
            <div className="glass" style={{
              padding: '3rem 2rem',
              borderRadius: '24px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              minHeight: '380px',
              position: 'relative'
            }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '1rem' }}>
                Número Resultante (1 - 100)
              </span>

              {/* Número Animado Rápido */}
              <div style={{
                fontSize: '6.5rem',
                fontWeight: 900,
                color: mmIsPlaying ? '#00e5ff' : mmResult ? (mmResult.win ? '#00d27f' : '#ff4d4d') : '#fff',
                textShadow: mmIsPlaying
                  ? '0 0 30px rgba(0, 229, 255, 0.6)'
                  : mmResult
                  ? (mmResult.win ? '0 0 40px rgba(0, 210, 127, 0.7)' : '0 0 40px rgba(255, 77, 77, 0.7)')
                  : '0 0 20px rgba(255, 255, 255, 0.2)',
                transition: 'all 0.1s ease',
                fontFamily: 'monospace',
                lineHeight: 1
              }}>
                {mmCurrentNumber}
              </div>

              {/* Cartel de Resultado */}
              {mmResult && !mmIsPlaying && (
                <div style={{
                  marginTop: '1.5rem',
                  padding: '12px 24px',
                  borderRadius: '16px',
                  background: mmResult.win ? 'rgba(0, 210, 127, 0.15)' : 'rgba(255, 77, 77, 0.15)',
                  border: mmResult.win ? '1px solid rgba(0, 210, 127, 0.4)' : '1px solid rgba(255, 77, 77, 0.4)',
                  color: mmResult.win ? '#00d27f' : '#ff4d4d',
                  fontWeight: 900,
                  fontSize: '1.15rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px'
                }}>
                  <span>
                    {mmResult.win
                      ? `🎉 ¡Ganaste +${mmResult.netChange} Pts netos! (Premio x2: ${mmResult.payout} Pts)`
                      : `💥 ¡Gana la casa! Perdiste ${mmResult.betAmount} Pts.`}
                  </span>
                  <span style={{ fontSize: '0.82rem', fontWeight: 700, opacity: 0.85, color: '#fff' }}>
                    Elegiste {mmResult.choice === 'mayor' ? 'MAYOR (>50)' : 'MENOR (≤50)'} · Salió {mmResult.finalNum}
                  </span>
                </div>
              )}
            </div>

          </div>
        </div>
        );
      })() : currentView === 'ruleta' ? (
        <div className="ruleta-view-container" style={{ maxWidth: '900px', margin: '0 auto' }}>
          <div style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'flex-start' }}>
            <button 
              type="button"
              onClick={() => {
                if (isRuletaSpinning) {
                  alert("Espera a que la ruleta termine de girar.");
                  return;
                }
                window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                setCurrentView('hub');
              }}
              className="arcade-back-btn"
            >
              &larr; Volver a Minijuegos
            </button>
          </div>

          <div style={{
            background: '#20103a',
            border: '3.5px solid #000000',
            boxShadow: '8px 8px 0 #000000',
            display: 'grid',
            gridTemplateColumns: '1fr 1.2fr',
            gap: '2.5rem',
            padding: '3rem 2.5rem',
            borderRadius: '24px',
            alignItems: 'center'
          }}>
            {/* Left Column: Betting Panel */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              <div>
                <h1 style={{
                  fontSize: '2.2rem',
                  fontWeight: 900,
                  fontFamily: 'var(--font-display)',
                  color: 'var(--yellow)',
                  textShadow: '3px 3px 0 #000000',
                  marginBottom: '0.5rem'
                }}>
                  Ruleta de la Suerte
                </h1>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: 1.5 }}>
                  Prueba tu suerte apostando tus puntos. ¡Puedes multiplicar tu saldo o ganar premios instantáneos de hasta 1500 puntos!
                </p>
              </div>

              {/* User Balance card */}
              <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', padding: '1.25rem', borderRadius: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem', fontWeight: 600 }}>Tus Puntos:</span>
                <span style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--highlight)' }}>
                  {userPoints} Pts
                </span>
              </div>

              {/* Bet Amount Selector */}
              <div>
                <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '0.75rem' }}>
                  Cantidad a Apostar
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem' }}>
                  {([10, 50, 100, 500] as const).map((amount) => (
                    <button
                      key={amount}
                      disabled={isRuletaSpinning}
                      onClick={() => setBetAmount(amount)}
                      style={{
                        padding: '0.75rem 0',
                        borderRadius: '12px',
                        fontSize: '1rem',
                        fontWeight: 'bold',
                        cursor: isRuletaSpinning ? 'default' : 'pointer',
                        border: betAmount === amount ? '2px solid #ffaa00' : '1px solid rgba(255,255,255,0.06)',
                        background: betAmount === amount ? 'rgba(255, 170, 0, 0.1)' : 'rgba(255,255,255,0.02)',
                        color: betAmount === amount ? '#ffaa00' : '#fff',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      {amount}
                    </button>
                  ))}
                </div>
              </div>

              {/* Spin Button */}
              <div style={{ textAlign: 'center', fontSize: '0.8rem', color: 'var(--cyan)', fontWeight: 700, marginBottom: '0.25rem' }}>
                Giros hoy en la Ruleta: {ruletaPlaysToday} / {DAILY_BET_LIMIT}
              </div>
              <button
                disabled={isRuletaSpinning || userPoints < betAmount || ruletaPlaysToday >= DAILY_BET_LIMIT}
                onClick={spinRuleta}
                className="btn btn-primary"
                style={{
                  width: '100%',
                  padding: '1.1rem',
                  fontSize: '1.2rem',
                  fontWeight: 900,
                  borderRadius: '18px',
                  background: userPoints < betAmount 
                    ? 'rgba(255,255,255,0.05)'
                    : 'linear-gradient(135deg, #ffaa00 0%, #ff5500 100%)',
                  border: 'none',
                  cursor: isRuletaSpinning || userPoints < betAmount ? 'not-allowed' : 'pointer',
                  color: userPoints < betAmount ? 'rgba(255,255,255,0.3)' : '#fff',
                  boxShadow: userPoints < betAmount ? 'none' : '0 10px 25px rgba(255, 85, 0, 0.25)',
                  transition: 'all 0.3s ease'
                }}
              >
                {isRuletaSpinning 
                  ? 'Girando...' 
                  : userPoints < betAmount 
                  ? 'Puntos Insuficientes' 
                  : '¡GIRAR RULETA!'}
              </button>

              {/* Spin Result Feedback */}
              {ruletaResult && (
                <div style={{
                  background: ruletaResult.change > 0 ? 'rgba(0, 210, 127, 0.08)' : ruletaResult.change < 0 ? 'rgba(255, 77, 77, 0.08)' : 'rgba(255,255,255,0.04)',
                  border: ruletaResult.change > 0 ? '1px solid #00d27f' : ruletaResult.change < 0 ? '1px solid #ff4d4d' : '1px solid rgba(255,255,255,0.1)',
                  padding: '1.25rem',
                  borderRadius: '16px',
                  textAlign: 'center',
                  animation: 'scaleIn 0.3s ease-out'
                }}>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, marginBottom: '0.25rem', color: ruletaResult.change > 0 ? '#00d27f' : ruletaResult.change < 0 ? '#ff4d4d' : '#fff' }}>
                    {ruletaResult.change > 0 ? '¡Felicidades!' : ruletaResult.change < 0 ? '¡Suerte para la próxima!' : 'Empate'}
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.95rem', color: 'var(--text-muted)' }}>
                    {ruletaResult.change > 0 
                      ? `Ganaste ${ruletaResult.label} (+${ruletaResult.change} Pts)` 
                      : ruletaResult.change < 0 
                      ? `Perdiste tu apuesta (${ruletaResult.change} Pts)` 
                      : 'Conservas tu apuesta (+0 Pts)'}
                  </p>
                </div>
              )}
            </div>

            {/* Right Column: Interactive Wheel Graphic */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
              {/* Outer Glow Circle Ring decoration */}
              <div style={{
                position: 'relative',
                width: '380px',
                height: '380px',
                borderRadius: '50%',
                boxShadow: isRuletaSpinning ? '0 0 60px rgba(255, 170, 0, 0.25)' : '0 0 30px rgba(255, 255, 255, 0.05)',
                border: '4px solid rgba(255, 255, 255, 0.08)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(10, 5, 20, 0.6)',
                transition: 'all 0.5s ease',
              }}>
                {/* Pointer Arrow Pin */}
                <div style={{
                  position: 'absolute',
                  top: '-14px',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: '0',
                  height: '0',
                  borderLeft: '16px solid transparent',
                  borderRight: '16px solid transparent',
                  borderTop: '28px solid #ff4d4d',
                  filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.4))',
                  zIndex: 10,
                }} />

                {/* Rotating Wheel Canvas/SVG */}
                <svg
                  ref={svgRef}
                  viewBox="0 0 400 400"
                  style={{
                    width: '356px',
                    height: '356px',
                    transform: `rotate(${ruletaRotation}deg)`,
                    transition: 'transform 5s cubic-bezier(0.1, 0.8, 0.1, 1)',
                    display: 'block',
                    transformOrigin: '50% 50%'
                  }}
                >
                  {/* Wheel Sectors */}
                  {RULETA_SECTORS.map((sec, i) => {
                    const angleStart = i * 22.5;
                    const angleEnd = (i + 1) * 22.5;
                    
                    const radStart = (angleStart * Math.PI) / 180;
                    const radEnd = (angleEnd * Math.PI) / 180;
                    
                    const x1 = 200 + 180 * Math.cos(radStart);
                    const y1 = 200 + 180 * Math.sin(radStart);
                    const x2 = 200 + 180 * Math.cos(radEnd);
                    const y2 = 200 + 180 * Math.sin(radEnd);
                    
                    const d = `M 200 200 L ${x1} ${y1} A 180 180 0 0 1 ${x2} ${y2} Z`;
                    
                    const textAngle = angleStart + 11.25;
                    const textRad = (textAngle * Math.PI) / 180;
                    const textX = 200 + 135 * Math.cos(textRad);
                    const textY = 200 + 135 * Math.sin(textRad);
                    
                    return (
                      <g key={i}>
                        <path d={d} fill={sec.color} stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />
                        <text
                          x={textX}
                          y={textY}
                          fill={sec.textColor}
                          fontSize="11"
                          fontWeight="bold"
                          textAnchor="middle"
                          alignmentBaseline="middle"
                          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.8)', fontFamily: 'sans-serif' }}
                        >
                          {sec.label}
                        </text>
                      </g>
                    );
                  })}

                  {/* Inner Decorative Circle */}
                  <circle cx="200" cy="200" r="28" fill="#fff" stroke="#ffaa00" strokeWidth="4" />
                  <circle cx="200" cy="200" r="12" fill="#1a102f" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      ) : currentView === 'quiz' ? (
        <div className="quiz-view-container" style={{ maxWidth: '800px', margin: '0 auto' }}>
          {/* Hidden YouTube Player container */}
          <div style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', width: '320px', height: '200px', top: '-10px', left: '-10px', overflow: 'hidden', zIndex: -9999 }}>
            <div ref={playerRef}></div>
          </div>

          <div style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'flex-start' }}>
            <button type="button" onClick={() => { stopCurrentQuestionAudio(); setCurrentView('hub'); }} className="arcade-back-btn">&larr; Volver a Minijuegos</button>
          </div>

          {/* Tarjeta de Entrada al Desafío (Estilo Arcade 2026) */}
          {!quizStarted ? (
            <div className="quiz-start-card">
              
              {/* Bloque Superior: Info del Desafío */}
              <div className="quiz-start-header">
                <div className="quiz-start-badge">
                  <span className="dot"></span>
                  {quizType === 'overwatch' 
                    ? 'Overwatch Daily Quiz' 
                    : quizType === 'games' 
                    ? 'Videojuegos Daily Quiz' 
                    : quizType === 'flags' 
                    ? 'Adivina la Bandera Daily Quiz' 
                    : quizType === 'audio_music'
                    ? 'Música Daily Quiz'
                    : quizType === 'pokemon'
                    ? 'Adivina el Pokémon Daily Quiz'
                    : quizType === 'brands'
                    ? 'Adivina la Marca Daily Quiz'
                    : quizType === 'dbd_perks'
                    ? 'Perks de DBD Daily Quiz'
                    : quizType === 'disney'
                    ? 'Personajes Disney Daily Quiz'
                    : quizType === 'covers'
                    ? 'Carátulas de Juegos Daily Quiz'
                    : quizType === 'history'
                    ? 'Eventos Mundiales Daily Quiz'
                    : 'Word Scramble Daily Quiz'}
                </div>
                <h1 className="quiz-start-title">Desafío Diario</h1>
                <p className="quiz-start-desc">
                  {quizType === 'overwatch' 
                    ? 'Responde las preguntas antes de que se agote el tiempo. ¡Demuestra que eres un gran estratega!'
                    : quizType === 'games'
                    ? 'Demuestra cuánto sabes sobre los videojuegos más populares desde los 90s en adelante.'
                    : quizType === 'flags'
                    ? 'Adivina a qué país corresponde la bandera mostrada antes de que se agote el tiempo.'
                    : quizType === 'pokemon'
                    ? 'Adivina qué Pokémon se esconde detrás de la silueta antes de que se agote el tiempo.'
                    : quizType === 'brands'
                    ? 'Identifica a qué marca o empresa pertenece el logo mostrado antes de que se agote el tiempo.'
                    : quizType === 'dbd_perks'
                    ? 'Identifica la perk de Dead by Daylight a partir de su icono antes de que se agote el tiempo.'
                    : quizType === 'disney'
                    ? 'Adivina qué personaje de Disney es a partir de su imagen oficial antes de que se agote el tiempo.'
                    : quizType === 'covers'
                    ? 'Adivina el videojuego a partir de su carátula limpia sin logos antes de que se agote el tiempo.'
                    : quizType === 'audio_music'
                    ? 'Escucha el fragmento de audio y adivina la canción antes de que se agote el tiempo.'
                    : quizType === 'history'
                    ? 'Demuestra tus conocimientos en historia universal, guerras mundiales e hitos históricos.'
                    : 'Descifra la palabra oculta desordenada con ayuda de las pistas temáticas.'}
                </p>
              </div>

              {/* Bloque Inferior: Reglas y Botón de Inicio */}
              <div className="quiz-start-body">
                <h2 className="quiz-start-prompt">¿Listo para el desafío?</h2>
                <p className="quiz-start-rules">
                  {quizType === 'audio_music' 
                    ? 'Se reproducirán clips musicales de 6 segundos. Escucha con atención y adivina el hit. 15 segundos límite por pregunta. +3 puntos por acierto.' 
                    : quizType === 'flags'
                    ? 'Se te mostrarán 15 banderas de países. Adivina a qué país pertenecen. Tienes exactamente 15 segundos por pregunta. +3 puntos por acierto.'
                    : quizType === 'pokemon'
                    ? 'Se te mostrarán 15 siluetas de Pokémon. Adivina el Pokémon correcto de las opciones. Tienes exactamente 15 segundos por pregunta. +3 puntos por acierto.'
                    : quizType === 'brands'
                    ? 'Se te mostrarán 15 logos de marcas famosas. Escribe el nombre correcto de la marca usando la pista de letras. Tienes 30 segundos por pregunta. +3 puntos por acierto.'
                    : 'Se generarán 15 preguntas de opción múltiple. Dispones de exactamente 15 segundos por pregunta. Cada acierto suma 3 puntos.'}
                </p>
                <button 
                  type="button"
                  onClick={beginQuiz} 
                  className="quiz-start-btn"
                >
                  Comenzar Desafío
                </button>
              </div>
            </div>
          ) : null}

          {/* VISTA EMERGENTE (MODAL POPUP) CON FONDO DIFUMINADO PARA EL JUEGO ACTIVO Y RESULTADOS */}
          {quizStarted && (
            <div style={{
              position: 'fixed',
              top: 0,
              left: 0,
              width: '100vw',
              height: '100vh',
              background: 'rgba(8, 4, 15, 0.88)',
              backdropFilter: 'blur(15px)',
              WebkitBackdropFilter: 'blur(15px)',
              zIndex: 9999,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              padding: '1.5rem'
            }}>
              {!quizFinished ? (
                /* Casilla de Preguntas Activas (Estilo Arcade 2026) */
                <div className={`quiz-active-card ${quizType === 'covers' ? 'covers-layout' : ''}`}>
                  <div className="quiz-active-header">
                    <span className="quiz-counter-badge">
                      Pregunta {currentQuestionIdx + 1} de {quizQuestions.length}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <span className={`quiz-timer-badge ${quizTimeLeft <= 5 ? 'urgent' : ''}`}>
                        ⏱️ {quizTimeLeft}s
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowExitConfirm(true)}
                        className="quiz-close-btn"
                        title="Salir del minijuego"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {quizQuestions[currentQuestionIdx] && (
                    <div style={{ width: '100%' }}>
                      {quizType === 'word_scramble' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5rem', width: '100%', padding: '0.5rem 0' }}>
                          <div className="quiz-media-box" style={{ width: '100%', padding: '1.75rem 1rem' }}>
                            <div style={{
                              display: 'flex',
                              flexWrap: 'nowrap',
                              justifyContent: 'center',
                              gap: 'clamp(4px, 1vw, 8px)',
                              width: '100%'
                            }}>
                              {quizQuestions[currentQuestionIdx].scrambleJumbled?.split('').map((char: string, idx: number) => (
                                <span 
                                  key={idx}
                                  style={{
                                    fontSize: 'clamp(1.2rem, 3.5vw, 2.2rem)',
                                    fontWeight: 900,
                                    color: 'var(--yellow)',
                                    textShadow: '2px 2px 0 #000000',
                                    textTransform: 'uppercase',
                                    fontFamily: 'var(--font-display)',
                                    background: '#20103a',
                                    border: '2.5px solid #000000',
                                    boxShadow: '3px 3px 0 #000000',
                                    borderRadius: '10px',
                                    maxWidth: 'clamp(32px, 8vw, 55px)',
                                    width: '100%',
                                    aspectRatio: '1 / 1',
                                    flex: '1 1 auto',
                                    minWidth: 0,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                  }}
                                >
                                  {char}
                                </span>
                              ))}
                            </div>
                          </div>

                          <p style={{ fontSize: '1.05rem', color: 'rgba(255, 255, 255, 0.9)', margin: 0, textAlign: 'center', lineHeight: 1.5, fontWeight: 500 }}>
                            💡 <strong>Pista:</strong> {quizQuestions[currentQuestionIdx].scrambleHint}
                          </p>

                          <input 
                            type="text" 
                            value={scrambleGuess}
                            disabled={isAnswerRevealed}
                            onChange={(e) => setScrambleGuess(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleCheckScramble();
                            }}
                            placeholder={isAnswerRevealed ? 'TIEMPO TERMINADO' : 'Escribe tu respuesta...'}
                            style={{
                              width: '100%',
                              background: '#180d2f',
                              border: isAnswerRevealed 
                                ? '2.5px solid #000000' 
                                : '3px solid #000000',
                              boxShadow: '4px 4px 0 #000000',
                              padding: '1rem 1.25rem',
                              borderRadius: '16px',
                              color: '#fff',
                              fontSize: '1.25rem',
                              fontFamily: 'var(--font-display)',
                              textAlign: 'center',
                              outline: 'none',
                              letterSpacing: '2px',
                              textTransform: 'uppercase'
                            }}
                          />

                          {!isAnswerRevealed && (
                            <div style={{ display: 'flex', gap: '1rem', width: '100%', marginTop: '0.25rem' }}>
                              <button 
                                type="button"
                                onClick={handleRefreshScramble} 
                                className="arcade-back-btn"
                                style={{ flex: 1, justifyContent: 'center', background: '#180d2f', color: '#fff' }}
                              >
                                🔄 Mezclar Letras
                              </button>
                              <button 
                                type="button"
                                onClick={handleCheckScramble} 
                                className="quiz-start-btn"
                                style={{ flex: 1, margin: 0, padding: '0.75rem', fontSize: '1rem' }}
                              >
                                Comprobar Palabra
                              </button>
                            </div>
                          )}
                        </div>
                      ) : quizType === 'brands' ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5rem', width: '100%', padding: '0.5rem 0' }}>
                          <div className="quiz-media-box-light">
                            <img 
                              src={quizQuestions[currentQuestionIdx].logoUrl || ''} 
                              alt="Brand Logo" 
                              style={{
                                height: '140px',
                                maxWidth: '260px',
                                display: 'block',
                                objectFit: 'contain'
                              }} 
                            />
                          </div>

                          {/* Underscore hints for brand name letters */}
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', width: '100%' }}>
                            <span style={{ fontSize: '0.85rem', color: 'var(--cyan)', fontFamily: 'var(--font-display)', textTransform: 'uppercase', letterSpacing: '1px' }}>
                              Longitud de la Marca:
                            </span>
                            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '1rem' }}>
                              {(quizQuestions[currentQuestionIdx].brandName || '').split(' ').map((word: string, wIdx: number) => (
                                <div key={wIdx} style={{ display: 'flex', gap: '6px' }}>
                                  {word.split('').map((char: string, cIdx: number) => {
                                    const isSpecial = /[^a-zA-Z0-9]/.test(char);
                                    return (
                                      <span
                                        key={cIdx}
                                        style={{
                                          fontSize: '1.4rem',
                                          fontWeight: 900,
                                          color: isSpecial ? 'var(--hot-pink)' : '#fff',
                                          fontFamily: 'var(--font-display)',
                                          borderBottom: isSpecial ? 'none' : '3.5px solid var(--hot-pink)',
                                          minWidth: '22px',
                                          textAlign: 'center',
                                          paddingBottom: '2px'
                                        }}
                                      >
                                        {isSpecial ? char : ''}
                                      </span>
                                    );
                                  })}
                                </div>
                              ))}
                            </div>
                          </div>

                          <input 
                            type="text" 
                            value={scrambleGuess}
                            disabled={isAnswerRevealed}
                            onChange={(e) => setScrambleGuess(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleCheckBrand();
                            }}
                            placeholder={isAnswerRevealed ? 'TIEMPO TERMINADO' : 'Escribe el nombre de la marca...'}
                            style={{
                              width: '100%',
                              background: '#180d2f',
                              border: '3px solid #000000',
                              boxShadow: '4px 4px 0 #000000',
                              padding: '1rem 1.25rem',
                              borderRadius: '16px',
                              color: '#fff',
                              fontSize: '1.25rem',
                              fontFamily: 'var(--font-display)',
                              textAlign: 'center',
                              outline: 'none',
                              letterSpacing: '2px',
                              textTransform: 'uppercase'
                            }}
                          />

                          {!isAnswerRevealed && (
                            <button 
                              type="button"
                              onClick={handleCheckBrand} 
                              className="quiz-start-btn"
                              style={{ width: '100%', margin: 0, padding: '0.85rem' }}
                            >
                              Enviar Respuesta
                            </button>
                          )}
                        </div>
                      ) : quizType === 'covers' ? (
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: '2rem', alignItems: 'center', width: '100%', minHeight: '340px' }} className="covers-side-layout">
                          {/* Left Column: Cover Art */}
                          <div style={{ textAlign: 'center', display: 'flex', justifyContent: 'center' }}>
                            <div className="quiz-media-box">
                              <img 
                                src={quizQuestions[currentQuestionIdx].image || ''} 
                                alt="Video Game Cover" 
                                style={{
                                  width: '100%',
                                  height: 'auto',
                                  maxHeight: '340px',
                                  display: 'block',
                                  borderRadius: '12px',
                                  objectFit: 'contain'
                                }} 
                              />
                            </div>
                          </div>

                          {/* Right Column: Question & Options */}
                          <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
                            <h2 className="quiz-question-title" style={{ textAlign: 'left', marginTop: 0, marginBottom: '1.25rem' }}>
                              {quizQuestions[currentQuestionIdx].text}
                            </h2>

                            {/* Opciones en cuadrícula */}
                            <div className="quiz-options-grid">
                              {quizQuestions[currentQuestionIdx].options.map((option: string, idx: number) => {
                                const isCorrect = idx === quizQuestions[currentQuestionIdx].answerIndex;
                                const isSelected = idx === selectedOptionIdx;
                                
                                let btnClass = 'quiz-option-btn';
                                if (isAnswerRevealed) {
                                  if (isCorrect) {
                                    btnClass += ' correct';
                                  } else if (isSelected) {
                                    btnClass += ' incorrect';
                                  } else {
                                    btnClass += ' dimmed';
                                  }
                                } else if (isSelected) {
                                  btnClass += ' selected';
                                }

                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    disabled={isAnswerRevealed}
                                    onClick={() => handleSelectOption(idx)}
                                    className={btnClass}
                                  >
                                    <span className="quiz-option-letter">{String.fromCharCode(65 + idx)}</span>
                                    <span>{option}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          {quizType === 'audio_music' ? (
                             <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                               <div className="quiz-media-box" style={{ padding: '20px 30px', flexDirection: 'column', gap: '10px' }}>
                                 <div className={`audio-visualizer-bars ${isAudioPlaying ? 'animating' : ''}`} style={{ display: 'inline-flex', gap: '5px', height: '32px', alignItems: 'center' }}>
                                   <span style={{ display: 'inline-block', width: '5px', height: '100%', background: 'var(--cyan)', borderRadius: '3px', animation: isAudioPlaying ? 'bounce 0.6s infinite alternate' : 'none' }}></span>
                                   <span style={{ display: 'inline-block', width: '5px', height: '80%', background: 'var(--yellow)', borderRadius: '3px', animation: isAudioPlaying ? 'bounce 0.6s infinite alternate 0.15s' : 'none' }}></span>
                                   <span style={{ display: 'inline-block', width: '5px', height: '100%', background: 'var(--hot-pink)', borderRadius: '3px', animation: isAudioPlaying ? 'bounce 0.6s infinite alternate 0.3s' : 'none' }}></span>
                                   <span style={{ display: 'inline-block', width: '5px', height: '60%', background: 'var(--cyan)', borderRadius: '3px', animation: isAudioPlaying ? 'bounce 0.6s infinite alternate 0.1s' : 'none' }}></span>
                                 </div>
                                 <p style={{ margin: 0, fontWeight: 700, color: 'rgba(255, 255, 255, 0.9)', fontSize: '0.92rem' }}>
                                   {isAudioPlaying ? '🎵 Reproduciendo fragmento...' : '⏸️ Audio detenido'}
                                 </p>
                               </div>

                               {/* Speaker and Volume Controller UI */}
                               <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', marginTop: '1rem' }}>
                                 <button
                                   type="button"
                                   onClick={() => setShowVolumeSlider(!showVolumeSlider)}
                                   style={{
                                     background: '#180d2f',
                                     color: 'var(--cyan)',
                                     cursor: 'pointer',
                                     display: 'flex',
                                     alignItems: 'center',
                                     justifyContent: 'center',
                                     padding: '8px',
                                     borderRadius: '10px',
                                     border: '2px solid #000000',
                                     boxShadow: '2px 2px 0 #000000',
                                     transition: 'all 0.2s'
                                   }}
                                   title="Ajustar Volumen"
                                 >
                                   {audioVolume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
                                 </button>
                                 
                                 {showVolumeSlider && (
                                   <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#180d2f', padding: '6px 14px', borderRadius: '12px', border: '2px solid #000000', boxShadow: '2px 2px 0 #000000', animation: 'fadeIn 0.2s ease' }}>
                                     <input 
                                       type="range" 
                                       min="0" 
                                       max="1" 
                                       step="0.05" 
                                       value={audioVolume} 
                                       onChange={(e) => setAudioVolume(parseFloat(e.target.value))}
                                       style={{
                                         width: '80px',
                                         height: '6px',
                                         accentColor: 'var(--cyan)',
                                         cursor: 'pointer'
                                       }}
                                     />
                                     <span style={{ fontSize: '0.8rem', color: '#fff', fontWeight: 800, minWidth: '32px', textAlign: 'right' }}>
                                       {Math.round(audioVolume * 100)}%
                                     </span>
                                   </div>
                                 )}
                               </div>
                             </div>
                          ) : quizType === 'flags' ? (
                            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                              <div className="quiz-media-box">
                                <img 
                                  src={`https://flagcdn.com/h240/${quizQuestions[currentQuestionIdx].flagCode}.png`} 
                                  alt="Bandera" 
                                  style={{
                                    height: '140px',
                                    display: 'block',
                                    borderRadius: '8px',
                                    border: '2px solid #000000',
                                    boxShadow: '2px 2px 0 #000000'
                                  }} 
                                />
                              </div>
                              <h2 className="quiz-question-title">¿A qué país pertenece esta bandera?</h2>
                            </div>
                          ) : quizType === 'dbd_perks' ? (
                            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                              <div className="quiz-media-box">
                                <img 
                                  src={getDbdPerkImageUrl(quizQuestions[currentQuestionIdx].dbdPerkImage || '')} 
                                  alt="Perk Icon" 
                                  style={{
                                    height: '140px',
                                    display: 'block'
                                  }} 
                                />
                              </div>
                              <h2 className="quiz-question-title">¿Cómo se llama esta habilidad (Perk)?</h2>
                            </div>
                          ) : quizType === 'disney' ? (
                             <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                               <div className="quiz-media-box">
                                 <img 
                                   src={quizQuestions[currentQuestionIdx].image || ''} 
                                   alt="Quiz Illustration" 
                                   style={{
                                     height: '180px',
                                     display: 'block',
                                     borderRadius: '12px',
                                     objectFit: 'contain'
                                   }} 
                                 />
                               </div>
                               <h2 className="quiz-question-title">{quizQuestions[currentQuestionIdx].text}</h2>
                             </div>
                           ) : quizType === 'pokemon' ? (
                             <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                               <div className="quiz-media-box-light">
                                 <img 
                                   src={quizQuestions[currentQuestionIdx].pokemonImage || ''} 
                                   alt="Pokemon Silhouette" 
                                   style={{
                                     height: '180px',
                                     display: 'block',
                                     objectFit: 'contain',
                                     filter: isAnswerRevealed ? 'none' : 'brightness(0) invert(0)',
                                     transition: 'filter 0.4s ease'
                                   }} 
                                 />
                               </div>
                               <h2 className="quiz-question-title">¿Quién es este Pokémon?</h2>
                             </div>
                          ) : (
                            <h2 className="quiz-question-title" style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                              {quizQuestions[currentQuestionIdx].text}
                            </h2>
                          )}

                          {/* Opciones en cuadrícula normal */}
                          <div className="quiz-options-grid">
                            {quizQuestions[currentQuestionIdx].options.map((option: string, idx: number) => {
                              const isCorrect = idx === quizQuestions[currentQuestionIdx].answerIndex;
                              const isSelected = idx === selectedOptionIdx;
                              
                              let btnClass = 'quiz-option-btn';
                              if (isAnswerRevealed) {
                                if (isCorrect) {
                                  btnClass += ' correct';
                                } else if (isSelected) {
                                  btnClass += ' incorrect';
                                } else {
                                  btnClass += ' dimmed';
                                }
                              } else if (isSelected) {
                                btnClass += ' selected';
                              }

                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  disabled={isAnswerRevealed}
                                  onClick={() => handleSelectOption(idx)}
                                  className={btnClass}
                                >
                                  <span className="quiz-option-letter">{String.fromCharCode(65 + idx)}</span>
                                  <span>{option}</span>
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {isAnswerRevealed && (
                    <div className="quiz-feedback-box">
                      {quizType === 'word_scramble' ? (
                        (() => {
                          const correctWord = quizQuestions[currentQuestionIdx].scrambleWord || '';
                          const isCorrect = scrambleGuess.trim().toUpperCase() === correctWord;
                          return isCorrect ? (
                            <p className="quiz-feedback-msg correct">¡Correcto! La palabra era {correctWord}. +3 puntos.</p>
                          ) : (
                            <p className="quiz-feedback-msg incorrect">
                              {scrambleGuess.trim() === '' ? '¡Se acabó el tiempo!' : 'Incorrecto.'} La respuesta correcta era: <strong style={{ color: '#00d27f', marginLeft: '6px' }}>{correctWord}</strong>
                            </p>
                          );
                        })()
                      ) : quizType === 'brands' ? (
                        (() => {
                          const correctBrand = quizQuestions[currentQuestionIdx].brandName || '';
                          const normalize = (str: string) => str.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
                          const isCorrect = normalize(scrambleGuess.trim().toLowerCase()) === normalize(correctBrand.toLowerCase()) && scrambleGuess.trim().length > 0;
                          return isCorrect ? (
                            <p className="quiz-feedback-msg correct">¡Correcto! La marca es {correctBrand}. +3 puntos.</p>
                          ) : (
                            <p className="quiz-feedback-msg incorrect">
                              {scrambleGuess.trim() === '' ? '¡Se acabó el tiempo!' : 'Incorrecto.'} La marca correcta es: <strong style={{ color: '#00d27f', marginLeft: '6px' }}>{correctBrand}</strong>
                            </p>
                          );
                        })()
                      ) : (
                        selectedOptionIdx === null ? (
                          <p className="quiz-feedback-msg incorrect">¡Se acabó el tiempo! No sumas puntos.</p>
                        ) : selectedOptionIdx === quizQuestions[currentQuestionIdx].answerIndex ? (
                          <p className="quiz-feedback-msg correct">¡Correcto! +3 puntos.</p>
                        ) : (
                          <p className="quiz-feedback-msg incorrect">Incorrecto. La respuesta correcta era la indicada en verde.</p>
                        )
                      )}
                      <button type="button" onClick={nextQuestion} className="quiz-next-btn">
                        {currentQuestionIdx + 1 === quizQuestions.length ? 'Ver Resultados' : 'Siguiente Pregunta'}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                /* Casilla de Resultados del Quiz (Estilo Arcade 2026) */
                <div className="quiz-results-card">
                  <h2 className="quiz-results-title">Resultados del Desafío</h2>
                  <div className="quiz-score-circle">
                    <span className="quiz-score-num">{userScore}</span>
                    <span className="quiz-score-total">/ {quizQuestions.length * 3} PTS</span>
                  </div>
                  <p className="quiz-results-desc">
                    Respondiste correctamente {userScore / 3} de {quizQuestions.length} preguntas hoy.
                  </p>
                  <button 
                    type="button"
                    onClick={() => {
                      setCurrentView('hub');
                      setQuizStarted(false);
                      setQuizFinished(false);
                    }} 
                    className="quiz-start-btn"
                    style={{ marginTop: '0.5rem' }}
                  >
                    Volver a Minijuegos
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* Streak Completed celebration Modal */}
      {streakAwardInfo?.show && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.85)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 99999,
          padding: '1.5rem'
        }}>
          <div className="arcade-dialog-card">
            <div style={{ fontSize: '3.5rem', lineHeight: 1 }}>🔥</div>
            <h2 className="arcade-dialog-title" style={{ color: 'var(--yellow)' }}>
              ¡Racha Diaria!
            </h2>
            <p style={{ color: '#fff', fontSize: '1.05rem', fontWeight: 600, margin: 0 }}>
              Has completado los {STREAK_DAILY_GOAL} minijuegos del día
            </p>
            
            <div style={{
              background: '#180d2f',
              border: '2.5px solid #000000',
              boxShadow: '3px 3px 0 #000000',
              borderRadius: '16px',
              padding: '1.25rem 1.5rem',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)', fontWeight: 600 }}>Racha consecutiva</span>
                <span style={{ color: '#fff', fontWeight: 800 }}>{streakAwardInfo.days} {streakAwardInfo.days === 1 ? 'día' : 'días'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)', fontWeight: 600 }}>Recompensa de puntos</span>
                <span style={{ color: '#00d27f', fontWeight: 800 }}>+{streakAwardInfo.points} Puntos</span>
              </div>
              {streakAwardInfo.extraNote && (
                <div style={{ marginTop: '0.25rem', padding: '0.6rem 0.75rem', borderRadius: '10px', background: 'rgba(245, 11, 140, 0.16)', border: '1px solid rgba(245, 11, 140, 0.45)', color: '#fbcfe8', fontSize: '0.84rem', fontWeight: 700, textAlign: 'center' }}>
                  {streakAwardInfo.extraNote}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setStreakAwardInfo(null)}
              className="quiz-start-btn"
              style={{ width: '100%', marginTop: '0.5rem' }}
            >
              Reclamar y Continuar
            </button>
          </div>
        </div>
      )}

      {/* Exit Confirmation Modal */}
      {showExitConfirm && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.85)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999999,
          padding: '1.5rem'
        }}>
          <div className="glass" style={{
            maxWidth: '450px',
            width: '100%',
            background: 'rgba(20, 10, 30, 0.98)',
            border: '2px solid #ff4d4d',
            borderRadius: '28px',
            padding: '2.5rem 2rem',
            textAlign: 'center',
            boxShadow: '0 0 50px rgba(255, 77, 77, 0.25)',
            animation: 'scaleIn 0.2s ease-out'
          }}>
            <div style={{ fontSize: '4.5rem', marginBottom: '1rem' }}>⚠️</div>
            <h2 style={{
              color: '#ff4d4d',
              fontSize: '1.8rem',
              fontWeight: 900,
              margin: '0 0 0.75rem 0',
              textTransform: 'uppercase',
              letterSpacing: '1px'
            }}>
              ¿Salir del Desafío?
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '1rem', lineHeight: 1.5, margin: '0 0 2rem 0' }}>
              Si decides salir o abandonar el desafío actual, <strong>perderás la oportunidad de volver a realizarlo hoy</strong> y se registrará como completado con tu puntuación actual de <strong>{userScore} Pts</strong>.
            </p>

            <div style={{ display: 'flex', gap: '1rem' }}>
              <button
                onClick={() => setShowExitConfirm(false)}
                className="btn btn-secondary"
                style={{
                  flex: 1,
                  padding: '0.9rem',
                  fontSize: '1rem',
                  fontWeight: 'bold',
                  borderRadius: '16px',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  background: 'rgba(255, 255, 255, 0.03)',
                  color: '#fff',
                  cursor: 'pointer'
                }}
              >
                Cancelar
              </button>
              <button
                onClick={confirmExitQuiz}
                className="btn btn-primary"
                style={{
                  flex: 1,
                  padding: '0.9rem',
                  fontSize: '1rem',
                  fontWeight: 'bold',
                  borderRadius: '16px',
                  background: 'linear-gradient(135deg, #ff4d4d 0%, #ff1a1a 100%)',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer'
                }}
              >
                Sí, abandonar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Abandoned Quiz Alert Modal */}
      {abandonedQuizInfo && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.85)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999999,
          padding: '1.5rem'
        }}>
          <div className="glass" style={{
            maxWidth: '450px',
            width: '100%',
            background: 'rgba(20, 10, 30, 0.98)',
            border: '2px solid #ff4d4d',
            borderRadius: '28px',
            padding: '2.5rem 2rem',
            textAlign: 'center',
            boxShadow: '0 0 50px rgba(255, 77, 77, 0.25)',
            animation: 'scaleIn 0.2s ease-out'
          }}>
            <div style={{ fontSize: '4.5rem', marginBottom: '1rem' }}>⚠️</div>
            <h2 style={{
              color: '#ff4d4d',
              fontSize: '1.8rem',
              fontWeight: 900,
              margin: '0 0 0.75rem 0',
              textTransform: 'uppercase',
              letterSpacing: '1px'
            }}>
              Desafío Cancelado
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '1rem', lineHeight: 1.5, margin: '0 0 2rem 0' }}>
              Se detectó que recargaste o cerraste el minijuego <strong>{
                abandonedQuizInfo === 'overwatch' ? 'Overwatch Quiz' :
                abandonedQuizInfo === 'games' ? 'Videojuegos Trivia' :
                abandonedQuizInfo === 'flags' ? 'Adivina la Bandera' :
                abandonedQuizInfo === 'word_scramble' ? 'Word Scramble' :
                abandonedQuizInfo === 'dbd_perks' ? 'Perks de DBD' :
                abandonedQuizInfo === 'disney' ? 'Personajes Disney' :
                abandonedQuizInfo === 'covers' ? 'Carátulas de Juegos' :
                abandonedQuizInfo === 'pokemon' ? 'Adivina el Pokémon' :
                'Adivina la Canción'
              }</strong>. El desafío ha sido marcado como completado para el día de hoy.
            </p>
            <button
              onClick={() => setAbandonedQuizInfo(null)}
              className="btn btn-primary"
              style={{
                width: '100%',
                padding: '0.9rem',
                fontSize: '1.1rem',
                fontWeight: 'bold',
                borderRadius: '16px',
                background: 'linear-gradient(135deg, #ff4d4d 0%, #ff1a1a 100%)',
                border: 'none',
                color: '#fff',
                cursor: 'pointer'
              }}
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
