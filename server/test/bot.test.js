// Telegram-бот: меню, правила, відгук із рейтингом, звернення в підтримку й відповідь адміністраторки.
// Telegram API підробляємо: записуємо, що бот надіслав
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createBot, BTN } = require('../bot')

const ADMIN = 999
const quiet = { log() {}, warn() {}, error() {} }

function makeBot(opts = {}) {
    const calls = []
    const fetchImpl = async (url, init) => {
        calls.push({ method: url.split('/').pop(), body: JSON.parse(init.body) })
        return { json: async () => ({ ok: true, result: { message_id: calls.length } }), status: 200 }
    }
    const bot = createBot({ token: 'T', adminChatId: ADMIN, gameUrl: 'https://bunker.test', fetchImpl, log: quiet, ...opts })
    const user = { id: 42, first_name: 'Оля', username: 'olya' }
    const say = (text, extra = {}) => bot.handleUpdate({ message: { message_id: 1, from: user, chat: { id: user.id }, text, ...extra } })
    const tap = (data) => bot.handleUpdate({ callback_query: { id: 'q', from: user, data, message: { chat: { id: user.id } } } })
    const sent = (chatId) => calls.filter(c => c.method === 'sendMessage' && c.body.chat_id === chatId).map(c => c.body.text)
    return { bot, calls, say, tap, sent, user }
}

test('меню, правила й кнопка гри', async () => {
    const { say, sent, calls } = makeBot()
    await say('/start')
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
    const { bot, say, sent } = makeBot()
    await say(BTN.support)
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
    const { say, calls } = makeBot()
    await say('/support')
    await say(undefined, { photo: [{ file_id: 'x' }], caption: 'ось помилка' })
    const copy = calls.find(c => c.method === 'copyMessage')
    assert.equal(copy.body.chat_id, ADMIN)
    assert.match(copy.body.caption, /#u42[\s\S]*ось помилка/)
})

test('/cancel скасовує звернення, звичайний текст поза режимом не пересилається', async () => {
    const { say, sent } = makeBot()
    await say('/support')
    await say('/cancel')
    await say('привіт')
    assert.equal(sent(ADMIN).length, 0)
})

test('без TELEGRAM_ADMIN_CHAT_ID бот чесно каже, що підтримка ще налаштовується', async () => {
    const { say, sent } = makeBot({ adminChatId: null })
    await say('/support')
    await say('допоможіть')
    assert.match(sent(42).at(-1), /налаштовується/)
    await say('/id')
    assert.match(sent(42).at(-1), /chat id: 42/)
})

test('захист від спаму: не більше 10 звернень на годину', async () => {
    const { say, sent } = makeBot()
    for (let i = 0; i < 11; i++) { await say('/support'); await say(`проблема ${i}`) }
    assert.equal(sent(ADMIN).length, 10)
    assert.match(sent(42).at(-1), /Забагато/)
})
