import { useGameStore } from '../store/gameStore'

const baseTitle = () => (useGameStore.getState().lang === 'en' ? 'BUNKER — a survival party game' : 'БУНКЕР — гра на виживання')
let blinkTimer: ReturnType<typeof setInterval> | undefined

function stopBlink() {
    clearInterval(blinkTimer)
    blinkTimer = undefined
    document.title = baseTitle()
}

export function getAttention(message: string, vibration: number | number[] = 200) {
    try { navigator.vibrate?.(vibration) } catch { }

    if (document.visibilityState === 'visible') return
    stopBlink()
    let on = false
    blinkTimer = setInterval(() => {
        on = !on
        document.title = on ? message : baseTitle()
    }, 1000)
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') stopBlink()
})
