// Які сайти можуть звертатися до сервера. Список — адреси через кому.
// Розробка: сайт на localhost відкривають і з телефона за адресою компʼютера в домашній мережі — той самий порт.
// На справжньому домені localhost у списку немає, тож це правило не діє
const LAN = /^http:\/\/(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}:(\d+)$/

function createOriginCheck(list) {
    const allowed = list.split(',').map(s => s.trim()).filter(Boolean)
    const devPorts = allowed.map(o => /^http:\/\/localhost:(\d+)$/.exec(o)?.[1]).filter(Boolean)
    return (origin) => {
        if (allowed.includes(origin)) return true
        const lan = LAN.exec(origin || '')
        return !!lan && devPorts.includes(lan[1])
    }
}

module.exports = { createOriginCheck }
