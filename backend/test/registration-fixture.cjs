const { randomUUID } = require('node:crypto');

function signupInput() {
  return { businessName: ' Synthetic Business ', ownerName: ' Synthetic Owner ',
    email: ` S-${randomUUID()}@Example.test `, password: ' synthetic password ', termsAccepted: true };
}
const address = { line1: 'Synthetic address', city: 'Synthetic city', stateCode: '33', country: 'IN', postalCode: '600001' };
function completionInput(version = 1) {
  return {
    version, legalName: 'Synthetic Legal Name', address, outletAddress: { ...address, line1: 'Synthetic outlet' },
    stateCode: '33', registrationType: 'unregistered', phone: '+91 90000 00000',
    invoiceSeries: 'INV', creditSeries: 'CN', defaultPriceTier: 'retail',
    template: { templateId: 'standard-a4', paper: 'A4', version: '1' },
  };
}
module.exports = { signupInput, completionInput };
