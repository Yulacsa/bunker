import supabase, { isSupabaseConfigured } from '../lib/supabase'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { safeNextPath } from '../lib/share'
import socket from '../lib/socket'
import { useState, useEffect } from 'react'
import 'bootstrap-icons/font/bootstrap-icons.css'
import type { AuthError } from '@supabase/supabase-js'
import PasswordInput from '../components/PasswordInput'
import LanguageSwitcher from '../components/LanguageSwitcher'
import Logo from '../components/Logo'
import { useT, tNow, useDocumentLang } from '../i18n'
import { SUPPORT_URL } from '../lib/links'


function isValidEmail(email: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

// Часті помилки в доменах пошти → правильний домен
const DOMAIN_TYPOS: Record<string, string> = {
    'gmal.com': 'gmail.com', 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com',
    'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com',
    'gmaill.com': 'gmail.com', 'gmail.ru': 'gmail.com',
    'ukr.nt': 'ukr.net', 'ukr.ner': 'ukr.net', 'ukr.ne': 'ukr.net',
    'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com',
    'yahooo.com': 'yahoo.com', 'yaho.com': 'yahoo.com',
    'outlok.com': 'outlook.com', 'iclod.com': 'icloud.com',
}

function suggestEmailFix(email: string): string | null {
    const [name, domain] = email.trim().toLowerCase().split('@')
    if (!name || !domain) return null
    const fixed = DOMAIN_TYPOS[domain]
    return fixed ? `${name}@${fixed}` : null
}

// Зрозуміле пояснення, чому Supabase не надіслав лист (замість одного "перевір зʼєднання" на все)
function describeEmailError(error: AuthError): string {
    console.error('Supabase auth error:', error.code, error.status, error.message)
    if (error.status === 429 || error.code === 'over_email_send_rate_limit') {
        return tNow('Забагато спроб — спробуй через кілька хвилин')
    }
    if (error.code === 'email_address_invalid' || error.code === 'validation_failed') {
        return tNow('Пошта не прийняла цю адресу — перевір, чи немає помилки в email')
    }
    if (error.code === 'email_address_not_authorized') {
        return tNow('Поки що не можемо надіслати лист на цю адресу. Напиши в підтримку (Telegram-бот) — допоможемо')
    }
    if (error.name === 'AuthRetryableFetchError' || !error.status) {
        return tNow('Немає звʼязку з сервером — перевір інтернет')
    }
    if (error.status >= 500) {
        return tNow('Сервіс пошти зараз не відповідає — спробуй трохи пізніше')
    }
    return tNow('Не вдалося надіслати лист — спробуй ще раз')
}

export default function AuthPage() {
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const navigate = useNavigate()
    // Куди повернутись після входу (напр. /join/КОД із посилання-запрошення)
    const [searchParams] = useSearchParams()
    const [activeTab, setActiveTab] = useState(searchParams.get('tab') === 'register' ? 'register' : 'login')
    const afterLogin = safeNextPath(searchParams.get('next')) ?? '/home'
    const [errorMsg, setErrorMsg] = useState('')
    const [infoMsg, setInfoMsg] = useState('')
    const t = useT()
    useDocumentLang()

    useEffect(() => {
        // Якщо Supabase повернув із листа скидання пароля сюди (а не на /reset-password) —
        // все одно ведемо на сторінку нового пароля, а не одразу в гру
        const { data: sub } = supabase.auth.onAuthStateChange((event) => {
            if (event === 'PASSWORD_RECOVERY') navigate('/reset-password')
        })
        supabase.auth.getSession().then(({ data }) => {
            const isRecovery = window.location.hash.includes('type=recovery')
            if (data.session && !isRecovery) {
                navigate(afterLogin)
            }
        })
        return () => sub.subscription.unsubscribe()
    }, [navigate, afterLogin])

    // Гість відкрив сторінку входу: рвемо зʼєднання, щоб далі сервер бачив уже акаунт
    useEffect(() => { socket.disconnect() }, [])

    // Поле email (однакове для входу, реєстрації і скидання пароля) з підказкою про одруківку в домені
    const emailSuggestion = suggestEmailFix(email)
    const emailField = (
        <div className="field">
            <label>{t('Email')}</label>
            <input
                type="email"
                autoComplete="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
            />
            {emailSuggestion && (
                <button
                    type="button"
                    onClick={() => setEmail(emailSuggestion)}
                    style={{ marginTop: '6px', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--accent)' }}
                >
                    {t('Може, малося на увазі')} <u>{emailSuggestion}</u>? {t('Натисни, щоб виправити')}
                </button>
            )}
        </div>
    )

    async function handleForgotPassword() {
        setErrorMsg('')
        setInfoMsg('')

        const cleanEmail = email.trim().toLowerCase()
        if (!isValidEmail(cleanEmail)) {
            setErrorMsg(t('Введи коректний email'))
            return
        }

        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
            redirectTo: `${window.location.origin}/reset-password`,
        })

        if (error) {
            setErrorMsg(describeEmailError(error))
            return
        }

        // Не кажемо, чи існує акаунт з таким email — щоб не можна було перебирати чужі адреси
        setInfoMsg(t('Якщо акаунт з таким email існує, ми надіслали лист із посиланням для зміни пароля. Перевір також «Спам».'))
    }



    async function handleLogin() {
        setErrorMsg('')
        setInfoMsg('')

        if (!email || !password) {
            setErrorMsg(t('Заповни всі поля'))
            return
        }

        if (!isValidEmail(email)) {
            setErrorMsg(t('Введи коректний email'))
            return
        }

        const { error } = await supabase.auth.signInWithPassword({
            email: email.trim().toLowerCase(),
            password
        })


        if (error) {
            if (error.code === 'invalid_credentials' || error.message.includes('Invalid login')) {
                setErrorMsg(t('Невірний email або пароль'))
            } else if (error.code === 'email_not_confirmed') {
                setErrorMsg(t('Email ще не підтверджено — знайди лист від нас (перевір «Спам»)'))
            } else if (error.status === 429) {
                setErrorMsg(t('Забагато спроб — спробуй через кілька хвилин'))
            } else {
                console.error('Supabase login error:', error.code, error.status, error.message)
                setErrorMsg(t('Помилка входу — перевір зʼєднання'))
            }
            return
        }

        navigate(afterLogin)
    }

    async function handleRegister() {
        setErrorMsg('')

        if (!email || !password) {
            setErrorMsg(t('Заповни всі поля'))
            return
        }


        if (!isValidEmail(email)) {
            setErrorMsg(t('Введи коректний email'))
            return
        }

        const { data, error } = await supabase.auth.signUp({
            email: email.trim().toLowerCase(),
            password
        })

        if (error) {
            if (error.code === 'user_already_exists' || error.message.includes('already registered')) {
                setErrorMsg(t('Цей email вже зареєстрований — спробуй увійти'))
            } else if (error.code === 'weak_password' || error.message.includes('password')) {
                setErrorMsg(t('Пароль мінімум 6 символів'))
            } else {
                // Реєстрація теж надсилає лист — ті самі причини помилок, що й при скиданні пароля
                setErrorMsg(describeEmailError(error))
            }

            return
        }

        // Увімкнене підтвердження email — сесії ще немає, тож на /home не пускаємо
        if (!data.session) {
            setInfoMsg(t('Ми надіслали лист на твою пошту — підтвердь email і увійди'))
            setActiveTab('login')
            return
        }

        navigate(afterLogin)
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
                    <LanguageSwitcher />
                    <button type="button" className="btn full" onClick={() => navigate(afterLogin.startsWith('/join/') ? afterLogin : '/join')}>
                        {t('УВІЙТИ В КІМНАТУ БЕЗ РЕЄСТРАЦІЇ')}
                    </button>
                    <p className="auth-or">{t('або увійди в акаунт, щоб створювати свої кімнати')}</p>
                    {!isSupabaseConfigured && (
                        <p style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '12px', lineHeight: 1.5 }}>
                            {t('Вхід не налаштовано: заповни VITE_SUPABASE_URL і VITE_SUPABASE_ANON_KEY у bunker-game/.env.local і перезапусти npm run dev.')}
                        </p>
                    )}
                    <div className="auth-tabs">
                        <div
                            className={activeTab === 'login' ? 'auth-tab active' : 'auth-tab'}
                            onClick={() => setActiveTab('login')}
                        >
                            {t('Вхід')}
                        </div>
                        <div
                            className={activeTab === 'register' ? 'auth-tab active' : 'auth-tab'}
                            onClick={() => setActiveTab('register')}
                        >
                            {t('Реєстрація')}
                        </div>
                    </div>

                    {activeTab === 'login' ? (
                        <div>
                            {emailField}
                            <div className="field">
                                <label>{t('Пароль')}</label>
                                <PasswordInput value={password} onChange={setPassword} />
                            </div>
                            {infoMsg && <p style={{ color: 'var(--accent)', fontSize: '12px', marginBottom: '8px' }}>{infoMsg}</p>}
                            {errorMsg && <p role="alert" style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '8px' }}>{errorMsg}</p>}
                            <button className="btn full" onClick={handleLogin}>{t('УВІЙТИ')}</button>
                            <button
                                type="button"
                                onClick={() => { setActiveTab('forgot'); setErrorMsg(''); setInfoMsg('') }}
                                style={{ display: 'block', margin: '12px auto 0', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', textDecoration: 'underline', textUnderlineOffset: '3px' }}
                            >
                                {t('Забули пароль?')}
                            </button>
                        </div>
                    ) : activeTab === 'forgot' ? (
                        <div>
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '14px', lineHeight: 1.6 }}>
                                {t('Введи email акаунта — надішлемо посилання, щоб задати новий пароль. Преміум і все інше збережуться.')}
                            </div>
                            {emailField}
                            {infoMsg && <p style={{ color: 'var(--accent)', fontSize: '12px', marginBottom: '8px' }}>{infoMsg}</p>}
                            {errorMsg && <p role="alert" style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '8px' }}>{errorMsg}</p>}
                            <button className="btn full" onClick={handleForgotPassword}>{t('НАДІСЛАТИ ПОСИЛАННЯ')}</button>
                            <button
                                type="button"
                                onClick={() => { setActiveTab('login'); setErrorMsg(''); setInfoMsg('') }}
                                style={{ display: 'block', margin: '12px auto 0', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', textDecoration: 'underline', textUnderlineOffset: '3px' }}
                            >
                                {t('← Назад до входу')}
                            </button>
                        </div>
                    ) : (
                        <div>
                            {emailField}
                            <div className="field">
                                <label>{t('Пароль (мін. 6 символів)')}</label>
                                <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
                            </div>
                            {errorMsg && <p role="alert" style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '8px' }}>{errorMsg}</p>}
                            <button className="btn full" onClick={handleRegister}>{t('ЗАРЕЄСТРУВАТИСЬ')}</button>
                        </div>
                    )}

                    <div style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '12px',
                        color: 'var(--text3)',
                        textDecoration: 'underline',
                        textUnderlineOffset: '3px',
                        textAlign: 'center',
                        marginTop: '12px'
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
