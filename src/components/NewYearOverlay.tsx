import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Sparkles, Volume2, VolumeX } from 'lucide-react';

const AUDIO_SRC = `${import.meta.env.BASE_URL}audio/un-ano-mas.mp3`;

const STORAGE_FW_KEY = 'tokkii_ny_fireworks_v1';
const STORAGE_MUSIC_KEY = 'tokkii_ny_music_v1';
const STORAGE_VOL_KEY = 'tokkii_ny_vol_v1';

// Paleta vibrante de Año Nuevo (dorado, champán, magenta, cian, esmeralda, violeta)
const FIREWORK_PALETTES: string[][] = [
  ['#FFD700', '#FFF3B0', '#FFA500', '#FFFFFF'],
  ['#FF3E9D', '#FF85C0', '#FFD700', '#FFFFFF'],
  ['#00F0FF', '#7DF9FF', '#C4FCEF', '#FFFFFF'],
  ['#00F5A0', '#00D9F5', '#FFF3B0', '#FFFFFF'],
  ['#C084FC', '#FF3E9D', '#FFD700', '#FFFFFF'],
  ['#FF6B6B', '#FFD166', '#FFE66D', '#FFFFFF'],
];

type BurstStyle = 'peony' | 'ring' | 'willow' | 'starburst';

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  palette: string[];
  style: BurstStyle;
  trail: { x: number; y: number }[];
}

interface Spark {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  alpha: number;
  decay: number;
  gravity: number;
  friction: number;
  twinkle: boolean;
  phase: number;
}

interface Flash {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  color: string;
}

const NewYearOverlay: React.FC = () => {
  const [fireworksEnabled, setFireworksEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_FW_KEY);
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
      const parsed = saved ? parseFloat(saved) : 0.25;
      return isNaN(parsed) ? 0.25 : Math.max(0, Math.min(1, parsed));
    } catch {
      return 0.25;
    }
  });

  const [isAudioActive, setIsAudioActive] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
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
    if (audioRef.current) {
      audioRef.current.volume = Math.max(0, Math.min(1, volume));
      if (volume === 0) {
        audioRef.current.muted = true;
      } else if (musicEnabled) {
        audioRef.current.muted = false;
      }
    }
  }, [volume, musicEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FW_KEY, String(fireworksEnabled));
    } catch {}
  }, [fireworksEnabled]);

  // --------------------------------------------------------------------------
  // 1. FUEGOS ARTIFICIALES EN CANVAS (transparente, 60fps, sin oscurecer la web)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!fireworksEnabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];
    const flashes: Flash[] = [];
    const MAX_SPARKS = 550;

    let nextLaunchTime = performance.now() + 250;
    const styles: BurstStyle[] = ['peony', 'ring', 'willow', 'starburst'];

    const spawnRocket = (overrideX?: number) => {
      const palette = FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
      const style = styles[Math.floor(Math.random() * styles.length)];
      const startX =
        overrideX !== undefined ? overrideX : width * (0.1 + Math.random() * 0.8);
      const targetY = height * (0.12 + Math.random() * 0.36);
      const distance = height - targetY;
      const speedY = -(Math.sqrt(distance * 0.0155) + 1.5);

      rockets.push({
        x: startX,
        y: height + 10,
        vx: (Math.random() - 0.5) * 1.4,
        vy: speedY,
        targetY,
        color: palette[0],
        palette,
        style,
        trail: [],
      });
    };

    const explodeRocket = (r: Rocket) => {
      if (sparks.length > MAX_SPARKS) {
        sparks.splice(0, sparks.length - MAX_SPARKS + 40);
      }

      flashes.push({
        x: r.x,
        y: r.y,
        radius: r.style === 'willow' ? 58 : 44,
        alpha: 0.72,
        color: r.palette[0],
      });

      const addSpark = (
        angle: number,
        speed: number,
        color: string,
        opts?: Partial<Spark>
      ) => {
        sparks.push({
          x: r.x,
          y: r.y,
          prevX: r.x,
          prevY: r.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color,
          size: opts?.size ?? 1.9 + Math.random() * 1.5,
          alpha: 1,
          decay: opts?.decay ?? 0.011 + Math.random() * 0.009,
          gravity: opts?.gravity ?? 0.055,
          friction: opts?.friction ?? 0.968,
          twinkle: opts?.twinkle ?? false,
          phase: Math.random() * Math.PI * 2,
        });
      };

      if (r.style === 'ring') {
        const outerCount = 34;
        const innerCount = 18;
        for (let i = 0; i < outerCount; i++) {
          const angle = (Math.PI * 2 * i) / outerCount;
          addSpark(angle, 3.8 + Math.random() * 0.5, r.palette[0], {
            decay: 0.012,
            size: 2.2,
          });
        }
        for (let i = 0; i < innerCount; i++) {
          const angle = (Math.PI * 2 * i) / innerCount;
          addSpark(angle, 2.0 + Math.random() * 0.4, r.palette[1], {
            decay: 0.015,
            size: 1.9,
            twinkle: true,
          });
        }
      } else if (r.style === 'willow') {
        const count = 42;
        for (let i = 0; i < count; i++) {
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
          const speed = 1.6 + Math.random() * 2.8;
          addSpark(angle, speed, i % 3 === 0 ? '#FFF3B0' : '#FFD700', {
            gravity: 0.072,
            friction: 0.955,
            decay: 0.0085 + Math.random() * 0.004,
            size: 1.9,
            twinkle: true,
          });
        }
      } else if (r.style === 'starburst') {
        const rays = 8;
        for (let i = 0; i < rays; i++) {
          const baseAngle = (Math.PI * 2 * i) / rays;
          for (let j = 0; j < 6; j++) {
            const speed = 1.4 + j * 0.65;
            const color = r.palette[j % r.palette.length];
            addSpark(baseAngle + (Math.random() - 0.5) * 0.08, speed, color, {
              size: 2.1,
              decay: 0.012 + Math.random() * 0.006,
              twinkle: j >= 4,
            });
          }
        }
      } else {
        const count = 46;
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 1.4 + Math.random() * 3.9;
          const color = r.palette[Math.floor(Math.random() * r.palette.length)];
          addSpark(angle, speed, color, {
            twinkle: Math.random() > 0.55,
          });
        }
      }
    };

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    // Salva inicial festiva al entrar
    spawnRocket(width * 0.25);
    const t1 = window.setTimeout(() => spawnRocket(width * 0.72), 260);
    const t2 = window.setTimeout(() => spawnRocket(width * 0.5), 540);

    const render = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      if (now >= nextLaunchTime) {
        spawnRocket();
        if (Math.random() < 0.35) {
          spawnRocket();
        }
        nextLaunchTime = now + 750 + Math.random() * 1150;
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (let i = flashes.length - 1; i >= 0; i--) {
        const fl = flashes[i];
        const grad = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fl.radius);
        grad.addColorStop(0, `rgba(255, 255, 255, ${fl.alpha})`);
        grad.addColorStop(
          0.45,
          `${fl.color}${Math.round(fl.alpha * 110).toString(16).padStart(2, '0')}`
        );
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, fl.radius, 0, Math.PI * 2);
        ctx.fill();

        fl.alpha -= 0.055;
        fl.radius += 2.2;
        if (fl.alpha <= 0.01) {
          flashes.splice(i, 1);
        }
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 10) r.trail.shift();

        r.x += r.vx;
        r.y += r.vy;
        r.vy *= 0.985;

        if (r.trail.length > 1) {
          for (let t = 1; t < r.trail.length; t++) {
            const p0 = r.trail[t - 1];
            const p1 = r.trail[t];
            const ratio = t / r.trail.length;
            ctx.strokeStyle = `rgba(255, 232, 163, ${ratio * 0.78})`;
            ctx.lineWidth = ratio * 2.4;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.3, 0, Math.PI * 2);
        ctx.fill();

        if (r.y <= r.targetY || r.vy >= -0.8) {
          explodeRocket(r);
          rockets.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.prevX = s.x;
        s.prevY = s.y;

        s.vx *= s.friction;
        s.vy *= s.friction;
        s.vy += s.gravity;
        s.x += s.vx;
        s.y += s.vy;
        s.alpha -= s.decay;
        s.phase += 0.35;

        if (s.alpha <= 0.015 || s.y > height + 20) {
          sparks.splice(i, 1);
          continue;
        }

        const flicker = s.twinkle ? 0.55 + Math.abs(Math.sin(s.phase)) * 0.45 : 1;
        const drawAlpha = Math.min(1, s.alpha * flicker);

        ctx.globalAlpha = drawAlpha * 0.72;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = Math.max(1, s.size * 0.85);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.prevX, s.prevY);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        ctx.globalAlpha = drawAlpha;
        ctx.fillStyle = s.alpha > 0.5 ? '#FFFFFF' : s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', onResize);
    };
  }, [fireworksEnabled]);

  // --------------------------------------------------------------------------
  // 2. MÚSICA DE AÑO NUEVO EN BUCLE ("Un Año Más" - La Sonora de Tommy Rey)
  // --------------------------------------------------------------------------
  const tryPlayAudio = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !musicEnabledRef.current || volumeRef.current <= 0) return;
    try {
      audio.volume = Math.max(0, Math.min(1, volumeRef.current));
      audio.muted = false;
      await audio.play();
      setIsAudioActive(true);
    } catch {
      // Esperar siguiente interacción del usuario (política de autoplay)
    }
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onPlay = () => setIsAudioActive(true);
    const onPause = () => setIsAudioActive(false);

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);

    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!musicEnabled) {
      if (audio && !audio.paused) {
        audio.pause();
      }
      setIsAudioActive(false);
      return;
    }

    // Intentar reproducir directo y si el navegador bloquea autoplay, reintentar al primer clic/tecla
    void tryPlayAudio();

    const onFirstInteraction = () => {
      if (musicEnabledRef.current && volumeRef.current > 0 && audioRef.current?.paused) {
        void tryPlayAudio();
      }
    };

    window.addEventListener('pointerdown', onFirstInteraction, { passive: true });
    window.addEventListener('keydown', onFirstInteraction, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', onFirstInteraction);
      window.removeEventListener('keydown', onFirstInteraction);
    };
  }, [musicEnabled, tryPlayAudio]);

  const handleToggleMusic = () => {
    const audio = audioRef.current;
    if (!musicEnabled) {
      musicEnabledRef.current = true;
      setMusicEnabled(true);
      if (volumeRef.current <= 0) {
        volumeRef.current = 0.25;
        setVolume(0.25);
      }
      setTimeout(() => void tryPlayAudio(), 20);
    } else if (!isAudioActive) {
      if (volumeRef.current <= 0) {
        volumeRef.current = 0.25;
        setVolume(0.25);
      }
      void tryPlayAudio();
    } else {
      musicEnabledRef.current = false;
      setMusicEnabled(false);
      if (audio && !audio.paused) {
        audio.pause();
      }
      setIsAudioActive(false);
    }
  };

  return (
    <>
      <audio
        ref={audioRef}
        src={AUDIO_SRC}
        loop
        preload="metadata"
        style={{ display: 'none' }}
      />

      {fireworksEnabled && (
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

      {/* Widget discreto abajo a la izquierda: Fuegos Artificiales + Música Año Nuevo */}
      <div
        role="region"
        aria-label="Controles de Año Nuevo"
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
          background: 'rgba(18, 12, 32, 0.88)',
          backdropFilter: 'blur(10px)',
          border: '1.5px solid rgba(250, 204, 21, 0.35)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.48)',
          color: '#f8fafc',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <button
          type="button"
          onClick={() => setFireworksEnabled((prev) => !prev)}
          title={fireworksEnabled ? 'Desactivar fuegos artificiales' : 'Activar fuegos artificiales'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '5px 10px',
            borderRadius: '999px',
            border: fireworksEnabled
              ? '1px solid rgba(250, 204, 21, 0.6)'
              : '1px solid rgba(255, 255, 255, 0.12)',
            background: fireworksEnabled ? 'rgba(250, 204, 21, 0.2)' : 'rgba(255, 255, 255, 0.05)',
            color: fireworksEnabled ? '#fde047' : 'rgba(255, 255, 255, 0.55)',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            transition: 'all 0.18s ease',
          }}
        >
          <Sparkles size={14} />
          <span>Fuegos</span>
        </button>

        <span style={{ width: '1px', height: '18px', background: 'rgba(255,255,255,0.12)' }} />

        <button
          type="button"
          onClick={handleToggleMusic}
          title={
            !musicEnabled
              ? 'Reproducir "Un Año Más" - La Sonora de Tommy Rey'
              : isAudioActive
              ? 'Silenciar "Un Año Más"'
              : 'Reproducir "Un Año Más" - La Sonora de Tommy Rey'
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
                ? '1px solid rgba(244, 114, 182, 0.6)'
                : '1px solid rgba(255, 255, 255, 0.12)',
            background:
              musicEnabled && volume > 0 ? 'rgba(236, 72, 153, 0.24)' : 'rgba(255, 255, 255, 0.05)',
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
            volumeRef.current = val;
            setVolume(val);
            if (val > 0 && (!musicEnabled || audioRef.current?.paused)) {
              musicEnabledRef.current = true;
              setMusicEnabled(true);
              setTimeout(() => void tryPlayAudio(), 20);
            } else if (val === 0 && audioRef.current && !audioRef.current.paused) {
              audioRef.current.pause();
            }
          }}
          aria-label="Volumen de música de Año Nuevo (Un Año Más)"
          title={`Un Año Más — Volumen: ${Math.round((musicEnabled ? volume : 0) * 100)}%`}
          style={{
            width: '64px',
            accentColor: '#facc15',
            cursor: 'pointer',
          }}
        />
      </div>
    </>
  );
};

export default NewYearOverlay;
