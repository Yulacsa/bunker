import { useCallback, useEffect } from 'react'
import en from './en.json'
import { useGameStore, type Lang } from '../store/gameStore'

export type { Lang }
type Vars = Record<string, string | number>

const DICT: Record<string, string> = en
const warned = new Set<string>()

export function translate(lang: Lang, text: string, vars?: Vars): string {
    let out = text
    if (lang === 'en') {
        const hit = DICT[text]
        if (hit !== undefined) out = hit
        else if (import.meta.env.DEV && !warned.has(text)) {
            warned.add(text)
            console.warn('i18n: немає перекладу —', text)
        }
    }
    if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v))
    return out
}

export type TFunction = (text: string, vars?: Vars) => string

export function useT(): TFunction {
    const lang = useGameStore(s => s.lang)
    return useCallback((text: string, vars?: Vars) => translate(lang, text, vars), [lang])
}

export const tNow: TFunction = (text, vars) => translate(useGameStore.getState().lang, text, vars)

export function useDocumentLang() {
    const lang = useGameStore(s => s.lang)
    useEffect(() => {
        document.documentElement.lang = lang
        document.title = lang === 'en' ? 'BUNKER — a survival party game' : 'БУНКЕР — гра на виживання'
    }, [lang])
}
