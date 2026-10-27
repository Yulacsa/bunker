import supabase from '../lib/supabase'
import { useNavigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import 'bootstrap-icons/font/bootstrap-icons.css'


function isValidEmail(email: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export default function AuthPage() {
    const [activeTab, setActiveTab] = useState('login')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const navigate = useNavigate()
    const [errorMsg, setErrorMsg] = useState('')
    const [infoMsg, setInfoMsg] = useState('')

    useEffect(() => {
        // Якщо Supabase повернув із листа скидання пароля сюди (а не на /reset-password) —
        // все одно ведемо на сторінку нового пароля, а не одразу в гру
        const { data: sub } = supabase.auth.onAuthStateChange((event) => {
            if (event === 'PASSWORD_RECOVERY') navigate('/reset-password')
        })
        supabase.auth.getSession().then(({ data }) => {
            const isRecovery = window.location.hash.includes('type=recovery')
            if (data.session && !isRecovery) {
                navigate('/home')
            }
        })
        return () => sub.subscription.unsubscribe()
    }, [navigate])

    async function handleForgotPassword() {
        setErrorMsg('')
        setInfoMsg('')

        if (!isValidEmail(email)) {
            setErrorMsg('Введіть коректний email')
            return
        }

        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/reset-password`,
        })

        if (error) {
            if (error.status === 429) {
                setErrorMsg('Забагато спроб — спробуй через кілька хвилин')
            } else {
                setErrorMsg('Не вдалося надіслати лист — перевір зʼєднання')
            }
            return
        }

        // Не кажемо, чи існує акаунт з таким email — щоб не можна було перебирати чужі адреси
        setInfoMsg('Якщо акаунт з таким email існує, ми надіслали лист із посиланням для зміни пароля. Перевір також «Спам».')
    }



    async function handleLogin() {
        setErrorMsg('')
        setInfoMsg('')

        if (!email || !password) {
            setErrorMsg('Заповніть всі поля')
            return
        }

        if (!isValidEmail(email)) {
            setErrorMsg('Введіть коректний email')
            return
        }

        const { error } = await supabase.auth.signInWithPassword({
            email,
            password
        })


        if (error) {
            if (error.message.includes('Invalid login') || error.message.includes('invalid_credentials')) {
                setErrorMsg('Невірний email або пароль')
            } else {
                setErrorMsg('Помилка входу — перевір зʼєднання')
            }
            return
        }

        navigate('/home')
    }

    async function handleRegister() {
        setErrorMsg('')

        if (!email || !password) {
            setErrorMsg('Заповніть всі поля')
            return
        }


        if (!isValidEmail(email)) {
            setErrorMsg('Введіть коректний email')
            return
        }

        const { data, error } = await supabase.auth.signUp({
            email,
            password
        })

        if (error) {
            if (error.message.includes('already registered')) {
                setErrorMsg('Цей email вже зареєстрований — спробуй увійти')
            } else if (error.message.includes('password')) {
                setErrorMsg('Пароль мінімум 6 символів')
            } else {
                setErrorMsg('Помилка реєстрації — перевір зʼєднання')
            }

            return
        }

        // Увімкнене підтвердження email — сесії ще немає, тож на /home не пускаємо
        if (!data.session) {
            setInfoMsg('Ми надіслали лист на твою пошту — підтвердь email і увійди')
            setActiveTab('login')
            return
        }

        navigate('/home')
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
                    <h1 className="logo">БУНКЕР</h1>
                    <p className="subtitle">гра на виживання</p>
                </div>

                <div className="card">
                    <div className="auth-tabs">
                        <div
                            className={activeTab === 'login' ? 'auth-tab active' : 'auth-tab'}
                            onClick={() => setActiveTab('login')}
                        >
                            Вхід
                        </div>
                        <div
                            className={activeTab === 'register' ? 'auth-tab active' : 'auth-tab'}
                            onClick={() => setActiveTab('register')}
                        >
                            Реєстрація
                        </div>
                    </div>

                    {activeTab === 'login' ? (
                        <div>
                            <div className="field">
                                <label>Email</label>
                                <input
                                    type="email"
                                    placeholder="your@email.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                />

                            </div>
                            <div className="field">
                                <label>Пароль</label>
                                <input
                                    type="password"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                />

                            </div>
                            {infoMsg && <p style={{ color: 'var(--accent)', fontSize: '12px', marginBottom: '8px' }}>{infoMsg}</p>}
                            {errorMsg && <p style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '8px' }}>{errorMsg}</p>}
                            <button className="btn full" onClick={handleLogin}>УВІЙТИ</button>
                            <button
                                type="button"
                                onClick={() => { setActiveTab('forgot'); setErrorMsg(''); setInfoMsg('') }}
                                style={{ display: 'block', margin: '12px auto 0', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)', textDecoration: 'underline', textUnderlineOffset: '3px' }}
                            >
                                Забули пароль?
                            </button>
                        </div>
                    ) : activeTab === 'forgot' ? (
                        <div>
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '14px', lineHeight: 1.6 }}>
                                Введи email акаунта — надішлемо посилання, щоб задати новий пароль. Преміум і все інше збережуться.
                            </div>
                            <div className="field">
                                <label>Email</label>
                                <input
                                    type="email"
                                    placeholder="your@email.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                />
                            </div>
                            {infoMsg && <p style={{ color: 'var(--accent)', fontSize: '12px', marginBottom: '8px' }}>{infoMsg}</p>}
                            {errorMsg && <p style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '8px' }}>{errorMsg}</p>}
                            <button className="btn full" onClick={handleForgotPassword}>НАДІСЛАТИ ПОСИЛАННЯ</button>
                            <button
                                type="button"
                                onClick={() => { setActiveTab('login'); setErrorMsg(''); setInfoMsg('') }}
                                style={{ display: 'block', margin: '12px auto 0', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text2)', textDecoration: 'underline', textUnderlineOffset: '3px' }}
                            >
                                ← Назад до входу
                            </button>
                        </div>
                    ) : (
                        <div>
                            <div className="field">
                                <label>Email</label>
                                <input
                                    type="email"
                                    placeholder="your@email.com"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                />
                            </div>
                            <div className="field">
                                <label>Пароль (мін. 6 символів)</label>
                                <input
                                    type="password"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                />

                            </div>
                            {errorMsg && <p style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '8px' }}>{errorMsg}</p>}
                            <button className="btn full" onClick={handleRegister}>ЗАЄСТРУВАТИСЬ</button>
                        </div>
                    )}

                    <div style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '10px',
                        color: 'var(--text3)',
                        textDecoration: 'underline',
                        textUnderlineOffset: '3px',
                        textAlign: 'center',
                        marginTop: '12px'
                    }}
                    >
                        <a className='telegram_support' href="https://t.me/stupnitska_yulia" target="_blank" style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', color: 'var(--text3)' }}>
                            <i className="bi bi-telegram" style={{ marginRight: '4px' }}></i>
                            Знайшов помилку? Напиши в Telegram
                        </a>
                    </div>

                </div>



            </div>

        </div>
    )


}
