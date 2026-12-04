# Dependency and data notices

| Component | Role | License and evidence |
|---|---|---|
| TypeScript 6.0.3 | Development compiler and AST parser for a module-boundary test. It is the only installed project dependency and has no child packages. | Apache-2.0. The registry tarball contains `LICENSE.txt` and `ThirdPartyNoticeText.txt`. Those files govern any redistribution of the compiler. It stays out of the planned application distribution. [Exact registry metadata](https://registry.npmjs.org/typescript/6.0.3) |
| Node.js and npm | Installed development toolchain. Node supplies the test runner and executes erasable TypeScript. | Toolchain distributions retain their own licenses and notices. They stay out of the planned application distribution. [Node.js license](https://github.com/nodejs/node/blob/main/LICENSE) · [npm license](https://github.com/npm/cli/blob/latest/LICENSE) |
| Unicode 18.0.0 names, categories, and control name aliases | Raw source files and generated character metadata. | Copyright © 1991–2026 Unicode, Inc. Full [Unicode License v3](data/unicode/18.0.0/UNICODE-LICENSE.txt) is retained. [Unicode source](https://www.unicode.org/Public/18.0.0/ucd/) |

Original GlyphMendry rule policy is MIT with attribution to Adrian Lucaci. The public comparison reference supplied character inventory facts only. Application code and prose from that reference were excluded. Tests use synthetic strings.

## Compiler integrity

The pinned tarball is `https://registry.npmjs.org/typescript/-/typescript-6.0.3.tgz`. Its SHA-512 SRI is `sha512-y2TvuxSZPDyQakkFRPZHKFm+KKVqIisdg9/CZwm9ftvKXLP8NRWj38/ODjNbr43SsoXqNuAisEf1GdCxqWcdBw==`. The bytes, manifest, and notices in the package were checked before installation. The package-lock records the same integrity, license, registry, and development role.
