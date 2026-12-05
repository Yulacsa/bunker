// Картинка-результат гри для Stories / TikTok (1080×1920): хто вижив, катастрофа, вирок.
// Малюємо на canvas у браузері — сервер не потрібен. Картки гравців не показуємо (там бувають 18+ і особисте)
import type { TFunction } from '../i18n'

export type ResultImageData = {
    disaster: string
    survivors: string[]
    threat?: string
    chance?: 'high' | 'medium' | 'low'
    outsideEnding?: string
    site: string
}

const W = 1080
const H = 1920
const GOLD = '#c8a84b'
const RED = '#e74c3c'
const TEXT = '#e8e8e0'
const DIM = '#999999'
const CHANCE = { high: 'високі', medium: 'середні', low: 'низькі' } as const

// Перенос тексту по словах; повертає нову висоту курсора
function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number, maxLines = 4): number {
    const words = text.split(/\s+/)
    let line = ''
    let lines = 0
    for (let i = 0; i < words.length; i++) {
        const test = line ? `${line} ${words[i]}` : words[i]
        if (ctx.measureText(test).width > maxW && line) {
            if (++lines >= maxLines) { ctx.fillText(line + '…', x, y); return y + lineH }
            ctx.fillText(line, x, y)
            y += lineH
            line = words[i]
        } else line = test
    }
    if (line) { ctx.fillText(line, x, y); y += lineH }
    return y
}

export async function drawResultImage(data: ResultImageData, t: TFunction): Promise<Blob> {
    // Шрифти сайту мають завантажитись, інакше canvas візьме стандартний
    try { await document.fonts?.ready } catch { /* старий браузер */ }
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')

    // Тло: темне з радіальним світлом і колами «радара», як на головній
    const bg = ctx.createRadialGradient(W / 2, 640, 80, W / 2, 640, 1100)
    bg.addColorStop(0, '#1c1a12')
    bg.addColorStop(1, '#0a0a0a')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)
    ctx.strokeStyle = 'rgba(200,168,75,0.12)'
    ctx.lineWidth = 3
    for (const r of [180, 360, 540]) { ctx.beginPath(); ctx.arc(W / 2, 640, r, 0, Math.PI * 2); ctx.stroke() }

    const PAD = 90
    const inner = W - PAD * 2
    ctx.textAlign = 'center'
    ctx.fillStyle = GOLD
    ctx.font = "170px 'Bebas Neue', Impact, sans-serif"
    ctx.fillText(t('БУНКЕР'), W / 2, 260)
    ctx.fillStyle = DIM
    ctx.font = "34px 'IBM Plex Mono', monospace"
    ctx.fillText(t('гра на виживання').toUpperCase(), W / 2, 320)

    let y = 450
    ctx.fillStyle = RED
    ctx.font = "40px 'IBM Plex Mono', monospace"
    ctx.fillText(t('⚠ КАТАСТРОФА: {text}', { text: '' }).trim(), W / 2, y)
    y += 70
    ctx.fillStyle = TEXT
    ctx.font = "bold 56px 'IBM Plex Mono', monospace"
    y = wrap(ctx, data.disaster, W / 2, y, inner, 70, 3) + 50

    ctx.fillStyle = GOLD
    ctx.font = "84px 'Bebas Neue', Impact, sans-serif"
    ctx.fillText(t('БУНКЕР ВРЯТОВАНИЙ!'), W / 2, y)
    y += 80
    ctx.fillStyle = DIM
    ctx.font = "36px 'IBM Plex Mono', monospace"
    ctx.fillText(t('Вижили:'), W / 2, y)
    y += 80

    // Імена тих, хто вижив, — «плашками»
    ctx.font = "bold 50px 'IBM Plex Mono', monospace"
    for (const name of data.survivors.slice(0, 8)) {
        const w = Math.min(inner, ctx.measureText(name).width + 80)
        ctx.strokeStyle = GOLD
        ctx.lineWidth = 3
        ctx.strokeRect(W / 2 - w / 2, y - 56, w, 80)
        ctx.fillStyle = GOLD
        ctx.fillText(name.length > 22 ? name.slice(0, 21) + '…' : name, W / 2, y)
        y += 104
    }
    if (data.survivors.length > 8) {
        ctx.fillStyle = DIM
        ctx.font = "36px 'IBM Plex Mono', monospace"
        ctx.fillText(`+${data.survivors.length - 8}`, W / 2, y)
        y += 60
    }

    if (data.threat) {
        y += 30
        ctx.fillStyle = RED
        ctx.font = "36px 'IBM Plex Mono', monospace"
        ctx.fillText(t('⚠ Загроза в бункері'), W / 2, y)
        y += 60
        ctx.fillStyle = TEXT
        ctx.font = "40px 'IBM Plex Mono', monospace"
        y = wrap(ctx, data.threat, W / 2, y, inner, 52, 3)
        if (data.chance) {
            ctx.fillStyle = data.chance === 'high' ? GOLD : data.chance === 'low' ? RED : TEXT
            ctx.font = "bold 40px 'IBM Plex Mono', monospace"
            y = wrap(ctx, t('Шанси впоратися: {chance}', { chance: t(CHANCE[data.chance]) }), W / 2, y + 10, inner, 52, 2)
        }
    }
    if (data.outsideEnding && y < H - 330) {
        y += 30
        ctx.fillStyle = DIM
        ctx.font = "34px 'IBM Plex Mono', monospace"
        wrap(ctx, `📻 ${data.outsideEnding}`, W / 2, y, inner, 46, 3)
    }

    // Низ: заклик і адреса гри
    ctx.fillStyle = GOLD
    ctx.font = "44px 'IBM Plex Mono', monospace"
    ctx.fillText(t('Хто вижив би у твоїй компанії?'), W / 2, H - 170)
    ctx.fillStyle = TEXT
    ctx.font = "bold 48px 'IBM Plex Mono', monospace"
    ctx.fillText(data.site, W / 2, H - 100)

    return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'))
}

// Поділитися картинкою: на телефоні — меню «Поділитися» (Instagram, TikTok, Telegram), інакше — завантажити файл
export async function shareResultImage(blob: Blob, text: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
    const file = new File([blob], 'bunker-result.png', { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], text })
            return 'shared'
        } catch (err) {
            if ((err as Error)?.name === 'AbortError') return 'cancelled'
        }
    }
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'bunker-result.png'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    return 'downloaded'
}
