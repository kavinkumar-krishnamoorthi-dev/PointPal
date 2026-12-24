// Optional only for installations without any configured payment groups.
// Map avoids special property names and duplicate JSON keys.
export type PaymentKeys = { active:string; keys:ReadonlyMap<string,Buffer> };

export function paymentKeys(env:NodeJS.ProcessEnv, independent:readonly Buffer[]):PaymentKeys|undefined {
  return readKeyRing('payment',env.PAYMENT_ACTIVE_KID,env.PAYMENT_KEYRING,independent);
}

export function readKeyRing(purpose:string,active:string|undefined,ring:string|undefined,independent:readonly Buffer[]):PaymentKeys|undefined {
  const invalid = () => new Error('Invalid '+purpose+' key configuration');
  if (active === undefined && ring === undefined) return;
  if (!active || !ring) throw invalid();
  const keys = new Map<string,Buffer>();
  const used = new Set(independent.map(k=>k.toString('hex')));
  for (const entry of ring.split(',')) {
    const match = /^([A-Za-z0-9][A-Za-z0-9._-]{0,63})=([a-fA-F0-9]{64})$/.exec(entry);
    if (!match || keys.has(match[1])) throw invalid();
    const hex = match[2].toLowerCase();
    if (used.has(hex) || new Set(hex).size < 10 || /^(.{1,32})\1+$/.test(hex)) throw invalid();
    used.add(hex);
    keys.set(match[1],Buffer.from(hex,'hex'));
  }
  if (!keys.has(active)) throw invalid();
  return { active,keys };
}
