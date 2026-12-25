const customers = process.env.POINTPAL_029_ISOLATED === '1';
const products = process.env.POINTPAL_035_ISOLATED === '1';
// Keep the owner's trial portal available while automated cases run.
const manual = process.env.POINTPAL_024_UAT === '1';
const webPort = products ? (manual ? 4339 : 4349) : customers ? 4329 : 4319;
const backendPort = products ? (manual ? 3339 : 3349) : customers ? 3329 : 3319;
const origin = 'http://127.0.0.1:' + webPort;
module.exports = { webPort, backendPort, origin };
