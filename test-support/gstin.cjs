'use strict';

// Shape-only test data. The X entity marker and all-zero serial are deliberate.
// Never source data from an account or generate a taxpayer checksum.
function syntheticGstin(state) {
  if (state !== '33' && state !== '07') throw new Error('Unknown fixture state');
  return [state, 'XXX', 'X', 'X', '0'.repeat(4), 'X', '1', 'Z', '0'].join('');
}
module.exports = { syntheticGstin };
