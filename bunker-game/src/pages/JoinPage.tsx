import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ensureSession, getSession } from '../lib/session'
import { useGameStore } from '../store/gameStore'
import LanguageSwitcher from '../components/LanguageSwitcher'
import Logo from '../components/Logo'
import RoomNotice from '../components/RoomNotice'
import { useT, useDocumentLang } from '../i18n'

const MAX_NAME_LENGTH = 20

// Вхід у готову кімнату, реєстрація не потрібна:
//   /join/КОД — посилання-запрошення, друг вводить лише імʼя
//   /join     — гравець вводить імʼя і код кімнати
export default function JoinPage() {
    const navigate = useNavigate()
    const { code: linkCode } = useParams()
    const [typedCode, setTypedCode] = useState('')
    const roomCode = (linkCode ?? typedCode).trim().toUpperCase()
    const isValidCode = /^[A-Z0-9]{3,8}$/.test(roomCode)
    const [name, setName] = useState('')
    const [signedIn, setSignedIn] = useState(true) // без акаунта показуємо ще й посилання на вхід
    const [joining, setJoining] = useState(false)
    const [errorMsg, setErrorMsg] = useState('')
    const t = useT()
    useDocumentLang()

    useEffect(() => {
        getSession().then(session => setSignedIn(!!session && !session.isGuest))
    }, [])

    // Реєстрація не потрібна: хто без акаунта — заходить гостем
    async function join() {
        const cleanName = name.trim()
        if (!cleanName || !roomCode || joining) return
        if (!isValidCode) {
            setErrorMsg(t('Некоректний код кімнати'))
            return
        }
        setJoining(true)
        setErrorMsg('')
        try {
            await ensureSession()
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : t('Не вдалося підключитися до сервера'))
            setJoining(false)
            return
        }
        const store = useGameStore.getState()
        store.setPlayerName(cleanName)
        store.setRoomCode(roomCode)
        store.setIsHost(false)
        // Чи існує кімната, перевіряє сервер у лобі (JOIN_ERROR)
        navigate('/lobby')
    }

    return (
        <div className="screen">
            <div className="logo-block">
                <Logo />
                <p className="subtitle">{linkCode ? t('тебе запросили в гру') : t('вхід у кімнату')}</p>
            </div>
            <div className="card">
                <LanguageSwitcher />
                <RoomNotice />
                {!linkCode || isValidCode ? (
                    <>
                        {linkCode && <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '14px' }}>
                            {t('Кімната')} <span style={{ color: 'var(--accent)', letterSpacing: '0.15em', fontWeight: 600 }}>{roomCode}</span>
                        </div>}
                        <div className="field">
                            <label htmlFor="join-name">{t('Твоє імʼя в грі')}</label>
                            <input
                                id="join-name"
                                type="text"
                                maxLength={MAX_NAME_LENGTH}
                                placeholder={t('Наприклад, Оля')}
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') join() }}
                                autoFocus
                            />
                        </div>
                        {!linkCode && (
                            <div className="field">
                                <label htmlFor="join-code">{t('Код кімнати')}</label>
                                <input
                                    id="join-code"
                                    type="text"
                                    maxLength={8}
                                    autoComplete="off"
                                    autoCapitalize="characters"
                                    placeholder={t('Наприклад, K7Q2')}
                                    aria-describedby="join-code-hint"
                                    value={typedCode}
                                    onChange={(e) => setTypedCode(e.target.value.toUpperCase())}
                                    onKeyDown={(e) => { if (e.key === 'Enter') join() }}
                                />
                                {/* Пояснення — під полем: у самому полі на телефоні довгий текст обрізався */}
                                <div id="join-code-hint" className="field-hint">{t('Код дає той, хто створив кімнату')}</div>
                            </div>
                        )}
                        {errorMsg && <p role="alert" style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '8px' }}>{errorMsg}</p>}
                        <button className="btn full" onClick={join} disabled={!name.trim() || !roomCode || joining}>{t('УВІЙТИ В КІМНАТУ')}</button>
                    </>
                ) : (
                    <p role="alert" style={{ color: 'var(--red2)', fontSize: '13px', marginBottom: '12px' }}>
                        {t('Посилання некоректне — попроси друга надіслати його ще раз.')}
                    </p>
                )}
                {!signedIn && (!linkCode || isValidCode) && (
                    <button
                        type="button"
                        onClick={() => navigate(linkCode ? `/?next=${encodeURIComponent(`/join/${roomCode}`)}` : '/?tab=register')}
                        style={{ display: 'block', margin: '14px auto 0', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', textDecoration: 'underline', textUnderlineOffset: '3px' }}
                    >
                        {linkCode ? t('У мене є акаунт') : t('Хочу створити свою кімнату — зареєструватись')}
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => navigate('/')} // з акаунтом сторінка входу сама веде на головну
                    style={{ display: 'block', margin: '14px auto 0', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', textDecoration: 'underline', textUnderlineOffset: '3px' }}
                >
                    {t('На головну')}
                </button>
            </div>
        </div>
    )
}
