import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Sun, Volume2, VolumeX } from 'lucide-react';

// ============================================================================
// MOTOR DE MÚSICA ESTILO CARIBE / CALYPSO TROPICAL (Web Audio API)
// 100% original y libre de copyright — 112 BPM en Do mayor (soleado y alegre).
// Incluye:
//  - Steel Drum (Steelpan) caribeño brillante como melodía principal
//  - Marimba tropical de apoyo armónico
//  - Guitarra / ukelele en contratiempo ("skank" isleño)
//  - Bajo cálido sincopado tipo calypso/reggae
//  - Percusión caribeña: bombo suave, congas, maracas/shaker y clave tropical
// ============================================================================

const NOTE_FREQ: Record<string, number> = {
  C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.00, A2: 110.00, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
  C6: 1046.50, D6: 1174.66, E6: 1318.51,
};

interface ChordDef {
  bass: [string, string, string];
  skank: string[];
  marimba: [string, string];
}

// 16 compases alegres de playa (Sección A: C-F-G-C-C-Am-F-G | Sección B: F-G-C-Am-F-G-C-G7)
const PROGRESSION: ChordDef[] = [
  // Sección A — Brisa caribeña
  { bass: ['C2', 'G2', 'E2'], skank: ['C4', 'E4', 'G4'], marimba: ['E4', 'G4'] },
  { bass: ['F2', 'C3', 'A2'], skank: ['C4', 'F4', 'A4'], marimba: ['F4', 'A4'] },
  { bass: ['G2', 'D3', 'B2'], skank: ['D4', 'G4', 'B4'], marimba: ['G4', 'B4'] },
  { bass: ['C2', 'G2', 'E2'], skank: ['C4', 'E4', 'G4'], marimba: ['G4', 'E4'] },
  { bass: ['C2', 'G2', 'E2'], skank: ['E4', 'G4', 'C5'], marimba: ['E4', 'C5'] },
  { bass: ['A2', 'E2', 'C3'], skank: ['C4', 'E4', 'A4'], marimba: ['E4', 'A4'] },
  { bass: ['F2', 'C3', 'A2'], skank: ['C4', 'F4', 'A4'], marimba: ['A4', 'F4'] },
  { bass: ['G2', 'D3', 'B2'], skank: ['B3', 'D4', 'F4', 'G4'], marimba: ['D4', 'G4'] },

  // Sección B — Fiesta en la playa (coro luminoso)
  { bass: ['F2', 'C3', 'A2'], skank: ['C4', 'F4', 'A4'], marimba: ['F4', 'C5'] },
  { bass: ['G2', 'D3', 'B2'], skank: ['D4', 'G4', 'B4'], marimba: ['G4', 'D5'] },
  { bass: ['C2', 'G2', 'E2'], skank: ['E4', 'G4', 'C5'], marimba: ['G4', 'C5'] },
  { bass: ['A2', 'E2', 'C3'], skank: ['C4', 'E4', 'A4'], marimba: ['A4', 'E4'] },
  { bass: ['F2', 'C3', 'A2'], skank: ['C4', 'F4', 'A4'], marimba: ['A4', 'C5'] },
  { bass: ['G2', 'D3', 'B2'], skank: ['D4', 'G4', 'B4'], marimba: ['B4', 'D5'] },
  { bass: ['C2', 'G2', 'E2'], skank: ['E4', 'G4', 'C5'], marimba: ['C5', 'G4'] },
  { bass: ['G2', 'D3', 'F2'], skank: ['B3', 'D4', 'F4', 'G4'], marimba: ['F4', 'D4'] },
];

// Melodía principal en Steel Drum (16 semicorcheas por compás)
const STEELPAN_BARS: (string | null)[][] = [
  // Sección A
  ['G5', null, null, 'E5', null, 'G5', 'A5', null, 'G5', null, 'E5', null, 'C5', null, null, null],
  ['A5', null, null, 'F5', null, 'A5', 'C6', null, 'A5', null, 'F5', null, 'C5', null, 'D5', null],
  ['G5', null, 'B5', null, 'D6', null, 'B5', null, 'G5', null, 'F5', null, 'D5', null, null, null],
  ['E5', null, 'G5', null, 'C6', null, 'G5', null, 'E5', null, null, null, 'D5', null, 'E5', null],
  ['G5', null, null, 'E5', null, 'G5', 'C6', null, 'B5', null, 'A5', null, 'G5', null, null, null],
  ['E5', null, null, 'C5', null, 'E5', 'A5', null, 'G5', null, 'F5', null, 'E5', null, null, null],
  ['F5', null, 'A5', null, 'C6', null, 'A5', null, 'G5', null, 'F5', null, 'E5', null, 'D5', null],
  ['D5', null, 'G5', null, 'B5', null, 'A5', null, 'G5', null, null, null, 'F5', null, 'E5', 'D5'],

  // Sección B — Coro isleño con saltos alegres
  ['C6', null, null, 'A5', null, 'F5', 'A5', null, 'C6', null, 'A5', null, 'F5', null, null, null],
  ['D6', null, null, 'B5', null, 'G5', 'B5', null, 'D6', null, 'B5', null, 'G5', null, 'A5', null],
  ['E6', null, 'D6', null, 'C6', null, 'G5', null, 'E5', null, 'G5', null, 'C6', null, null, null],
  ['C6', null, 'B5', null, 'A5', null, 'E5', null, 'C5', null, 'E5', null, 'A5', null, null, null],
  ['F5', null, 'A5', null, 'C6', null, 'D6', null, 'C6', null, 'A5', null, 'F5', null, null, null],
  ['G5', null, 'B5', null, 'D6', null, 'E6', null, 'D6', null, 'B5', null, 'G5', null, null, null],
  ['C6', null, null, 'G5', null, 'E5', 'G5', null, 'C6', null, 'B5', null, 'A5', null, 'G5', null],
  ['B5', null, 'A5', null, 'G5', null, 'F5', null, 'E5', null, 'D5', null, 'G5', null, null, null],
];

const STORAGE_FX_KEY = 'tokkii_summer_fx_v1';
const STORAGE_MUSIC_KEY = 'tokkii_summer_music_v1';
const STORAGE_VOL_KEY = 'tokkii_summer_vol_v1';

// Paleta de flores de hibisco y verano (a juego con Tokkiton_Enero.png)
const PETAL_COLORS = [
  { main: '#FF4FA3', light: '#FFB3D9', center: '#FFE066' }, // Hibisco magenta
  { main: '#FF6B8A', light: '#FFC2D1', center: '#FFF3B0' }, // Coral tropical
  { main: '#FFD166', light: '#FFF3B0', center: '#FF758F' }, // Flor solar dorada
  { main: '#FF85C0', light: '#FFE0F0', center: '#FFDD00' }, // Rosa playa
  { main: '#38E8FF', light: '#D1FAFF', center: '#FFFFFF' }, // Estrella/destello turquesa
];

interface TropicalPetal {
  x: number;
  y: number;
  size: number;
  speedY: number;
  speedX: number;
  rotation: number;
  rotSpeed: number;
  swayPhase: number;
  swaySpeed: number;
  swayAmp: number;
  alpha: number;
  isFlower: boolean; // Algunas son flores de hibisco completas, otras pétalos
  palette: { main: string; light: string; center: string };
}

interface SeaBubble {
  x: number;
  y: number;
  r: number;
  speedY: number;
  wobblePhase: number;
  wobbleSpeed: number;
  alpha: number;
  hue: number;
}

interface SunSparkle {
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
  color: string;
}

const SummerOverlay: React.FC = () => {
  const [fxEnabled, setFxEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_FX_KEY);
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
      const parsed = saved ? parseFloat(saved) : 0.24;
      return isNaN(parsed) ? 0.24 : Math.max(0, Math.min(1, parsed));
    } catch {
      return 0.24;
    }
  });

  const [isAudioActive, setIsAudioActive] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);
  const schedulerTimerRef = useRef<number | null>(null);
  const nextNoteTimeRef = useRef<number>(0);
  const currentStepRef = useRef<number>(0);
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
        musicEnabled ? volume * 0.44 : 0,
        audioCtxRef.current.currentTime,
        0.06
      );
    }
  }, [volume, musicEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FX_KEY, String(fxEnabled));
    } catch {}
  }, [fxEnabled]);

  // --------------------------------------------------------------------------
  // 1. ANIMACIÓN DE VERANO TROPICAL EN CANVAS (60fps, ligera y sin tapar la web)
  //    - Rayos de sol cálidos y suaves desde la esquina superior izquierda
  //    - Flores de hibisco y pétalos rosados/dorados meciendo en la brisa
  //    - Burbujas iridiscentes de mar subiendo suavemente
  //    - Destellos dorados de sol
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!fxEnabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const petalCount = Math.min(28, Math.max(16, Math.floor(width / 55)));
    const bubbleCount = Math.min(22, Math.max(12, Math.floor(width / 75)));
    const sparkleCount = Math.min(28, Math.max(14, Math.floor(width / 60)));

    const createPetal = (randomY = false): TropicalPetal => {
      const palette = PETAL_COLORS[Math.floor(Math.random() * 4)]; // 0..3 son flores cálidas
      const isFlower = Math.random() < 0.38;
      return {
        x: Math.random() * (width + 120) - 60,
        y: randomY ? Math.random() * height : -30 - Math.random() * 60,
        size: isFlower ? 7.5 + Math.random() * 6.5 : 5.5 + Math.random() * 5,
        speedY: 0.45 + Math.random() * 0.72,
        speedX: 0.25 + Math.random() * 0.45,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.028,
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: 0.014 + Math.random() * 0.016,
        swayAmp: 0.55 + Math.random() * 0.8,
        alpha: isFlower ? 0.58 + Math.random() * 0.3 : 0.48 + Math.random() * 0.34,
        isFlower,
        palette,
      };
    };

    const createBubble = (randomY = false): SeaBubble => ({
      x: Math.random() * width,
      y: randomY ? Math.random() * height : height + 15 + Math.random() * 80,
      r: 4 + Math.random() * 11,
      speedY: 0.42 + Math.random() * 0.78,
      wobblePhase: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.018 + Math.random() * 0.02,
      alpha: 0.26 + Math.random() * 0.34,
      hue: Math.random() < 0.5 ? 185 : Math.random() < 0.75 ? 325 : 48, // Turquesa, rosa, dorado
    });

    const createSparkle = (): SunSparkle => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 1.6 + Math.random() * 2.8,
      phase: Math.random() * Math.PI * 2,
      speed: 0.022 + Math.random() * 0.03,
      color: Math.random() < 0.65 ? '#FFE066' : Math.random() < 0.85 ? '#7DF9FF' : '#FFB3D9',
    });

    const petals: TropicalPetal[] = Array.from({ length: petalCount }, () => createPetal(true));
    const bubbles: SeaBubble[] = Array.from({ length: bubbleCount }, () => createBubble(true));
    const sparkles: SunSparkle[] = Array.from({ length: sparkleCount }, () => createSparkle());

    const drawHibiscus = (p: TropicalPetal) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = p.alpha;

      const s = p.size;
      // 5 pétalos suaves de hibisco
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI * 2) / 5);
        const grad = ctx.createRadialGradient(0, -s * 0.25, s * 0.08, 0, -s * 0.65, s * 0.85);
        grad.addColorStop(0, p.palette.light);
        grad.addColorStop(1, p.palette.main);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.58, s * 0.42, s * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // Centro dorado del hibisco
      ctx.fillStyle = p.palette.center;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawPetal = (p: TropicalPetal) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      // Efecto sutil de giro 3D al caer con la brisa
      const flip = 0.55 + 0.45 * Math.abs(Math.sin(p.swayPhase * 1.4));
      ctx.scale(1, flip);
      ctx.globalAlpha = p.alpha;

      const grad = ctx.createLinearGradient(-p.size, 0, p.size, 0);
      grad.addColorStop(0, p.palette.main);
      grad.addColorStop(1, p.palette.light);
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(0, -p.size);
      ctx.bezierCurveTo(p.size * 0.9, -p.size * 0.4, p.size * 0.75, p.size * 0.85, 0, p.size);
      ctx.bezierCurveTo(-p.size * 0.75, p.size * 0.85, -p.size * 0.9, -p.size * 0.4, 0, -p.size);
      ctx.fill();
      ctx.restore();
    };

    const drawBubble = (b: SeaBubble) => {
      ctx.save();
      ctx.globalAlpha = b.alpha;

      const grad = ctx.createRadialGradient(
        b.x - b.r * 0.32,
        b.y - b.r * 0.32,
        b.r * 0.08,
        b.x,
        b.y,
        b.r
      );
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.75)');
      grad.addColorStop(0.55, `hsla(${b.hue}, 95%, 78%, 0.14)`);
      grad.addColorStop(0.92, `hsla(${b.hue}, 95%, 72%, 0.45)`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0.05)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();

      // Reflejo curvo superior tipo burbuja de playa
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = Math.max(0.8, b.r * 0.11);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 0.68, Math.PI * 1.12, Math.PI * 1.48);
      ctx.stroke();

      ctx.restore();
    };

    const drawSunCornerGlow = (timeSec: number) => {
      const pulse = 0.88 + Math.sin(timeSec * 0.7) * 0.12;
      const diag = Math.hypot(width, height);
      const isMobile = width < 640;
      const isTablet = width >= 640 && width < 1024;
      const isPortrait = height > width;

      // Posición proporcional del sol en la esquina superior izquierda
      const sunX = isMobile ? width * 0.04 : width * 0.06;
      const sunY = -Math.min(width, height) * (isPortrait ? 0.035 : 0.055);

      // Radio del halo cálido y alcance de los rayos proporcionales a la pantalla
      const haloR = Math.min(diag * 0.42, Math.max(width, height) * 0.58);
      const rayLen = diag * (isMobile ? 0.88 : isTablet ? 0.82 : 0.78);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      // Resplandor solar cálido suave en la esquina
      const sunGrad = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, haloR);
      sunGrad.addColorStop(0, `rgba(255, 232, 130, ${0.24 * pulse})`);
      sunGrad.addColorStop(0.32, `rgba(255, 190, 85, ${0.1 * pulse})`);
      sunGrad.addColorStop(0.68, `rgba(0, 229, 255, ${0.035 * pulse})`);
      sunGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, width, height);

      // Rayos cónicos adaptativos: apuntan siempre hacia la diagonal real de cada pantalla
      ctx.translate(sunX, sunY);
      const targetAngle = Math.atan2(height * 0.58 - sunY, width * 0.58 - sunX);
      const rays = isMobile ? 4 : 5;
      const fanSpread = isPortrait ? 0.68 : 0.92; // apertura total del abanico en radianes
      const rayHalfAngle = isMobile ? 0.042 : isTablet ? 0.038 : 0.034; // grosor angular constante
      const rayHalfWidth = rayLen * Math.tan(rayHalfAngle);
      const rayIntensity = isMobile ? 0.068 : 0.082;

      for (let i = 0; i < rays; i++) {
        const t = rays > 1 ? i / (rays - 1) - 0.5 : 0; // -0.5 .. +0.5
        const sway = Math.sin(timeSec * 0.25 + i * 1.1) * 0.025;
        const angle = targetAngle + t * fanSpread + sway;
        // Rayos centrales levemente más largos que los de los bordes
        const len = rayLen * (0.86 + (1 - Math.abs(t) * 1.6) * 0.16);
        const w = rayHalfWidth * (len / rayLen);

        ctx.save();
        ctx.rotate(angle);
        const rayGrad = ctx.createLinearGradient(0, 0, len, 0);
        rayGrad.addColorStop(0, `rgba(255, 243, 176, ${rayIntensity * pulse})`);
        rayGrad.addColorStop(0.55, `rgba(255, 224, 130, ${rayIntensity * 0.36 * pulse})`);
        rayGrad.addColorStop(1, 'rgba(255, 243, 176, 0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, -w);
        ctx.lineTo(len, w);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    };

    const drawSparkle = (s: SunSparkle) => {
      const glow = Math.pow(Math.max(0, Math.sin(s.phase)), 3);
      if (glow < 0.05) return;

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.globalAlpha = glow * 0.72;
      ctx.fillStyle = s.color;

      // Estrellita de 4 puntas (destello solar)
      const r = s.size * (0.7 + glow * 0.9);
      const inner = r * 0.24;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : inner;
        const a = (i * Math.PI) / 4;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const render = (now: number) => {
      const timeSec = now * 0.001;
      ctx.clearRect(0, 0, width, height);

      // 1. Rayos suaves de sol en la esquina
      drawSunCornerGlow(timeSec);

      // 2. Destellos dorados/turquesa
      for (const s of sparkles) {
        s.phase += s.speed;
        if (s.phase > Math.PI * 2) {
          s.phase -= Math.PI * 2;
          s.x = Math.random() * width;
          s.y = Math.random() * height;
        }
        drawSparkle(s);
      }

      // 3. Burbujas iridiscentes de brisa marina
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        b.wobblePhase += b.wobbleSpeed;
        b.y -= b.speedY;
        b.x += Math.sin(b.wobblePhase) * 0.48;

        if (b.y < -b.r * 2) {
          bubbles[i] = createBubble(false);
          continue;
        }
        drawBubble(b);
      }

      // 4. Flores de hibisco y pétalos cayendo con la brisa de verano
      for (let i = 0; i < petals.length; i++) {
        const p = petals[i];
        p.swayPhase += p.swaySpeed;
        p.y += p.speedY;
        p.x += p.speedX + Math.sin(p.swayPhase) * p.swayAmp;
        p.rotation += p.rotSpeed;

        if (p.y > height + 36 || p.x > width + 80) {
          petals[i] = createPetal(false);
          continue;
        }
        if (p.isFlower) {
          drawHibiscus(p);
        } else {
          drawPetal(p);
        }
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
    };
  }, [fxEnabled]);

  // --------------------------------------------------------------------------
  // 2. MOTOR DE MÚSICA ESTILO CARIBE (Lookahead Scheduler Web Audio API)
  // --------------------------------------------------------------------------
  const stopScheduler = useCallback(() => {
    if (schedulerTimerRef.current !== null) {
      window.clearInterval(schedulerTimerRef.current);
      schedulerTimerRef.current = null;
    }
  }, []);

  const ensureNoiseBuffer = useCallback((ctx: AudioContext) => {
    if (noiseBufferRef.current) return noiseBufferRef.current;
    const length = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBufferRef.current = buffer;
    return buffer;
  }, []);

  // Bombo cálido isleño
  const triggerKick = useCallback((ctx: AudioContext, master: GainNode, time: number, gainAmt = 0.48) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128, time);
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.11);

    gain.gain.setValueAtTime(gainAmt, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);

    osc.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + 0.2);
  }, []);

  // Maraca / Shaker caribeño continuo
  const triggerShaker = useCallback((ctx: AudioContext, master: GainNode, time: number, accent: boolean) => {
    const src = ctx.createBufferSource();
    src.buffer = ensureNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(accent ? 6200 : 7600, time);

    const gain = ctx.createGain();
    const dur = accent ? 0.075 : 0.04;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(accent ? 0.14 : 0.065, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(time);
    src.stop(time + dur + 0.01);
  }, [ensureNoiseBuffer]);

  // Conga / Bongo tropical
  const triggerConga = useCallback((ctx: AudioContext, master: GainNode, time: number, high: boolean) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = high ? 340 : 210;
    const endFreq = high ? 225 : 148;
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + 0.085);

    gain.gain.setValueAtTime(high ? 0.2 : 0.24, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

    osc.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + 0.15);
  }, []);

  // Clave caribeña de madera
  const triggerClave = useCallback((ctx: AudioContext, master: GainNode, time: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2150, time);
    osc.frequency.exponentialRampToValueAtTime(1750, time + 0.025);

    gain.gain.setValueAtTime(0.085, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);

    osc.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + 0.05);
  }, []);

  // Bajo cálido tipo calypso/reggae
  const triggerBass = useCallback((ctx: AudioContext, master: GainNode, time: number, noteName: string, dur: number) => {
    const freq = NOTE_FREQ[noteName];
    if (!freq) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(380, time);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.42, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }, []);

  // Guitarra / ukelele en contratiempo ("island skank")
  const triggerUkuleleSkank = useCallback((ctx: AudioContext, master: GainNode, time: number, notes: string[]) => {
    notes.forEach((n, idx) => {
      const freq = NOTE_FREQ[n];
      if (!freq) return;
      const t = time + idx * 0.008; // leve rasgueo humano
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, t);
      filter.Q.setValueAtTime(0.8, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }, []);

  // Marimba suave de fondo
  const triggerMarimba = useCallback((ctx: AudioContext, master: GainNode, time: number, noteName: string) => {
    const freq = NOTE_FREQ[noteName];
    if (!freq) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.11, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);

    osc.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + 0.2);
  }, []);

  // Steel Drum (Steelpan) caribeño brillante — protagonista tropical
  const triggerSteelpan = useCallback((ctx: AudioContext, master: GainNode, time: number, noteName: string, dur: number) => {
    const freq = NOTE_FREQ[noteName];
    if (!freq) return;

    const oscMain = ctx.createOscillator();
    const oscOctave = ctx.createOscillator();
    const oscFifth = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const octGain = ctx.createGain();
    const fifthGain = ctx.createGain();

    // Tímbrica clásica de tambor metálico caribeño (fundamental + octava afinada + armónico)
    oscMain.type = 'triangle';
    oscOctave.type = 'sine';
    oscFifth.type = 'sine';

    oscMain.frequency.setValueAtTime(freq, time);
    oscOctave.frequency.setValueAtTime(freq * 2.003, time);
    oscFifth.frequency.setValueAtTime(freq * 3.005, time);

    octGain.gain.setValueAtTime(0.32, time);
    fifthGain.gain.setValueAtTime(0.11, time);
    fifthGain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, time);
    filter.frequency.exponentialRampToValueAtTime(1400, time + Math.min(0.28, dur));

    const decay = Math.max(0.22, Math.min(0.55, dur * 1.1));
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(0.22, time + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, time + decay);

    oscMain.connect(filter);
    oscOctave.connect(octGain);
    octGain.connect(filter);
    oscFifth.connect(fifthGain);
    fifthGain.connect(filter);

    filter.connect(env);
    env.connect(master);

    const stopAt = time + decay + 0.02;
    oscMain.start(time);
    oscOctave.start(time);
    oscFifth.start(time);
    oscMain.stop(stopAt);
    oscOctave.stop(stopAt);
    oscFifth.stop(stopAt);
  }, []);

  const scheduleStep = useCallback((globalStep: number, time: number, stepSec: number) => {
    const ctx = audioCtxRef.current;
    const master = masterGainRef.current;
    if (!ctx || !master) return;

    const barIdx = Math.floor(globalStep / 16) % PROGRESSION.length;
    const step = globalStep % 16;
    const chord = PROGRESSION[barIdx];
    const leadRow = STEELPAN_BARS[barIdx];

    // 1. Shaker / maraca tropical en cada corchea (acentos en 2 y 4)
    if (step % 2 === 0) {
      triggerShaker(ctx, master, time, step === 4 || step === 12 || step === 2 || step === 10);
    } else if (step === 7 || step === 15) {
      triggerShaker(ctx, master, time, false);
    }

    // 2. Bombo isleño suave (1 y 3 + síncopa cada 2 compases)
    if (step === 0 || step === 8) {
      triggerKick(ctx, master, time, 0.46);
    } else if (barIdx % 2 === 1 && step === 14) {
      triggerKick(ctx, master, time, 0.28);
    }

    // 3. Congas calypso (patrón alegre sincopado)
    if (step === 3 || step === 11) triggerConga(ctx, master, time, true);
    if (step === 6 || step === 14) triggerConga(ctx, master, time, false);

    // 4. Clave tropical 3-2 suave
    if (barIdx % 2 === 0 && (step === 0 || step === 6 || step === 12)) {
      triggerClave(ctx, master, time);
    } else if (barIdx % 2 === 1 && (step === 4 || step === 8)) {
      triggerClave(ctx, master, time);
    }

    // 5. Bajo calypso sincopado
    if (step === 0) triggerBass(ctx, master, time, chord.bass[0], stepSec * 4.5);
    if (step === 6) triggerBass(ctx, master, time, chord.bass[1], stepSec * 3.0);
    if (step === 10) triggerBass(ctx, master, time, chord.bass[2], stepSec * 3.8);

    // 6. Ukelele / guitarra en contratiempo ("&" de cada pulso)
    if (step === 2 || step === 6 || step === 10 || step === 14) {
      triggerUkuleleSkank(ctx, master, time, chord.skank);
    }

    // 7. Marimba suave respondiendo en los espacios
    if (step === 4) triggerMarimba(ctx, master, time, chord.marimba[0]);
    if (step === 12) triggerMarimba(ctx, master, time, chord.marimba[1]);

    // 8. Steel Drum (Steelpan) caribeño principal
    const leadNote = leadRow[step];
    if (leadNote) {
      let lenSteps = 2;
      for (let k = step + 1; k < 16; k++) {
        if (leadRow[k] !== null) {
          lenSteps = Math.max(1, k - step);
          break;
        }
        lenSteps = Math.min(4, k - step + 1);
      }
      triggerSteelpan(ctx, master, time, leadNote, lenSteps * stepSec * 1.15);
    }
  }, [triggerBass, triggerClave, triggerConga, triggerKick, triggerMarimba, triggerShaker, triggerSteelpan, triggerUkuleleSkank]);

  const startScheduler = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!ctx || !musicEnabledRef.current) return;

    stopScheduler();
    const bpm = 112; // Alegre, soleado y relajado
    const stepSec = 60 / bpm / 4; // semicorchea (~134 ms)
    const scheduleAheadTime = 0.14;
    nextNoteTimeRef.current = Math.max(nextNoteTimeRef.current, ctx.currentTime + 0.04);

    schedulerTimerRef.current = window.setInterval(() => {
      if (!audioCtxRef.current || audioCtxRef.current.state !== 'running' || !musicEnabledRef.current) {
        return;
      }
      const now = audioCtxRef.current.currentTime;
      while (nextNoteTimeRef.current < now + scheduleAheadTime) {
        scheduleStep(currentStepRef.current, nextNoteTimeRef.current, stepSec);
        nextNoteTimeRef.current += stepSec;
        currentStepRef.current = (currentStepRef.current + 1) % (PROGRESSION.length * 16);
      }
    }, 30);
  }, [scheduleStep, stopScheduler]);

  const startAudioEngine = useCallback(async () => {
    if (!musicEnabledRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-16, ctx.currentTime);
        compressor.knee.setValueAtTime(18, ctx.currentTime);
        compressor.ratio.setValueAtTime(4, ctx.currentTime);
        compressor.attack.setValueAtTime(0.01, ctx.currentTime);
        compressor.release.setValueAtTime(0.18, ctx.currentTime);

        const master = ctx.createGain();
        master.gain.setValueAtTime(volumeRef.current * 0.44, ctx.currentTime);

        master.connect(compressor);
        compressor.connect(ctx.destination);

        audioCtxRef.current = ctx;
        masterGainRef.current = master;
      }
      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume();
      }
      if (audioCtxRef.current.state === 'running') {
        setIsAudioActive(true);
        nextNoteTimeRef.current = audioCtxRef.current.currentTime + 0.05;
        startScheduler();
      }
    } catch {
      // Esperar siguiente interacción del usuario
    }
  }, [startScheduler]);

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
      if (musicEnabledRef.current && schedulerTimerRef.current === null) {
        void startAudioEngine();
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
      setTimeout(() => void startAudioEngine(), 20);
    } else if (!isAudioActive) {
      void startAudioEngine();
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
      {fxEnabled && (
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

      {/* Widget discreto abajo a la izquierda: Verano + Música Caribe */}
      <div
        role="region"
        aria-label="Controles de Verano"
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
          background: 'rgba(18, 22, 42, 0.88)',
          backdropFilter: 'blur(10px)',
          border: '1.5px solid rgba(56, 232, 255, 0.42)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
          color: '#f8fafc',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        {/* Switch Animación de Verano */}
        <button
          type="button"
          onClick={() => setFxEnabled((prev) => !prev)}
          title={fxEnabled ? 'Desactivar efecto de verano' : 'Activar efecto de verano'}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '5px 10px',
            borderRadius: '999px',
            border: fxEnabled
              ? '1px solid rgba(255, 209, 102, 0.7)'
              : '1px solid rgba(255, 255, 255, 0.14)',
            background: fxEnabled ? 'rgba(255, 209, 102, 0.2)' : 'rgba(255, 255, 255, 0.05)',
            color: fxEnabled ? '#ffe066' : 'rgba(255, 255, 255, 0.55)',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
            transition: 'all 0.18s ease',
          }}
        >
          <Sun size={14} />
          <span>Verano</span>
        </button>

        <span style={{ width: '1px', height: '18px', background: 'rgba(255,255,255,0.14)' }} />

        {/* Botón Música Caribe + Volumen */}
        <button
          type="button"
          onClick={handleToggleMusic}
          title={
            !musicEnabled
              ? 'Activar música estilo Caribe'
              : isAudioActive
              ? 'Silenciar música estilo Caribe'
              : 'Reproducir música estilo Caribe'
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
                ? '1px solid rgba(255, 79, 163, 0.65)'
                : '1px solid rgba(255, 255, 255, 0.14)',
            background:
              musicEnabled && volume > 0 ? 'rgba(255, 79, 163, 0.24)' : 'rgba(255, 255, 255, 0.05)',
            color: musicEnabled && volume > 0 ? '#ffc2e2' : 'rgba(255, 255, 255, 0.5)',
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
              setTimeout(() => void startAudioEngine(), 20);
            }
          }}
          aria-label="Volumen de música estilo Caribe"
          title={`Música Caribe — Volumen: ${Math.round((musicEnabled ? volume : 0) * 100)}%`}
          style={{
            width: '64px',
            accentColor: '#38e8ff',
            cursor: 'pointer',
          }}
        />
      </div>
    </>
  );
};

export default SummerOverlay;
