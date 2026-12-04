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

test('lockfile contains only the pinned development compiler and no lifecycle script flag', () => {
  const root = new URL('../../', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('package.json', root)));
  const lock = JSON.parse(readFileSync(new URL('package-lock.json', root)));
  assert.equal(manifest.dependencies, undefined);
  assert.deepEqual(manifest.devDependencies, { typescript: '6.0.3' });
  assert.deepEqual(Object.keys(lock.packages), ['', 'node_modules/typescript']);
  const compiler = lock.packages['node_modules/typescript'];
  assert.equal(compiler.version, '6.0.3');
  assert.equal(compiler.dev, true);
  assert.equal(compiler.hasInstallScript, undefined);
  assert.equal(compiler.license, 'Apache-2.0');
  assert.equal(compiler.resolved, 'https://registry.npmjs.org/typescript/-/typescript-6.0.3.tgz');
  assert.equal(compiler.integrity, 'sha512-y2TvuxSZPDyQakkFRPZHKFm+KKVqIisdg9/CZwm9ftvKXLP8NRWj38/ODjNbr43SsoXqNuAisEf1GdCxqWcdBw==');
});
