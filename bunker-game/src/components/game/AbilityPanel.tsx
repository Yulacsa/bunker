import { useState } from 'react'
import type { AbilityCard, CardCategory, Player } from '../../types'
import { CATEGORIES, CAT_LABEL } from '../../game/data'
import type { RevealedCards } from '../../game/data'
import { useT } from '../../i18n'
import type { TFunction } from '../../i18n'

// Що надсилаємо на сервер при застосуванні
export type AbilityUse = { targetId?: string; target2Id?: string; category?: CardCategory }

type Step = 'idle' | 'viewing' | 'select_player' | 'select_category' | 'select_two_p1' | 'select_two_p2'

type Props = {
    ability: AbilityCard | null
    players: Record<string, Player>
    myId: string
    revealedCards: RevealedCards
    myRevealedThisRound: CardCategory[]
    onUse: (use: AbilityUse) => void
}

const hint = { fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', marginBottom: '10px' } as const

// Панель здібності: подивитись → обрати ціль (гравця / двох / категорію) → підтвердити.
// Стан вибору живе тут; GamePage скидає його, змінюючи key (новий раунд або відповідь сервера)
export default function AbilityPanel({ ability, players, myId, revealedCards, myRevealedThisRound, onUse }: Props) {
    const [step, setStep] = useState<Step>('idle')
    const [target1, setTarget1] = useState('')
    const [category, setCategory] = useState<CardCategory | ''>('')
    const [confirm, setConfirm] = useState<(AbilityUse & { label: string }) | null>(null)
    const t = useT()

    // Кого можна обрати: лише тих, на кому здібність справді спрацює (як перевіряє сервер)
    const closed = (id: string, cat: string) => !revealedCards[id]?.[cat as CardCategory]
    function canTarget(id: string): boolean {
        if (!ability) return false
        if (ability.peekCat) return closed(id, ability.peekCat)
        if (ability.revealCat) return closed(id, ability.revealCat)
        if (ability.swapCat) return closed(id, ability.swapCat)
        if (ability.id === 'spy_all') return CATEGORIES.some(c => closed(id, c))
        if (ability.id === 'swap_all' || ability.id === 'swap_one') return CATEGORIES.some(c => closed(id, c) && closed(myId, c))
        return true
    }
    const others = Object.values(players).filter(p => p.alive && p.id !== myId)
    const eligibleCount = others.filter(p => canTarget(p.id)).length
    // Чому здібність зараз не застосувати (порожньо — можна)
    function blockedReason(): string {
        if (!ability || ability.timing !== 'game') return ''
        if (ability.reassignCat && !closed(myId, ability.reassignCat)) return t('Твоя картка вже відкрита — застосувати не вийде')
        if (ability.id === 'chain_reveal') return ''
        if (ability.target === 'two_players' && eligibleCount < 2) return t('Немає двох гравців, у яких ця картка ще закрита')
        if ((ability.target === 'player' || ability.target === 'player_category') && eligibleCount === 0) return t('Немає гравців, на яких це можна застосувати')
        return ''
    }

    const title = (
        <h3 style={{ fontFamily: 'var(--font-title)', fontSize: 'clamp(13px,3vw,18px)', color: 'var(--accent)', marginBottom: '10px', letterSpacing: '0.05em' }}>
            {t('ЗДІБНІСТЬ')}
        </h3>
    )
    const wrap = (children: React.ReactNode) => (
        <div style={{ marginTop: '16px', borderTop: '1px solid var(--border)', paddingTop: '14px' }}>{title}{children}</div>
    )

    if (!ability) return wrap(<div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)' }}>{t('У тебе немає карти здібності')}</div>)
    if (ability.used) {
        return wrap(
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', border: '1px solid var(--border2)', borderRadius: '4px', padding: '10px' }}>
                {t('✓ Здібність вже використана')}
            </div>
        )
    }

    // Перший крок після «Застосувати» — залежить від типу цілі
    function start() {
        if (!ability) return
        if (ability.target === 'none') onUse({})
        else if (ability.id === 'chain_reveal') setStep('select_category')
        else if (ability.target === 'two_players') setStep('select_two_p1')
        else setStep('select_player')
    }

    function pickPlayer(targetId: string) {
        if (!ability) return
        const name = players[targetId]?.name ?? ''
        if (ability.id === 'chain_reveal') {
            setConfirm({ targetId, category: category as CardCategory, label: `${name} (${t(CAT_LABEL[category])})` })
        } else if (ability.target === 'player_category') {
            setTarget1(targetId)
            setStep('select_category')
        } else if (ability.target === 'two_players') {
            if (step === 'select_two_p1') {
                setTarget1(targetId)
                setStep('select_two_p2')
            } else {
                setConfirm({ targetId: target1, target2Id: targetId, label: t('{a} і {b}', { a: players[target1]?.name ?? '', b: name }) })
            }
        } else {
            setConfirm({ targetId, label: name })
        }
    }

    function pickCategory(cat: CardCategory) {
        if (ability?.id === 'chain_reveal') {
            setCategory(cat)
            setStep('select_player')
            return
        }
        setConfirm({ targetId: target1, category: cat, label: `${players[target1]?.name} (${t(CAT_LABEL[cat])})` })
    }

    if (confirm) {
        return wrap(
            <div style={{ background: 'var(--surface2)', border: '1px solid var(--accent)', borderRadius: '4px', padding: '14px' }}>
                <div style={{ ...hint, lineHeight: 1.5 }}>
                    {t('Застосувати')} <span style={{ color: 'var(--accent)' }}>{ability.name}</span> {t('на')} <span style={{ color: 'var(--accent)' }}>{confirm.label}</span>?
                </div>
                <div className="action-row">
                    <button className="btn sm green" onClick={() => onUse({ targetId: confirm.targetId, target2Id: confirm.target2Id, category: confirm.category })} autoFocus>{t('Підтвердити')}</button>
                    <button className="btn sm grey" onClick={() => setConfirm(null)}>{t('Назад')}</button>
                </div>
            </div>
        )
    }

    if (step === 'idle') {
        return wrap(
            <button
                type="button"
                className="ability-closed"
                onClick={() => setStep('viewing')}
                style={{ width: '100%', background: 'var(--surface2)', border: '2px solid var(--accent)', borderRadius: '6px', padding: '20px 14px', cursor: 'pointer', textAlign: 'center', color: 'inherit', font: 'inherit' }}
            >
                <div style={{ fontFamily: 'var(--font-title)', fontSize: '42px', color: 'var(--accent)', lineHeight: 1 }}>★</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginTop: '8px' }}>{t('ЗДІБНІСТЬ')}</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text3)', marginTop: '4px' }}>{t('натисни, щоб відкрити')}</div>
            </button>
        )
    }

    if (step === 'viewing') {
        return wrap(
            <div style={{ background: 'var(--surface2)', border: '2px solid var(--accent)', borderRadius: '6px', padding: '16px' }}>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '6px' }}>{ability.category}</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '16px', color: 'var(--accent)', marginBottom: '10px', fontWeight: 'bold' }}>{ability.name}</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: '13px', color: 'var(--text2)', marginBottom: '18px', lineHeight: 1.6 }}>{ability.desc}</div>
                <div style={{ ...hint, color: 'var(--text3)' }}>{targetHint(ability, t)}</div>
                {blockedReason() && <div style={{ ...hint, color: 'var(--red2)' }}>{blockedReason()}</div>}
                <div className="action-row">
                    {ability.timing === 'game' && !blockedReason() && <button className="btn sm" onClick={start}>{t('★ Застосувати')}</button>}
                    <button className="btn sm grey" onClick={() => setStep('idle')}>{t('Назад')}</button>
                </div>
            </div>
        )
    }

    if (step === 'select_category') {
        // Обмін однієї картки — лише категорії, закриті і в мене, і в обраного гравця
        const cats = ability.id === 'chain_reveal' ? myRevealedThisRound : CATEGORIES.filter(cat => closed(myId, cat) && (!target1 || closed(target1, cat)))
        return wrap(
            <div>
                <div style={hint}>{ability.id === 'chain_reveal' ? t('Яку свою картку передати гравцю?') : t('Обери категорію для обміну:')}</div>
                {ability.id === 'chain_reveal' && cats.length === 0 && <div style={hint}>{t('Спочатку відкрий свою картку цього раунду')}</div>}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {cats.map(cat => (
                        <button key={cat} className="btn sm" onClick={() => pickCategory(cat)}>{t(CAT_LABEL[cat])}</button>
                    ))}
                </div>
                <button className="btn sm grey" style={{ marginTop: '8px' }} onClick={() => setStep(ability.id === 'chain_reveal' ? 'viewing' : 'select_player')}>{t('Назад')}</button>
            </div>
        )
    }

    // Вибір гравця (одного, першого або другого з двох)
    const available = Object.values(players).filter(p => {
        if (!p.alive || p.id === myId) return false
        if (step === 'select_two_p2' && p.id === target1) return false
        if (ability.id === 'chain_reveal' && category) return !revealedCards[p.id]?.[category]
        return canTarget(p.id)
    })
    return wrap(
        <div>
            <div style={hint}>
                {step === 'select_two_p2'
                    ? t('Перший: {name} — обери другого:', { name: players[target1]?.name ?? '' })
                    : ability.id === 'chain_reveal'
                        ? t('Кому відкрити {cat}?', { cat: category ? t(CAT_LABEL[category]) : '' })
                        : t('Обери гравця:')}
            </div>
            {available.length === 0 ? (
                <div style={{ ...hint, color: 'var(--text3)' }}>{t('Немає гравців, на яких це можна застосувати')}</div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {available.map(p => (
                        <button key={p.id} className="btn sm" onClick={() => pickPlayer(p.id)}>{p.name}</button>
                    ))}
                </div>
            )}
            <button className="btn sm grey" style={{ marginTop: '8px' }} onClick={() => {
                if (ability.id === 'chain_reveal') { setCategory(''); setStep('select_category') }
                else setStep('viewing')
            }}>{t('Назад')}</button>
        </div>
    )
}

// Коротко: на кого діє і коли (пояснення для новачків)
function targetHint(ability: AbilityCard, t: TFunction): string {
    if (ability.timing === 'post_elimination') return t('Спрацює автоматично, якщо тебе виключать голосуванням')
    switch (ability.target) {
        case 'none': return t('Діє на тебе самого — натисни «Застосувати» до початку голосування (під час голосування вже пізно)')
        case 'player': return t('Діє на одного гравця, якого ти обереш')
        case 'player_category': return t('Обираєш гравця і категорію картки')
        case 'two_players': return t('Діє на двох гравців, яких ти обереш')
    }
}
