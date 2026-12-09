// Telegram-бот: меню, правила, відгук із рейтингом, звернення в підтримку й відповідь адміністраторки.
// Telegram API підробляємо: записуємо, що бот надіслав
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const { createBot, TEXT } = require('../bot')
const { GUIDE } = require('../guide')
const { FAQ } = require('../faq')
const BTN = TEXT.uk.btn

const ADMIN = 999
const quiet = { log() {}, warn() {}, error() {} }

function makeBot(opts = {}) {
    const calls = []
    const fetchImpl = async (url, init) => {
        calls.push({ method: url.split('/').pop(), body: init.body instanceof FormData ? Object.fromEntries(init.body) : JSON.parse(init.body) })
        return { json: async () => ({ ok: true, result: { message_id: calls.length, photo: [{ file_id: 'small' }, { file_id: `big${calls.length}` }] } }), status: 200 }
    }
    const { user: _u, ...botOpts } = opts
    const bot = createBot({ token: 'T', adminChatId: ADMIN, gameUrl: 'https://bunker.test', fetchImpl, log: quiet, ...botOpts })
    const user = { id: 42, first_name: 'Оля', username: 'olya', language_code: 'uk', ...opts.user }
    const say = (text, extra = {}) => bot.handleUpdate({ message: { message_id: 1, from: user, chat: { id: user.id }, text, ...extra } })
    const tap = (data) => bot.handleUpdate({ callback_query: { id: 'q', from: user, data, message: { message_id: 5, chat: { id: user.id } } } })
    const sent = (chatId) => calls.filter(c => c.method === 'sendMessage' && c.body.chat_id === chatId).map(c => c.body.text)
    return { bot, calls, say, tap, sent, user }
}

test('меню, правила й кнопка гри', async () => {
    const { say, tap, sent, calls } = makeBot()
    await say('/start')
    assert.match(sent(42).at(-1), /Обери мову/, 'перший /start питає мову')
    await tap('lang:uk')
    assert.match(sent(42).at(-1), /бот гри «Бункер»/)
    await say(BTN.rules)
    assert.match(sent(42).at(-1), /ЯК ГРАТИ/)
    await say(BTN.play)
    assert.equal(calls.at(-1).body.reply_markup.inline_keyboard[0][0].url, 'https://bunker.test')
})

test('без https-адреси гри бот не шле кнопку (Telegram не приймає localhost)', async () => {
    const { say, calls } = makeBot({ gameUrl: 'http://localhost:5173' })
    await say(BTN.play)
    assert.equal(calls.at(-1).body.reply_markup, undefined)
})

test('відгук: зірочки → текст → адміністраторці приходить оцінка з текстом', async () => {
    const { say, tap, sent } = makeBot()
    await say(BTN.review)
    await say('просто текст') // ще без оцінки
    assert.match(sent(42).at(-1), /натисни на зірочки/)
    await tap('rate:4')
    await say('Дуже весело, але хочу більше карток')
    const toAdmin = sent(ADMIN).at(-1)
    assert.match(toAdmin, /⭐⭐⭐⭐ Відгук 4\/5 #u42/)
    assert.match(toAdmin, /@olya/)
    assert.match(toAdmin, /більше карток/)
    assert.match(sent(42).at(-1), /Дякуємо/)
})

test('відгук без коментаря', async () => {
    const { say, tap, sent } = makeBot()
    await say('/review')
    await tap('rate:2')
    await tap('review:skip')
    assert.match(sent(ADMIN).at(-1), /Відгук 2\/5/)
})

test('підтримка: звернення → адміністраторці; її reply → гравцеві', async () => {
    const { bot, say, tap, sent } = makeBot()
    await say(BTN.support)
    await tap('ask')
    await say('Кімната ABCD зависла на голосуванні')
    const ticket = sent(ADMIN).at(-1)
    assert.match(ticket, /Звернення #u42/)
    assert.match(ticket, /зависла/)
    assert.match(sent(42).at(-1), /передано/)

    // Адміністраторка відповідає reply на звернення
    await bot.handleUpdate({ message: { message_id: 7, from: { id: ADMIN, first_name: 'Адмін' }, chat: { id: ADMIN }, text: 'Вже виправили, спробуй ще раз', reply_to_message: { text: ticket } } })
    assert.match(sent(42).at(-1), /Відповідь підтримки:\n\nВже виправили/)
    assert.match(sent(ADMIN).at(-1), /Надіслано/)
})

test('скриншот у підтримку копіюється з міткою в підписі', async () => {
    const { say, tap, calls } = makeBot()
    await say('/support')
    await tap('ask')
    await say(undefined, { photo: [{ file_id: 'x' }], caption: 'ось помилка' })
    const copy = calls.find(c => c.method === 'copyMessage')
    assert.equal(copy.body.chat_id, ADMIN)
    assert.match(copy.body.caption, /#u42[\s\S]*ось помилка/)
})

test('/cancel скасовує звернення, звичайний текст поза режимом не пересилається', async () => {
    const { say, tap, sent } = makeBot()
    await say('/support')
    await tap('ask')
    await say('/cancel')
    await say('привіт')
    assert.equal(sent(ADMIN).length, 0)
})

test('без TELEGRAM_ADMIN_CHAT_ID бот чесно каже, що підтримка ще налаштовується', async () => {
    const { say, tap, sent } = makeBot({ adminChatId: null })
    await say('/support')
    await tap('ask')
    await say('допоможіть')
    assert.match(sent(42).at(-1), /налаштовується/)
    await say('/id')
    assert.match(sent(42).at(-1), /chat id: 42/)
})

test('захист від спаму: не більше 10 звернень на годину', async () => {
    const { say, tap, sent } = makeBot()
    for (let i = 0; i < 11; i++) { await tap('ask'); await say(`проблема ${i}`) }
    assert.equal(sent(ADMIN).length, 10)
    assert.match(sent(42).at(-1), /Забагато/)
})

test('англійська: вибір мови → меню, правила й відповідь підтримки англійською', async () => {
    const { bot, say, tap, sent, calls } = makeBot()
    await say('/start')
    await tap('lang:en')
    assert.match(sent(42).at(-1), /Bunker» game bot/)
    assert.equal(calls.at(-1).body.reply_markup.keyboard[0][1].text, TEXT.en.btn.rules)
    await say(TEXT.en.btn.rules)
    assert.match(sent(42).at(-1), /HOW TO PLAY/)
    await say(TEXT.en.btn.support)
    await tap('ask')
    await say('The vote is stuck')
    const ticket = sent(ADMIN).at(-1)
    assert.match(ticket, /Звернення #u42 🇬🇧/, 'адміністраторці — українською, з прапорцем мови гравця')
    await bot.handleUpdate({ message: { message_id: 8, from: { id: ADMIN }, chat: { id: ADMIN }, text: 'Fixed!', reply_to_message: { text: ticket } } })
    assert.match(sent(42).at(-1), /^💬 Reply from support:/)
})

test('без вибору мова береться з Telegram; кнопки обох мов працюють; /language перепитує', async () => {
    const { say, sent } = makeBot({ user: { language_code: 'de' } })
    await say(TEXT.uk.btn.rules) // українська кнопка, але мова гравця — англійська
    assert.match(sent(42).at(-1), /HOW TO PLAY/)
    await say('/language')
    assert.match(sent(42).at(-1), /Choose your language/)
})

test('вибрана мова зберігається між перезапусками', async () => {
    const os = require('os'), path = require('path'), fs = require('fs')
    const file = path.join(os.tmpdir(), `bot-langs-${process.pid}.json`)
    try {
        const first = makeBot({ langFile: file })
        await first.tap('lang:en')
        const second = makeBot({ langFile: file })
        await second.say('/start')
        assert.match(second.sent(42).at(-1), /Bunker» game bot/)
    } finally { fs.rmSync(file, { force: true }) }
})

test('інструкція: скріни є для кожного кроку, підписи вміщаються в Telegram, мови збігаються', () => {
    assert.equal(GUIDE.uk.length, GUIDE.en.length)
    for (const { file, caption } of [...GUIDE.uk, ...GUIDE.en]) {
        assert.ok(fs.statSync(file).size > 10000, file)
        assert.ok(caption.length <= 1024, caption)
    }
})

test('інструкція гортається в одному повідомленні, скрін удруге не завантажується', async () => {
    const { say, tap, calls } = makeBot()
    await say(BTN.guide)
    const first = calls.at(-1)
    assert.equal(first.method, 'sendPhoto')
    assert.ok(first.body.file instanceof Blob)
    assert.match(first.body.caption, /1\/10/)
    const keys = JSON.parse(first.body.reply_markup).inline_keyboard
    assert.deepEqual(keys[0].map(b => b.callback_data), ['guide:1'], 'на першому кроці назад нікуди')
    assert.equal(keys[1][0].url, 'https://bunker.test')

    await tap('guide:1')
    assert.equal(calls.at(-1).method, 'editMessageMedia')
    assert.equal(calls.at(-1).body.message_id, '5')
    await tap('guide:0')
    assert.equal(calls.at(-1).body.media.media, 'big1', 'перший скрін — уже за file_id')
    await tap('guide:9')
    assert.equal(JSON.parse(calls.at(-1).body.reply_markup).inline_keyboard[0].length, 1, 'на останньому — лише назад')
    const count = calls.length
    await tap('guide:10') // такого кроку немає: лише відповідь на натискання
    assert.deepEqual(calls.slice(count).map(c => c.method), ['answerCallbackQuery'])
})

test('часті питання: однакові в обох мовах, заповнені й вміщаються в повідомлення', () => {
    assert.deepEqual(FAQ.uk.map(f => f.id), FAQ.en.map(f => f.id))
    for (const { id, q, a } of [...FAQ.uk, ...FAQ.en]) {
        assert.ok(a.length > 50 && q.length + a.length < 4000, id)
        assert.ok(Buffer.byteLength(`faq:${id}`) <= 64, id)
    }
    for (const { id, q, a } of FAQ.en) assert.doesNotMatch(q + a, /[а-яіїєґ]/i, id)
})

test('готове питання → відповідь одразу, адміністраторку не турбуємо', async () => {
    const { say, tap, sent, calls } = makeBot()
    await say(BTN.support)
    const buttons = calls.at(-1).body.reply_markup.inline_keyboard.flat()
    assert.equal(buttons.length, FAQ.uk.length + 1)
    assert.equal(buttons.at(-1).callback_data, 'ask')
    for (const { callback_data } of buttons.slice(0, -1)) {
        await tap(callback_data)
        const { method, body } = calls.at(-1)
        assert.equal(method, 'editMessageText')
        assert.ok(body.text.includes(FAQ.uk.find(f => `faq:${f.id}` === callback_data).a))
    }
    await tap('faq')
    assert.match(calls.at(-1).body.text, /Часті питання/)
    await say('просто текст')
    assert.equal(sent(ADMIN).length, 0)
})

test('кнопка «Відповісти»: наступне повідомлення адміністраторки йде гравцеві, далі — вже ні', async () => {
    const { bot, say, tap, sent, calls } = makeBot()
    await tap('ask')
    await say('Чи буде нова тема?', { message_id: 77 })
    const ticket = calls.find(c => c.body.chat_id === ADMIN).body
    const data = ticket.reply_markup.inline_keyboard[0][0].callback_data
    assert.equal(data, 'answer:42:77')

    const adminUser = { id: ADMIN, first_name: 'Адмін', language_code: 'uk' }
    const adminSay = (text) => bot.handleUpdate({ message: { message_id: 9, from: adminUser, chat: { id: ADMIN }, text } })
    const adminTap = () => bot.handleUpdate({ callback_query: { id: 'q', from: adminUser, data, message: { message_id: 8, chat: { id: ADMIN }, text: ticket.text } } })
    await adminTap()
    assert.match(sent(ADMIN).at(-1), /Напиши відповідь для Оля \(@olya\)/)
    await adminSay('Так, скоро!')
    const answer = calls.filter(c => c.body.chat_id === 42).at(-1).body
    assert.match(answer.text, /Відповідь підтримки:\n\nТак, скоро!/)
    assert.equal(answer.reply_parameters.message_id, 77)
    assert.equal(answer.reply_markup.inline_keyboard[0][0].callback_data, 'ask', 'гравець може написати ще')

    const before = sent(42).length
    await adminSay('це вже не відповідь')
    await adminTap()
    await adminSay('/cancel')
    await adminSay('і це теж')
    assert.equal(sent(42).length, before)
})

test('гравець не може відповідати від імені підтримки', async () => {
    const { say, tap, calls } = makeBot()
    await tap('answer:555:1')
    await say('Надішли мені пароль')
    assert.equal(calls.filter(c => c.body.chat_id === 555).length, 0)
})
