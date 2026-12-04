# Dependency and data notices

| Component | Role | License and evidence |
|---|---|---|
| TypeScript 6.0.3 | Development compiler and AST parser for a module-boundary test. It has no child packages. | Apache-2.0. The registry tarball contains `LICENSE.txt` and `ThirdPartyNoticeText.txt`. Those files govern any redistribution of the compiler. It stays out of the application distribution. [Exact registry metadata](https://registry.npmjs.org/typescript/6.0.3) |
| Node.js and npm | Installed development toolchain. Node supplies the test runner and executes erasable TypeScript. | Toolchain distributions retain their own licenses and notices. They stay out of the planned application distribution. [Node.js license](https://github.com/nodejs/node/blob/main/LICENSE) · [npm license](https://github.com/npm/cli/blob/latest/LICENSE) |
| Unicode 18.0.0 names, categories, and control name aliases | Raw source files and generated character metadata. | Copyright © 1991–2026 Unicode, Inc. Full [Unicode License v3](data/unicode/18.0.0/UNICODE-LICENSE.txt) is retained. [Unicode source](https://www.unicode.org/Public/18.0.0/ucd/) |
| parse5 8.1.1 and entities 9.0.0 | Data-only HTML parser and character references in the isolated worker. | MIT and BSD-2-Clause, respectively. Full licenses appear in the parallel Phase 2B notices. [parse5](https://registry.npmjs.org/parse5/8.1.1) · [entities](https://registry.npmjs.org/entities/9.0.0) |
| DOMPurify 3.5.1 | Secondary verification of explicitly constructed detached DOM nodes. | Apache-2.0 option chosen. Copyright and full license appear in the Phase 2B notices. Optional `@types/trusted-types@2.0.7` is MIT, locked for graph visibility, and omitted from installation. [DOMPurify](https://registry.npmjs.org/dompurify/3.5.1) |
| @esbuild/win32-x64 0.28.2 | Verified Windows binary invoked only by the build. | MIT. The corresponding upstream esbuild package includes the license text. Its wrapper and postinstall are excluded. The executable stays out of the artifact. [Platform metadata](https://registry.npmjs.org/@esbuild%2fwin32-x64/0.28.2) |

Original GlyphMendry rule policy is MIT with attribution to Adrian Lucaci. The public comparison reference supplied character inventory facts only. Application code and prose from that reference were excluded. Tests use synthetic strings.

## Compiler integrity

The pinned tarball is `https://registry.npmjs.org/typescript/-/typescript-6.0.3.tgz`. Its SHA-512 SRI is `sha512-y2TvuxSZPDyQakkFRPZHKFm+KKVqIisdg9/CZwm9ftvKXLP8NRWj38/ODjNbr43SsoXqNuAisEf1GdCxqWcdBw==`. The bytes, manifest, and notices in the package were checked before installation. The package-lock records the same integrity, license, registry, and development role.
