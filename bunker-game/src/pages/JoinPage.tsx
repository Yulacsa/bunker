import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import supabase from '../lib/supabase'
import { useGameStore } from '../store/gameStore'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { useT, useDocumentLang } from '../i18n'

const MAX_NAME_LENGTH = 20

// Сторінка посилання-запрошення /join/КОД: друг вводить лише імʼя і одразу потрапляє в кімнату
export default function JoinPage() {
    const navigate = useNavigate()
    const { code = '' } = useParams()
    const roomCode = code.trim().toUpperCase()
    const isValidCode = /^[A-Z0-9]{3,8}$/.test(roomCode)
    // Імʼя з минулої гри (зберігається в браузері)
    const [name, setName] = useState(() => useGameStore.getState().playerName)
    const [checking, setChecking] = useState(true)
    const t = useT()
    useDocumentLang()

    useEffect(() => {
        supabase.auth.getSession().then(({ data }) => {
            if (!data.session) {
                // Спершу вхід, потім — назад сюди
                navigate(`/?next=${encodeURIComponent(`/join/${roomCode}`)}`, { replace: true })
                return
            }
            setChecking(false)
        })
    }, [navigate, roomCode])

    function join() {
        const cleanName = name.trim()
        if (!cleanName) return
        const store = useGameStore.getState()
        store.setPlayerName(cleanName)
        store.setRoomCode(roomCode)
        store.setIsHost(false)
        // Чи існує кімната, перевіряє сервер у лобі (JOIN_ERROR)
        navigate('/lobby')
    }

    if (checking) return <div className="screen" />

    return (
        <div className="screen">
            <div className="logo-block">
                <h1 className="logo">{t('БУНКЕР')}</h1>
                <p className="subtitle">{t('тебе запросили в гру')}</p>
            </div>
            <div className="card">
                <LanguageSwitcher />
                {isValidCode ? (
                    <>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '14px' }}>
                            {t('Кімната')} <span style={{ color: 'var(--accent)', letterSpacing: '0.15em', fontWeight: 600 }}>{roomCode}</span>
                        </div>
                        <div className="field">
                            <label htmlFor="join-name">{t('Твоє імʼя в грі')}</label>
                            <input
                                id="join-name"
                                type="text"
                                maxLength={MAX_NAME_LENGTH}
                                placeholder={t('Введи своє імʼя')}
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') join() }}
                                autoFocus
                            />
                        </div>
                        <button className="btn full" onClick={join} disabled={!name.trim()}>{t('УВІЙТИ В КІМНАТУ')}</button>
                    </>
                ) : (
                    <p role="alert" style={{ color: 'var(--red2)', fontSize: '13px', marginBottom: '12px' }}>
                        {t('Посилання некоректне — попроси друга надіслати його ще раз.')}
                    </p>
                )}
                <button
                    type="button"
                    onClick={() => navigate('/home')}
                    style={{ display: 'block', margin: '14px auto 0', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', textDecoration: 'underline', textUnderlineOffset: '3px' }}
                >
                    {t('На головну')}
                </button>
            </div>
        </div>
    )
}
