import { useGameStore } from '../store/gameStore'
import { useT } from '../i18n'

// Логотип: броньовані двері + назва мовою інтерфейсу. Файли створює branding/build.cjs
export default function Logo({ small = false }: { small?: boolean }) {
    const lang = useGameStore(s => s.lang)
    const t = useT()
    const img = <img src={`/logo-${lang}.svg`} alt={t('БУНКЕР')} width={652} height={150} />
    return small ? <div className="lobby-logo">{img}</div> : <h1 className="logo">{img}</h1>
}
