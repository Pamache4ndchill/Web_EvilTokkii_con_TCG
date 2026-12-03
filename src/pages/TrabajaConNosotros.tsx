import React, { useState } from 'react';
import './TrabajaConNosotros.css';

const DISCORD_WEBHOOK_URL =
    'https://discord.com/api/webhooks/1577876057934008351/dJi35bEq6ZOL_YpuTUa-3YYusDnKDoRww61aB3wsjuJFRXxdUnwO7JPMN8G6MSoVsId2';

type RoleOption = 'Moderador de Twitch' | 'Moderador de Discord' | 'Ambos (Twitch y Discord)';

const TrabajaConNosotros: React.FC = () => {
    const [selectedRole, setSelectedRole] = useState<RoleOption>('Moderador de Twitch');
    const [discordUid, setDiscordUid] = useState('');
    const [twitchUid, setTwitchUid] = useState('');
    const [followTime, setFollowTime] = useState('');
    const [additionalNotes, setAdditionalNotes] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFeedback(null);

        const cleanDiscord = discordUid.trim();
        const cleanTwitch = twitchUid.trim();
        const cleanFollow = followTime.trim();
        const cleanNotes = additionalNotes.trim();

        if (!cleanDiscord || !cleanTwitch || !cleanFollow) {
            setFeedback({
                type: 'error',
                message: 'Por favor completa tu UID de Discord, UID de Twitch y el tiempo de seguimiento del canal.'
            });
            return;
        }

        setIsSubmitting(true);
        try {
            const fields = [
                { name: '🎯 Puesto al que postula', value: selectedRole, inline: false },
                { name: '💬 UID de Discord', value: cleanDiscord, inline: true },
                { name: '🎮 UID de Twitch', value: cleanTwitch, inline: true },
                { name: '⏱️ Tiempo de seguimiento del canal', value: cleanFollow, inline: false }
            ];

            if (cleanNotes) {
                fields.push({ name: '📝 Comentario / Disponibilidad', value: cleanNotes.slice(0, 1000), inline: false });
            }

            const payload = {
                username: 'Postulaciones EvilTokkii 🐾',
                embeds: [
                    {
                        title: '💗 Nueva Postulación — Equipo de Moderación',
                        description: 'Se ha recibido una nueva solicitud desde la web oficial (**Trabaja con nosotros**).',
                        color: 0xff32b8,
                        fields,
                        footer: {
                            text: 'EvilTokkii Web · Formulario Trabaja con nosotros'
                        },
                        timestamp: new Date().toISOString()
                    }
                ]
            };

            const res = await fetch(DISCORD_WEBHOOK_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!res.ok) {
                throw new Error(`Error al enviar la solicitud (HTTP ${res.status})`);
            }

            setFeedback({
                type: 'success',
                message: '💜 ¡Solicitud enviada con éxito! Revisaremos tu postulación y te contactaremos por privado si eres seleccionado/a. ¡Gracias por querer ser parte de esta pequeña familia de michis! 🐾'
            });
            setDiscordUid('');
            setTwitchUid('');
            setFollowTime('');
            setAdditionalNotes('');
        } catch (err: any) {
            console.error('Error sending Discord webhook application:', err);
            setFeedback({
                type: 'error',
                message: '⚠️ No se pudo enviar la solicitud en este momento. Por favor inténtalo nuevamente en unos segundos.'
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="trabaja-page fade-in">
            <div className="wrap">
                <div className="trabaja-container">
                    {/* Carta de Bienvenida */}
                    <section className="trabaja-hero-card">
                        <div className="trabaja-tag">✨ POSTULACIONES ABIERTAS</div>
                        <h1 className="trabaja-title">💗 ¡Únete al equipo de Eviltokki! 🐱</h1>
                        <p className="trabaja-greeting">¡Holiii, michi! 🍣✨</p>

                        <div className="trabaja-intro-body">
                            <p>
                                Estamos buscando nuevas personitas que quieran formar parte de nuestro equipo de moderación de Twitch y Discord.
                            </p>
                            <p>
                                Queremos seguir construyendo una comunidad divertida, acogedora y llena de caos, pero también un espacio donde todos puedan sentirse cómodos y respetados. 💕
                            </p>
                            <p>
                                Buscamos personas responsables, comprometidas y con ganas de aportar. No necesitas experiencia previa, pero sí buena disposición, tiempo y criterio para ayudar a cuidar nuestra comunidad.
                            </p>

                            <div className="trabaja-intro-note">
                                📋 Antes de postular, lee atentamente los requisitos del puesto que te interesa.
                                <br />
                                Todas las postulaciones serán revisadas y las personas seleccionadas serán contactadas por privado.
                            </div>

                            <div className="trabaja-signature">
                                <span className="trabaja-signature-thanks">
                                    💜 ¡Gracias por querer ser parte de esta pequeña familia de michis!
                                </span>
                                <span className="trabaja-signature-name">Con cariño, Tokki. 🐾</span>
                            </div>
                        </div>
                    </section>

                    {/* Requisitos Generales */}
                    <section className="trabaja-general-card">
                        <h2 className="trabaja-section-heading">🐱 Requisitos generales</h2>
                        <ul className="trabaja-list">
                            <li>Tener mínimo 1 mes de follow en Twitch.</li>
                            <li>Mantener una conducta intachable dentro de la comunidad.</li>
                            <li>Ser responsable, respetuoso y saber trabajar en equipo.</li>
                            <li>Tener disponibilidad y compromiso con el puesto.</li>
                            <li>
                                Preferiblemente no ser streamer. Si lo eres, tus horarios no deben interferir con los de Tokki ni con tus responsabilidades.
                            </li>
                        </ul>
                    </section>

                    {/* Puestos: Twitch y Discord */}
                    <section className="trabaja-roles-grid">
                        <div className="trabaja-role-card twitch">
                            <h2 className="trabaja-section-heading">🎮 Moderador de Twitch</h2>
                            <ul className="trabaja-list">
                                <li>Disponibilidad mínima de 4 horas semanales, idealmente en 2 o más streams.</li>
                                <li>Tener presencia activa en el chat.</li>
                                <li>Conocer y hacer cumplir las reglas del canal.</li>
                                <li>Ayudar a moderar conflictos, spam y comportamientos inapropiados.</li>
                                <li>Apoyar con comandos, consultas y eventos especiales.</li>
                                <li>Mantener una buena comunicación con el equipo.</li>
                            </ul>
                        </div>

                        <div className="trabaja-role-card discord">
                            <h2 className="trabaja-section-heading">💜 Moderador de Discord</h2>
                            <ul className="trabaja-list">
                                <li>Tener presencia activa en el servidor, al menos 3 días por semana.</li>
                                <li>Encargarse de publicar anuncios y avisos importantes.</li>
                                <li>Preparar recordatorios de eventos y transmisiones.</li>
                                <li>Revisar y actualizar los emotes periódicamente, idealmente una vez al mes.</li>
                                <li>Supervisar los canales y ayudar a mantener el orden.</li>
                                <li>Atender dudas de los miembros.</li>
                            </ul>
                        </div>
                    </section>

                    {/* Recuadro de Solicitud */}
                    <section className="trabaja-form-card">
                        <div className="trabaja-form-header">
                            <h2 className="trabaja-section-heading" style={{ marginBottom: '0.25rem' }}>
                                📋 Enviar Solicitud de Postulación
                            </h2>
                            <p className="trabaja-form-subtitle">
                                Completa tus datos para postular al equipo de moderación. Tu solicitud llegará directamente al equipo de Eviltokki en Discord.
                            </p>
                        </div>

                        <div className="trabaja-alert-box" role="alert">
                            <span className="trabaja-alert-icon">⚠️</span>
                            <div>
                                <strong>Importante:</strong> Es responsabilidad del solicitante entregar datos correctos para que los administradores puedan verificar su veracidad. Si los datos ingresados son erróneos, la solicitud será denegada.
                            </div>
                        </div>

                        <form className="trabaja-form" onSubmit={handleSubmit}>
                            <div className="trabaja-field">
                                <label>Puesto de interés:</label>
                                <div className="trabaja-role-pills">
                                    {(['Moderador de Twitch', 'Moderador de Discord', 'Ambos (Twitch y Discord)'] as RoleOption[]).map((role) => (
                                        <button
                                            key={role}
                                            type="button"
                                            className={`trabaja-role-pill ${selectedRole === role ? 'active' : ''}`}
                                            onClick={() => setSelectedRole(role)}
                                        >
                                            {role === 'Moderador de Twitch' ? '🎮 ' : role === 'Moderador de Discord' ? '💜 ' : '✨ '}
                                            {role}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="trabaja-form-grid">
                                <div className="trabaja-field">
                                    <label htmlFor="discord-uid">
                                        UID de Discord <span className="trabaja-required">*</span>
                                    </label>
                                    <input
                                        id="discord-uid"
                                        type="text"
                                        className="trabaja-input"
                                        placeholder="Ej: usuario_discord o 123456789012345678"
                                        value={discordUid}
                                        onChange={(e) => setDiscordUid(e.target.value)}
                                        required
                                    />
                                </div>

                                <div className="trabaja-field">
                                    <label htmlFor="twitch-uid">
                                        UID de Twitch <span className="trabaja-required">*</span>
                                    </label>
                                    <input
                                        id="twitch-uid"
                                        type="text"
                                        className="trabaja-input"
                                        placeholder="Ej: tu_usuario_twitch"
                                        value={twitchUid}
                                        onChange={(e) => setTwitchUid(e.target.value)}
                                        required
                                    />
                                </div>
                            </div>

                            <div className="trabaja-field">
                                <label htmlFor="follow-time">
                                    Tiempo de seguimiento del canal <span className="trabaja-required">*</span>
                                </label>
                                <input
                                    id="follow-time"
                                    type="text"
                                    className="trabaja-input"
                                    placeholder="Ej: 6 meses, 1 año y 3 meses..."
                                    value={followTime}
                                    onChange={(e) => setFollowTime(e.target.value)}
                                    required
                                />
                            </div>

                            <div className="trabaja-field">
                                <label htmlFor="additional-notes">
                                    Disponibilidad o comentario adicional (opcional)
                                </label>
                                <textarea
                                    id="additional-notes"
                                    className="trabaja-textarea"
                                    placeholder="Cuéntanos brevemente tu disponibilidad horaria o por qué te gustaría unirte al equipo..."
                                    value={additionalNotes}
                                    onChange={(e) => setAdditionalNotes(e.target.value)}
                                />
                            </div>

                            {feedback && (
                                <div className={`trabaja-feedback ${feedback.type}`}>
                                    {feedback.message}
                                </div>
                            )}

                            <button
                                type="submit"
                                className="trabaja-submit-btn"
                                disabled={isSubmitting}
                            >
                                {isSubmitting ? 'Enviando solicitud...' : '🐾 Enviar Postulación'}
                            </button>
                        </form>
                    </section>
                </div>
            </div>
        </div>
    );
};

export default TrabajaConNosotros;
