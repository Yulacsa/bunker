const env = import.meta.env

export const SELLER = {
    name: (env.VITE_SELLER_NAME as string | undefined)?.trim() || '',
    taxId: (env.VITE_SELLER_TAX_ID as string | undefined)?.trim() || '',
    email: (env.VITE_SELLER_EMAIL as string | undefined)?.trim() || '',
    city: (env.VITE_SELLER_CITY as string | undefined)?.trim() || '',
}

export const SITE_NAME = 'БУНКЕР'
export const LEGAL_UPDATED = '08.12.2026'
export const FREE_MAX = 8
export const VIP_MAX = 30
