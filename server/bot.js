// Telegram-бот гри: правила, інструкція зі скрінами (guide/), часті питання (faq.js), відгук із рейтингом, звернення в підтримку. Мови: українська й англійська.
// Звернення й відгуки бот пересилає адміністраторці (TELEGRAM_ADMIN_CHAT_ID) — їй завжди українською.
// Відповідь адміністраторки (кнопка «Відповісти» або reply на звернення) бот передає гравцеві.
// Працює через long polling — окремий вебхук і публічна адреса не потрібні.
// Тексти шлемо без parse_mode: так текст гравця не може «зламати» розмітку
const fs = require('fs')
const path = require('path')
const { GUIDE } = require('./guide')
const { FAQ } = require('./faq')

// Короткі правила. Повні — у грі (bunker-game/src/components/RulesModal.tsx): міняєш правила там — онови й тут
const TEXT = {
    uk: {
        btn: { play: '🎮 Грати', rules: '📖 Правила', guide: '📱 Як користуватися', review: '⭐ Залишити відгук', support: '❓ Питання й підтримка', lang: '🌐 Мова' },
        hello: 'Привіт! Це бот гри «Бункер» 🏚\nОбери, що потрібно:',
        pickLang: 'Обери мову / Choose your language:',
        langSet: 'Готово, мова — українська 🇺🇦',
        rules: [
            '📖 ЯК ГРАТИ В «БУНКЕР»',
            '',
            '🎯 Сталася катастрофа. Місць у бункері вистачить лише третині гравців. Переконай інших, що саме ти потрібен(-на) для виживання, — і голосуйте, кого не брати.',
            '',
            '🃏 У кожного 8 карток: Вік, Професія, Здоровʼя, Хобі, Багаж, Знання, Факт, Фобія. Професію видно одразу, решта — таємниця. У кожного є і сильні, і слабкі картки.',
            '',
            '🔁 Кожен раунд гравці відкривають 1–2 картки й обговорюють скільки завгодно — часу ніхто не обмежує. Відкрив(-ла) картку → «Готовий».',
            '',
            '🗳 Коли картку відкрили всі й більшість готова — голосування. Воно таємне: видно лише, хто вибуває, а кількість голосів — тільки за нічиєї. Нічия → усі разом обирають: переголосувати, пропустити раунд (раз за гру) або кинути жереб.',
            '',
            '🏚 Картка бункера, підказка про загрозу й звістки ззовні — головні аргументи. Сама загроза відкриється перед останнім раундом (у грі на чотирьох — аж у фіналі). Наприкінці гра оцінить, чи виживуть ті, хто потрапив у бункер.',
            '',
            '💡 Слабка картка — не вирок: шукай, де мінус стає плюсом, і обʼєднуйся з іншими. Обговорюєте персонажів, а не гравців.',
            '',
            '🌐 Мову гри обирають на головній (UA / EN). Картки в кімнаті — мовою хоста.\n\n📱 Куди натискати — покаже «Як користуватися» в меню.',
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
        faq: '❓ Часті питання\n\nНатисни на своє — відповідь прийде одразу. Немає потрібного? Постав своє питання 👇',
        ask: '✍️ Поставити своє питання',
        askMore: '✍️ Не допомогло — написати нам',
        askAgain: '✍️ Написати ще',
        allQuestions: '← Усі питання',
        support: 'Опиши проблему або питання одним повідомленням. Можна додати скриншот 📎\nЯкщо проблема в грі — напиши код кімнати й що саме сталося.\n\nПередумав(-ла)? Натисни /cancel',
        sentOk: 'Дякуємо! Звернення передано ✅ Відповідь прийде сюди, у цей чат.',
        tooMany: 'Забагато звернень за годину. Спробуй трохи пізніше 🙏',
        notReady: 'Підтримка ще налаштовується. Спробуй, будь ласка, пізніше 🙏',
        cancelled: 'Скасовано. Чим ще допомогти?',
        unknown: 'Не зовсім зрозумів(-ла) 🙂 Обери дію в меню:',
        answer: '💬 Відповідь підтримки:',
        yourId: (id) => `Твій chat id: ${id}`,
        commands: ['Меню', 'Перейти до гри', 'Правила гри', 'Як користуватися (зі скрінами)', 'Залишити відгук', 'Часті питання й підтримка', 'Змінити мову'],
    },
    en: {
        btn: { play: '🎮 Play', rules: '📖 Rules', guide: '📱 How to use', review: '⭐ Leave a review', support: '❓ Questions & support', lang: '🌐 Language' },
        hello: 'Hi! This is the «Bunker» game bot 🏚\nWhat do you need?',
        pickLang: 'Обери мову / Choose your language:',
        langSet: 'Done, language set to English 🇬🇧',
        rules: [
            '📖 HOW TO PLAY «BUNKER»',
            '',
            '🎯 A disaster has struck. The bunker only has room for a third of the players. Convince the others that you are the one they need to survive — and vote on who stays outside.',
            '',
            '🃏 Everyone gets 8 cards: Age, Profession, Health, Hobby, Luggage, Knowledge, Fact, Phobia. Your profession is visible from the start; the rest is secret. Everyone has both strong and weak cards.',
            '',
            '🔁 Each round, players reveal 1–2 cards and discuss for as long as they like — there is no time limit. Revealed your card? Press «Ready».',
            '',
            '🗳 Once everyone has revealed a card and most are ready, you vote. It is secret: you only see who is out, and vote totals are shown only for a tie. A tie? Everyone decides together: revote, skip the round (once per game) or draw lots.',
            '',
            '🏚 The bunker card, the clue about the threat and the news from outside are your main arguments. The threat itself is revealed before the last round (in a four-player game, only at the end). At the end, the game judges whether the people in the bunker will survive.',
            '',
            '💡 A weak card is not a death sentence: find where a minus becomes a plus and team up with others. You are arguing about characters, not about the players.',
            '',
            '🌐 Pick the game language on the home page (UA / EN). Cards in a room are in the host\'s language.\n\n📱 Not sure where to tap? Open «How to use» in the menu.',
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
        faq: '❓ Frequently asked questions\n\nTap yours to get the answer right away. Not on the list? Ask your own 👇',
        ask: '✍️ Ask your own question',
        askMore: '✍️ Didn\'t help — write to us',
        askAgain: '✍️ Write again',
        allQuestions: '← All questions',
        support: 'Describe the problem or question in one message. You can attach a screenshot 📎\nIf it is a problem in a game, include the room code and what happened.\n\nChanged your mind? Tap /cancel',
        sentOk: 'Thank you! Your message has been sent ✅ The reply will come here, in this chat.',
        tooMany: 'Too many messages in an hour. Please try again a bit later 🙏',
        notReady: 'Support is still being set up. Please try again later 🙏',
        cancelled: 'Cancelled. Anything else?',
        unknown: 'Sorry, I did not quite get that 🙂 Pick an option from the menu:',
        answer: '💬 Reply from support:',
        yourId: (id) => `Your chat id: ${id}`,
        commands: ['Menu', 'Open the game', 'Game rules', 'How to use (with screenshots)', 'Leave a review', 'FAQ and support', 'Change language'],
    },
}
const LANGS = Object.keys(TEXT)
const FLAG = { uk: '🇺🇦', en: '🇬🇧' }

// Будь-яка кнопка меню будь-якою мовою → дія
const ACTION_BY_BUTTON = new Map()
for (const lang of LANGS) for (const [action, label] of Object.entries(TEXT[lang].btn)) ACTION_BY_BUTTON.set(label, action)
// Старі написи: у гравців у чаті могла лишитися попередня клавіатура
for (const label of ['🆘 Підтримка', '🆘 Support']) ACTION_BY_BUTTON.set(label, 'support')
const COMMANDS = { '/start': 'menu', '/menu': 'menu', '/rules': 'rules', '/guide': 'guide', '/play': 'play', '/review': 'review', '/support': 'support', '/faq': 'support', '/language': 'lang', '/cancel': 'cancel' }

const menuFor = (t) => ({ keyboard: [[{ text: t.btn.play }, { text: t.btn.rules }], [{ text: t.btn.guide }, { text: t.btn.review }], [{ text: t.btn.support }, { text: t.btn.lang }]], resize_keyboard: true, is_persistent: true })

const SUPPORT_LIMIT = 10 // звернень на годину від одного гравця — захист від спаму
const MAX_TEXT = 2000

// Кнопка під зверненням: кому відповідати й на яке саме повідомлення гравця
const answerButton = (userId, messageId) => ({ inline_keyboard: [[{ text: '✍️ Відповісти', callback_data: `answer:${userId}:${messageId}` }]] })
const parseAnswer = (data) => { const m = /^answer:(\d+):(\d+)$/.exec(data || ''); return m ? { userId: Number(m[1]), messageId: Number(m[2]) } : null }

// Мітка в повідомленні адміністраторці: за нею знаємо, кому відповідати
const tag = (userId) => `#u${userId}`
const tagOf = (text) => { const m = /#u(\d+)/.exec(text || ''); return m ? Number(m[1]) : null }

// Кому адресовано reply адміністраторки: спершу з кнопки, інакше (відгуки, старі звернення) — з мітки
function targetOf(replied) {
    const target = parseAnswer(replied?.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data)
    if (target) return target
    const userId = tagOf(replied?.text || replied?.caption)
    return userId ? { userId } : null
}

function who(from = {}) {
    const name = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'без імені'
    return from.username ? `${name} (@${from.username})` : name
}

// langFile — де памʼятати вибрану мову між перезапусками (null — лише в памʼяті)
function createBot({ token, adminChatId, gameUrl, langFile = null, fetchImpl = (...a) => fetch(...a), log = console }) {
    const admin = adminChatId ? Number(adminChatId) : null
    const states = new Map() // userId → { mode: 'review_rating' | 'review_text' | 'support' | 'answer', rating, target }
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
    // Те саме, але з фото: JSON-поля й файл в одному запиті
    async function callWithFile(method, body, file) {
        const form = new FormData()
        for (const [key, value] of Object.entries(body)) form.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value))
        form.append('file', new Blob([await fs.promises.readFile(file)], { type: 'image/jpeg' }), path.basename(file))
        const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body: form })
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

    // Інструкція: одне повідомлення зі скріном, кнопки ◀ ▶ гортають його на місці (чат не засмічується)
    const photoIds = new Map() // файл → file_id у Telegram: вдруге той самий скрін не завантажуємо
    async function showGuide(chatId, from, step = 0, messageId = null) {
        const steps = GUIDE[langOf(from)]
        const { file, caption } = steps[step]
        const nav = []
        if (step > 0) nav.push({ text: '◀', callback_data: `guide:${step - 1}` })
        if (step < steps.length - 1) nav.push({ text: `▶ ${step + 2}/${steps.length}`, callback_data: `guide:${step + 1}` })
        const rows = [nav]
        if (playable) rows.push([{ text: t(from).open, url: gameUrl }])
        const known = photoIds.get(file)
        const photo = known || 'attach://file'
        const body = { chat_id: chatId, reply_markup: { inline_keyboard: rows } }
        const [method, full] = messageId
            ? ['editMessageMedia', { ...body, message_id: messageId, media: { type: 'photo', media: photo, caption } }]
            : ['sendPhoto', { ...body, photo, caption }]
        const result = known ? await call(method, full) : await callWithFile(method, full, file)
        const id = result?.photo?.at(-1)?.file_id
        if (id) photoIds.set(file, id)
    }

    async function askRating(chatId, from) {
        states.set(from.id, { mode: 'review_rating' })
        const stars = [1, 2, 3, 4, 5].map(n => ({ text: '⭐'.repeat(n), callback_data: `rate:${n}` }))
        await send(chatId, t(from).rate, { reply_markup: { inline_keyboard: [stars.slice(0, 3), stars.slice(3)] } })
    }

    // Список питань і відповіді — в одному повідомленні: воно міняється на місці
    async function showFaq(chatId, from, id = null, messageId = null) {
        const item = FAQ[langOf(from)].find(f => f.id === id)
        const text = item ? `${item.q}\n\n${item.a}` : t(from).faq
        const rows = item
            ? [[{ text: t(from).askMore, callback_data: 'ask' }], [{ text: t(from).allQuestions, callback_data: 'faq' }]]
            : [...FAQ[langOf(from)].map(f => [{ text: f.q, callback_data: `faq:${f.id}` }]), [{ text: t(from).ask, callback_data: 'ask' }]]
        const body = { chat_id: chatId, text, reply_markup: { inline_keyboard: rows } }
        return messageId ? call('editMessageText', { ...body, message_id: messageId }) : call('sendMessage', body)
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
        const header = `🆘 Звернення ${tag(from.id)} ${FLAG[langOf(from)]}\nВід: ${who(from)}\n(щоб відповісти — натисни кнопку під повідомленням)`
        const reply_markup = answerButton(from.id, msg.message_id)
        if (msg.text) await send(admin, `${header}\n\n${msg.text.slice(0, MAX_TEXT)}`, { reply_markup })
        else await call('copyMessage', { chat_id: admin, from_chat_id: msg.chat.id, message_id: msg.message_id, caption: `${header}\n\n${(msg.caption || '').slice(0, 800)}`, reply_markup })
        await send(msg.chat.id, t(from).sentOk, { reply_markup: menuFor(t(from)) })
    }

    async function sendReview(chatId, from, rating, text) {
        states.delete(from.id)
        if (admin) {
            const body = `${'⭐'.repeat(rating)} Відгук ${rating}/5 ${tag(from.id)} ${FLAG[langOf(from)]}\nВід: ${who(from)}` + (text ? `\n\n${text.slice(0, MAX_TEXT)}` : '')
            await send(admin, body, { reply_markup: answerButton(from.id, 0) }) // 0 — без прикріплення до повідомлення
        } else log.warn('Бот: TELEGRAM_ADMIN_CHAT_ID не заповнено — відгук не переслано')
        log.log(`Відгук ${rating}/5 від ${from.id}`)
        await send(chatId, rating >= 4 ? t(from).thanksGood : t(from).thanksBad, { reply_markup: menuFor(t(from)) })
    }

    // Адміністраторка натиснула «Відповісти»: її наступне повідомлення піде гравцеві
    async function askAnswer(chatId, from, target, message) {
        states.set(from.id, { mode: 'answer', target })
        const name = /^Від: (.+)$/m.exec(message.text || message.caption || '')?.[1]
        await send(chatId, `Напиши відповідь${name ? ` для ${name}` : ''} одним повідомленням — я передам. Можна фото.\n\nПередумав(-ла)? Натисни /cancel`)
    }

    // Відповідь адміністраторки (після кнопки або reply на звернення) — передаємо гравцеві його мовою
    async function adminReply(msg, target = null) {
        states.delete(msg.from.id)
        target ??= targetOf(msg.reply_to_message)
        if (!target) return send(msg.chat.id, 'Щоб відповісти гравцеві, зроби reply саме на повідомлення зі зверненням (з міткою #u…).')
        const { userId, messageId } = target
        const { answer: heading, askAgain } = TEXT[langs.get(userId) || 'uk']
        // Прикріплюємо до питання гравця, щоб було видно, на що відповідь; «Написати ще» — продовжити розмову
        const extra = { reply_markup: { inline_keyboard: [[{ text: askAgain, callback_data: 'ask' }]] } }
        if (messageId) extra.reply_parameters = { message_id: messageId, allow_sending_without_reply: true }
        try {
            if (msg.text) await send(userId, `${heading}\n\n${msg.text}`, extra)
            else {
                await send(userId, heading)
                await call('copyMessage', { chat_id: userId, from_chat_id: msg.chat.id, message_id: msg.message_id, ...extra })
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
        if (admin && chatId === admin && targetOf(msg.reply_to_message)) return adminReply(msg)

        const action = COMMANDS[text] || ACTION_BY_BUTTON.get(text)
        if (action) states.delete(from.id)
        switch (action) {
            // Перший /start — спершу питаємо мову
            case 'menu': return langs.has(from.id) ? showMenu(chatId, from) : askLang(chatId)
            case 'lang': return askLang(chatId)
            case 'cancel': return showMenu(chatId, from, t(from).cancelled)
            case 'rules': return send(chatId, t(from).rules, { reply_markup: menuFor(t(from)) })
            case 'guide': return showGuide(chatId, from)
            case 'play': return play(chatId, from)
            case 'review': return askRating(chatId, from)
            case 'support': return showFaq(chatId, from)
        }

        const state = states.get(from.id)
        if (state?.mode === 'answer') return adminReply(msg, state.target)
        if (admin && chatId === admin && msg.reply_to_message && !state) return adminReply(msg) // reply не на звернення — підкажемо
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
        const guide = /^guide:(\d)$/.exec(q.data || '')
        if (guide && GUIDE[langOf(from)][guide[1]]) return showGuide(chatId, from, Number(guide[1]), q.message.message_id)
        if (q.data === 'ask') return askSupport(chatId, from)
        const faq = /^faq(?::(\w+))?$/.exec(q.data || '')
        if (faq) {
            states.delete(from.id)
            return showFaq(chatId, from, faq[1], q.message.message_id)
        }
        const answer = parseAnswer(q.data)
        if (answer && admin && chatId === admin) return askAnswer(chatId, from, answer, q.message)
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
        const names = ['start', 'play', 'rules', 'guide', 'review', 'support', 'language']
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
