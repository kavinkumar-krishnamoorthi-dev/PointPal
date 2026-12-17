'use strict';

// Runs before dependencies exist. No registry lookup or third-party modules.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const approved = { node: '22.23.5', npm: '10.9.9', tar: '7.5.22' };
const locks = {
  backend: '9d13df302da35a3e81cc1f5e9de742178c33b8bdc50615309514c6f1d718927a',
  frontend: '0c0baca772651d13753a2a9d0d43f03435e180b5c59fb2ce4422cc142f70eff8',
};

function requireCheck(value) {
  if (!value) throw new Error('Unverified installation');
}

function assess(versions) {
  const { node, npm, tar } = versions;
  for (const version of [node, npm, tar]) {
    requireCheck(typeof version === 'string' && /^(0|[1-9]\d{0,4})(\.(0|[1-9]\d{0,4})){2}$/.test(version));
  }
  // GHSA-7c32-79xj-j3jp. A patched but unreviewed distribution still needs approval.
  const [major, minor, patch] = tar.split('.').map(Number);
  const patched = major > 8 || (major === 8 && (minor > 0 || patch >= 2));
  const allowed = node === approved.node && npm === approved.npm && tar === approved.tar;
  return { allowed, status: patched ? 'patched' : allowed ? 'accepted-vulnerable' : 'unapproved-vulnerable' };
}

function inspect() {
  const bin = path.dirname(fs.realpathSync(process.execPath));
  const windows = process.platform === 'win32';
  const root = path.resolve(bin, windows ? 'node_modules/npm' : '../lib/node_modules/npm');
  const cli = path.join(root, 'bin/npm-cli.js');
  const launcher = windows ? 'npm.cmd' : 'npm';
  const first = process.env.PATH.split(path.delimiter).map(dir => path.resolve(dir, launcher))
    .find(file => fs.existsSync(file));
  requireCheck(first === path.join(bin, launcher));
  requireCheck(fs.realpathSync(cli) === cli && (windows || fs.realpathSync(first) === cli));
  function version(dir, expected) {
    const file = path.join(dir, 'package.json');
    requireCheck(fs.realpathSync(file) === file);
    const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
    requireCheck(pkg.name === expected);
    return pkg.version;
  }
  const npm = version(root, 'npm');
  const tar = version(path.join(root, 'node_modules/tar'), 'tar');
  // Invoke exactly this CLI with exactly this Node binary for both inspection and ci.
  const actual = execFileSync(process.execPath, [cli, '--version'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000,
  }).trim();
  requireCheck(npm === actual);
  return { node: process.versions.node, npm, tar, cli };
}

function verifyLock(project, text) {
  const hash = createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
  requireCheck(Object.hasOwn(locks, project) && hash === locks[project]);
  const lock = JSON.parse(text);
  requireCheck(lock.lockfileVersion === 3);
  for (const [name, pkg] of Object.entries(lock.packages)) {
    if (!name) continue;
    requireCheck(/^https:\/\/registry\.npmjs\.org\//.test(pkg.resolved) &&
      /^sha512-[A-Za-z0-9+/]{86}==$/.test(pkg.integrity));
  }
}

function gate(tool, project, text, install, report = console.log) {
  const result = assess(tool);
  report(JSON.stringify({ node: tool.node, npm: tool.npm, bundledTar: tool.tar, ...result }));
  requireCheck(result.allowed);
  verifyLock(project, text);
  report('Verified npm/bin/npm-cli.js in the selected Node distribution and reviewed ' + project + ' lockfile');
  if (install) install(tool.cli);
}

if (require.main === module) {
  try {
    const mode = process.argv[2];
    requireCheck(process.argv.length === 3 && ['--check', '--ci'].includes(mode));
    gate(inspect(), path.basename(process.cwd()), fs.readFileSync('package-lock.json', 'utf8'),
      mode === '--ci' ? cli => execFileSync(process.execPath,
        [cli, 'ci', '--registry=https://registry.npmjs.org/', '--no-fund', '--no-audit'],
        { stdio: 'inherit' }) : undefined);
  } catch {
    console.error('PointPal tooling check or locked installation failed. Stop and review the distribution and lockfile.');
    process.exitCode = 1;
  }
}

module.exports = { assess, inspect, verifyLock, gate };
