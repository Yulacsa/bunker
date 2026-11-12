import { useT } from '../../i18n'

export type Notification = { id: number; text: string }

// Сповіщення знизу справа — щоб не закривати кнопки в шапці.
// Контейнер є завжди: екранні читачі озвучують лише зміни вже наявної aria-live області
export default function Notifications({ items, onClose }: { items: Notification[]; onClose: (id: number) => void }) {
    const t = useT()
    return (
        <div className="notifications" role="status" aria-live="polite" style={{ position: 'fixed', bottom: '16px', right: '12px', left: '12px', zIndex: 200, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px', pointerEvents: 'none' }}>
            {items.map(n => (
                <div key={n.id} style={{ background: 'var(--surface)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '8px 12px 8px 10px', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--accent)', maxWidth: '280px', display: 'flex', alignItems: 'flex-start', gap: '8px', pointerEvents: 'auto', boxShadow: '0 4px 12px rgba(0,0,0,0.5)' }}>
                    <span style={{ flex: 1 }}>{n.text.startsWith('⚠') || n.text.startsWith('💬') ? n.text : `★ ${n.text}`}</span>
                    <button
                        type="button"
                        aria-label={t('Закрити сповіщення')}
                        onClick={() => onClose(n.id)}
                        style={{ background: 'none', border: 'none', padding: '0 2px', cursor: 'pointer', color: 'var(--text3)', fontSize: '14px', lineHeight: 1, flexShrink: 0 }}
                    >
                        ✕
                    </button>
                </div>
            ))}
        </div>
    )
}
