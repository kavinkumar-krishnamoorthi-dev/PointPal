const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const SwaggerParser = require('@apidevtools/swagger-parser');
const { parse } = require('yaml');

async function main() {
  const docs = resolve(__dirname, '../../docs');
  const api = parse(readFileSync(resolve(docs, 'openapi.yaml'), 'utf8'), { maxAliasCount: -1, strict: true, uniqueKeys: true });
  const operationIds = new Set();
  const operations = [];
  const localRefs = new Set();
  function check(value, path = '#') {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value.required)) {
      assert.equal(new Set(value.required).size, value.required.length, `Duplicate required entries in ${path}`);
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref') {
        assert(child.startsWith('#/'), `Non-local reference: ${child}`);
        assert(child.slice(2).split('/').reduce((parent, token) => parent?.[token.replaceAll('~1', '/').replaceAll('~0', '~')], api), child);
        localRefs.add(child);
      } else check(child, `${path}/${key}`);
    }
  }
  check(api);
  for (const [path, methods] of Object.entries(api.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (!/^(get|put|post|delete|options|head|patch|trace)$/.test(method)) continue;
      assert(operation.operationId && !operationIds.has(operation.operationId), `Missing or duplicate operationId: ${method} ${path}`);
      operationIds.add(operation.operationId);
      operations.push(`${method.toUpperCase()} ${path}`);
      for (const requirement of operation.security ?? api.security ?? []) {
        for (const scheme of Object.keys(requirement)) assert(api.components.securitySchemes[scheme], `Unknown security scheme ${scheme}`);
      }
    }
  }
  const trace = readFileSync(resolve(docs, 'API-traceability.md'), 'utf8');
  const traced = Array.from(trace.matchAll(/^\| [^|]+ \| (GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS|TRACE) \| (\/[^ ]+) \|\r?$/gm), match => `${match[1]} ${match[2]}`);
  assert.deepEqual(traced.sort(), operations.sort(), 'API traceability differs from OpenAPI');
  await SwaggerParser.validate(api, { resolve: { external: false }, dereference: { circular: false } });
  console.log(`OpenAPI ${api.openapi} conformance passed: ${operations.length} operations, ${Object.keys(api.paths).length} paths, ${Object.keys(api.components.schemas).length} schemas, ${localRefs.size} distinct local references`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
