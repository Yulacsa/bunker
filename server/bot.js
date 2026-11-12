// Telegram-бот гри: правила, відгук із рейтингом, звернення в підтримку.
// Звернення й відгуки бот пересилає адміністраторці (TELEGRAM_ADMIN_CHAT_ID).
// Відповідь адміністраторки (reply на звернення) бот передає гравцеві.
// Працює через long polling — окремий вебхук і публічна адреса не потрібні.
// Тексти шлемо без parse_mode: так текст гравця не може «зламати» розмітку

// Короткі правила. Повні — у грі (bunker-game/src/components/RulesModal.tsx): міняєш правила там — онови й тут
const RULES = [
    '📖 ЯК ГРАТИ В «БУНКЕР»',
    '',
    '🎯 Сталася катастрофа. Місць у бункері вистачить лише третині гравців. Переконай інших, що саме ти потрібен(-на) для виживання, — і голосуйте, кого не брати.',
    '',
    '🃏 У кожного 8 карток: Вік, Професія, Здоровʼя, Хобі, Багаж, Знання, Характер, Фобія. Професію видно одразу, решта — таємниця. У кожного є і сильні, і слабкі картки.',
    '',
    '🔁 Кожен раунд гравці відкривають 1–2 картки й обговорюють скільки завгодно — часу ніхто не обмежує. Відкрив(-ла) картку → «Готовий».',
    '',
    '🗳 Потім голосування: хто набрав найбільше голосів — вибуває. Нічия → усі разом обирають: переголосувати, пропустити раунд (раз за гру) або кинути жереб.',
    '',
    '🏚 Картка бункера, загроза всередині й звістки ззовні — головні аргументи. Наприкінці гра оцінить, чи виживуть ті, хто потрапив у бункер.',
    '',
    '💡 Слабка картка — не вирок: шукай, де мінус стає плюсом, і обʼєднуйся з іншими. Обговорюєте персонажів, а не гравців.',
].join('\n')

const BTN = { play: '🎮 Грати', rules: '📖 Правила', review: '⭐ Залишити відгук', support: '🆘 Підтримка' }
const MENU = { keyboard: [[{ text: BTN.play }, { text: BTN.rules }], [{ text: BTN.review }, { text: BTN.support }]], resize_keyboard: true, is_persistent: true }

const SUPPORT_LIMIT = 10 // звернень на годину від одного гравця — захист від спаму
const MAX_TEXT = 2000

// Мітка в повідомленні адміністраторці: за нею знаємо, кому відповідати
const tag = (userId) => `#u${userId}`
const tagOf = (text) => { const m = /#u(\d+)/.exec(text || ''); return m ? Number(m[1]) : null }

function who(from = {}) {
    const name = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'без імені'
    return from.username ? `${name} (@${from.username})` : name
}

function createBot({ token, adminChatId, gameUrl, fetchImpl = (...a) => fetch(...a), log = console }) {
    const admin = adminChatId ? Number(adminChatId) : null
    const states = new Map() // userId → { mode: 'review_rating' | 'review_text' | 'support', rating }
    const supportHits = new Map() // userId → [час звернень]
    let offset = 0
    let running = false

    async function call(method, body) {
        const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
        })
        const data = await res.json().catch(() => ({}))
        if (!data.ok) throw new Error(`Telegram ${method}: ${data.description || res.status}`)
        return data.result
    }
    const send = (chatId, text, extra = {}) => call('sendMessage', { chat_id: chatId, text, ...extra })

    // Telegram не приймає localhost у кнопках-посиланнях
    const playable = /^https:\/\//.test(gameUrl || '')

    async function showMenu(chatId, text = 'Привіт! Це бот гри «Бункер» 🏚\nОбери, що потрібно:') {
        await send(chatId, text, { reply_markup: MENU })
    }

    async function play(chatId) {
        if (!playable) return send(chatId, 'Гра ще готується до запуску — скоро тут зʼявиться посилання 🙌')
        await send(chatId, 'Збирай компанію й заходь 👇', { reply_markup: { inline_keyboard: [[{ text: '🎮 Відкрити гру', url: gameUrl }]] } })
    }

    async function askRating(chatId, userId) {
        states.set(userId, { mode: 'review_rating' })
        const stars = [1, 2, 3, 4, 5].map(n => ({ text: '⭐'.repeat(n), callback_data: `rate:${n}` }))
        await send(chatId, 'Як тобі гра? Постав оцінку:', { reply_markup: { inline_keyboard: [stars.slice(0, 3), stars.slice(3)] } })
    }

    async function askSupport(chatId, userId) {
        states.set(userId, { mode: 'support' })
        await send(chatId, 'Опиши проблему або питання одним повідомленням. Можна додати скриншот 📎\nЯкщо проблема в грі — напиши код кімнати й що саме сталося.\n\nПередумав(-ла)? Натисни /cancel')
    }

    function overLimit(userId) {
        const now = Date.now()
        const hits = (supportHits.get(userId) || []).filter(t => now - t < 60 * 60 * 1000)
        hits.push(now)
        supportHits.set(userId, hits)
        return hits.length > SUPPORT_LIMIT
    }

    // Гравець написав звернення — пересилаємо адміністраторці з міткою
    async function forwardSupport(msg) {
        const userId = msg.from.id
        states.delete(userId)
        if (overLimit(userId)) return send(msg.chat.id, 'Забагато звернень за годину. Спробуй трохи пізніше 🙏')
        if (!admin) {
            log.warn('Бот: TELEGRAM_ADMIN_CHAT_ID не заповнено — звернення нікуди переслати')
            return send(msg.chat.id, 'Підтримка ще налаштовується. Спробуй, будь ласка, пізніше 🙏')
        }
        const header = `🆘 Звернення ${tag(userId)}\nВід: ${who(msg.from)}\n(щоб відповісти — зроби reply на це повідомлення)`
        if (msg.text) await send(admin, `${header}\n\n${msg.text.slice(0, MAX_TEXT)}`)
        else await call('copyMessage', { chat_id: admin, from_chat_id: msg.chat.id, message_id: msg.message_id, caption: `${header}\n\n${(msg.caption || '').slice(0, 800)}` })
        await send(msg.chat.id, 'Дякуємо! Звернення передано ✅ Відповідь прийде сюди, у цей чат.', { reply_markup: MENU })
    }

    async function sendReview(chatId, from, rating, text) {
        states.delete(from.id)
        if (admin) {
            const body = `${'⭐'.repeat(rating)} Відгук ${rating}/5 ${tag(from.id)}\nВід: ${who(from)}` + (text ? `\n\n${text.slice(0, MAX_TEXT)}` : '')
            await send(admin, body)
        } else log.warn('Бот: TELEGRAM_ADMIN_CHAT_ID не заповнено — відгук не переслано')
        log.log(`Відгук ${rating}/5 від ${from.id}`)
        await send(chatId, rating >= 4 ? 'Дякуємо за відгук! 💛 Клич друзів — грати веселіше разом.' : 'Дякуємо, що написав(-ла)! Ми врахуємо це й зробимо гру кращою 🛠', { reply_markup: MENU })
    }

    // Адміністраторка відповідає (reply) на звернення — передаємо гравцеві
    async function adminReply(msg) {
        const replied = msg.reply_to_message
        const userId = tagOf(replied?.text || replied?.caption)
        if (!userId) return send(msg.chat.id, 'Щоб відповісти гравцеві, зроби reply саме на повідомлення зі зверненням (з міткою #u…).')
        try {
            if (msg.text) await send(userId, `💬 Відповідь підтримки:\n\n${msg.text}`)
            else {
                await send(userId, '💬 Відповідь підтримки:')
                await call('copyMessage', { chat_id: userId, from_chat_id: msg.chat.id, message_id: msg.message_id })
            }
            await send(msg.chat.id, '✅ Надіслано')
        } catch (err) {
            await send(msg.chat.id, `Не вдалось надіслати: ${err.message}`)
        }
    }

    async function onMessage(msg) {
        if (!msg.from || msg.from.is_bot) return
        const chatId = msg.chat.id
        const userId = msg.from.id
        const text = (msg.text || '').trim()

        // /id — щоб адміністраторка дізналась свій chat id для .env
        if (text === '/id') return send(chatId, `Твій chat id: ${chatId}`)
        if (admin && chatId === admin && msg.reply_to_message) return adminReply(msg)

        if (text === '/start' || text === '/menu') { states.delete(userId); return showMenu(chatId) }
        if (text === '/cancel') { states.delete(userId); return showMenu(chatId, 'Скасовано. Чим ще допомогти?') }
        if (text === '/rules' || text === BTN.rules) { states.delete(userId); return send(chatId, RULES, { reply_markup: MENU }) }
        if (text === '/play' || text === BTN.play) { states.delete(userId); return play(chatId) }
        if (text === '/review' || text === BTN.review) return askRating(chatId, userId)
        if (text === '/support' || text === BTN.support) return askSupport(chatId, userId)

        const state = states.get(userId)
        if (state?.mode === 'support') return forwardSupport(msg)
        if (state?.mode === 'review_text') return sendReview(chatId, msg.from, state.rating, text)
        if (state?.mode === 'review_rating') return send(chatId, 'Спершу натисни на зірочки вище ⭐')
        return showMenu(chatId, 'Не зовсім зрозумів(-ла) 🙂 Обери дію в меню:')
    }

    async function onCallback(q) {
        const userId = q.from.id
        const chatId = q.message?.chat.id
        await call('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {})
        if (!chatId) return
        const rate = /^rate:([1-5])$/.exec(q.data || '')
        if (rate) {
            const rating = Number(rate[1])
            states.set(userId, { mode: 'review_text', rating })
            return send(chatId, `Оцінка: ${'⭐'.repeat(rating)}\nНапиши кілька слів — що сподобалось, чого бракує? Або натисни кнопку нижче.`, {
                reply_markup: { inline_keyboard: [[{ text: 'Без коментаря', callback_data: 'review:skip' }]] },
            })
        }
        if (q.data === 'review:skip') {
            const state = states.get(userId)
            if (state?.mode === 'review_text') return sendReview(chatId, q.from, state.rating, '')
        }
    }

    async function handleUpdate(update) {
        try {
            if (update.message) await onMessage(update.message)
            else if (update.callback_query) await onCallback(update.callback_query)
        } catch (err) {
            log.error('Бот: помилка обробки', err.message)
        }
    }

    // Long polling: Telegram тримає запит до 50 с і віддає нові повідомлення
    async function start() {
        running = true
        await call('deleteWebhook', {}).catch(() => {})
        await call('setMyCommands', {
            commands: [
                { command: 'start', description: 'Меню' },
                { command: 'rules', description: 'Правила гри' },
                { command: 'review', description: 'Залишити відгук' },
                { command: 'support', description: 'Написати в підтримку' },
            ],
        }).catch(err => log.warn('Бот:', err.message))
        log.log('🤖 Telegram-бот запущено')
        while (running) {
            try {
                const updates = await call('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] })
                for (const u of updates) {
                    offset = u.update_id + 1
                    await handleUpdate(u)
                }
            } catch (err) {
                if (!running) break
                log.error('Бот: зʼєднання з Telegram —', err.message)
                await new Promise(r => setTimeout(r, 5000))
            }
        }
    }

    return { handleUpdate, start, stop: () => { running = false }, states }
}

module.exports = { createBot, RULES, BTN }
