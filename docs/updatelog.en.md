# Update Log

[README Entry](../README.md) | [简体中文](./updatelog.zh-CN.md) | [Consumer Guide](../README.en.md)

### 📅 2026-12-31 `v4.0.2` Build Pipeline Fixes, Env Hardening & Dev Toolchain Security Updates

> Build & Runtime Fixes: resolved #22 by raising `tsconfig.js.json` / `tsconfig.cjs.json` `target` to `es2020`, enabling `importHelpers: true`, and adding `tslib` (`^2.9.1`) to `dependencies` (0 inlined helpers in both `dist/js` and `dist/cjs`, 0 `tslib` imports in `dist/js`, native `async/await` preserved); fixed the silent no-op `build:types` pipeline (`noEmit: false`, `declarationMap: false` in `tsconfig.types.json`, `declaration: false` in JS/CJS builds); guarded remaining `process.env` accesses against missing `globalThis.process`; and added strict numeric/enum validation for `LITE_STORE_*` environment variables in `ConfigManager`.
> Security: updated version-scoped dev-toolchain overrides (`brace-expansion@>=4: 5.1.6`, `cross-spawn@>=7: 7.1.1`, `glob@>=13: 15.0.14`, `js-yaml: 4.3.3`, `minimatch@>=7: 11.0.26`, `node-forge: 1.5.0`, `terser@>=5: 5.51.3`, `semver@>=6 <7: 6.3.2`, `semver@>=7: 7.8.6`, `ws@>=7 <8: 7.5.16`, `ws@>=8: 8.23.4`), clearing all open Dependabot alerts while keeping `minimatch@3.1.5`, `brace-expansion@1.1.21`, and Jest's `glob@7.2.3` intact. `npm audit --omit=dev` remains at 0 vulnerabilities.

### 📅 2026-11-03 `v4.0.1` Dev Toolchain Security Remediation & Host Write-Path Performance

> Security: all open Dependabot alerts on the default branch closed via `package.json` overrides — `handlebars` 4.7.10 (three JS-injection advisories via `ts-jest`), `shell-quote` 1.11.0 (`quote()` command injection via `react-devtools-core`), `compression` 1.8.2 (premature-close memory leak via `@expo/cli`), `source-map-js` 1.2.2 (event-loop DoS via `postcss`), version-scoped `brace-expansion` pins (`@>=4: 5.0.12` / `@<4: 1.1.21`, which also restores `minimatch@3` brace expansion broken by the previous bare pin) and `node-forge` 1.4.2 (nine advisories via `@expo/code-signing-certificates` / `@expo/cli`); the unused `bcryptjs` runtime dependency was removed and the `SECURITY.md` supported-versions table now matches the 4.x line. All of these packages are dev-toolchain-only — `npm audit --omit=dev` stays at 0 vulnerabilities; `minimatch` (fix is a major version; no 3.x-line fix) and `deepmerge` (no upstream patched release) remain as documented backlog.
> Performance: `ConfigManager.getConfig()` returns a shared frozen configuration instead of deep-copying the whole tree per call (78 call sites on the file-system I/O paths; mutating the returned value now throws a `TypeError` — re-call `getConfig()` after a configuration change), envelope assertions on the insert/write paths were deduplicated from three passes to two, and a host bulk-write throughput gate was wired into CI via `npm run test:perf-gate`.

### 📅 2026-09-29 `v4.0.0` Cross-Engine Query Consistency, Complete Index Lifecycle & Security Hardening

> Cross-engine query consistency (`sqlite` pushdown aligned with `QueryEngine`): array-field `$in`/`$nin` now match both array elements and scalar values (`json_each` expansion), `json_type` separates missing fields from JSON `null` so booleans and numbers no longer cross-match, and `$ne` matches missing fields; single no-leading-zero numeric-segment paths generate guarded dot/bracket dual-branch WHERE predicates with `COALESCE` ordering, while multi-numeric-segment and leading-zero paths fall back to in-memory filtering as a whole; `$like` is never pushed down because SQLite lacks Unicode case folding; string ordering is unified to Unicode code point order (aligned with the `BINARY` collation); a new `engine-parity` integration suite asserts both engines return identical results.
> Complete index lifecycle (file-system engine): `createTable({ indexes })` really creates and builds declared indexes, `createIndex` builds over existing rows while holding the table write lock, and persisted declarations are rebuilt during adapter initialization — unique enforcement and index-backed reads survive restarts; `createIndex`/`dropIndex` flush metadata immediately, startup rebuilds bypass the read cache without leaking violating values in warnings, and index declarations on an existing table can no longer roll back and delete its rows.
> Runtime wiring and retryability: `monitoring.enablePerformanceTracking` now takes effect immediately when toggled at runtime (explicit `configure`/`setEnabled` still win); the `timeout` config reaches file-system single/chunked I/O paths; SQLite initialization can be retried after a failure (half-initialized state rolls back, handles are not leaked), and ignored `autoSync`/performance-tracking config logs a one-time warning under the sqlite engine.
> Write consistency and safety: per-table FIFO write serialization on the file-system engine; SQLite queues external writes and DDL while a transaction is open, and `update`/`delete` read-modify-write runs inside the same SQL transaction; reserved envelope field names `__enc`/`__enc_bulk` are rejected at every public write entry (`FILE_CONTENT_INVALID`); `migrateEngine` guards non-empty destinations (`MIGRATION_DEST_NOT_EMPTY`) and the engine preference persists; write paths honor `encryptedFields` (a differing policy fails loudly with `MIGRATION_FAILED`).
> Dead-code removal and export-surface locking (**breaking — major version bumped to 4.0.0**): dropped zero-reference public symbols — the whole `core/api/*` cluster, the monitor barrel, four `./utils/*` subpath exports, and zero-caller symbols (`precomputeCommonKeys`, `hashPassword`, and others); a new export-surface lock test positively locks the main entrypoint/`db`/`default` surfaces and the `exports` subpath keys; the `import/no-cycle` circular-dependency gate is enforced in ESLint.
> Security: the `deleteTable` index-prefix `LIKE` escape class now covers backslashes (CodeQL `js/incomplete-sanitization` alert); the `js-yaml` override moves to 4.3.2 fixing the Dependabot high alert (dev tooling only — `npm audit --omit=dev` stays at 0 vulnerabilities).

### 📅 2026-09-19 `v3.1.1` SQLite High-Performance Storage Engine, Expression Indexes & Security Hardening

> Storage Engine Full Upgrade: Officially introduced production-grade SQLite high-performance underlying storage engine (the default engine remains `'file-system'`; `expo-sqlite` is loaded on demand as an optional peer dependency).
> SQL and Pagination Pushdown: Added `SqlQueryBuilder` to compile NoSQL query filters (`$eq`, `$ne`, `$gt`, `$gte`, `$lt`, `$lte`, `$in`, `$nin`, `$like`, `$and`, `$or`), sorting (`ORDER BY ... NULLS LAST`), and pagination (`LIMIT ? OFFSET ?`) directly into native SQLite JSON1 `json_extract(payload, '$.field')` statements executed at the engine level, eliminating full-table loads and in-memory deserialization bottlenecks with 11x faster queries.
> Native JSON Expression Indexes: Added field indexing support in `createTable` and new `createIndex`/`dropIndex` APIs, automatically generating `CREATE [UNIQUE] INDEX IF NOT EXISTS idx_<clean_table>__<clean_field> ON __elds_records (table_name, json_extract(payload, '$.<field>'))` under the hood, allowing JSON property queries to directly leverage B-tree binary acceleration and intercepting unique constraint violations at the engine level.
> Field-Level On-Demand Page Decryption: For field-level encrypted tables, when query filters and sort fields touch unencrypted columns, queries and pagination push down fully to SQLite, and the decryption layer only invokes `decryptFieldsBulk` on the sliced pagination result (e.g. 20 records), significantly slashing CPU overhead and memory footprint.
> Bidirectional Online Migration Service: Exported `migrateEngine` and `EngineMigrationService` to support zero-data-loss bidirectional full-database migration between `'file-system'` and `'sqlite'`, automatically transferring schemas, records, and indexes, and atomically switching the active runtime adapter after strict row count verification; supports `cleanSource: true` to purge source data.
> Security & Boundary Hardening: Refactored `CryptoError` to eliminate sensitive plaintext leakage risks in error logs and stack traces; introduced DDL index prefix wildcard escaping (`idx_${escaped}__%`) in `deleteTable`; fixed cross-engine table policy inspector resolution in `assertTableAccessPolicy`; reinforced `EncryptedStorageAdapter` nested encrypted field ancestor/descendant checks; hardened `SQLiteStorageAdapter.enqueue` unhandled exception handling inside transactions; upgraded CI and release workflows to `node-version: 22`.

### 📅 2026-09-06 `v3.1.0` Transaction Alignment, Value Comparator & Chunked Write Hardening

> Storage Coordination: Same-path file operations and DataWriter table writes use shared in-process FIFO queues with 30-second acquisition limits. Metadata managers independently share a path-keyed FIFO, reread the latest snapshot, apply `createdAt`-guarded mutations, advance a cross-adapter epoch, and retain failed mutations for retry. Timed-out waiters preserve later queue handoff.
> Recovery and Deletion: Table-bound v2 single-file markers record both generations' tokens, hashes, and physical counts; temporary evidence must match durable metadata and the committed primary exactly. Metadata backup recovery is allowed only for a missing primary, never a damaged one, and stale-backup removal must succeed. Chunked overwrite journals and single-to-chunked mode commits are bounded; metadata absence is authoritative after deletion, and same-name creation purges orphans.
> Integrity and Security: Incremental indexes stage touched-bucket deltas while rebuilds stage complete maps; both validate `UNIQUE` before storage and publish only after success. Dynamic all-fields encryption has an explicit metadata marker; full-table logical counts commit with physical generations and decrypted cache entries are ciphertext-bound. Mixed legacy CTR/current GCM bulk payloads decrypt in provider groups while preserving order. Encrypted-table policy is persisted, transactions are owner-bound, and direct commit/restoration writes require a module-private symbol capability.
> Transaction Boundary: The transaction owner reads its staged state through `read()`, `countTable()`, `findOne()`, and `findMany()`; filtering, sorting, pagination, and transactional `remove()` counts use that view. Queued serializable record payloads, object-based query values, and transaction query results are isolated from later caller-side mutation. On the matching active transaction surface, public `createTable()`, `deleteTable()`, and `migrateToChunked()` calls reject with `TRANSACTION_OPERATION_NOT_SUPPORTED`.
> Query and Memory Boundaries: Pagination accepts only non-negative safe integers and returns caller-visible `RangeError` validation failures; encrypted `findMany()` keeps deterministic `id` ascending order when `sortBy` is omitted; all sort algorithms keep nullish values last, cache invalidation uses bounded namespace versions, and AutoSync retains dirty entries while transactions defer writes.
> Clean-Checkout Type Contract: The tracked TypeScript configuration includes `expo/types`, so `process.env` typing does not depend on an ignored local `expo-env.d.ts` file.
> Release Governance: Removed local publish convenience wrappers; the supported publication path is the tag-only GitHub workflow with tag, `main`-ancestry, release-gate, and provenance checks.
> Root Migration Safety: An unreadable or malformed current `meta.ldb` is treated as occupied, while an empty bootstrap root is removed before legacy migration so correctness does not depend on moving over an existing directory.
> Runtime Hygiene: Removed unused storage abstractions, moved permission probing out of the write hot path, and made logging level-controlled with quiet tests by default.
> Large-Document Readability: The `DataReader`/`DataWriter` table read guard was raised from 10s to 30s so 50MB-class chunked documents are no longer interrupted by the internal timeout on Expo Go with the JavaScript fallback provider.
> QA Calibration: Expo Go performance thresholds were calibrated for the first time against a real emulator run (25MB≈45s, 50MB≈90s, plain-5000≈20k ops/s); the business large-document case was narrowed to 25MB, and the 50MB matrix sample asserts counts from the write result instead of a full-table read.
> Documentation Convergence: Removed unverifiable absolute performance numbers from the changelog history, replacing them with "measurable gain in benchmarks" wording.

### 📅 2026-07-18 `v3.0.0` Security Boundary, Reliability, and Release Contract

> Breaking API: Removed the public `plainStorage` export and unsupported `dist` deep-import paths; consumers now use the root `db` facade or named APIs.
> Access Control: Encrypted tables and strict `requireAuthOnAccess` tables now fail closed on weaker access surfaces, including non-strict table listing when strict metadata exists.
> Encryption and Recovery: Added authenticated CTR payload handling, bounded key caches, cache invalidation on key reset and failed transactions, and stricter encrypted-table mutation and migration coordination.
> Resource Hygiene: Bounded runtime QA text and JSONL artifact tails, retained only the three newest completed default artifact runs, and made temporary Expo consumer smoke directories self-cleaning.
> Release Safety: Restricted package exports to supported root and utility surfaces, aligned the publish lifecycle with npm safeguards, and documented the v3 migration contract.
> Verification: Passed 61 Jest suites / 588 tests, type checking, distributable builds, production dependency audit, package dry-run, public CJS export checks, and diff whitespace validation.

### 📅 2026-07-15 Storage Reliability and CI/CD Recovery

> Storage Reliability: Hardened serialized recoverable metadata publication, chunk-append recovery ordering, incomplete-chunk rejection, transaction rollback semantics, encrypted migration, and full-table encrypted logical counts
> Workflow Replacement: Replaced the manually disabled publish workflow with a new main push/PR CI workflow and a separately registered tag-only release workflow
> Release Safety: Added exact tag/version matching, main-branch ancestry validation, an explicit `NPM_TOKEN` prerequisite, the complete `prepublishOnly` gate, package inspection, and npm provenance
> Maintainer Documentation: Added bilingual CI/CD operations guides covering secrets, release sequencing, GitHub CLI observation, and safe failure recovery
> Verification: Passed 58 Jest suites / 516 tests, the complete `prepublishOnly` gate, Expo Doctor 21/21, Android Metro export, type-checking, actionlint, formatting, and npm package inspection
> Cross-Platform CI: Fixed QA temporary-prefix construction to use explicit Windows and POSIX path implementations, with regression coverage for both simulated platforms
> Clean-Checkout CI: Build distributable artifacts before tests that inspect `dist/`, register the CI/CD index in the documentation contract, and use the host path separator in the remaining simple integration assertion
> Linux npm Smoke: Parse the final npm JSON payload even when lifecycle scripts write informational lines to stdout before it

### 📅 2026-06-28 `v2.0.2` Expo Consumer Smoke and GitHub Publish Gate Alignment

> Expo Compatibility: Pinned the local React development dependency to `19.2.3` so temporary Expo SDK 56 consumer apps satisfy `expo-doctor` instead of drifting to a rejected patch release
> Publish Gate (historical): `.github/workflows/npm-publish.yml` ran `npm run prepublishOnly`, verified the tarball with `npm pack --dry-run --ignore-scripts`, and published with `npm publish --ignore-scripts --access public --provenance`; it was replaced on 2026-07-15 by the current tag-only `.github/workflows/release.yml`.
> GitHub State (historical): the prior npm publish workflow was manually disabled. The replacement recorded in the 2026-07-15 entry resolved that state; refer to `ci.yml` and `release.yml` for current behavior.
> Verification: Re-ran full build, typecheck, all Jest suites, Expo consumer smoke, package export smoke, workflow lint, and npm pack validation before preparing the 2.0.2 release metadata

### 📅 2026-06-12 `v2.0.1` Expo SDK 56 Upgrade, Storage Hardening, and Release Validation Prep

> Implementation Audit: Reviewed the current source and live command results across file storage, chunked storage, transactions, encryption, cache, metadata, and publish scripts instead of relying on documentation status alone
> Reliability: Added an overwrite journal for chunked-table replacement recovery; also fixed stale chunk-cache reuse, silent corruption handling for chunks/metadata/single-file data, and incomplete transaction rollback snapshots
> Security: Moved table-name validation to the filesystem adapter boundary; field encryption/decryption now fails closed; production no longer accepts non-persistent or insecure fallbacks when SecureStore or secure randomness is unavailable
> Performance: Chunked append no longer reads the whole table just to compute the record count, and the performance test config now matches the real benchmark files
> Publish Gate: The publish workflow now runs the full `prepublishOnly` chain, covering tests, build, typecheck, Expo consumer smoke, and pack validation
> Expo Upgrade: Upgraded the supported consumer contract and local development toolchain to Expo SDK 56, React 19.2, React Native 0.85, and TypeScript 6.0
> Verification: `npx expo install --check` passed, `npm run prepublishOnly` passed 59 suites / 504 tests plus stress and release smoke checks, `npm pack --dry-run --json --ignore-scripts` produced `expo-lite-data-store-2.0.1.tgz`, and `git diff --check` passed
> Continued Hardening: Started tracking `package-lock.json`, aligned Expo 56 peer/dev dependency floors, removed the critical dev audit finding, and added `audit:prod` plus `audit:no-high` to the publish gate
> Stress Testing: `test:stress` is now bounded by default, scalable through `LDS_STRESS_*` environment variables, and reproducible through a seed; the stress regression is now part of `test:all`

### 📅 2026-04-23 `v2.0.0` Stable Release Hardening and Publish Validation

> Stable Release: Promoted the package to the `2.0.0` stable line after completing build, typecheck, full Jest, Expo consumer smoke, and pack validation
> Consumer Contract: Formalized the supported `npx expo install ...` workflow for Expo SDK 54 and documented the optional native flagship crypto dependency path
> Packaging Guard: Updated `smoke:expo-consumer` to rebuild missing artifacts before packing and to reject tarballs that omit compiled runtime bundles or type declarations
> Tooling Reliability: Declared `babel-preset-expo` and `@babel/plugin-transform-modules-commonjs` explicitly so local Jest runs match CI and release validation behavior
> Documentation: Standardized the consumer and maintainer documentation set across README, API, runtime QA, changelog, and update log
> Verification: `npm run prepublishOnly`, `npm test -- --runInBand`, `npm run typecheck`, and `npm pack --json --dry-run --ignore-scripts` all passed on Windows

### 📅 2026-04-04 `v2.0.0-beta.5` Encryption Upgrade and Architecture Optimization

> Encryption Upgrade: Added AES-256-GCM encryption mode, compliant with NIST SP 800-38D and OWASP MASVS 2026
> Auto Migration: encrypt/decrypt auto-detects data version; new data defaults to GCM, old data remains compatible
> Security Boost: PBKDF2 default iterations increased from 120,000 to 600,000 (OWASP 2026 recommendation)
> Config Extension: encryption.algorithm supports 'AES-CTR' | 'AES-GCM' | 'auto' modes
> Architecture: Resolved ConfigManager circular dependency, created PathHelper for independent path management
> Error Handling: Consolidated duplicate ErrorHandler classes into StorageErrorHandler and ApiErrorHandler
> Adapter Complete: StorageAdapterFactory now supports creating EncryptedStorageAdapter
> Config Unification: Created tsconfig.base.json to unify all TypeScript configurations
> Cross-Platform: Fixed build scripts, replaced Windows-specific commands with rimraf
> Code Organization: Moved CryptoService to core/crypto/, removed empty directories
> New Files: crypto-gcm.ts (GCM encryption), crypto-errors.ts (error definitions), crypto-types.ts (type definitions)
> New Files: PathHelper.ts (path management), envUtils.ts (environment detection)
> New Files: .prettierignore, COMMENT_SPECIFICATION docs (Chinese and English)
> Tests: All 365 tests passing, added GCM encryption tests

### 📅 2026-01-28 `v2.0.0-beta.3`  Expo Go Crypto Performance and Provider Hardening

> Expo Go Performance: Reduced PBKDF2 iterations to speed up development workflows
> Native KDF: Added react-native-quick-crypto for real-device KDF acceleration
> Crypto Provider: Cached native module loading to avoid repeated require
> Crypto Provider: Removed Buffer dependency in native PBKDF2 path for RN compatibility
> Crypto Provider: Normalized ExpoCrypto.getRandomBytes return handling for unstable types
> Crypto Provider: Hash now encodes strings with TextEncoder before noble hashing
> Tests: Added coverage for Expo Go iteration downgrade behavior

### 📅 2026-01-22 `v2.0.0-beta.2`  Encryption Dependency Upgrade and Architecture Optimization

> Encryption Upgrade: Migrated from crypto-es to @noble/ciphers and @noble/hashes for improved security and performance
> Dependency Handling: Simplified package management, using only a single package.json, removed automatic generation scripts
> Documentation Update: Updated architecture design documents, added detailed description of encryption utility module
> Encryption Optimization: Implemented AES-256-CTR + HMAC-SHA512 encryption scheme, emulating GCM mode
> Key Management: Optimized PBKDF2 key derivation with dynamic iteration adjustment
> Performance Improvement: Added smart key cache with LRU cleanup strategy
> Cross-Platform Compatibility: Ensured compatibility with React Native, Expo, and Web environments

### 📅 2025-12-24 `v2.0.0-beta.2`  Security Fixes and Documentation Updates

> Security Fix: Fixed prototype pollution vulnerability in ConfigManager.ts by adding key name validation to prevent malicious key names from modifying Object.prototype
> Documentation Update: Completely updated architecture design documents (Chinese and English versions), adding descriptions for new components like API layer, encryption layer, and monitor layer
> Documentation Update: Redrawn core module relationship diagram to reflect actual code structure
> Security Policy: Created GitHub standard SECURITY.md file, defining vulnerability reporting process and version support
> Testing: All tests passed, ensuring fixes don't break existing functionality

### 📅 2025-12-22 `v2.0.0-beta.2`  Configuration System Simplification and Documentation Improvement

> Documentation Update: Updated README.md, README.en.md, WIKI.md, WIKI_EN.md, simplifying configuration descriptions and encryption recommendations
> Configuration System: Removed code for creating configuration files in the root directory, only supporting app.json configuration and source code default configuration, adapting to Expo Go environment
> Configuration Cleanup: Removed unnecessary configurations like api.version, encryption.requireAuthOnAccess, cache.enableCompression
> Performance Configuration: Enabled performance.maxConcurrentOperations and cache.cleanupInterval configurations; performance.enableBatchOptimization and performance.memoryWarningThreshold are compatibility-reserved keys with no runtime consumer, so they currently have no effect
> File Cleanup: Deleted unnecessary ConfigGenerator.ts file
> Fix: Handled removed cache.enableCompression property in CacheManager.ts, returning default value false
> Fix: Removed reference to deleted requireAuthOnAccess property in ConfigManager.test.ts
> Fix: Removed validation for deleted configuration options in ConfigValidator.ts
> Fix: "delete from table app_settings failed" error on first startup
> Package Configuration: Adjusted exports configuration in package-env.json to match simplified npm upload version
> Documentation Optimization: Simplified README content, moved detailed content to WIKI, and added Q&A about encrypted write/read performance optimization

### 📅 2025-12-20 `v2.0.0-beta.2`  Performance Optimization and Documentation Improvement

> Fixed TypeScript errors in crypto-security-assessment.test.ts file
> Fixed test:performance command failure issue
> Optimized CacheService, added batch mark as clean data method
> Optimized AutoSyncService, used new batch mark method to improve batch processing performance
> Corrected Chinese and English versions of architecture documentation, added CacheService and AutoSyncService modules
> Added detailed description of auto-sync flow
> Ensured consistency between architecture documentation and actual code
> Improved efficiency of batch processing dirty data

### 📅 2025-12-18 `v2.0.0-beta.1`  Major Version Update

> Enhanced encryption functionality, improved field-level encryption logic
> Removed enableFieldLevelEncryption configuration option, now automatically enables field-level encryption based on encryptedFields
> Optimized encryption key management and caching mechanism
> Improved documentation consistency and accuracy
> Fixed warnings and errors in the build process
> Added "type": "module" configuration to support ES modules
> Updated API version management, default version changed to 2.0.0
> Enhanced biometric authentication test coverage
> Fixed JEST configuration file ES module compatibility issues
> Optimized test coverage, current coverage reaches 70.89%
> Improved error handling and type definitions
> Enhanced security, ensuring more secure key management

<!-- 2025-12-12 Fixed update, delete, delete issues -->

### 📅 2025-12-16 `v1.1.0`  Configuration System Optimization and Documentation Improvement

> Optimized the configuration system, removed the configuration generation script during npm install
> Fixed the issue where configuration files couldn't be used correctly in Expo projects
> Removed the configuration API, changed to directly editing configuration files
> Optimized the timing of biometric and password authentication triggers, only triggered when actually needed
> Improved Chinese and English documentation, unified language usage specifications
> Corrected exaggerated descriptions in the documentation to ensure content accurately reflects project functionality
> Improved API documentation, providing more detailed usage instructions

### 📅 2025-12-12 `v1.0.5`  Fixed update, delete, delete issues

> Fixed update, delete, delete cache issues and their missing interface issues.

<!-- 2025-12-12 Fixed configuration file generation issues -->

### 📅 2025-12-12 `v1.0.0`  Configuration File Generation Fix

> Fixed issues with the configuration file generation tool in different environments, ensuring it can generate configuration files correctly on all platforms.
> New: Added postinstall script to package.json to automatically generate configuration files.

<!-- 1.0.1 2025-12-10 Fixed compatibility and parameter issues -->

### 📅 2025-12-10 `v1.0.0`  Compatibility and Parameter Fixes

> Fixed issues with getting root path in ROOTPath.ts and encryption algorithm compatibility in crypto.ts.
> Fixed encryption compatibility issues and added configuration generation tool.
> Separated release dependencies and development dependencies to implement secure npm publish.
> Added expo version badge.

<!-- 1.0.0 2025-12-8 Release optimization -->

### 📅 2025-12-08 `v1.0.0`  Release Optimization

> Implemented secure npm publish.
> Refactored npm publish workflow.
> Updated some documentation and code.
> Updated README, added yarn and pnpm installation instructions.
> Clarified yarn and pnpm installation instructions.

<!-- 1.0.0 2025-12-7 Official release version -->

### 📅 2025-12-07 `v1.0.0`  Official Release Version

> Improved README.md, enhanced documentation quality.
> Improved some feature descriptions.
> Deleted test coverage directory, canceled submission of test coverage folder.
> Corrected incorrect implementation of some APIs and fixed some performance issues.

<!-- 1.0.0 2025-12-6 Core functionality improvement -->

### 📅 2025-12-06 `v1.0.0`  Core Functionality Improvement

> Fixed issue where main entry couldn't correctly call some functions.
> Added Wiki documentation to improve project maintainability.
> Enhanced architecture and system stability while maintaining documentation accuracy and completeness.

<!-- 1.0.0 2025-12-3 Encryption functionality optimization -->

### 📅 2025-12-03 `v1.0.0`  Encryption Functionality Optimization

> Optimized encrypted field processing, ensuring correct decryption when reading data and correct encryption when writing data.
> Updated some information and README.md content.

<!-- 0.1.0 2025-11-29 Testing and configuration optimization -->

### 📅 2025-11-29 `v0.1.0`  Testing and Configuration Optimization

> New: Updated test files and configuration, improved test coverage.
> Optimization: Adjusted chunkSize to 5MB to improve large file processing efficiency.
> New: Added default export from src/index.ts to simplify API calls.
> Correction: Updated MIT license link and some content in README.md.
> New: Added English README.md link to improve international support.

<!-- 0.1.0 2025-11-28 Core architecture refactoring -->

### 📅 2025-11-28 `v0.1.0`  Core Architecture Refactoring

> Core: Refactored core architecture, implemented complete storage engine functionality.
> New: Updated documentation and encrypted storage adapter, added API tests.
> Cleanup: Deleted some unused files, optimized project structure.

<!-- 0.1.0 2025-11-27 Code optimization -->

### 📅 2025-11-27 `v0.1.0`  Code Optimization

> Optimization: Modified some code to improve system performance and stability.

<!-- 0.1.0 2025-11-26 Function expansion -->

### 📅 2025-11-26 `v0.1.0`  Function Expansion

> New: Added cache adapter interface, storage error code interface.
> New: Added sorting tools to support data sorting functionality.
> Optimization: Fixed encryption decorator, file system adapter, chunked file handler and other components.
> New: Added merge data and cache tools to improve data processing efficiency.
> Renamed: Renamed ldb.config.js to liteStore.config.js.

<!-- 0.1.0 2025-11-25 Basic CRUD operations -->

### 📅 2025-11-25 `v0.1.0`  Basic CRUD

> Core architecture refactoring: Added file system adapter, chunked file processing, single file processing, index manager, metadata manager, query engine and other core components.
> Improved basic CRUD operations: Create table, insert, query, update, delete functions are stable and available.
> Added encrypted storage adapter, supporting AES-CTR mode encryption.

<!-- 0.0.1 2025-11-23 Core component refactoring -->

### 📅 2025-11-23 `v0.0.1`  Core Component Refactoring

> Core: Refactored core components, added file system storage adapter, core storage, chunked file processing, single file processing, index manager, metadata manager, query engine and other components.
> Optimization: Modified entry file and configuration file to improve system availability.
> Cleanup: Deleted some unused files, optimized project structure.

<!-- 0.0.1 2025-11-19 Function expansion -->

### 📅 2025-11-19 `v0.0.1`  Function Expansion

> New: Added encrypted storage adapter, supporting AES-CTR mode encryption.
> Optimization: Simplified README content to improve documentation readability.

<!-- 0.0.1 2025-11-17 Initial version -->

### 📅 2025-11-17 `v0.0.1`  Initial Version

> Built basic project skeleton, implemented data interaction prototype.
> Added encryption functionality, supporting AES-CTR mode encryption, implemented basic StorageAdapter interface.

<!-- 2025-11-15 Project initialization -->

### 📅 2025-11-15  Project Initialization

> Created README.md, introducing basic project information.
> Made initial project submission, built basic framework.
