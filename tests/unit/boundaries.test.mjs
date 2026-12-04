import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const core = new URL('../../src/core/unicode/', import.meta.url);

test('all core modules import exclusively within the Unicode core', () => {
  const files = readdirSync(core).filter((name) => name.endsWith('.ts')).sort();
  assert.deepEqual(files, ['catalogue.ts', 'context.ts', 'engine.ts', 'generated.ts', 'index.ts']);
  for (const file of files) {
    const source = readFileSync(new URL(file, core), 'utf8');
    const syntax = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
    for (const statement of syntax.statements) {
      assert.equal(ts.isImportEqualsDeclaration(statement), false, file);
      if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) {
        const specifier = statement.moduleSpecifier;
        if (specifier) assert.match(specifier.text, /^\.\/[a-z]+\.ts$/, file);
      }
    }
    assert.doesNotMatch(source, /\b(?:import\s*\(|require\s*\(|fetch\s*\(|process\.|Date\.now|Math\.random|localStorage\.|navigator\.|window\.|document\.)/, file);
  }
});

test('lockfile contains only the verified exact graph and no lifecycle script flag', () => {
  const root = new URL('../../', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('package.json', root)));
  const lock = JSON.parse(readFileSync(new URL('package-lock.json', root)));
  assert.deepEqual(manifest.dependencies, { dompurify: '3.5.1', parse5: '8.1.1' });
  assert.deepEqual(manifest.devDependencies, { typescript: '6.0.3', '@esbuild/win32-x64': '0.28.2' });
  assert.deepEqual(manifest.overrides, { dompurify: { '@types/trusted-types': '2.0.7' }, parse5: { entities: '9.0.0' } });
  assert.deepEqual(lock.packages[''].dependencies, manifest.dependencies);
  assert.deepEqual(lock.packages[''].devDependencies, manifest.devDependencies);
  const verified = {
    '@esbuild/win32-x64': ['0.28.2', 'MIT', 'dev', '5ebpxr3nWMzrL/rnUI755Jkuee0bHL/Gq0WTF9lvcpv73wAp5eu8MfBUgWK9bhWvZjj7yX8etf/8tI8Ney695g=='],
    '@types/trusted-types': ['2.0.7', 'MIT', 'optional', 'ScaPdn1dQczgbl0QFTeTOmVHFULt394XJgOQNoyVhZ6r2vLnMLJfBPd53SB52T/3G36VI1/g2MZaX0cwDuXsfw=='],
    dompurify: ['3.5.1', '(MPL-2.0 OR Apache-2.0)', 'runtime', '9fRTM0QJhaSDzR2y4Ym59AW3J3wvNIsQrFQmDilCsExEA/Daks2t5UXh75tE38PB7v8S2/3+JP1UT89Zo9YvEg=='],
    entities: ['9.0.0', 'BSD-2-Clause', 'runtime', 'oJFNDJg3kTPwAD1cNn2+WmUq4wFoo09npc3Ydf1D7ED4smRiWrsKnaLxykrTWgyGEcusc87P5dxlAleol9kpkg=='],
    parse5: ['8.1.1', 'MIT', 'runtime', 'EcR/6WDcU7b2N3vQSxKALCk9lXGtUMQxXio008OEMBE0kavu/7JLfBEeFPzi43nMqVDSbEn3QCK+BMCc9zO//w=='],
    typescript: ['6.0.3', 'Apache-2.0', 'dev', 'y2TvuxSZPDyQakkFRPZHKFm+KKVqIisdg9/CZwm9ftvKXLP8NRWj38/ODjNbr43SsoXqNuAisEf1GdCxqWcdBw=='],
  };
  assert.deepEqual(Object.keys(lock.packages), ['', ...Object.keys(verified).map(name => `node_modules/${name}`)]);
  const graph = Object.fromEntries(Object.entries(lock.packages).slice(1).map(([path, entry]) => [path.slice(13), entry]));
  for (const [name, [version, license, role, digest]] of Object.entries(verified)) {
    const entry = graph[name];
    assert.equal(entry.version, version);
    assert.equal(entry.license, license);
    assert.equal(entry.dev, role === 'dev' ? true : undefined);
    assert.equal(entry.optional, role === 'optional' ? true : undefined);
    assert.equal(entry.hasInstallScript, undefined);
    assert.equal(entry.resolved, `https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${version}.tgz`);
    assert.equal(entry.integrity, `sha512-${digest}`);
    assert.deepEqual(entry.dependencies, name === 'parse5' ? { entities: '^9.0.0' } : undefined);
    assert.deepEqual(entry.optionalDependencies, name === 'dompurify' ? { '@types/trusted-types': '^2.0.7' } : undefined);
  }
  assert.deepEqual(graph['@esbuild/win32-x64'].os, ['win32']);
  assert.deepEqual(graph['@esbuild/win32-x64'].cpu, ['x64']);
  assert.equal(readFileSync(new URL('.npmrc', root), 'utf8').includes('ignore-scripts=true'), true);
});
