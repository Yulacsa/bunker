import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import supabase from '../lib/supabase'
import PasswordInput from '../components/PasswordInput'
import Logo from '../components/Logo'
import { useT, useDocumentLang } from '../i18n'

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
    const t = useT()
    useDocumentLang()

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
            setErrorMsg(t('Пароль мінімум {n} символів', { n: MIN_PASSWORD_LENGTH }))
            return
        }
        if (password !== confirm) {
            setErrorMsg(t('Паролі не збігаються'))
            return
        }

        setSaving(true)
        const { error } = await supabase.auth.updateUser({ password })
        setSaving(false)

        if (error) {
            if (error.code === 'same_password') {
                setErrorMsg(t('Новий пароль має відрізнятися від старого'))
            } else if (error.code === 'weak_password') {
                setErrorMsg(t('Пароль занадто простий — спробуй довший'))
            } else if (error.status === 401 || error.code === 'session_not_found') {
                setStatus('invalid')
            } else {
                setErrorMsg(t('Не вдалося змінити пароль — перевір зʼєднання'))
            }
            return
        }

        setStatus('done')
    }

    return (
        <div className="screen">
            <div className="logo-block">
                <Logo />
                <p className="subtitle">{t('новий пароль')}</p>
            </div>

            <div className="card">
                {status === 'checking' && (
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', textAlign: 'center' }}>
                        {t('Перевіряємо посилання...')}
                    </div>
                )}

                {status === 'invalid' && (
                    <div>
                        <p style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '14px', lineHeight: 1.6 }}>
                            {t('Посилання недійсне або застаріло. Запроси новий лист на сторінці входу.')}
                        </p>
                        <button className="btn full" onClick={() => navigate('/')}>{t('ДО ВХОДУ')}</button>
                    </div>
                )}

                {status === 'ready' && (
                    <div>
                        <div className="field">
                            <label>{t('Новий пароль (мін. {n} символів)', { n: MIN_PASSWORD_LENGTH })}</label>
                            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
                        </div>
                        <div className="field">
                            <label>{t('Повтори пароль')}</label>
                            <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" />
                        </div>
                        {errorMsg && <p role="alert" style={{ color: 'var(--red2)', fontSize: '12px', marginBottom: '8px' }}>{errorMsg}</p>}
                        <button className="btn full" onClick={handleSave} disabled={saving}>
                            {saving ? t('ЗБЕРІГАЄМО...') : t('ЗБЕРЕГТИ ПАРОЛЬ')}
                        </button>
                    </div>
                )}

                {status === 'done' && (
                    <div>
                        <p style={{ color: 'var(--accent)', fontSize: '12px', marginBottom: '14px', lineHeight: 1.6 }}>
                            {t('Пароль змінено. Твій акаунт і преміум на місці.')}
                        </p>
                        <button className="btn full" onClick={() => navigate('/home')}>{t('ДО ГРИ')}</button>
                    </div>
                )}
            </div>
        </div>
    )
}
