import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import supabase from '../lib/supabase'

const MIN_PASSWORD_LENGTH = 6

type Status = 'checking' | 'ready' | 'invalid' | 'done'

// Supabase кладе помилку в адресу, якщо посилання з листа застаріло або вже використане
function linkHasError() {
    return /error_code=|error=/.test(window.location.hash + window.location.search)
}

// Сюди ведуть: посилання з листа "Забули пароль?" і кнопка "Змінити пароль" на головній.
// В обох випадках у користувача є сесія — без неї пароль змінити не можна
export default function ResetPasswordPage() {
    const navigate = useNavigate()
    const [status, setStatus] = useState<Status>(() => (linkHasError() ? 'invalid' : 'checking'))
    const [password, setPassword] = useState('')
    const [confirm, setConfirm] = useState('')
    const [errorMsg, setErrorMsg] = useState('')
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        if (linkHasError()) return

        // Supabase сам читає токен з адреси і створює сесію — чекаємо на неї
        const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
            if (session && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) {
                setStatus(prev => (prev === 'checking' ? 'ready' : prev))
            }
        })
        supabase.auth.getSession().then(({ data }) => {
            if (data.session) setStatus(prev => (prev === 'checking' ? 'ready' : prev))
        })
        // Сесія так і не зʼявилась — посилання недійсне
        const timer = setTimeout(() => {
            setStatus(prev => (prev === 'checking' ? 'invalid' : prev))
        }, 4000)

        return () => {
            sub.subscription.unsubscribe()
            clearTimeout(timer)
        }
    }, [])

    async function handleSave() {
        setErrorMsg('')
        if (password.length < MIN_PASSWORD_LENGTH) {
            setErrorMsg(`Пароль мінімум ${MIN_PASSWORD_LENGTH} символів`)
            return
        }
        if (password !== confirm) {
            setErrorMsg('Паролі не збігаються')
            return
        }

        setSaving(true)
        const { error } = await supabase.auth.updateUser({ password })
        setSaving(false)

        if (error) {
            if (error.code === 'same_password') {
                setErrorMsg('Новий пароль має відрізнятися від старого')
            } else if (error.code === 'weak_password') {
                setErrorMsg('Пароль занадто простий — спробуй довший')
            } else if (error.status === 401 || error.code === 'session_not_found') {
                setStatus('invalid')
            } else {
                setErrorMsg('Не вдалося змінити пароль — перевір зʼєднання')
            }
            return
        }

        setStatus('done')
    }

    return (
        <div className="screen">
            <div className="logo-block">
                <h1 className="logo">БУНКЕР</h1>
                <p className="subtitle">новий пароль</p>
            </div>

            <div className="card">
                {status === 'checking' && (
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', textAlign: 'center' }}>
                        Перевіряємо посилання...
                    </div>
                )}

                {status === 'invalid' && (
                    <div>
                        <p style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '14px', lineHeight: 1.6 }}>
                            Посилання недійсне або застаріло. Запроси новий лист на сторінці входу.
                        </p>
                        <button className="btn full" onClick={() => navigate('/')}>ДО ВХОДУ</button>
                    </div>
                )}

                {status === 'ready' && (
                    <div>
                        <div className="field">
                            <label>Новий пароль (мін. {MIN_PASSWORD_LENGTH} символів)</label>
                            <input
                                type="password"
                                autoComplete="new-password"
                                placeholder="••••••••"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                            />
                        </div>
                        <div className="field">
                            <label>Повтори пароль</label>
                            <input
                                type="password"
                                autoComplete="new-password"
                                placeholder="••••••••"
                                value={confirm}
                                onChange={(e) => setConfirm(e.target.value)}
                            />
                        </div>
                        {errorMsg && <p style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '8px' }}>{errorMsg}</p>}
                        <button className="btn full" onClick={handleSave} disabled={saving}>
                            {saving ? 'ЗБЕРІГАЄМО...' : 'ЗБЕРЕГТИ ПАРОЛЬ'}
                        </button>
                    </div>
                )}

                {status === 'done' && (
                    <div>
                        <p style={{ color: 'var(--accent)', fontSize: '12px', marginBottom: '14px', lineHeight: 1.6 }}>
                            Пароль змінено. Твій акаунт і преміум на місці.
                        </p>
                        <button className="btn full" onClick={() => navigate('/home')}>ДО ГРИ</button>
                    </div>
                )}
            </div>
        </div>
    )
}
