const customers = process.env.POINTPAL_029_ISOLATED === '1';
const webPort = customers ? 4329 : 4319;
const backendPort = customers ? 3329 : 3319;
const origin = 'http://127.0.0.1:' + webPort;
module.exports = { webPort, backendPort, origin };
