import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import socket from '../lib/socket'
import type { ChatMessage } from '../game/chat'
import { useT } from '../i18n'

type Props = {
    roomCode: string
    myId: string
    messages: ChatMessage[]
    error: string
    canWrite: boolean
    // У грі чат схований за кнопкою 💬 з лічильником нових, щоб не заступав стіл
    collapsible?: boolean
}

// Чат публічної кімнати: незнайомі люди не мають спільного дзвінка, тож домовляються тут
export default function Chat({ roomCode, myId, messages, error, canWrite, collapsible = false }: Props) {
    const t = useT()
    const [text, setText] = useState('')
    const [open, setOpen] = useState(false)
    const [seenId, setSeenId] = useState('')
    const [muted, setMuted] = useState<string[]>([]) // приховані гравці — лише в мене
    const listRef = useRef<HTMLDivElement>(null)

    const visible = messages.filter(m => !muted.includes(m.playerId))
    const lastId = visible[visible.length - 1]?.id ?? ''
    const unread = open ? 0 : visible.length - 1 - visible.findIndex(m => m.id === seenId)

    useEffect(() => {
        if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
    }, [lastId, open])

    function toggle() {
        setSeenId(lastId)
        setOpen(v => !v)
    }

    function send(e: FormEvent) {
        e.preventDefault()
        if (!text.trim()) return
        socket.emit('CHAT_SEND', { roomCode, text })
        setText('')
    }

    return (
        <>
            {collapsible && !open && (
                <button type="button" className="chat-open" onClick={toggle}>
                    💬 {t('Чат')}{unread > 0 && <span className="chat-unread">{unread}</span>}
                </button>
            )}
            <section className={`chat${collapsible ? ' collapsible' : ''}${open ? ' open' : ''}`} aria-label={t('Чат')}>
                <div className="chat-head">
                    <span className="lobby-label">💬 {t('Чат')}</span>
                    {muted.length > 0 && <button type="button" className="chat-link" onClick={() => setMuted([])}>{t('Показати прихованих')}</button>}
                    {collapsible && <button type="button" className="btn sm grey chat-close" onClick={toggle} aria-label={t('Закрити')}>✕</button>}
                </div>
                <div className="chat-list" ref={listRef} role="log" aria-live="polite" tabIndex={0}>
                    {visible.length === 0 && <div className="chat-note">{t('Тут можна домовлятися й сперечатися. Почни розмову!')}</div>}
                    {visible.map(m => (
                        <div key={m.id} className="chat-msg">
                            <span className={m.playerId === myId ? 'chat-name me' : 'chat-name'}>{m.name}</span>
                            <span className="chat-text">{m.text}</span>
                            {m.playerId !== myId && (
                                <button
                                    type="button"
                                    className="chat-link"
                                    title={t('Приховати повідомлення: {name}', { name: m.name })}
                                    aria-label={t('Приховати повідомлення: {name}', { name: m.name })}
                                    onClick={() => setMuted(prev => [...prev, m.playerId])}
                                >🔇</button>
                            )}
                        </div>
                    ))}
                </div>
                {error && <div role="alert" className="chat-note" style={{ color: 'var(--red2)' }}>{error}</div>}
                {canWrite ? (
                    <form className="chat-form" onSubmit={send}>
                        <input type="text" value={text} maxLength={200} onChange={e => setText(e.target.value)} placeholder={t('Повідомлення…')} aria-label={t('Повідомлення…')} autoComplete="off" />
                        <button type="submit" className="btn sm" disabled={!text.trim()} aria-label={t('Надіслати')}>➤</button>
                    </form>
                ) : <div className="chat-note">{t('Ти поза грою: чат можна лише читати')}</div>}
            </section>
        </>
    )
}
