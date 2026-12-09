// Варіанти логотипа БУНКЕР. Запуск: node branding/build.cjs — створює SVG і сторінку перегляду
const fs = require('fs'), path = require('path')
const G = '#c8a84b', D = '#0a0a0a', L = '#f3dc94', M = '#6b5a2a'
const pol = (cx, cy, r, a) => [cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)].map(n => +n.toFixed(1))

// Вентиль люка: обід, п’ять спиць, втулка
const wheel = (cx, cy, r, w, color, hub) => {
  let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}"/>`
  for (let a = -90; a < 270; a += 72) {
    const [x, y] = pol(cx, cy, r, a)
    s += `<path d="M${cx} ${cy}L${x} ${y}" stroke="${color}" stroke-width="${w * 0.8}"/>`
  }
  return s + `<circle cx="${cx}" cy="${cy}" r="${r * 0.27}" fill="${color}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.11}" fill="${hub}"/>`
}
// Силует людини: голова й плечі, низ на рівні y
const person = (x, y, k, fill) => `<g transform="translate(${x} ${y}) scale(${k})" fill="${fill}"><circle cy="-116" r="30"/><path d="M-50 0V-34A42 42 0 0 1-8-76H8A42 42 0 0 1 50-34V0Z"/></g>`

// Бункер у пагорбі: насип, бетонний портал, двері. Земля на рівні y=0, ширина ~240
const bunker = (x, y, k, body, hole, inside = '') => `<g transform="translate(${x} ${y}) scale(${k})">
  <path fill="${body}" d="M-124 0C-112-62-78-104-52-112H52C78-104 112-62 124 0Z"/>
  <path fill="${hole}" d="M-64 0V-74L-48-92H48L64-74V0H52V-69L43-79H-43L-52-69V0Z"/>
  <path fill="${hole}" d="M-36 0V-62H36V0Z"/>${inside}</g>`
const B = (x, y, k, fill) => `<path transform="translate(${x} ${y}) scale(${k})" fill="${fill}" fill-rule="evenodd" d="M0 0H56V20H22V38H40A31 31 0 0 1 40 100H0ZM22 58V80H38A11 11 0 0 0 38 58Z"/>`

// Прочинені броньовані двері: темний отвір, світло, людина, стулка з вентилем
const doorway = `
    <path fill="${D}" d="M116 440V156L156 116H356L396 156V440Z"/>
    <path fill="${L}" d="M236 440V132H346L380 166V440Z"/>
    ${person(310, 440, 1.16, D)}
    <path fill="#96803b" d="M236 132L254 150V440H236Z"/>
    <path fill="${G}" d="M132 440V164L164 132H236V440Z"/>
    ${wheel(186, 268, 33, 10, D, G)}
    <path fill="${D}" d="M132 372H236V412H132Z"/><path fill="${G}" d="M132 412L160 372H180L152 412ZM172 412L200 372H220L192 412ZM212 412L236 378V406L232 412Z"/>`

const marks = {
  // 1. Віяло карток, передня — двері бункера
  karta: `
    <g stroke="${D}" stroke-width="12">
      <rect x="142" y="84" width="228" height="336" rx="26" fill="${M}" transform="rotate(-17 256 470)"/>
      <rect x="142" y="84" width="228" height="336" rx="26" fill="#96803b" transform="rotate(17 256 470)"/>
      <rect x="136" y="72" width="240" height="356" rx="28" fill="${G}"/>
    </g>
    <rect x="154" y="90" width="204" height="320" rx="16" fill="none" stroke="${D}" stroke-width="7"/>
    ${[[178, 114], [334, 114], [178, 386], [334, 386]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="${D}"/>`).join('')}
    ${wheel(256, 250, 74, 15, D, G)}`,
  // 2. Літера «Б», у якій — вхід до бункера й людина
  litera: `
    <path fill="${G}" d="M112 72H388V148H200V206H296A118 118 0 0 1 296 440H112Z"/>
    <path fill="${D}" d="M194 406V332A62 62 0 0 1 318 332V406Z"/>
    ${person(256, 406, 0.78, L)}`,
  // 3. Люк: троє людей, а місце лише для одного
  lyuk: `
    <circle cx="256" cy="256" r="196" fill="#161616" stroke="${G}" stroke-width="34"/>
    ${Array.from({ length: 12 }, (_, i) => { const [x, y] = pol(256, 256, 196, i * 30 + 15); return `<circle cx="${x}" cy="${y}" r="7.5" fill="${D}"/>` }).join('')}
    <clipPath id="in"><circle cx="256" cy="256" r="162"/></clipPath>
    <g clip-path="url(#in)">
      ${person(146, 400, 1.3, '#4a4028')}${person(366, 400, 1.3, '#4a4028')}
      ${person(256, 436, 1.96, '#161616')}
      ${person(256, 436, 1.76, G)}
    </g>`,
  // 4. Гральна картка: у кутах «Б», у центрі бункер
  kartab: `
    <g stroke="${D}" stroke-width="12">
      <rect x="132" y="72" width="248" height="356" rx="26" fill="${M}" transform="rotate(-15 256 480)"/>
      <rect x="132" y="72" width="248" height="356" rx="26" fill="#96803b" transform="rotate(15 256 480)"/>
      <rect x="126" y="60" width="260" height="376" rx="28" fill="${G}"/>
    </g>
    ${B(148, 80, .46, D)}<g transform="rotate(180 256 248)">${B(148, 80, .46, D)}</g>
    <g transform="translate(256 248) scale(.66) translate(-256 -278)">${doorway}<rect x="96" y="438" width="320" height="18" fill="${D}"/></g>`,
  // 5. Нічний пагорб: двері відчинені, світло падає на тих, хто лишився зовні
  pahorb: `
    <clipPath id="p5"><circle cx="256" cy="256" r="188"/></clipPath>
    <circle cx="256" cy="256" r="206" fill="none" stroke="${G}" stroke-width="20"/>
    <g clip-path="url(#p5)">
      <rect width="512" height="512" fill="#1c180e"/>
      <path d="M96 92L168 140" stroke="${G}" stroke-width="10" stroke-linecap="round"/><circle cx="172" cy="143" r="15" fill="${L}"/>
      ${bunker(268, 318, 1.36, G, '#1c180e', `<path fill="${L}" d="M-36 0V-62H36V0Z"/>`)}
      <rect y="316" width="512" height="200" fill="#4a3e1d"/>
      <path d="M219 316H317L410 470H112Z" fill="${L}"/>
      ${person(170, 452, .8, D)}${person(256, 452, .8, D)}${person(342, 452, .8, D)}
    </g>`,
  // 6. Прочинені броньовані двері, за ними світло й людина
  dveri: `
    <path fill="${G}" d="M72 440V136L136 72H376L440 136V440Z"/>
    ${doorway}
    ${[[94, 200], [94, 300], [94, 400], [418, 200], [418, 300], [418, 400], [176, 94], [256, 94], [336, 94]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="${D}"/>`).join('')}`,
  // 7. Картка в розрізі: нагорі зруйноване місто, під землею — сховок
  rozriz: `
    <clipPath id="p7"><rect x="112" y="46" width="288" height="420" rx="30"/></clipPath>
    <g clip-path="url(#p7)">
      <rect x="112" y="46" width="288" height="420" fill="#1c180e"/>
      <path fill="#7d6a31" d="M112 190V128H146V106L168 122V190ZM176 190V92L206 112L214 98V190ZM296 190V116L312 124V84H342V190ZM350 190V136L372 120L400 142V190Z"/>
      <rect x="112" y="188" width="288" height="280" fill="${G}"/>
      <path fill="${D}" d="M236 188H276V290H342A22 22 0 0 1 364 312V408A22 22 0 0 1 342 430H170A22 22 0 0 1 148 408V312A22 22 0 0 1 170 290H236Z"/>
      <path d="M244 206H268M244 226H268M244 246H268M244 266H268M244 286H268" stroke="${L}" stroke-width="7"/>
      ${person(192, 430, .56, L)}${person(256, 430, .56, L)}${person(320, 430, .56, L)}
    </g>
    <path fill="${L}" d="M222 188V176H244V164H268V176H290V188Z"/>
    <rect x="112" y="46" width="288" height="420" rx="30" fill="none" stroke="${G}" stroke-width="16"/>`,
}

// Напис БУНКЕР: власні літери (у шрифті сайту Bebas Neue немає кирилиці). Висота 100
const letters = [
  ['M0 0H56V20H22V38H40A31 31 0 0 1 40 100H0ZM22 58V80H38A11 11 0 0 0 38 58Z', 71],
  ['M0 0H23L37 44L49 0H72L46 84Q41 100 24 100H8V80H20Q26 80 28 74L30 68Z', 72],
  ['M0 0H22V39H44V0H66V100H44V60H22V100H0Z', 66],
  ['M0 0H22V38L46 0H72L42 47L74 100H48L22 57V100H0Z', 74],
  ['M0 0H56V20H22V40H50V60H22V80H56V100H0Z', 56],
  ['M0 0H38A32 32 0 0 1 38 66H22V100H0ZM22 20V46H36A13 13 0 0 0 36 20Z', 70],
]
let x = 0, tailStart = 0
const word = letters.map(([d, w], i) => { if (i === 1) tailStart = x; const s = `<path transform="translate(${x} 0)" d="${d}"/>`; x += w + 13; return s })
const wordW = x - 13
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="БУНКЕР">${body}</svg>\n`
const out = (n, s) => fs.writeFileSync(path.join(__dirname, n), s)

const names = { karta: ['1. Картка-двері', 'Картки гравців, а передня з них — двері бункера'], litera: ['2. Літера «Б»', 'Перша літера назви — це вхід, і хтось уже всередині'], kartab: ['4. Картка з дверима бункера','З ідеї 1: гральна картка з «Б» у кутах, а на ній прочинені броньовані двері'], pahorb: ['5. Відчинені двері в пагорбі','З ідеї 3: троє стоять перед бункером, а з неба вже щось падає'], dveri: ['6. Броньовані двері','Двері прочинені, хтось уже всередині'], rozriz: ['7. Під землею','Картка в розрізі: нагорі руїни, внизу сховок із людьми'], lyuk: ['3. Одне місце', 'Троє біля люка, а місце є лише для одного'] }
let page = ''
const show = process.argv[2] ? process.argv[2].split(',') : Object.keys(marks) // які варіанти на сторінці перегляду
for (const [id, body] of Object.entries(marks)) {
  out(`${id}-icon.svg`, svg(512, 512, `<rect width="512" height="512" fill="${D}"/><g transform="translate(256 256) scale(.86) translate(-256 -256)">${body}</g>`))
  out(`${id}-mark.svg`, svg(512, 512, body))
  // «Б» сама стає першою літерою напису, інакше вийшло б «ББУНКЕР»
  if (id === 'litera') out(`${id}-logo.svg`, svg(1160, 360, `<g transform="translate(-58 -8) scale(.7337)">${body}</g><g fill="${G}" transform="translate(272 45) scale(2.7)"><g transform="translate(${-tailStart} 0)">${word.slice(1).join('')}</g></g>`).replace('1160 360', '1330 360'))
  else out(`${id}-logo.svg`, svg(1160, 360, `<g transform="translate(0 4) scale(.6875)">${body}</g><g fill="${G}" transform="translate(370 94) scale(${(770 / wordW).toFixed(4)})">${word.join('')}</g>`))
  if (show.includes(id)) page += `<section><h2>${names[id][0]}</h2><p>${names[id][1]}</p><div class="r"><img class="big" src="${id}-icon.svg"><img class="logo" src="${id}-logo.svg"><img class="av" src="${id}-icon.svg"><img width="48" src="${id}-mark.svg"><img width="32" src="${id}-mark.svg"><img width="16" src="${id}-mark.svg"></div></section>`
}
out('preview.html', `<!doctype html><html lang="uk"><meta charset="utf-8"><title>Логотипи БУНКЕР</title><style>body{background:#0a0a0a;color:#e8e8e0;font:15px 'IBM Plex Sans',system-ui,sans-serif;margin:0;padding:24px;max-width:1100px}h2{color:#c8a84b;font-size:18px;margin:0}p{color:#bbb;margin:4px 0 12px}section{border-bottom:1px solid #2a2a2a;padding:16px 0}.r{display:flex;align-items:center;gap:22px;flex-wrap:wrap}.big{width:210px;border:1px solid #2a2a2a;border-radius:24px}.logo{width:430px;max-width:100%}.av{width:90px;border-radius:50%;border:1px solid #333}</style>${page}</html>`)

// ===== ОБРАНИЙ ЛОГОТИП: броньовані двері. Файли для сайту, Telegram і скачування =====
const PUB = path.join(__dirname, '..', 'bunker-game', 'public')
const save = (f, s) => fs.writeFileSync(f, s)
const latin = [
  ['M0 0H38A27 27 0 0 1 54 48A28 28 0 0 1 40 100H0ZM22 20V39H34A9.5 9.5 0 0 0 34 20ZM22 59V80H36A10.5 10.5 0 0 0 36 59Z', 70],
  ['M0 0H22V68A12 12 0 0 0 46 68V0H68V67A34 34 0 0 1 0 67Z', 68],
  ['M0 0H22L46 56V0H68V100H46L22 44V100H0Z', 68],
  letters[3], letters[4],
  ['M0 0H38A32 32 0 0 1 51 62L72 100H47L29 66H22V100H0ZM22 20V46H36A13 13 0 0 0 36 20Z', 72],
]
const setWord = (list) => { let at = 0; const s = list.map(([d, w]) => { const p = `<path transform="translate(${at} 0)" d="${d}"/>`; at += w + 13; return p }).join(''); return [s, at - 13] }
const lockup = (list) => { const [s, w] = setWord(list); return [`<g transform="scale(.4076) translate(-72 -72)">${marks.dveri}</g><g fill="${G}" fill-rule="evenodd" transform="translate(178 25)">${s}</g>`, 178 + w] }
for (const [lang, list] of [['uk', letters], ['en', latin]]) {
  const [body, w] = lockup(list)
  const s = svg(w, 150, body).replace('БУНКЕР', lang === 'uk' ? 'БУНКЕР' : 'BUNKER')
  save(path.join(PUB, `logo-${lang}.svg`), s)
  save(path.join(__dirname, 'final', `bunker-logo-${lang}.svg`), s)
}
// Вкладка браузера: без заклепок, смуг і спиць, бо в 16 пікселях вони зливаються
save(path.join(PUB, 'favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="64 64 384 384"><path fill="${G}" d="M72 440V136L136 72H376L440 136V440Z"/><path fill="${D}" d="M128 440V160L160 128H352L384 160V440Z"/><path fill="${G}" d="M150 440V170L170 150H244V440Z"/><circle cx="200" cy="296" r="26" fill="${D}"/><path fill="${L}" d="M244 440V150H342L362 170V440Z"/><g fill="${D}"><circle cx="303" cy="290" r="40"/><path d="M244 440V400A56 56 0 0 1 300 344H306A56 56 0 0 1 362 400V440Z"/></g></svg>\n`)
const icon = (k) => svg(512, 512, `<rect width="512" height="512" fill="${D}"/><g transform="translate(256 256) scale(${k}) translate(-256 -256)">${marks.dveri}</g>`)
save(path.join(__dirname, 'final', 'bunker-icon.svg'), icon(1))
save(path.join(__dirname, 'final', 'icon-round.svg'), icon(0.76)) // круглі іконки Android і аватарка Telegram
const [og, ogW] = lockup(letters)
save(path.join(__dirname, 'final', 'og.svg'), svg(1200, 630, `<rect width="1200" height="630" fill="${D}"/><g transform="translate(${600 - ogW * 0.75} 202.5) scale(1.5)">${og}</g>`))
