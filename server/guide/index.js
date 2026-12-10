// Інструкція «Як користуватися» для Telegram: скрін + підпис. Номери ①②③ — ті самі, що на скріні.
// Змінився вигляд гри — онови скріни: node server/guide/make-shots.cjs uk (і en)
const path = require('path')

const CAPTIONS = {
    uk: [
        'ВХІД\n\n① Обери мову: українська чи англійська.\n② Тебе покликали в готову кімнату? Натисни «Увійти в кімнату без реєстрації».\n③ Хочеш створити свою кімнату? Увійди або зареєструйся.\n\nЯк створити акаунт і що робити, якщо забули пароль, — у меню «❓ Питання й підтримка».',
        'БЕЗ РЕЄСТРАЦІЇ\n\n① Впиши імʼя, яке побачать інші.\n② Впиши код кімнати. Його дасть той, хто її створив.\n③ Натисни «Увійти в кімнату».\n\nДруг надіслав посилання? Відкрий його: код уже буде вписано, залишиться імʼя.',
        'ГОЛОВНА (з акаунтом)\n\n① Напиши імʼя, яке побачать інші.\n② Друг дав код кімнати? Натисни «Приєднатись» і введи код.\n③ Хочеш зібрати свою компанію? Натисни «Створити кімнату».\n\nНемає з ким грати? Є «Знайти гру з незнайомими».',
        'ЗАПРОСИ ДРУЗІВ\n\n① Натисни «Запросити» і надішли посилання в чат. Друзі поруч? Натисни «QR» — нехай наведуть камеру на код. Їм треба лише вписати імʼя.\n② Тут видно, хто вже зайшов. Потрібно щонайменше 4 гравці, безкоштовно — до 8.\n\nРозмовляйте наживо або в дзвінку: голосового чату в грі немає.',
        'НАЛАШТУВАННЯ І СТАРТ (бачить лише хост)\n\n① За бажання увімкни потрібне: публічну кімнату, картки 18+ або «Без болючих тем».\n② Усі зібралися? Натисни «Почати гру».',
        'ЩО СТАЛОСЯ\n\nУгорі — катастрофа й твій бункер: площа, запаси, приміщення. Це головні аргументи в суперечці.\n\nПід час гри тут зʼявляться звістки ззовні й 🔎 підказка про загрозу в бункері. Сама загроза відкриється перед останнім раундом (у грі на чотирьох — аж у фіналі).\n\nНижче видно, скільки людей має вижити й що робити зараз: шукай рядок 👉',
        'ТВОЇ КАРТКИ\n\n① Натисни на картку й підтверди — її побачать усі. Решту бачиш лише ти.\n② Коли картку відкрили всі, запрацює кнопка «Готовий». Натисни її, якщо час голосувати.\n\nОбговорюйте скільки завгодно, часу ніхто не обмежує.',
        'ІНШІ ГРАВЦІ\n\n① Тут зʼявляються картки, які гравець уже відкрив.\n② Став позначки для себе: 🟢 потрібен, 🟡 сумнів, 🔴 не потрібен. Їх бачиш лише ти.',
        'ГОЛОСУВАННЯ\n\nПочинається, коли готова більшість.\n\n① Торкнись картки того, кого не береш у бункер.\n② Підтверди вибір червоною кнопкою.\n\nХто набрав найбільше голосів — вибуває. Хто за кого голосував, не видно нікому.',
        'ФІНАЛ\n\nГра покаже, хто вижив, чи впораються вони із загрозою і що було далі. Нижче — картки всіх гравців.\n\nХост може натиснути «Грати знову» тим самим складом. Гарної гри! 🏚',
    ],
    en: [
        'GETTING IN\n\n① Pick a language: Ukrainian or English.\n② Invited to a room? Tap "Join a room without signing up".\n③ Want to create your own room? Sign in or sign up.\n\nHow to create an account and what to do if you forget your password: see "❓ Questions & support" in the menu.',
        'WITHOUT AN ACCOUNT\n\n① Type the name others will see.\n② Type the room code. The person who created the room will give it to you.\n③ Tap "Enter the room".\n\nGot a link from a friend? Open it: the code is already filled in, so just add your name.',
        'HOME PAGE (with an account)\n\n① Type the name others will see.\n② Got a room code from a friend? Tap "Join" and enter it.\n③ Want to gather your own group? Tap "Create room".\n\nNobody to play with? Try "Find a game with strangers".',
        'INVITE YOUR FRIENDS\n\n① Tap "Invite" and send the link to your chat. Friends nearby? Tap "QR" and let them scan the code. They only need to type a name.\n② See who has already joined. You need at least 4 players; up to 8 play for free.\n\nTalk in person or on a call: the game has no voice chat.',
        'SETTINGS AND START (host only)\n\n① Turn on what you want: a public room, 18+ cards or "No painful topics".\n② Everyone here? Tap "Start game".',
        'WHAT HAPPENED\n\nAt the top you see the disaster and your bunker: its size, supplies and rooms. These are your main arguments.\n\nDuring the game, news from outside and a 🔎 clue about a threat in the bunker will appear here. The threat itself is revealed before the last round (in a four-player game, only at the end).\n\nBelow is how many people must survive and what to do now: look for the 👉 line.',
        'YOUR CARDS\n\n① Tap a card and confirm — everyone will see it. Only you can see the rest.\n② Once everyone has revealed a card, the "Ready" button unlocks. Tap it when it is time to vote.\n\nDiscuss for as long as you like, there is no time limit.',
        'OTHER PLAYERS\n\n① The cards a player has revealed appear here.\n② Leave marks for yourself: 🟢 needed, 🟡 not sure, 🔴 not needed. Only you can see them.',
        'VOTING\n\nIt starts when most players are ready.\n\n① Tap the card of the person you would leave outside.\n② Confirm with the red button.\n\nWhoever gets the most votes is out. Nobody sees who voted for whom.',
        'THE ENDING\n\nThe game shows who survived, whether they can handle the threat and what happened next. Everyone\'s cards are below.\n\nThe host can tap "Play again" with the same group. Have fun! 🏚',
    ],
}

const GUIDE = Object.fromEntries(Object.entries(CAPTIONS).map(([lang, list]) => [lang, list.map((text, i) => ({
    file: path.join(__dirname, `${lang}-${i + 1}.jpg`),
    caption: `📱 ${i + 1}/${list.length} · ${text}`,
}))]))

module.exports = { GUIDE }
