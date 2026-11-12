// Дані продавця для оферти й контактів. Беруться зі змінних середовища (bunker-game/.env.local
// або налаштувань хостингу), щоб особисті дані не лежали в коді на GitHub.
// Сайт їх показує всім — так вимагає закон і банк (покупець має знати, з ким укладає договір)
const env = import.meta.env

export const SELLER = {
    // «ФОП Прізвище Імʼя По батькові»
    name: (env.VITE_SELLER_NAME as string | undefined)?.trim() || '',
    // РНОКПП (ідентифікаційний код) — банки й покупці часто просять його в оферті
    taxId: (env.VITE_SELLER_TAX_ID as string | undefined)?.trim() || '',
    // Пошта для звернень покупців
    email: (env.VITE_SELLER_EMAIL as string | undefined)?.trim() || '',
    // Місто (повну адресу показувати не обовʼязково)
    city: (env.VITE_SELLER_CITY as string | undefined)?.trim() || '',
}

export const SITE_NAME = 'БУНКЕР'
// Дата, з якої діють документи — міняй, коли оновлюєш текст
export const LEGAL_UPDATED = '12.11.2026'
// Ліміти кімнат — як FREE_MAX_PLAYERS / VIP_MAX_PLAYERS на сервері
export const FREE_MAX = 8
export const VIP_MAX = 30
