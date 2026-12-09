import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import supabase from '../lib/supabase'
import { getSession } from '../lib/session'
import { createCheckoutSession, getMe, getVipStatus, formatPrice } from '../lib/api'
import type { Price } from '../lib/api'
import 'bootstrap-icons/font/bootstrap-icons.css'
import { useGameStore } from '../store/gameStore'
import RulesModal from '../components/RulesModal'
import GenderPicker from '../components/GenderPicker'
import socket from '../lib/socket'
import LanguageSwitcher from '../components/LanguageSwitcher'
import { PaymentTerms } from '../components/LegalLinks'
import PublicRooms from '../components/PublicRooms'
import Logo from '../components/Logo'
import RoomNotice from '../components/RoomNotice'
import { useT, useDocumentLang } from '../i18n'

import { SUPPORT_URL } from '../lib/links'

const MAX_NAME_LENGTH = 20
const FREE_MAX = 8 // як FREE_MAX_PLAYERS на сервері
const VIP_MAX = 30 // як VIP_MAX_PLAYERS на сервері

export default function HomePage() {
    const [email, setEmail] = useState('')
    const [isVip, setIsVip] = useState(false)
    const [price, setPrice] = useState<Price | null>(null)
    // Поле імені щоразу порожнє — гравець вводить імʼя для цієї гри
    const [playerName, setLocalName] = useState('')
    const gender = useGameStore(s => s.gender)
    const navigate = useNavigate()
    const [searchParams] = useSearchParams()
    const { setPlayerName, setRoomCode, setIsHost } = useGameStore()
    const [errorMsg, setErrorMsg] = useState('')
    const [showJoin, setShowJoin] = useState(false)
    const [joinCode, setJoinCode] = useState('')
    // Статус оплати беремо прямо з URL (?payment=success|cancel)
    const paymentParam = searchParams.get('payment')
    const paymentStatus = paymentParam === 'success' || paymentParam === 'cancel' ? paymentParam : null
    const [buyLoading, setBuyLoading] = useState(false)
    const [showRules, setShowRules] = useState(false)
    const [showPublic, setShowPublic] = useState(false)
    const t = useT()
    const lang = useGameStore(s => s.lang)
    useDocumentLang()

    useEffect(() => {
        getSession().then(session => {
            if (!session) {
                navigate('/')
                return
            }
            // Головна — для акаунтів. Гість може лише зайти в готову кімнату
            if (session.isGuest) {
                navigate('/join', { replace: true })
                return
            }
            setEmail(session.email)
            getMe().then(me => { setIsVip(me.isVip); setPrice(me.price) })
        })
    }, [navigate])

    // Після оплати банк повідомляє сервер не миттєво — перевіряємо статус кожні 3 с до хвилини
    useEffect(() => {
        if (paymentStatus !== 'success' || isVip) return
        let attempts = 0
        const timer = setInterval(() => {
            attempts++
            getVipStatus().then(vip => {
                if (vip) setIsVip(true)
            })
            if (attempts >= 20) clearInterval(timer)
        }, 3000)
        return () => clearInterval(timer)
    }, [paymentStatus, isVip])

    async function handleBuyPremium() {
        if (!email) return
        setBuyLoading(true)
        try {
            const url = await createCheckoutSession()
            window.location.href = url
        } catch {
            setErrorMsg(t('Помилка при відкритті оплати. Спробуй ще раз.'))
            setBuyLoading(false)
        }
    }





    return (
        <div className="screen" style={{ position: 'relative', overflow: 'hidden' }}>
            <div aria-hidden="true" style={{
                position: 'absolute', inset: 0,
                pointerEvents: 'none', zIndex: 0, overflow: 'hidden'
            }}>
                <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.10 }}
                    viewBox="0 0 400 700" preserveAspectRatio="xMidYMid slice">
                    <line x1="200" y1="350" x2="200" y2="20" stroke="#c8a84b" strokeWidth="1.6" />
                    <line x1="200" y1="350" x2="370" y2="115" stroke="#c8a84b" strokeWidth="1.6" />
                    <line x1="200" y1="350" x2="390" y2="330" stroke="#c8a84b" strokeWidth="1.6" />
                    <line x1="200" y1="350" x2="340" y2="560" stroke="#c8a84b" strokeWidth="1.6" />
                    <line x1="200" y1="350" x2="200" y2="680" stroke="#c8a84b" strokeWidth="1.6" />
                    <line x1="200" y1="350" x2="10" y2="560" stroke="#c8a84b" strokeWidth="1.6" />
                    <line x1="200" y1="350" x2="10" y2="330" stroke="#c8a84b" strokeWidth="1.6" />
                    <line x1="200" y1="350" x2="30" y2="115" stroke="#c8a84b" strokeWidth="1.6" />
                    <ellipse cx="200" cy="350" rx="60" ry="60" fill="none" stroke="#c8a84b" strokeWidth="1.5" />
                    <ellipse cx="200" cy="350" rx="120" ry="120" fill="none" stroke="#c8a84b" strokeWidth="1.5" />
                    <ellipse cx="200" cy="350" rx="180" ry="180" fill="none" stroke="#c8a84b" strokeWidth="1.5" />
                </svg>
            </div>

            <div style={{ position: 'relative', zIndex: 1, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <div className="logo-block">
                    <Logo />
                    <p className="subtitle">{t('гра на виживання')}</p>
                </div>
                <div className="card">
                    <RoomNotice />
                    <LanguageSwitcher />
                    <div className="home_card_top">
                        <div className='email_profil'>{email}</div>
                        <input type="button" value={t('ВИЙТИ')} onClick={() => {
                            socket.disconnect()
                            supabase.auth.signOut().then(() => navigate('/'))
                        }} />
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate('/reset-password')}
                        style={{ display: 'block', margin: '0 0 12px auto', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)', textDecoration: 'underline', textUnderlineOffset: '3px' }}
                    >
                        {t('Змінити пароль')}
                    </button>

                    {paymentStatus === 'success' && (
                        <div style={{ background: 'rgba(200,168,75,0.12)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '10px 14px', marginBottom: '12px', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--accent)' }}>
                            {isVip
                                ? t('★ Оплата успішна! Преміум активовано.')
                                : t('★ Оплата успішна! Активуємо преміум — це займе до хвилини...')}
                        </div>
                    )}
                    {paymentStatus === 'cancel' && (
                        <div style={{ background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: '4px', padding: '10px 14px', marginBottom: '12px', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)' }}>
                            {t('Оплату скасовано.')}
                        </div>
                    )}

                    <div className="home_card_bottom">
                        <input
                            type="text"
                            value={playerName}
                            className='playName'
                            maxLength={MAX_NAME_LENGTH}
                            onChange={e => setLocalName(e.target.value)}
                            placeholder={t('Введи своє імʼя')}
                        />
                        {lang === 'uk' && <GenderPicker value={gender} onChange={(g) => useGameStore.getState().setGender(g)} />}
                        {errorMsg && <p role="alert" style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '8px' }}>{errorMsg}</p>}

                        {!showJoin ? (
                            <input type="button" value={t('ПРИЄДНАТИСЬ')} className='join' onClick={() => {
                                if (playerName.trim() === '') {
                                    setErrorMsg(t('Введи імʼя!'))
                                    return
                                }
                                setShowJoin(true)
                            }} />
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                                <input
                                    type="text"
                                    placeholder={t('Код кімнати')}
                                    className="playName"
                                    value={joinCode}
                                    style={{ textAlign: "center" }}
                                    onChange={e => setJoinCode(e.target.value.toUpperCase())}
                                />
                                <input
                                    type="button"
                                    value={t('УВІЙТИ')}
                                    className="join"
                                    onClick={() => {
                                        const code = joinCode.trim()
                                        if (code === '') {
                                            setErrorMsg(t('Введи код кімнати!'))
                                            return
                                        }
                                        if (!/^[A-Z0-9]{3,8}$/.test(code)) {
                                            setErrorMsg(t('Некоректний код кімнати'))
                                            return
                                        }

                                        // Чи існує кімната, перевіряє сервер у лобі (JOIN_ERROR)
                                        setPlayerName(playerName.trim())
                                        setRoomCode(code)
                                        setIsHost(false)
                                        navigate('/lobby')
                                    }}
                                />
                            </div>
                        )}



                        <input type="button" value={t('СТВОРИТИ КІМНАТУ')} className='create_room' onClick={() => {
                            if (playerName.trim() === '') {
                                setErrorMsg(t('Введи імʼя!'))
                                return
                            }

                            // Код кімнати згенерує сервер (ROOM_CREATED у лобі)
                            setPlayerName(playerName.trim())
                            setIsHost(true)
                            setRoomCode('')
                            navigate('/lobby')
                        }} />

                        {/* Грати з незнайомими: список відкритих кімнат */}
                        {showPublic ? (
                            <PublicRooms
                                onClose={() => setShowPublic(false)}
                                onJoin={(code) => {
                                    if (playerName.trim() === '') {
                                        setErrorMsg(t('Введи імʼя!'))
                                        return
                                    }
                                    setPlayerName(playerName.trim())
                                    setRoomCode(code)
                                    setIsHost(false)
                                    navigate('/lobby')
                                }}
                            />
                        ) : (
                            <button type="button" className="btn grey public-find" onClick={() => setShowPublic(true)}>{t('🌍 ЗНАЙТИ ГРУ З НЕЗНАЙОМИМИ')}</button>
                        )}

                    </div>

                    <button type="button" className="btn sm grey" style={{ width: '100%', marginTop: '12px' }} onClick={() => setShowRules(true)}>
                        {t('? Як грати')}
                    </button>
                    {showRules && <RulesModal onClose={() => setShowRules(false)} />}

                    {/* Преміум — під кнопками гри, щоб не відволікати новачків від головного */}
                    {isVip ? (
                        <div style={{ background: 'rgba(200,168,75,0.07)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '10px 14px', margin: '16px 0', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--accent)' }}>
                            {t('★ ПРЕМІУМ активний: кімнати до {n} гравців і режим здібностей', { n: VIP_MAX })}
                        </div>
                    ) : (
                        <div style={{ background: 'var(--surface2)', border: '1px solid var(--border2)', borderRadius: '4px', padding: '12px 14px', margin: '16px 0', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                                <div>
                                    <div style={{ color: 'var(--text)', marginBottom: '4px' }}>{t('Безкоштовно')}</div>
                                    <div>{t('до {n} гравців', { n: FREE_MAX })}</div>
                                    <div>{t('усі картки, бункер, загрози')}</div>
                                    <div>{t('режим 18+')}</div>
                                </div>
                                <div>
                                    <div style={{ color: 'var(--accent)', marginBottom: '4px' }}>{t('★ Преміум')}</div>
                                    <div>{t('до {n} гравців', { n: VIP_MAX })}</div>
                                    <div>{t('режим здібностей')}</div>
                                    <div>{t('назавжди, без підписки')}</div>
                                </div>
                            </div>
                            <div style={{ marginBottom: '10px', color: 'var(--text3)' }}>
                                {t('Преміум потрібен лише тому, хто створює кімнату, — друзям платити не треба.')}
                            </div>
                            <button
                                onClick={handleBuyPremium}
                                disabled={buyLoading}
                                style={{
                                    width: '100%', padding: '10px', borderRadius: '4px', border: '1px solid var(--accent)',
                                    background: 'rgba(200,168,75,0.1)', color: 'var(--accent)',
                                    fontFamily: 'var(--font-mono)', fontSize: '13px', cursor: buyLoading ? 'wait' : 'pointer',
                                    letterSpacing: '0.05em',
                                }}
                            >
                                {buyLoading ? t('Завантаження...') : price ? t('★ Купити Преміум за {price}', { price: formatPrice(price) }) : t('★ Купити Преміум')}
                            </button>
                            <PaymentTerms />
                        </div>
                    )}

                    <div style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '12px',
                        color: 'var(--text3)',
                        textDecoration: 'underline',
                        textUnderlineOffset: '3px',
                        textAlign: 'center'
                    }}
                    >
                        <a className='telegram_support' href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)' }}>
                            <i className="bi bi-telegram" style={{ marginRight: '4px' }}></i>
                            {t('Підтримка, відгуки й правила — у Telegram-боті')}
                        </a>
                    </div>
                </div>
            </div>
        </div>
    )
}
