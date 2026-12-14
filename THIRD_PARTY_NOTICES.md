# Dependency and data notices

| Component | Role | License and evidence |
|---|---|---|
| TypeScript 6.0.3 | Development compiler and AST parser for a module-boundary test. It has no child packages. | Apache-2.0. The registry tarball contains `LICENSE.txt` and `ThirdPartyNoticeText.txt`. Those files govern any redistribution of the compiler. It stays out of the application distribution. [Exact registry metadata](https://registry.npmjs.org/typescript/6.0.3) |
| Node.js 24.24.0 and npm 11.21.3 | Verified Windows x64 development toolchain. Node supplies the test runner and executes erasable TypeScript. | Toolchain distributions retain their own licenses and notices. They stay out of the application distribution. [Node.js license](https://github.com/nodejs/node/blob/v24.24.0/LICENSE) · [npm license](https://github.com/npm/cli/blob/v11.21.3/LICENSE) |
| Unicode 18.0.0 names, categories, and control name aliases | Raw source files and generated character metadata. | Copyright © 1991–2026 Unicode, Inc. Full [Unicode License v3](data/unicode/18.0.0/UNICODE-LICENSE.txt) is retained. [Unicode source](https://www.unicode.org/Public/18.0.0/ucd/) |
| parse5 8.1.1 and entities 9.0.0 | Data-only HTML parser and character references in the isolated worker. | MIT and BSD-2-Clause, respectively. Full licenses appear in the standalone notices. [parse5](https://registry.npmjs.org/parse5/8.1.1) · [entities](https://registry.npmjs.org/entities/9.0.0) |
| DOMPurify 3.5.1 | Secondary verification of explicitly constructed detached DOM nodes. | Apache-2.0 option chosen. Copyright and full license appear in the standalone notices. Optional `@types/trusted-types@2.0.7` is MIT, locked and omitted from installation. [DOMPurify](https://registry.npmjs.org/dompurify/3.5.1) |
| Babel helpers 7.29.16 | Helper code prebundled in DOMPurify and emitted in the standalone main script. | The [full MIT notice](licenses/BABEL-HELPERS-MIT.txt) ships alongside DOMPurify's retained inline attribution. The attribution does not add another package to the dependency graph. [Pinned Babel license](https://github.com/babel/babel/blob/v7.29.16/packages/babel-helpers/LICENSE) |
| esbuild 0.28.2 generated module support | Module support code emitted in the standalone main script. | The [full MIT notice](licenses/ESBUILD-GENERATED-MIT.txt) ships with the standalone. [Pinned esbuild license](https://github.com/evanw/esbuild/blob/v0.28.2/LICENSE.md) |
| @esbuild/win32-x64 0.28.2 | Verified Windows binary invoked only by the build. | MIT. The corresponding upstream esbuild package includes the license text. The wrapper, postinstall and executable stay out of the standalone distribution. [Platform metadata](https://registry.npmjs.org/@esbuild%2fwin32-x64/0.28.2) |

Original GlyphMendry rule policy is MIT with attribution to Adrian Lucaci. The public comparison reference supplied character inventory facts only. Application code and prose from that reference were excluded. Tests use synthetic strings.

## Compiler integrity

The pinned tarball is `https://registry.npmjs.org/typescript/-/typescript-6.0.3.tgz`. Its SHA-512 SRI is `sha512-y2TvuxSZPDyQakkFRPZHKFm+KKVqIisdg9/CZwm9ftvKXLP8NRWj38/ODjNbr43SsoXqNuAisEf1GdCxqWcdBw==`. The bytes, manifest, and notices in the package were checked before installation. The package-lock records the same integrity, license, registry, and development role.
