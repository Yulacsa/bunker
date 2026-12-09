// Хто може звертатися до сервера: наш сайт, а під час розробки — ще й телефон у домашній мережі (вхід за QR-кодом)
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createOriginCheck } = require('../origins')

test('розробка: localhost і домашня мережа на тому самому порту', () => {
    const ok = createOriginCheck('http://localhost:5173')
    for (const o of ['http://localhost:5173', 'http://192.168.0.131:5173', 'http://10.0.0.5:5173', 'http://172.20.1.2:5173']) assert.ok(ok(o), o)
    for (const o of ['http://192.168.0.131:8080', 'http://8.8.8.8:5173', 'http://172.32.0.1:5173', 'http://192.168.0.1.evil.com:5173', 'https://evil.com', undefined]) assert.ok(!ok(o), String(o))
})

test('справжній домен: домашня мережа не проходить', () => {
    const ok = createOriginCheck('https://bunker.example, https://www.bunker.example')
    assert.ok(ok('https://www.bunker.example'))
    assert.ok(!ok('http://192.168.0.131:5173'))
    assert.ok(!ok('http://localhost:5173'))
})
