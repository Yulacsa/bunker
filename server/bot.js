// Telegram-бот гри: правила, відгук із рейтингом, звернення в підтримку. Мови: українська й англійська.
// Звернення й відгуки бот пересилає адміністраторці (TELEGRAM_ADMIN_CHAT_ID) — їй завжди українською.
// Відповідь адміністраторки (reply на звернення) бот передає гравцеві.
// Працює через long polling — окремий вебхук і публічна адреса не потрібні.
// Тексти шлемо без parse_mode: так текст гравця не може «зламати» розмітку
const fs = require('fs')
const path = require('path')

// Короткі правила. Повні — у грі (bunker-game/src/components/RulesModal.tsx): міняєш правила там — онови й тут
const TEXT = {
    uk: {
        btn: { play: '🎮 Грати', rules: '📖 Правила', review: '⭐ Залишити відгук', support: '🆘 Підтримка', lang: '🌐 Мова' },
        hello: 'Привіт! Це бот гри «Бункер» 🏚\nОбери, що потрібно:',
        pickLang: 'Обери мову / Choose your language:',
        langSet: 'Готово, мова — українська 🇺🇦',
        rules: [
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
            '',
            '🌐 Мову гри можна перемкнути на головній (UA / EN), а мову карток обирає хост у лобі.',
        ].join('\n'),
        soon: 'Гра ще готується до запуску — скоро тут зʼявиться посилання 🙌',
        go: 'Збирай компанію й заходь 👇',
        open: '🎮 Відкрити гру',
        rate: 'Як тобі гра? Постав оцінку:',
        rated: (stars) => `Оцінка: ${stars}\nНапиши кілька слів — що сподобалось, чого бракує? Або натисни кнопку нижче.`,
        noComment: 'Без коментаря',
        tapStars: 'Спершу натисни на зірочки вище ⭐',
        thanksGood: 'Дякуємо за відгук! 💛 Клич друзів — грати веселіше разом.',
        thanksBad: 'Дякуємо, що написав(-ла)! Ми врахуємо це й зробимо гру кращою 🛠',
        support: 'Опиши проблему або питання одним повідомленням. Можна додати скриншот 📎\nЯкщо проблема в грі — напиши код кімнати й що саме сталося.\n\nПередумав(-ла)? Натисни /cancel',
        sentOk: 'Дякуємо! Звернення передано ✅ Відповідь прийде сюди, у цей чат.',
        tooMany: 'Забагато звернень за годину. Спробуй трохи пізніше 🙏',
        notReady: 'Підтримка ще налаштовується. Спробуй, будь ласка, пізніше 🙏',
        cancelled: 'Скасовано. Чим ще допомогти?',
        unknown: 'Не зовсім зрозумів(-ла) 🙂 Обери дію в меню:',
        answer: '💬 Відповідь підтримки:',
        yourId: (id) => `Твій chat id: ${id}`,
        commands: ['Меню', 'Правила гри', 'Залишити відгук', 'Написати в підтримку', 'Змінити мову'],
    },
    en: {
        btn: { play: '🎮 Play', rules: '📖 Rules', review: '⭐ Leave a review', support: '🆘 Support', lang: '🌐 Language' },
        hello: 'Hi! This is the «Bunker» game bot 🏚\nWhat do you need?',
        pickLang: 'Обери мову / Choose your language:',
        langSet: 'Done, language set to English 🇬🇧',
        rules: [
            '📖 HOW TO PLAY «BUNKER»',
            '',
            '🎯 A disaster has struck. The bunker only has room for a third of the players. Convince the others that you are the one they need to survive — and vote on who stays outside.',
            '',
            '🃏 Everyone gets 8 cards: Age, Profession, Health, Hobby, Luggage, Knowledge, Personality, Phobia. Your profession is visible from the start; the rest is secret. Everyone has both strong and weak cards.',
            '',
            '🔁 Each round, players reveal 1–2 cards and discuss for as long as they like — there is no time limit. Revealed your card? Press «Ready».',
            '',
            '🗳 Then comes the vote: whoever gets the most votes is out. A tie? Everyone decides together: revote, skip the round (once per game) or draw lots.',
            '',
            '🏚 The bunker card, the threat inside and the news from outside are your main arguments. At the end, the game judges whether the people in the bunker will survive.',
            '',
            '💡 A weak card is not a death sentence: find where a minus becomes a plus and team up with others. You are arguing about characters, not about the players.',
            '',
            '🌐 Switch the game language on the home page (UA / EN); the host picks the card language in the lobby.',
        ].join('\n'),
        soon: 'The game is getting ready to launch — the link will appear here soon 🙌',
        go: 'Gather your friends and jump in 👇',
        open: '🎮 Open the game',
        rate: 'How do you like the game? Give it a rating:',
        rated: (stars) => `Rating: ${stars}\nWrite a few words — what did you like, what is missing? Or tap the button below.`,
        noComment: 'No comment',
        tapStars: 'Please tap the stars above first ⭐',
        thanksGood: 'Thanks for the review! 💛 Bring your friends — it is more fun together.',
        thanksBad: 'Thanks for telling us! We will take it into account and make the game better 🛠',
        support: 'Describe the problem or question in one message. You can attach a screenshot 📎\nIf it is a problem in a game, include the room code and what happened.\n\nChanged your mind? Tap /cancel',
        sentOk: 'Thank you! Your message has been sent ✅ The reply will come here, in this chat.',
        tooMany: 'Too many messages in an hour. Please try again a bit later 🙏',
        notReady: 'Support is still being set up. Please try again later 🙏',
        cancelled: 'Cancelled. Anything else?',
        unknown: 'Sorry, I did not quite get that 🙂 Pick an option from the menu:',
        answer: '💬 Reply from support:',
        yourId: (id) => `Your chat id: ${id}`,
        commands: ['Menu', 'Game rules', 'Leave a review', 'Contact support', 'Change language'],
    },
}
const LANGS = Object.keys(TEXT)
const FLAG = { uk: '🇺🇦', en: '🇬🇧' }

// Будь-яка кнопка меню будь-якою мовою → дія
const ACTION_BY_BUTTON = new Map()
for (const lang of LANGS) for (const [action, label] of Object.entries(TEXT[lang].btn)) ACTION_BY_BUTTON.set(label, action)
const COMMANDS = { '/start': 'menu', '/menu': 'menu', '/rules': 'rules', '/play': 'play', '/review': 'review', '/support': 'support', '/language': 'lang', '/cancel': 'cancel' }

const menuFor = (t) => ({ keyboard: [[{ text: t.btn.play }, { text: t.btn.rules }], [{ text: t.btn.review }, { text: t.btn.support }], [{ text: t.btn.lang }]], resize_keyboard: true, is_persistent: true })

const SUPPORT_LIMIT = 10 // звернень на годину від одного гравця — захист від спаму
const MAX_TEXT = 2000

// Мітка в повідомленні адміністраторці: за нею знаємо, кому відповідати
const tag = (userId) => `#u${userId}`
const tagOf = (text) => { const m = /#u(\d+)/.exec(text || ''); return m ? Number(m[1]) : null }

function who(from = {}) {
    const name = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'без імені'
    return from.username ? `${name} (@${from.username})` : name
}

// langFile — де памʼятати вибрану мову між перезапусками (null — лише в памʼяті)
function createBot({ token, adminChatId, gameUrl, langFile = null, fetchImpl = (...a) => fetch(...a), log = console }) {
    const admin = adminChatId ? Number(adminChatId) : null
    const states = new Map() // userId → { mode: 'review_rating' | 'review_text' | 'support', rating }
    const supportHits = new Map() // userId → [час звернень]
    const langs = new Map() // userId → 'uk' | 'en'
    let offset = 0
    let running = false

    if (langFile) {
        try { for (const [id, lang] of Object.entries(JSON.parse(fs.readFileSync(langFile, 'utf8')))) if (TEXT[lang]) langs.set(Number(id), lang) } catch { /* файлу ще немає */ }
    }
    function saveLangs() {
        if (!langFile) return
        try {
            fs.mkdirSync(path.dirname(langFile), { recursive: true })
            fs.writeFileSync(langFile, JSON.stringify(Object.fromEntries(langs)))
        } catch (err) { log.warn('Бот: не вдалось зберегти мови —', err.message) }
    }

    // Мова: вибрана гравцем, інакше — мова його Telegram (українська для uk/ru, решта — англійська)
    const langOf = (from) => langs.get(from.id) || (/^(uk|ru)/.test(from.language_code || 'uk') ? 'uk' : 'en')
    const t = (from) => TEXT[langOf(from)]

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

    const showMenu = (chatId, from, text = t(from).hello) => send(chatId, text, { reply_markup: menuFor(t(from)) })

    async function askLang(chatId) {
        await send(chatId, TEXT.uk.pickLang, { reply_markup: { inline_keyboard: [[{ text: '🇺🇦 Українська', callback_data: 'lang:uk' }, { text: '🇬🇧 English', callback_data: 'lang:en' }]] } })
    }

    async function play(chatId, from) {
        if (!playable) return send(chatId, t(from).soon)
        await send(chatId, t(from).go, { reply_markup: { inline_keyboard: [[{ text: t(from).open, url: gameUrl }]] } })
    }

    async function askRating(chatId, from) {
        states.set(from.id, { mode: 'review_rating' })
        const stars = [1, 2, 3, 4, 5].map(n => ({ text: '⭐'.repeat(n), callback_data: `rate:${n}` }))
        await send(chatId, t(from).rate, { reply_markup: { inline_keyboard: [stars.slice(0, 3), stars.slice(3)] } })
    }

    async function askSupport(chatId, from) {
        states.set(from.id, { mode: 'support' })
        await send(chatId, t(from).support)
    }

    function overLimit(userId) {
        const now = Date.now()
        const hits = (supportHits.get(userId) || []).filter(time => now - time < 60 * 60 * 1000)
        hits.push(now)
        supportHits.set(userId, hits)
        return hits.length > SUPPORT_LIMIT
    }

    // Гравець написав звернення — пересилаємо адміністраторці з міткою (і мовою гравця, щоб знати, як відповідати)
    async function forwardSupport(msg) {
        const from = msg.from
        states.delete(from.id)
        if (overLimit(from.id)) return send(msg.chat.id, t(from).tooMany)
        if (!admin) {
            log.warn('Бот: TELEGRAM_ADMIN_CHAT_ID не заповнено — звернення нікуди переслати')
            return send(msg.chat.id, t(from).notReady)
        }
        const header = `🆘 Звернення ${tag(from.id)} ${FLAG[langOf(from)]}\nВід: ${who(from)}\n(щоб відповісти — зроби reply на це повідомлення)`
        if (msg.text) await send(admin, `${header}\n\n${msg.text.slice(0, MAX_TEXT)}`)
        else await call('copyMessage', { chat_id: admin, from_chat_id: msg.chat.id, message_id: msg.message_id, caption: `${header}\n\n${(msg.caption || '').slice(0, 800)}` })
        await send(msg.chat.id, t(from).sentOk, { reply_markup: menuFor(t(from)) })
    }

    async function sendReview(chatId, from, rating, text) {
        states.delete(from.id)
        if (admin) {
            const body = `${'⭐'.repeat(rating)} Відгук ${rating}/5 ${tag(from.id)} ${FLAG[langOf(from)]}\nВід: ${who(from)}` + (text ? `\n\n${text.slice(0, MAX_TEXT)}` : '')
            await send(admin, body)
        } else log.warn('Бот: TELEGRAM_ADMIN_CHAT_ID не заповнено — відгук не переслано')
        log.log(`Відгук ${rating}/5 від ${from.id}`)
        await send(chatId, rating >= 4 ? t(from).thanksGood : t(from).thanksBad, { reply_markup: menuFor(t(from)) })
    }

    // Адміністраторка відповідає (reply) на звернення — передаємо гравцеві його мовою
    async function adminReply(msg) {
        const replied = msg.reply_to_message
        const userId = tagOf(replied?.text || replied?.caption)
        if (!userId) return send(msg.chat.id, 'Щоб відповісти гравцеві, зроби reply саме на повідомлення зі зверненням (з міткою #u…).')
        const heading = TEXT[langs.get(userId) || 'uk'].answer
        try {
            if (msg.text) await send(userId, `${heading}\n\n${msg.text}`)
            else {
                await send(userId, heading)
                await call('copyMessage', { chat_id: userId, from_chat_id: msg.chat.id, message_id: msg.message_id })
            }
            await send(msg.chat.id, '✅ Надіслано')
        } catch (err) {
            await send(msg.chat.id, `Не вдалось надіслати: ${err.message}`)
        }
    }

    async function onMessage(msg) {
        const from = msg.from
        if (!from || from.is_bot) return
        const chatId = msg.chat.id
        const text = (msg.text || '').trim()

        // /id — щоб адміністраторка дізналась свій chat id для .env
        if (text === '/id') return send(chatId, t(from).yourId(chatId))
        if (admin && chatId === admin && msg.reply_to_message) return adminReply(msg)

        const action = COMMANDS[text] || ACTION_BY_BUTTON.get(text)
        if (action && action !== 'review' && action !== 'support') states.delete(from.id)
        switch (action) {
            // Перший /start — спершу питаємо мову
            case 'menu': return langs.has(from.id) ? showMenu(chatId, from) : askLang(chatId)
            case 'lang': return askLang(chatId)
            case 'cancel': return showMenu(chatId, from, t(from).cancelled)
            case 'rules': return send(chatId, t(from).rules, { reply_markup: menuFor(t(from)) })
            case 'play': return play(chatId, from)
            case 'review': return askRating(chatId, from)
            case 'support': return askSupport(chatId, from)
        }

        const state = states.get(from.id)
        if (state?.mode === 'support') return forwardSupport(msg)
        if (state?.mode === 'review_text') return sendReview(chatId, from, state.rating, text)
        if (state?.mode === 'review_rating') return send(chatId, t(from).tapStars)
        return showMenu(chatId, from, t(from).unknown)
    }

    async function onCallback(q) {
        const from = q.from
        const chatId = q.message?.chat.id
        await call('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {})
        if (!chatId) return
        const lang = /^lang:(uk|en)$/.exec(q.data || '')
        if (lang) {
            langs.set(from.id, lang[1])
            saveLangs()
            await send(chatId, t(from).langSet)
            return showMenu(chatId, from)
        }
        const rate = /^rate:([1-5])$/.exec(q.data || '')
        if (rate) {
            const rating = Number(rate[1])
            states.set(from.id, { mode: 'review_text', rating })
            return send(chatId, t(from).rated('⭐'.repeat(rating)), {
                reply_markup: { inline_keyboard: [[{ text: t(from).noComment, callback_data: 'review:skip' }]] },
            })
        }
        if (q.data === 'review:skip') {
            const state = states.get(from.id)
            if (state?.mode === 'review_text') return sendReview(chatId, from, state.rating, '')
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

    // Список команд у меню Telegram — окремо для кожної мови інтерфейсу Telegram
    async function setCommands() {
        const names = ['start', 'rules', 'review', 'support', 'language']
        for (const lang of LANGS) {
            const commands = names.map((command, i) => ({ command, description: TEXT[lang].commands[i] }))
            await call('setMyCommands', lang === 'uk' ? { commands } : { commands, language_code: lang }).catch(err => log.warn('Бот:', err.message))
        }
    }

    // Long polling: Telegram тримає запит до 50 с і віддає нові повідомлення
    async function start() {
        running = true
        await call('deleteWebhook', {}).catch(() => {})
        await setCommands()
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

    return { handleUpdate, start, stop: () => { running = false }, states, langs }
}

module.exports = { createBot, TEXT }
