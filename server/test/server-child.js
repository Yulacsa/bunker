const { startServer } = require('./helpers')

startServer({ roomsFile: process.env.ROOMS_FILE }).then(({ server }) => {
    process.send({ port: server.address().port })
})
