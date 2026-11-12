import { useT } from '../../i18n'

// Вікно «Ти впевнена?» — для дій, які не можна скасувати (здатись, вийти, нове лобі)
type Props = {
    title: string
    text: string
    confirmLabel: string
    cancelLabel?: string
    tone?: 'danger' | 'normal'
    onConfirm: () => void
    onCancel: () => void
}

export default function ConfirmDialog({ title, text, confirmLabel, cancelLabel, tone = 'normal', onConfirm, onCancel }: Props) {
    const t = useT()
    return (
        <div className="overlay show" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
            <div className="overlay-inner" style={{ maxWidth: '400px' }}>
                <h2 id="confirm-title" style={{ fontFamily: 'var(--font-title)', fontSize: '28px', color: tone === 'danger' ? 'var(--red2)' : 'var(--accent)', marginBottom: '12px' }}>
                    {title}
                </h2>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '24px', lineHeight: 1.5 }}>
                    {text}
                </div>
                <div style={{ display: 'flex', gap: '10px' }}>
                    <button className={tone === 'danger' ? 'btn red' : 'btn green'} onClick={onConfirm}>{confirmLabel}</button>
                    <button className="btn grey" onClick={onCancel} autoFocus>{cancelLabel ?? t('Скасувати')}</button>
                </div>
            </div>
        </div>
    )
}
