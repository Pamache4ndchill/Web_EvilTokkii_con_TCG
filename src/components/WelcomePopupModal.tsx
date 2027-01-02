import React, { useEffect, useState, useCallback } from 'react';
import { X, ExternalLink, Tv } from 'lucide-react';
import { supabase } from '../lib/supabase';

const POPUP_SLUG = 'emergente-inicial';
const POPUP_TIPO = 'welcome_popup';
const SESSION_KEY = 'tokkii_welcome_popup_tokkithon_verano_v1';
const TWITCH_CHANNEL_URL = 'https://www.twitch.tv/eviltokkii';
const SUMMER_PRESET_VERSION = 'tokkithon-verano-2027';
const DEFAULT_IMAGE_URL = `${import.meta.env.BASE_URL}Tokkiton_Enero.png`;

interface PopupConfig {
  enabled: boolean;
  showWeb: boolean;
  showVisor: boolean;
  imageUrl: string;
  message: string;
  buttonText: string;
  buttonUrl: string;
}

const DEFAULT_POPUP_CONFIG: PopupConfig = {
  enabled: true,
  showWeb: true,
  showVisor: true,
  imageUrl: DEFAULT_IMAGE_URL,
  message: 'No te pierdas el evento TOKKITHON DE VERANO disponible en los directos de Twitch.',
  buttonText: 'Ir al canal de Twitch',
  buttonUrl: TWITCH_CHANNEL_URL,
};

const parsePopupRow = (row: any): PopupConfig => {
  const meta =
    row?.normas && typeof row.normas === 'object' && !Array.isArray(row.normas)
      ? row.normas
      : {};

  // Si la fila en Supabase aún corresponde al mensaje antiguo de Año Nuevo,
  // respetar el switch maestro (enabled / showWeb) pero mostrar el contenido del Tokkithon de Verano.
  if (meta.presetVersion !== SUMMER_PRESET_VERSION) {
    return {
      ...DEFAULT_POPUP_CONFIG,
      enabled: row?.estado === 'activo',
      showWeb: meta.showWeb !== false,
      showVisor: meta.showVisor !== false,
    };
  }

  return {
    enabled: row?.estado === 'activo',
    showWeb: meta.showWeb !== false,
    showVisor: meta.showVisor !== false,
    imageUrl:
      typeof row?.imagen === 'string' && row.imagen.trim()
        ? row.imagen.trim()
        : DEFAULT_POPUP_CONFIG.imageUrl,
    message:
      typeof row?.detalles === 'string' && row.detalles.trim()
        ? row.detalles.trim()
        : DEFAULT_POPUP_CONFIG.message,
    buttonText:
      typeof row?.premios === 'string' && row.premios.trim()
        ? row.premios.trim()
        : DEFAULT_POPUP_CONFIG.buttonText,
    buttonUrl:
      typeof meta.buttonUrl === 'string' && meta.buttonUrl.trim()
        ? meta.buttonUrl.trim()
        : DEFAULT_POPUP_CONFIG.buttonUrl,
  };
};

const WelcomePopupModal: React.FC = () => {
  const [config, setConfig] = useState<PopupConfig | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch {}
  }, []);

  useEffect(() => {
    // Mostrar solo una vez al abrir la web (no reaparece al cambiar de pestaña/ruta)
    try {
      if (sessionStorage.getItem(SESSION_KEY) === '1') {
        return;
      }
    } catch {}

    let cancelled = false;

    const loadPopup = async () => {
      try {
        const { data, error } = await supabase
          .from('content_items')
          .select('id,tipo,slug,titulo,descripcion,detalles,fecha,imagen,estado,premios,normas')
          .eq('tipo', POPUP_TIPO)
          .eq('slug', POPUP_SLUG)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (cancelled) return;

        if (error || !data) {
          setConfig(DEFAULT_POPUP_CONFIG);
          setIsOpen(true);
          return;
        }

        const parsed = parsePopupRow(data);
        if (parsed.enabled && parsed.showWeb) {
          setConfig(parsed);
          setIsOpen(true);
        }
      } catch {
        if (!cancelled) {
          setConfig(DEFAULT_POPUP_CONFIG);
          setIsOpen(true);
        }
      }
    };

    void loadPopup();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen || !config) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tokkithon de Verano"
      onClick={handleClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10050,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        background: 'rgba(8, 12, 28, 0.8)',
        backdropFilter: 'blur(8px)',
        animation: 'tkSummerFade 0.25s ease-out',
      }}
    >
      <style>{`
        @keyframes tkSummerFade {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes tkSummerPop {
          from { opacity: 0; transform: translateY(18px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '720px',
          maxHeight: '92vh',
          overflowY: 'auto',
          overflowX: 'hidden',
          borderRadius: '26px',
          background: 'linear-gradient(165deg, #2b1452 0%, #16153a 58%, #0f2744 100%)',
          border: '3.5px solid #000000',
          boxShadow: '10px 10px 0 #000000, 0 0 55px rgba(56, 232, 255, 0.22)',
          color: '#ffffff',
          animation: 'tkSummerPop 0.32s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Franja superior tropical arcade */}
        <div
          aria-hidden="true"
          style={{
            height: '6px',
            background: 'linear-gradient(90deg, #ffdd00, #ff4fa3, #00e5ff, #ffdd00)',
          }}
        />

        {/* Botón cerrar (X) */}
        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar ventana emergente"
          style={{
            position: 'absolute',
            top: '16px',
            right: '16px',
            zIndex: 10,
            width: '40px',
            height: '40px',
            borderRadius: '12px',
            background: 'rgba(18, 10, 36, 0.88)',
            border: '2.5px solid #000000',
            boxShadow: '3px 3px 0 #000000',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            transition: 'transform 0.15s ease',
          }}
        >
          <X size={20} />
        </button>

        {/* Imagen principal Tokkithon de Verano */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            background: '#0f172a',
            borderBottom: '3.5px solid #000000',
          }}
        >
          <img
            src={config.imageUrl}
            alt="Tokkithon de Verano — EvilTokkii"
            style={{
              width: '100%',
              height: 'auto',
              display: 'block',
              objectFit: 'contain',
              maxHeight: '62vh',
            }}
          />
        </div>

        {/* Texto destacado + botón de Twitch */}
        <div
          style={{
            padding: '1.35rem 1.5rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1.1rem',
            textAlign: 'center',
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: 'clamp(1.05rem, 2.6vw, 1.28rem)',
              fontWeight: 900,
              lineHeight: 1.4,
              color: '#ffe066',
              textShadow: '2px 2px 0 #000000',
              fontFamily: 'var(--font-body, "Fredoka", "Outfit", sans-serif)',
              letterSpacing: '0.01em',
            }}
          >
            {config.message}
          </p>

          <a
            href={config.buttonUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleClose}
            style={{
              width: '100%',
              maxWidth: '340px',
              padding: '0.92rem 1.5rem',
              borderRadius: '16px',
              border: '3px solid #000000',
              boxShadow: '4px 4px 0 #000000',
              background: 'linear-gradient(135deg, #9146ff 0%, #c026d3 55%, #ff4fa3 100%)',
              color: '#ffffff',
              fontFamily: 'var(--font-display, "Bungee", sans-serif)',
              fontSize: '0.95rem',
              fontWeight: 900,
              letterSpacing: '0.04em',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '9px',
              cursor: 'pointer',
              transition: 'transform 0.15s ease, filter 0.15s ease',
            }}
          >
            <Tv size={18} />
            <span>{config.buttonText}</span>
            <ExternalLink size={16} />
          </a>
        </div>
      </div>
    </div>
  );
};

export default WelcomePopupModal;
