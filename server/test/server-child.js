// Окремий процес із сервером гри для тесту перезапуску (persistence.test.js)
const { startServer } = require('./helpers')

startServer({ roomsFile: process.env.ROOMS_FILE }).then(({ server }) => {
    process.send({ port: server.address().port })
})
