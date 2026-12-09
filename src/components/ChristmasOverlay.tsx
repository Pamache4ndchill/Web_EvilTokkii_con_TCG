import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Snowflake, Volume2, VolumeX } from 'lucide-react';

// Melodías navideñas de dominio público (frecuencias en Hz, duración en tiempos)
// Estilo cajita musical / lo-fi suave generado con Web Audio API (100% libre de copyright)
const NOTE: Record<string, number> = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00,
  C3: 130.81, F3: 174.61, G3: 196.00, A3: 220.00, D3: 146.83,
};

type Step = [string | null, number, string?]; // [melodyNote, beats, optionalBassNote]

const CHRISTMAS_MEDLEY: Step[] = [
  // 1. Jingle Bells (estribillo suave)
  ['E5', 1, 'C3'], ['E5', 1], ['E5', 2],
  ['E5', 1, 'C3'], ['E5', 1], ['E5', 2],
  ['E5', 1, 'C3'], ['G5', 1], ['C5', 1.5], ['D5', 0.5],
  ['E5', 4, 'C3'],
  ['F5', 1, 'F3'], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
  ['F5', 1, 'C3'], ['E5', 1], ['E5', 1], ['E5', 1],
  ['E5', 1, 'G3'], ['D5', 1], ['D5', 1], ['E5', 1],
  ['D5', 2, 'G3'], ['G5', 2],
  [null, 2],

  // 2. Noche de Paz (Silent Night)
  ['G4', 1.5, 'C3'], ['A4', 0.5], ['G4', 1],
  ['E4', 3, 'C3'],
  ['G4', 1.5, 'C3'], ['A4', 0.5], ['G4', 1],
  ['E4', 3, 'C3'],
  ['D5', 2, 'G3'], ['D5', 1],
  ['B4', 3, 'G3'],
  ['C5', 2, 'C3'], ['C5', 1],
  ['G4', 3, 'C3'],
  ['A4', 2, 'F3'], ['A4', 1],
  ['C5', 1.5, 'F3'], ['B4', 0.5], ['A4', 1],
  ['G4', 1.5, 'C3'], ['A4', 0.5], ['G4', 1],
  ['E4', 3, 'C3'],
  [null, 2],

  // 3. We Wish You a Merry Christmas
  ['G4', 1, 'C3'], ['C5', 1], ['C5', 0.5], ['D5', 0.5], ['C5', 0.5], ['B4', 0.5],
  ['A4', 1, 'F3'], ['A4', 1], ['A4', 1],
  ['D5', 1, 'G3'], ['D5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 0.5],
  ['B4', 1, 'G3'], ['G4', 1], ['G4', 1],
  ['E5', 1, 'A3'], ['E5', 0.5], ['F5', 0.5], ['E5', 0.5], ['D5', 0.5],
  ['C5', 1, 'F3'], ['A4', 1], ['G4', 0.5], ['G4', 0.5],
  ['A4', 1, 'G3'], ['D5', 1], ['B4', 1],
  ['C5', 3, 'C3'],
  [null, 3],
];

const STORAGE_SNOW_KEY = 'tokkii_xmas_snow_v1';
const STORAGE_MUSIC_KEY = 'tokkii_xmas_music_v1';
const STORAGE_VOL_KEY = 'tokkii_xmas_vol_v1';

interface Flake {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftX: number;
  phase: number;
  opacity: number;
}

const ChristmasOverlay: React.FC = () => {
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SNOW_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [musicEnabled, setMusicEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_MUSIC_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [volume, setVolume] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_VOL_KEY);
      const parsed = saved ? parseFloat(saved) : 0.2;
      return isNaN(parsed) ? 0.2 : Math.max(0, Math.min(1, parsed));
    } catch {
      return 0.2;
    }
  });

  const [isAudioActive, setIsAudioActive] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const stepIndexRef = useRef<number>(0);
  const musicEnabledRef = useRef(musicEnabled);
  const volumeRef = useRef(volume);

  useEffect(() => {
    musicEnabledRef.current = musicEnabled;
    try {
      localStorage.setItem(STORAGE_MUSIC_KEY, String(musicEnabled));
    } catch {}
  }, [musicEnabled]);

  useEffect(() => {
    volumeRef.current = volume;
    try {
      localStorage.setItem(STORAGE_VOL_KEY, String(volume));
    } catch {}
    if (masterGainRef.current && audioCtxRef.current) {
      masterGainRef.current.gain.setTargetAtTime(
        musicEnabled ? volume * 0.32 : 0,
        audioCtxRef.current.currentTime,
        0.08
      );
    }
  }, [volume, musicEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SNOW_KEY, String(snowEnabled));
    } catch {}
  }, [snowEnabled]);

  // 1. NIEVE EN CANVAS (60fps ligero, 0% CPU cuando está apagado)
  useEffect(() => {
    if (!snowEnabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const flakeCount = Math.min(70, Math.max(35, Math.floor(width / 22)));
    const flakes: Flake[] = Array.from({ length: flakeCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.4 + Math.random() * 2.8,
      speedY: 0.45 + Math.random() * 0.95,
      driftX: (Math.random() - 0.5) * 0.45,
      phase: Math.random() * Math.PI * 2,
      opacity: 0.35 + Math.random() * 0.55,
    }));

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.phase += 0.012;
        f.y += f.speedY;
        f.x += f.driftX + Math.sin(f.phase) * 0.35;

        if (f.y > height + 6) {
          f.y = -6;
          f.x = Math.random() * width;
        }
        if (f.x > width + 6) f.x = -6;
        if (f.x < -6) f.x = width + 6;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.opacity})`;
        ctx.fill();
      }
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
    };
  }, [snowEnabled]);

  // 2. MOTOR DE MÚSICA NAVIDEÑA CAJITA MUSICAL / LO-FI (Web Audio API)
  const stopScheduler = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const playWarmNote = useCallback((freq: number, durationSec: number, isBass = false) => {
    const ctx = audioCtxRef.current;
    const master = masterGainRef.current;
    if (!ctx || !master || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const oscHarmonic = ctx.createOscillator();
    const noteGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = isBass ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    // Armónico suave tipo cajita musical
    oscHarmonic.type = 'sine';
    oscHarmonic.frequency.setValueAtTime(freq * 2, now);

    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(isBass ? 0.04 : 0.14, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isBass ? 520 : 2200, now);

    const peak = isBass ? 0.28 : 0.45;
    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(peak, now + 0.035);
    noteGain.gain.exponentialRampToValueAtTime(0.0008, now + Math.max(0.35, durationSec * 1.15));

    osc.connect(filter);
    oscHarmonic.connect(harmGain);
    harmGain.connect(filter);
    filter.connect(noteGain);
    noteGain.connect(master);

    const stopTime = now + Math.max(0.4, durationSec * 1.25);
    osc.start(now);
    oscHarmonic.start(now);
    osc.stop(stopTime);
    oscHarmonic.stop(stopTime);
  }, []);

  const scheduleNext = useCallback(() => {
    if (!musicEnabledRef.current || !audioCtxRef.current || audioCtxRef.current.state !== 'running') {
      return;
    }
    const step = CHRISTMAS_MEDLEY[stepIndexRef.current % CHRISTMAS_MEDLEY.length];
    stepIndexRef.current = (stepIndexRef.current + 1) % CHRISTMAS_MEDLEY.length;

    const [melody, beats, bass] = step;
    const beatMs = 430; // Tempo relajado y acogedor (~140 bpm en corcheas / ~70 bpm pulso)
    const durationSec = (beats * beatMs) / 1000;

    if (melody && NOTE[melody]) {
      playWarmNote(NOTE[melody], durationSec, false);
    }
    if (bass && NOTE[bass]) {
      playWarmNote(NOTE[bass], durationSec * 2.2, true);
    }

    timerRef.current = window.setTimeout(scheduleNext, beats * beatMs);
  }, [playWarmNote]);

  const startAudioEngine = useCallback(async () => {
    if (!musicEnabledRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        const ctx = new AudioCtx();
        const master = ctx.createGain();
        master.gain.setValueAtTime(volumeRef.current * 0.32, ctx.currentTime);
        master.connect(ctx.destination);
        audioCtxRef.current = ctx;
        masterGainRef.current = master;
      }
      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume();
      }
      if (audioCtxRef.current.state === 'running') {
        setIsAudioActive(true);
        stopScheduler();
        scheduleNext();
      }
    } catch {
      // Esperar siguiente interacción del usuario
    }
  }, [scheduleNext, stopScheduler]);

  // Iniciar música suavemente en el primer clic del usuario (política de autoplay de navegadores)
  useEffect(() => {
    if (!musicEnabled) {
      stopScheduler();
      if (audioCtxRef.current && audioCtxRef.current.state === 'running') {
        audioCtxRef.current.suspend().catch(() => {});
      }
      setIsAudioActive(false);
      return;
    }

    const onFirstInteraction = () => {
      if (musicEnabledRef.current && !timerRef.current) {
        startAudioEngine();
      }
    };

    window.addEventListener('pointerdown', onFirstInteraction, { passive: true });
    window.addEventListener('keydown', onFirstInteraction, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', onFirstInteraction);
      window.removeEventListener('keydown', onFirstInteraction);
    };
  }, [musicEnabled, startAudioEngine, stopScheduler]);

  useEffect(() => {
    return () => {
      stopScheduler();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopScheduler]);

  const handleToggleMusic = () => {
    if (!musicEnabled) {
      musicEnabledRef.current = true;
      setMusicEnabled(true);
      setTimeout(() => startAudioEngine(), 20);
    } else if (!isAudioActive) {
      startAudioEngine();
    } else {
      musicEnabledRef.current = false;
      setMusicEnabled(false);
      stopScheduler();
      if (audioCtxRef.current && audioCtxRef.current.state === 'running') {
        audioCtxRef.current.suspend().catch(() => {});
      }
      setIsAudioActive(false);
    }
  };

  return (
    <>
      {snowEnabled && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            pointerEvents: 'none',
            zIndex: 9980,
          }}
        />
      )}

      {/* Widget discreto abajo a la izquierda: Switch de Nieve + Música Navideña */}
      <div
        role="region"
        aria-label="Controles navideños"
        style={{
          position: 'fixed',
          bottom: '16px',
          left: '16px',
          zIndex: 9990,
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '7px 11px',
          borderRadius: '999px',
          background: 'rgba(18, 12, 32, 0.86)',
          backdropFilter: 'blur(10px)',
          border: '1.5px solid rgba(255, 255, 255, 0.14)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
          color: '#f8fafc',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        {/* Switch Nieve */}
        <button
          type="button"
          onClick={() => setSnowEnabled((prev) => !prev)}
          title={snowEnabled ? 'Desactivar nieve' : 'Activar nieve'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '5px 10px',
            borderRadius: '999px',
            border: snowEnabled
              ? '1px solid rgba(125, 211, 252, 0.55)'
              : '1px solid rgba(255, 255, 255, 0.12)',
            background: snowEnabled ? 'rgba(56, 189, 248, 0.18)' : 'rgba(255, 255, 255, 0.05)',
            color: snowEnabled ? '#bae6fd' : 'rgba(255, 255, 255, 0.55)',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            transition: 'all 0.18s ease',
          }}
        >
          <Snowflake size={14} />
          <span>{snowEnabled ? 'Nieve' : 'Nieve'}</span>
        </button>

        <span style={{ width: '1px', height: '18px', background: 'rgba(255,255,255,0.12)' }} />

        {/* Botón Música + Volumen */}
        <button
          type="button"
          onClick={handleToggleMusic}
          title={
            !musicEnabled
              ? 'Activar música navideña'
              : isAudioActive
              ? 'Silenciar música navideña'
              : 'Reproducir música navideña'
          }
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '30px',
            height: '30px',
            borderRadius: '50%',
            border:
              musicEnabled && volume > 0
                ? '1px solid rgba(244, 114, 182, 0.55)'
                : '1px solid rgba(255, 255, 255, 0.12)',
            background:
              musicEnabled && volume > 0 ? 'rgba(236, 72, 153, 0.22)' : 'rgba(255, 255, 255, 0.05)',
            color: musicEnabled && volume > 0 ? '#fbcfe8' : 'rgba(255, 255, 255, 0.5)',
            cursor: 'pointer',
            transition: 'all 0.18s ease',
            flexShrink: 0,
          }}
        >
          {musicEnabled && volume > 0 ? <Volume2 size={15} /> : <VolumeX size={15} />}
        </button>

        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={musicEnabled ? volume : 0}
          onChange={(e) => {
            const val = parseFloat(e.target.value);
            setVolume(val);
            if (val > 0 && !musicEnabled) {
              musicEnabledRef.current = true;
              setMusicEnabled(true);
              setTimeout(() => startAudioEngine(), 20);
            }
          }}
          aria-label="Volumen de música navideña"
          title={`Volumen: ${Math.round((musicEnabled ? volume : 0) * 100)}%`}
          style={{
            width: '64px',
            accentColor: '#f472b6',
            cursor: 'pointer',
          }}
        />
      </div>
    </>
  );
};

export default ChristmasOverlay;
