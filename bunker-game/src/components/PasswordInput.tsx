import { useState } from 'react'
import 'bootstrap-icons/font/bootstrap-icons.css'
import { useT } from '../i18n'

type Props = {
    value: string
    onChange: (value: string) => void
    autoComplete?: string
    placeholder?: string
}

// Поле пароля з кнопкою-оком: можна подивитися, що ввела, і перевірити, чи без помилок
export default function PasswordInput({ value, onChange, autoComplete = 'current-password', placeholder = '••••••••' }: Props) {
    const [visible, setVisible] = useState(false)
    const t = useT()

    return (
        <div style={{ position: 'relative', display: 'flex' }}>
            <input
                type={visible ? 'text' : 'password'}
                autoComplete={autoComplete}
                placeholder={placeholder}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                style={{ flex: 1, minWidth: 0, paddingRight: '44px' }}
            />
            <button
                type="button"
                onClick={() => setVisible(v => !v)}
                aria-label={visible ? t('Сховати пароль') : t('Показати пароль')}
                title={visible ? t('Сховати пароль') : t('Показати пароль')}
                style={{
                    position: 'absolute', right: 0, top: 0, bottom: 0, width: '44px',
                    background: 'none', border: 'none', cursor: 'pointer',
                    color: visible ? 'var(--accent)' : 'var(--text3)', fontSize: '16px',
                }}
            >
                <i className={visible ? 'bi bi-eye-slash' : 'bi bi-eye'} />
            </button>
        </div>
    )
}
