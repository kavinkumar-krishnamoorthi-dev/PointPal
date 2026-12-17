import { isDeepStrictEqual as equal } from 'node:util';
import { mongo } from 'mongoose';
import { schemas } from '../schemas';
import manifest from '../migrations/auth-v1.json';
import { migrationId as first, validator } from '../migrations/migrate';
import { verificationMigrationId as second, verificationSpecs, verificationValidator } from '../migrations/verification-v2';
import { migrationId as third, sessionsValidator } from '../migrations/sessions-v3';
import { migrationId as fourth, recoveryValidator } from '../migrations/recovery-v4';
import { migrationId as fifth, pinValidator } from '../migrations/onboarding-pin-v5';
import { ensure, modified } from './guards';

export const ledger = '_pointpalMigrations';
export const ids = [first, second, third, fourth, fifth];
type Doc = mongo.Document;
type Index = { name: string; key: Doc } & Doc;
export type Operation =
  | { action: 'create' | 'collMod'; name: string; options: Doc }
  | { action: 'index'; name: string; index: Index }
  | { action: 'record'; name: string };
export type Snapshot = { collections: Map<string, { options: Doc; indexes: Index[] }>; applied: string[] };

function index(key: Doc, options: Doc): Index {
  const name = Object.entries(key).map(([field, direction]) => field + '_' + direction).join('_');
  return { key, name, ...options };
}
function strict(rule: Doc) {
  return { validator: rule, validationLevel: 'strict', validationAction: 'error' };
}
function sameIndex(a: Index, b: Index) {
  // 001 carries a build-time background option. It is not an index constraint.
  const { background: _a, ...left } = a;
  const { background: _b, ...right } = b;
  return equal(left, right) && equal(Object.entries(a.key), Object.entries(b.key));
}

function inventory() {
  const steps: Operation[] = [{ action: 'create', name: ledger, options: {} }];
  const record = (name: string) => steps.push({ action: 'record', name });
  const change = (name: string, rule: Doc) => steps.push({ action: 'collMod', name, options: strict(rule) });
  for (const [name, spec] of Object.entries(manifest)) {
    steps.push({ action: 'create', name, options: strict(validator(name, spec.schema)) });
    for (const {key, ...opts} of spec.indexes) steps.push({ action: 'index', name, index: index(key, opts) });
  }
  record(first);
  for (const name of Object.keys(verificationSpecs) as Array<keyof typeof verificationSpecs>) {
    change(name, verificationValidator(name, validator));
    for (const item of verificationSpecs[name].indexes) steps.push({ action: 'index', name, index: item });
  }
  record(second);
  change('refreshSessions', sessionsValidator);
  record(third);
  for (const name of Object.keys(manifest)) {
    const rule = recoveryValidator(name);
    if (rule) change(name, rule);
  }
  record(fourth);
  for (const name of Object.keys(manifest)) {
    const rule = pinValidator(name);
    if (rule) change(name, rule);
  }
  record(fifth);

  for (const [name, schema] of Object.entries(schemas)) {
    ensure(schema.options.collection === name, 'schema-name');
    const expected = schema.indexes().map(([key, opts]) => index(key, opts));
    if (Object.hasOwn(manifest, name)) {
      const actual = steps.flatMap(s => s.action === 'index' && s.name === name ? [s.index] : []);
      ensure(actual.length === expected.length && expected.every(i => actual.some(a => sameIndex(a, i))), 'schema-index');
    } else {
      steps.push({ action: 'create', name, options: {} });
      for (const item of expected) steps.push({ action: 'index', name, index: item });
    }
  }
  const changes = steps.filter(s => s.action === 'collMod');
  ensure(Object.keys(schemas).length === 28 && Object.keys(manifest).length === 9
    && steps.filter(s => s.action === 'create').length === 29
    && steps.filter(s => s.action === 'index').length === 57
    && changes.length === 8 && equal(new Set(changes.map(s => s.name)), new Set(modified))
    && ids.every((id, i) => id.startsWith('00' + (i + 1) + '-')), 'inventory');
  return steps;
}

export const operations = inventory();

export function counts(state: Snapshot) {
  const collections = [...state.collections.values()];
  const indexes = collections.reduce((n, c) => n + c.indexes.length, 0);
  return { application: collections.length - Number(state.collections.has(ledger)),
    ledger: Number(state.collections.has(ledger)), automatic: collections.length,
    secondary: indexes - collections.length, indexes,
    validators: collections.filter(c => c.options.validator).length, applied: state.applied };
}

function matches(expected: Snapshot, actual: Snapshot) {
  if (!equal(expected.applied, actual.applied) || expected.collections.size !== actual.collections.size) return false;
  for (const [name, spec] of expected.collections) {
    const found = actual.collections.get(name);
    if (!found || !equal(spec.options, found.options) || found.indexes.length !== spec.indexes.length
      || !spec.indexes.every(i => found.indexes.some(j => sameIndex(i, j)))) return false;
  }
  return true;
}

// Only a precise prefix of the authorized sequence can resume. Never infer success
// from counts or ledger entries alone.
export function pending(actual: Snapshot): Operation[] {
  const expected: Snapshot = { collections: new Map(), applied: [] };
  for (const [i, step] of operations.entries()) {
    if (matches(expected, actual)) return operations.slice(i);
    switch (step.action) {
      case 'create':
        expected.collections.set(step.name, { options: step.options, indexes: [{ name: '_id_', key: { _id: 1 } }] });
        break;
      case 'index': expected.collections.get(step.name)!.indexes.push(step.index); break;
      case 'collMod': expected.collections.get(step.name)!.options = step.options; break;
      case 'record': expected.applied.push(step.name); break;
    }
  }
  ensure(matches(expected, actual), 'schema-index-or-ledger-conflict');
  return [];
}

export function describe(s: Operation) {
  return s.action + ' ' + s.name + (s.action === 'index' ? ' ' + s.index.name : '');
}
