import React, { useEffect, useState, useCallback } from 'react';
import { X, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';

const POPUP_SLUG = 'emergente-inicial';
const POPUP_TIPO = 'welcome_popup';
const SESSION_KEY = 'tokkii_welcome_popup_seen_v1';

interface PopupConfig {
  enabled: boolean;
  showWeb: boolean;
  showVisor: boolean;
  badge: string;
  title: string;
  subtitle: string;
  message: string;
  signature: string;
  buttonText: string;
  imageUrl: string;
}

const DEFAULT_POPUP_CONFIG: PopupConfig = {
  enabled: true,
  showWeb: true,
  showVisor: true,
  badge: '🎄✨ ESPECIAL DE FIN DE AÑO',
  title: '¡Felices Fiestas y Próspero Año Nuevo!',
  subtitle: 'Un abrazo gigante para toda la comunidad EvilTokkii',
  message:
    'Esperamos de corazón que hayan pasado unas navidades llenas de paz, risas y buenos momentos junto a sus seres queridos.\n\nGracias por acompañarnos en cada stream, cada partida, cada locura del chat y por hacer de esta comunidad un lugar tan especial durante todo el año.\n\nQue este nuevo año que comienza llegue cargado de salud, alegría, metas cumplidas y muchísimas noches inolvidables juntos. ¡Brindemos por todo lo que viene!',
  signature: 'Con muchísimo cariño, EvilTokkii y todo el equipo 🎆',
  buttonText: '¡Feliz Año Nuevo! ✨',
  imageUrl: '',
};

const parsePopupRow = (row: any): PopupConfig => {
  const meta = row?.normas && typeof row.normas === 'object' && !Array.isArray(row.normas)
    ? row.normas
    : {};
  return {
    enabled: row?.estado === 'activo',
    showWeb: meta.showWeb !== false,
    showVisor: meta.showVisor !== false,
    badge: typeof meta.badge === 'string' && meta.badge.trim() ? meta.badge : DEFAULT_POPUP_CONFIG.badge,
    title: typeof row?.titulo === 'string' && row.titulo.trim() ? row.titulo : DEFAULT_POPUP_CONFIG.title,
    subtitle: typeof row?.descripcion === 'string' ? row.descripcion : DEFAULT_POPUP_CONFIG.subtitle,
    message: typeof row?.detalles === 'string' && row.detalles.trim() ? row.detalles : DEFAULT_POPUP_CONFIG.message,
    signature: typeof row?.fecha === 'string' ? row.fecha : DEFAULT_POPUP_CONFIG.signature,
    buttonText: typeof row?.premios === 'string' && row.premios.trim() ? row.premios : DEFAULT_POPUP_CONFIG.buttonText,
    imageUrl: typeof row?.imagen === 'string' ? row.imagen.trim() : '',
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
    // Solo mostrar una vez por sesión/apertura de la web (no reaparece al cambiar de pestaña/ruta)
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

        if (error) {
          console.warn('No se pudo cargar emergente inicial:', error.message);
          setConfig(DEFAULT_POPUP_CONFIG);
          setIsOpen(true);
          return;
        }

        if (!data) {
          // Si aún no ha sido guardado en el Builder, usar saludo festivo por defecto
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
      aria-labelledby="welcome-popup-title"
      onClick={handleClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10050,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
        background: 'rgba(10, 4, 22, 0.78)',
        backdropFilter: 'blur(8px)',
        animation: 'tkWelcomeFade 0.25s ease-out',
      }}
    >
      <style>{`
        @keyframes tkWelcomeFade {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes tkWelcomePop {
          from { opacity: 0; transform: translateY(18px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '580px',
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: '26px',
          background: 'linear-gradient(160deg, #2b1452 0%, #180d2f 65%, #120826 100%)',
          border: '3.5px solid #000000',
          boxShadow: '10px 10px 0 #000000, 0 0 50px rgba(255, 221, 0, 0.22)',
          padding: '2.1rem 2rem 1.85rem',
          color: '#ffffff',
          animation: 'tkWelcomePop 0.32s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Franja decorativa superior arcade */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '6px',
            background: 'linear-gradient(90deg, var(--yellow, #ffdd00), var(--hot-pink, #ff2e93), var(--cyan, #00e5ff), var(--yellow, #ffdd00))',
          }}
        />

        {/* Botón cerrar (X) */}
        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar mensaje"
          style={{
            position: 'absolute',
            top: '16px',
            right: '16px',
            width: '38px',
            height: '38px',
            borderRadius: '12px',
            background: '#180d2f',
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
          <X size={18} />
        </button>

        {/* Badge */}
        {config.badge && (
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.9rem' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                borderRadius: '999px',
                background: 'var(--yellow, #ffdd00)',
                color: '#120826',
                fontFamily: 'var(--font-display, "Bungee", sans-serif)',
                fontSize: '0.72rem',
                fontWeight: 900,
                letterSpacing: '0.06em',
                border: '2px solid #000000',
                boxShadow: '3px 3px 0 #000000',
              }}
            >
              {config.badge}
            </span>
          </div>
        )}

        {/* Imagen opcional */}
        {config.imageUrl && (
          <div
            style={{
              marginBottom: '1.1rem',
              borderRadius: '16px',
              overflow: 'hidden',
              border: '3px solid #000000',
              boxShadow: '4px 4px 0 #000000',
              maxHeight: '200px',
            }}
          >
            <img
              src={config.imageUrl}
              alt={config.title}
              style={{ width: '100%', height: '100%', maxHeight: '200px', objectFit: 'cover', display: 'block' }}
            />
          </div>
        )}

        {/* Título */}
        <h2
          id="welcome-popup-title"
          style={{
            margin: 0,
            textAlign: 'center',
            fontFamily: 'var(--font-display, "Bungee", sans-serif)',
            fontSize: 'clamp(1.35rem, 3.6vw, 1.85rem)',
            lineHeight: 1.2,
            color: 'var(--yellow, #ffdd00)',
            textShadow: '3px 3px 0 #000000',
          }}
        >
          {config.title}
        </h2>

        {/* Subtítulo */}
        {config.subtitle && (
          <p
            style={{
              margin: '0.6rem 0 1.25rem',
              textAlign: 'center',
              fontSize: '0.95rem',
              fontWeight: 700,
              color: 'var(--cyan, #00e5ff)',
            }}
          >
            {config.subtitle}
          </p>
        )}

        {/* Cuerpo emocional */}
        <div
          style={{
            background: 'rgba(12, 6, 26, 0.72)',
            border: '2.5px solid #000000',
            borderRadius: '18px',
            padding: '1.2rem 1.35rem',
            boxShadow: 'inset 0 2px 12px rgba(0, 0, 0, 0.45)',
            color: 'rgba(255, 255, 255, 0.94)',
            fontSize: '0.98rem',
            lineHeight: 1.68,
            whiteSpace: 'pre-line',
            textAlign: 'center',
          }}
        >
          {config.message}
        </div>

        {/* Firma */}
        {config.signature && (
          <p
            style={{
              margin: '1.1rem 0 1.3rem',
              textAlign: 'center',
              fontWeight: 800,
              fontSize: '0.95rem',
              color: '#fbcfe8',
            }}
          >
            {config.signature}
          </p>
        )}

        {/* Botón principal */}
        <button
          type="button"
          onClick={handleClose}
          style={{
            width: '100%',
            padding: '0.95rem 1.5rem',
            borderRadius: '16px',
            border: '3px solid #000000',
            boxShadow: '4px 4px 0 #000000',
            background: 'linear-gradient(135deg, #ffdd00 0%, #ff9900 100%)',
            color: '#160a2b',
            fontFamily: 'var(--font-display, "Bungee", sans-serif)',
            fontSize: '1rem',
            fontWeight: 900,
            letterSpacing: '0.04em',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            transition: 'transform 0.15s ease',
          }}
        >
          <Sparkles size={18} />
          <span>{config.buttonText}</span>
        </button>
      </div>
    </div>
  );
};

export default WelcomePopupModal;
