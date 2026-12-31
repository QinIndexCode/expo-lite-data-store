# 🍃 expo-lite-data-store

Local structured storage for Expo applications, with runtime-tested support for Expo Go, managed apps, and native development builds on Expo SDK 56.

[README Entry](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/README.md) | [简体中文](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/README.zh-CN.md) | [API Reference](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/API.en.md) | [Runtime QA Guide](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/EXPO_RUNTIME_QA.en.md) | [CI/CD Operations](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/CI_CD.en.md) | [Changelog](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/CHANGELOG.en.md)

## Overview

`expo-lite-data-store` is a file-backed local data store for Expo projects that need more structure than ad hoc JSON files but do not want to introduce a full remote-first database just to keep local records on-device.

The package is designed around the following runtime guarantees:

- lazy initialization, so importing the package does not immediately require storage access or Expo native modules;
- explicit Expo install contract, so peer dependencies stay aligned with the host Expo SDK instead of being hidden inside the library;
- pluggable dual storage engines: default `'file-system'` engine, plus optional production-grade `'sqlite'` high-performance engine;
- native SQL and expression index pushdown: under the SQLite engine, filters, sorting, and pagination compile directly to SQLite JSON1 statements with `json_extract` B-tree expression indexes, eliminating deserialization bottlenecks;
- field-level on-demand page decryption: encrypted tables decrypt only sliced pagination results, minimizing CPU overhead and memory footprint;
- online zero-data-loss bidirectional migration: seamless live engine switching between `'file-system'` and `'sqlite'` via `migrateEngine`;
- complete index lifecycle: `createTable({ indexes })` and `createIndex` really build indexes and persist their declarations, so unique enforcement and query acceleration survive restarts;
- cross-engine query consistency: numeric-key paths, array `$in`/`$nin`, `null` semantics, and Unicode code point string ordering return identical results on both engines, with automatic in-memory fallback when pushdown does not apply;
- support for plain and encrypted storage surfaces;
- compatibility with Expo Go for the documented feature set;
- optional native crypto acceleration in development builds and standalone apps;
- storage-folder migration from legacy beta roots to the stable `lite-data-store` root.

> **v3 migration:** `plainStorage` and package deep imports such as `expo-lite-data-store/dist/js/...` are no longer public. Import the root `db` facade or named APIs from `expo-lite-data-store` instead. Calls to a table created with `encrypted: true` must continue to pass `encrypted: true`; plain-surface access is rejected.

## Support Matrix

| Surface                            | Status                                                 |
| ---------------------------------- | ------------------------------------------------------ |
| Expo SDK                           | `56.x`                                                 |
| React                              | `19.2.x`                                               |
| React Native                       | `0.85.x`                                               |
| Managed apps                       | Supported                                              |
| Expo Go                            | Supported for the documented contract below            |
| Native dev client / standalone app | Supported and recommended for native crypto validation |

## Installation

This package does not support `npm install expo-lite-data-store` as a standalone installation step.

The only supported base install command for Expo SDK 56 is:

```bash
npx expo install expo-lite-data-store expo-file-system expo-constants expo-crypto expo-secure-store
```

Treat `npm install expo-lite-data-store` on its own as an incomplete installation, even if the package manager finishes without error.

`react-native-quick-crypto` is an optional peer dependency. Install it only when the application is expected to run with the native flagship crypto provider in a development build or standalone app:

```bash
npx expo install react-native-quick-crypto
```

### Why the Expo runtime packages stay in `peerDependencies`

The published tarball only ships compiled JavaScript and type declarations. Expo runtime modules intentionally remain peer dependencies because they belong to the consumer application's native dependency graph.

That design avoids version drift such as:

- the library bundling one Expo native module version while the host app expects another;
- npm succeeding while Expo native modules remain unresolved at runtime;
- development builds and Expo Go ending up with different native dependency assumptions.

### Installation Contract

| Contract                                                                                              | Status        | Notes                                                                       |
| ----------------------------------------------------------------------------------------------------- | ------------- | --------------------------------------------------------------------------- |
| `npx expo install expo-lite-data-store expo-file-system expo-constants expo-crypto expo-secure-store` | Supported     | Required managed-compatible contract for Expo SDK 56                        |
| Previous command plus `expo-sqlite`                                                                   | Supported     | Required when enabling the SQLite high-performance engine & SQL pushdown    |
| Previous command plus `react-native-quick-crypto`                                                     | Supported     | Required for native flagship validation in a dev client or standalone build |
| `npm install expo-lite-data-store` only                                                               | Not supported | May leave Expo peer dependencies missing or version-misaligned              |

### Required runtime packages

| Package             | Why it is required                                                    |
| ------------------- | --------------------------------------------------------------------- |
| `expo-file-system`  | Table files, chunk files, metadata files, and directory management    |
| `expo-constants`    | Runtime config loading from `app.json` and Expo environment detection |
| `expo-crypto`       | Randomness, hashing, and Expo-compatible crypto helpers               |
| `expo-secure-store` | Secure persistence of the derived master key material                 |

`expo-modules-core` is used internally as part of Expo's native module bridge, but it is provided by the host Expo runtime rather than installed as a separate consumer contract line item.

### Missing Runtime Packages

If the host Expo application is missing a required runtime package, the library throws `StorageError` with code `EXPO_MODULE_MISSING`.

The error details identify the missing module, and the suggestion points back to the supported install command:

```bash
npx expo install expo-lite-data-store expo-file-system expo-constants expo-crypto expo-secure-store
```

This error should be treated as an installation-contract failure in the consumer app, not as a recoverable runtime warning.

## Quick Start

### 1. Install the supported dependency set

```bash
npx expo install expo-lite-data-store expo-file-system expo-constants expo-crypto expo-secure-store
```

### 2. Optional: define runtime config in `app.json`

```json
{
  "expo": {
    "extra": {
      "liteStore": {
        "chunkSize": 8388608,
        "storageFolder": "my-app-store",
        "performance": {
          "maxConcurrentOperations": 8
        },
        "autoSync": {
          "enabled": true,
          "interval": 15000,
          "minItems": 1,
          "batchSize": 100
        }
      }
    }
  }
}
```

> `autoSync` applies to the default `file-system` engine only: it periodically flushes dirty cache entries through an in-process timer while your app is running. The `sqlite` engine writes through immediately and does not use this timer, and no sync runs while the process is suspended.

### 3. Create a table and store records

```ts
import { db } from 'expo-lite-data-store';

await db.init();

await db.createTable('users', {
  columns: {
    id: 'string',
    name: 'string',
    email: 'string',
    age: 'number',
    active: 'boolean',
  },
  mode: 'single',
});

await db.insert('users', [
  { id: '1', name: 'Alice', email: 'alice@example.com', age: 28, active: true },
  { id: '2', name: 'Bob', email: 'bob@example.com', age: 31, active: false },
]);

const activeUsers = await db.findMany('users', {
  where: { active: true },
  sortBy: 'age',
  order: 'asc',
});
```

`db.init()` is optional and idempotent. All public APIs follow the same lazy-initialization path on first real use.

## Usage Guide

### Choosing a storage mode

Use `mode: 'single'` when:

- the table is modest in size;
- updates tend to touch the whole file anyway;
- operational simplicity matters more than very large payload handling.

Use `mode: 'chunked'` when:

- the table can grow into large payloads;
- you expect heavy append or overwrite patterns;
- you want the runtime to split data into chunk files after the configured threshold.

When a table is created with `initialData`, the runtime automatically selects chunked mode only when its serialized-size estimate exceeds half of the configured `chunkSize` (more than 2.5 MiB with the default 5 MiB value). Later writes do not implicitly migrate a single-file table; choose `mode: 'chunked'` or use `migrateToChunked()` when that transition is required.

Chunked overwrites use a bounded v2 journal that records the previous count and chunk state without copying old rows into the journal. Existing chunks move to `<table>.overwrite-backup/`, and a `.ready` marker distinguishes a fully prepared backup. Removing the overwrite journal is the commit point; if committed-backup cleanup fails, a later access validates the current table before deleting the leftover backup. Chunked appends also use a recovery journal and remove partially written chunks on failure. A pending append is resolved before a pending overwrite, append metadata is committed before its journal is removed, and reads reject incomplete chunk sets instead of silently returning partial data. During single-to-chunked migration, the new chunk set is published and verified before the metadata mode changes; that mode change is the commit point. Failure to remove the obsolete single-file artifacts after that point does not roll the committed mode back.

Single-file tables use recoverable publication. A v2 commit marker is bound to the table name and records both the previous and target storage commit tokens, SHA-256 hashes, and physical record counts. Recovery reads the durable metadata snapshot from disk instead of trusting an adapter's cached token. Canonical v1 markers remain readable for compatibility, but a temporary marker is accepted only when it is a v2 `committed` marker whose table name and target token match durable metadata and whose hash/count match the primary file; every mismatch fails closed and preserves the evidence. Outside a pending marker recovery, a missing or damaged primary can be restored only from a valid retained data backup.

File handlers serialize operations for the same physical table path through an in-process FIFO queue shared across handler instances. Lock acquisition is bounded to 30 seconds. A recoverable mutation that crosses its deadline is observed until the underlying non-cancellable file operation settles, then rolled back before the path lock is released. This coordination does not provide cross-process locking. On top of that path queue, the adapter serializes each table's read-modify-write operations (`update`, `remove`, `bulkWrite`, and transaction commit/rollback writes) through a per-table write lock, so concurrent writers queue up instead of interleaving and losing updates.

Metadata flushes use a separate process-wide FIFO keyed by the metadata file, also with a 30-second acquisition limit. Each flush rereads the latest disk snapshot; updates/deletes require the expected `createdAt` generation, while creation requires the name to remain absent. A stale mutation therefore cannot modify or replace a same-name new generation. A shared mutation epoch makes other adapters refresh metadata, storage representation, read-cache namespaces, and indexes; stable reads retry against the latest mode. A failed or timed-out mutation remains pending for an explicit retry. If the metadata primary is missing, initialization restores only a structurally valid backup; an existing but damaged primary never falls back to a potentially stale backup. Both publication and recovery are complete only after the stale backup is removed. This is still in-process coordination, not a cross-process metadata lock.

### Declaring columns

`createTable()` accepts a `columns` map. The runtime currently accepts these column types:

- `string`
- `number`
- `boolean`
- `date`
- `blob`

Column metadata is used for validation and table metadata, but records remain plain JavaScript objects in the public API.

Records do not have to contain `id` or `_id`. Those fields are useful as application-level identifiers and for index acceleration when present, but `where`-based update, delete, bulk, and transaction paths match the actual rows returned by the query engine, so no-id rows are handled safely. In-memory indexes use a string or finite-number `id`, falling back to `_id` only when `id` is not stable. If any indexed row has no stable identifier, acceleration for that index is disabled and the query uses a full scan. Incremental writes stage deltas only for touched index buckets and publish them after storage succeeds.

### Writing data

Use `insert()` when new records should be appended:

```ts
await db.insert('events', { id: 'evt-1', type: 'login' });
```

Use `overwrite()` when the entire logical contents of a table should be replaced:

```ts
await db.overwrite('cache', [{ id: 'cfg', version: 2, payload: { theme: 'dark' } }]);
```

The current runtime returns a `WriteResult` shaped like:

```ts
type WriteResult = {
  written: number;
  totalAfterWrite: number;
  chunked: boolean;
  chunks?: number;
};
```

In current runtime behavior:

- `written` is the number of records written or affected in the operation;
- `totalAfterWrite` is the total number of records present after the operation;
- `chunked` indicates whether the table is currently stored in chunked mode.

### Reading and querying

Use `read()` when the intent is "give me the table contents as stored":

```ts
const rows = await db.read('users');
```

`read()` is intentionally a raw table read. It does not apply query conditions, pagination, or sorting even if those fields are present on the options object.

Use `findOne()` or `findMany()` when query semantics are required:

```ts
const expensiveElectronics = await db.findMany('products', {
  where: {
    $and: [{ category: 'Electronics' }, { price: { $gt: 100 } }],
  },
  sortBy: 'price',
  order: 'desc',
  limit: 20,
});
```

`skip` and `limit` must be non-negative safe integers. `limit: 0` returns an empty page; negative, fractional, non-finite, or unsafe values throw a `RangeError` instead of being coerced by array slicing. The input-validation error reaches the caller as a `RangeError`; it is not wrapped as a `StorageError`.

All supported sorting algorithms keep `null` and `undefined` values stable at the end for both ascending and descending order.

Supported query operators:

| Operator | Meaning                                                    |
| -------- | ---------------------------------------------------------- |
| `$and`   | Logical AND across nested conditions                       |
| `$or`    | Logical OR across nested conditions                        |
| `$eq`    | Exact equality                                             |
| `$ne`    | Not equal                                                  |
| `$gt`    | Greater than                                               |
| `$gte`   | Greater than or equal                                      |
| `$lt`    | Less than                                                  |
| `$lte`   | Less than or equal                                         |
| `$in`    | Value or array overlap is included in the candidate list   |
| `$nin`   | Value or array overlap is excluded from the candidate list |
| `$like`  | SQL-style pattern matching using `%` and `_`               |

### Updating records

`update()` applies the update payload to every record matched by `where`.

Simple replacement update:

```ts
await db.update('users', { active: false }, { where: { id: '2' } });
```

Operator-based update:

```ts
await db.update('accounts', { $inc: { balance: -200 } }, { where: { id: 'acct-1' } });
```

Supported update operators:

| Operator    | Meaning                                                     |
| ----------- | ----------------------------------------------------------- |
| `$inc`      | Increment numeric fields                                    |
| `$set`      | Set specific fields explicitly                              |
| `$unset`    | Remove fields                                               |
| `$push`     | Push one value into an array field                          |
| `$pull`     | Remove matching values from an array field                  |
| `$addToSet` | Add one value to an array only if it is not already present |

### Bulk operations

`bulkWrite()` accepts an ordered list of `insert`, `update`, and `delete` operations:

```ts
await db.bulkWrite('users', [
  { type: 'insert', data: { id: '3', name: 'Carol' } },
  { type: 'update', data: { $set: { active: true } }, where: { id: '2' } },
  { type: 'delete', where: { active: false } },
]);
```

This is useful when a workflow needs a single high-level mutation call while still preserving ordered semantics.

### Storage Engines & SQLite Native Acceleration

The library supports two pluggable storage engines, defaulting to `'file-system'`. When handling larger datasets and requiring maximum query performance, switch to `'sqlite'`:

- **Optional Dependency & On-Demand Loading**: `expo-sqlite` is an optional peer dependency. Applications using the default `'file-system'` engine do not need `expo-sqlite` installed; simply install it when configuring `engine: 'sqlite'`.
- **Performance Leap**: Under the SQLite engine, `findMany`, `findOne`, `update`, and `delete` queries, sorting, and pagination compile directly into SQLite SQL statements (using JSON1 expression indexing), avoiding full-table deserialization. Benchmarks show **10x+ faster** queries.
- **On-Demand Decryption**: For field-level encrypted tables, only the final paginated records are decrypted in bulk, significantly reducing CPU and memory overhead.

#### Enabling SQLite Engine

Install the optional peer dependency:

```bash
npx expo install expo-sqlite
```

Configure in `app.json` or pass via runtime initialization:

```ts
import { db, init } from 'expo-lite-data-store';

await init({ engine: 'sqlite' });
```

#### Expression Index Management

```ts
import { db, createIndex, dropIndex } from 'expo-lite-data-store';

// Create expression index (native SQLite json_extract index)
await createIndex('users', 'email', { unique: true });

// Drop index
await dropIndex('users', 'email');
```

Indexes can also be declared in `createTable`:

```ts
await db.createTable('products', {
  indexes: ['category', { field: 'sku', unique: true }],
});
```

Declarations are validated at creation — an empty field fails with `TABLE_INDEX_INVALID`, and a `unique` violation rolls the creation back instead of leaving a partial table. Under the `file-system` engine, index declarations persist in table metadata and are rebuilt automatically at startup, so unique constraints and query acceleration survive restarts; `createIndex` on a non-empty table builds the index over the existing rows immediately. Declarations apply only when `createTable` actually creates the table — calling it again on an existing table ignores them, so they can never roll back or delete rows the table already holds.

#### Bidirectional Seamless Migration

Migrate all tables, metadata, and expression indexes between `'file-system'` and `'sqlite'` with zero data loss:

```ts
import { migrateEngine } from 'expo-lite-data-store';

const result = await migrateEngine('sqlite', {
  cleanSource: true, // Purge source data after strict verification
  progressCallback: ({ table, copied, total }) => {
    console.log(`Migrating ${table}: ${copied}/${total}`);
  },
});

console.log(
  `Migrated ${result.totalRecords} records across ${result.migratedTables.length} tables in ${result.durationMs}ms`
);
```

### Deleting tables

`deleteTable()` commits the metadata deletion before removing physical files. If that metadata commit fails, the original metadata is restored and physical data is left untouched. After a successful commit, missing metadata is authoritative: leftover files cannot revive the table. If artifact cleanup fails, the table remains logically absent and calling `deleteTable()` again retries cleanup; recreating the same name first purges every orphaned single-file, chunk, journal, marker, and backup artifact.

### Transactions

Transactions are explicit and stateful:

```ts
await db.beginTransaction();

try {
  await db.update('accounts', { $inc: { balance: -200 } }, { where: { id: 'acct-1' } });
  await db.update('accounts', { $inc: { balance: 200 } }, { where: { id: 'acct-2' } });
} catch (error) {
  await db.rollback();
  throw error;
}

// A failed commit restores snapshots internally and then rethrows.
await db.commit();
```

Important transaction behavior:

- only one transaction can be active on a given adapter surface at a time;
- calling `beginTransaction()` twice without finishing the first transaction raises `TRANSACTION_IN_PROGRESS`;
- calling `commit()` or `rollback()` without an active transaction raises `NO_TRANSACTION_IN_PROGRESS`;
- the transaction owner has read-your-writes visibility through `read()`, `countTable()`, `findOne()`, and `findMany()`; filtering, sorting, and pagination run against the staged view, and `remove()` returns the number of rows matched in that view;
- queued serializable record payloads, object-based query values, and transaction query results are isolated from later caller-side mutation;
- on the active transaction owner's matching storage surface, public schema operations `createTable()`, `deleteTable()`, and `migrateToChunked()` are rejected with `TRANSACTION_OPERATION_NOT_SUPPORTED` because they persist metadata or files immediately; a different adapter or security surface is rejected by the existing transaction guard first;
- an explicit rollback discards queued writes without rewriting table files; if a commit fails after partially applying changes, existing tables are restored and tables created by that transaction are removed;
- commit execution and failed-commit snapshot restoration use a module-private symbol capability for direct writes; a public `directWrite` property cannot bypass transaction staging;
- AutoSync leaves dirty cache entries queued while a transaction is active and writes them only on a later scheduled sync after the transaction settles;
- transactions are an in-process coordination feature, not a crash-durable or cross-process ACID implementation.

### Count vs verification

Use `countTable()` when you want the fast current row count from metadata:

```ts
const total = await db.countTable('users');
```

Use `verifyCountTable()` only when diagnosing metadata drift:

```ts
const result = await db.verifyCountTable('users');
// { metadata: number, actual: number, match: boolean }
```

`verifyCountTable()` is slower because it compares metadata to actual on-disk data and repairs mismatches when detected.

## Configuration

### Configuration precedence

The current runtime resolves configuration from lowest to highest priority in this order:

1. built-in defaults from `defaultConfig`
2. supported `LITE_STORE_*` environment variables
3. one Expo runtime configuration source
4. programmatic overrides through `configManager.setConfig()`, `configManager.updateConfig()`, and `configManager.set()`

The runtime configuration layer is not a merge of every host source. In an Expo, React Native, or test runtime, it uses the first available source in this order: `global.__expoConfig.extra.liteStore`, `expo-constants` (`getConfig()`, `expoConfig`, `manifest`, or `extra`), `global.expo.extra.liteStore`, then `global.liteStoreConfig` as a fallback.

### Common runtime config keys

| Key                                    | Default           | Purpose                                                                                                                                                                                                                                                                                                      |
| -------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `engine`                               | `file-system`     | Storage engine: `'file-system'`, `'sqlite'`, or `'auto'` (uses `sqlite` when `expo-sqlite` is loadable, otherwise `file-system`); only a programmatic choice (`setConfig()` / `init({ engine })`) overrides the persisted migration marker — an `engine` value from config files such as `app.json` does not |
| `chunkSize`                            | `5242880`         | Target chunk size in bytes; initial-data auto-selection starts above half this value                                                                                                                                                                                                                         |
| `storageFolder`                        | `lite-data-store` | Root folder under Expo file storage                                                                                                                                                                                                                                                                          |
| `sortMethods`                          | `default`         | Default sort strategy hint                                                                                                                                                                                                                                                                                   |
| `timeout`                              | `10000`           | Timeout for single-file/chunked I/O operations (read on every call); the 30s read guards and file-lock waits are fixed and do not follow this setting                                                                                                                                                        |
| `encryption.algorithm`                 | `auto`            | Preferred encryption mode                                                                                                                                                                                                                                                                                    |
| `encryption.keyIterations`             | `600000`          | PBKDF2 iteration target before Expo Go downshifts                                                                                                                                                                                                                                                            |
| `performance.maxConcurrentOperations`  | `5`               | Max write-side concurrency                                                                                                                                                                                                                                                                                   |
| `cache.maxSize`                        | `1000`            | Cache entry budget; `file-system` engine only — ignored under `sqlite` (no warning)                                                                                                                                                                                                                          |
| `monitoring.enablePerformanceTracking` | `false`           | Enables performance sampling; storage-side samples are recorded only by the `file-system` engine (encrypt/decrypt timing samples record on both engines) — the `sqlite` engine warns once at initialization                                                                                                  |
| `monitoring.enableHealthChecks`        | `true`            | Enables health-check evaluation                                                                                                                                                                                                                                                                              |
| `autoSync.enabled`                     | `false`           | Auto-sync timer toggle for the `file-system` engine; opt in explicitly when periodic dirty-cache flushing is required; ignored (one-time initialization warning) under `sqlite`                                                                                                                              |
| `autoSync.interval`                    | `30000`           | Auto-sync interval in milliseconds                                                                                                                                                                                                                                                                           |
| `autoSync.minItems`                    | `1`               | Minimum queued item count before auto-sync                                                                                                                                                                                                                                                                   |
| `autoSync.batchSize`                   | `100`             | Max dirty cache entries processed per table in one auto-sync run                                                                                                                                                                                                                                             |

The `autoSync.*` keys configure an in-process timer that exists only in the `file-system` engine's write-behind dirty cache; the `sqlite` engine persists writes immediately, so these keys have no effect there. The timer fires only while your app is running — it is not an OS-level background task.

`cache.*` is honored only by the `file-system` engine: the `sqlite` engine creates no write-behind cache. `monitoring.enablePerformanceTracking` likewise records storage-side samples only through the `file-system` engine — the `sqlite` engine records no storage-side performance samples, though encrypt/decrypt timing samples are recorded on both engines. Turning on `autoSync.enabled` or `monitoring.enablePerformanceTracking` under `sqlite` produces a one-time warning prefixed `[SQLiteStorageAdapter]` at initialization instead of a silent no-op; `cache.*` and the default-on `monitoring.enableHealthChecks` are never warned about (the latter is a `performanceMonitor` runtime switch, independent of the storage engine) and are documented only.

The following keys are compatibility-reserved: no runtime consumer reads them today, so setting them has no effect: `api.rateLimit.*`, `performance.enableQueryOptimization`, `performance.enableBatchOptimization`, and `performance.memoryWarningThreshold`. Memory warnings read `cache.memoryWarningThreshold`; the matching `LITE_STORE_PERFORMANCE_MEMORY_WARNING_THRESHOLD` environment variable only writes the config value and drives no warning logic.

`storageFolder` is a single directory name, not a path: separators, encoded separators, and traversal names are rejected. Set it before the first storage operation. Changing it while an adapter is active is rejected so metadata and cached state cannot be mixed across roots.

### Environment variables currently recognized

| Variable                                           | Maps to                               |
| -------------------------------------------------- | ------------------------------------- |
| `LITE_STORE_CHUNK_SIZE`                            | `chunkSize`                           |
| `LITE_STORE_STORAGE_FOLDER`                        | `storageFolder`                       |
| `LITE_STORE_SORT_METHODS`                          | `sortMethods`                         |
| `LITE_STORE_TIMEOUT`                               | `timeout`                             |
| `LITE_STORE_ENCRYPTION_KEY_ITERATIONS`             | `encryption.keyIterations`            |
| `LITE_STORE_PERFORMANCE_MAX_CONCURRENT_OPERATIONS` | `performance.maxConcurrentOperations` |
| `LITE_STORE_PERFORMANCE_MEMORY_WARNING_THRESHOLD`  | `performance.memoryWarningThreshold`  |
| `LITE_STORE_CACHE_MAX_SIZE`                        | `cache.maxSize`                       |
| `LITE_STORE_CACHE_DEFAULT_EXPIRY`                  | `cache.defaultExpiry`                 |
| `LITE_STORE_AUTO_SYNC_ENABLED`                     | `autoSync.enabled`                    |
| `LITE_STORE_AUTO_SYNC_INTERVAL`                    | `autoSync.interval`                   |

Invalid `LITE_STORE_*` numeric values (non-numeric, `NaN`, non-finite, trailing characters, or out-of-range) and unrecognized `LITE_STORE_SORT_METHODS` values are ignored with a warning so they do not overwrite defaults.

Logger controls are separate from `configManager`. `EXPO_LITE_DATA_STORE_LOG_LEVEL` accepts `silent`, `error`, `warn`, `info`, or `debug`; non-test runtimes default to `warn`. Tests are silent by default so large suites do not flood local disks or CI logs; set `EXPO_LITE_DATA_STORE_TEST_LOGS=1` to enable test `debug` output.

### Programmatic configuration

```ts
import { configManager } from 'expo-lite-data-store';

configManager.updateConfig({
  storageFolder: 'my-app-store',
  chunkSize: 8 * 1024 * 1024,
  performance: {
    maxConcurrentOperations: 8,
  },
  autoSync: {
    enabled: true,
    interval: 15000,
  },
});
```

The public configuration manager supports:

- `configManager.getConfig()`
- `configManager.setConfig(partialConfig)`
- `configManager.updateConfig(partialConfig)`
- `configManager.resetConfig()`
- `configManager.get(path)`
- `configManager.set(path, value)`

## Encryption and Security Boundary

### Plain vs encrypted surfaces

By default the library uses the plain storage adapter. To opt into encrypted behavior for a specific call, pass `encrypted: true` in the options object:

```ts
await db.createTable('profiles', {
  encrypted: true,
  encryptedFields: ['email', 'phone'],
});
```

You can choose between:

- field-level encryption through `encryptedFields`;
- full-table encryption through `encryptFullTable: true`;
- strict access-authentication intent through `requireAuthOnAccess: true`.

A non-empty `encryptedFields` list selects the encrypted facade even when `encrypted: true` is omitted. If an encrypted write implicitly creates a table inside a transaction, the resolved field list is carried into commit so the persisted policy matches the encrypted payload. On implicit creation the write request's field list is persisted as the table policy; issuing such a write against an existing plaintext table or a table with a different policy fails with `MIGRATION_FAILED` instead of silently persisting plaintext. A write-path call (`insert`/`overwrite`/`update`/`bulkWrite`) that passes an empty `encryptedFields: []` list with no other encryption option such as `encrypted: true` is rejected with `FILE_CONTENT_INVALID`: the empty-list dynamic all-fields semantics belong to `createTable`, so write paths must pair them with `encrypted: true`.

An encrypted write that creates a previously unknown table persists the selected encryption policy. That policy is not a per-call toggle: changing `encrypted`, `encryptFullTable`, `encryptedFields`, or `requireAuthOnAccess` for an existing encrypted table requires an application-controlled data migration. The runtime fails closed with `MIGRATION_FAILED` instead of silently rewriting data under a different policy.

For newly created field-level tables, the exact metadata pair `encryptAllFields: true` plus `encryptedFields: []` means dynamic all-fields encryption, including fields introduced by later record shapes. Earlier v3 metadata without that marker keeps the historical global-configuration fallback for an empty or missing field list. Full-table encryption stores one physical envelope while committing its logical row count with the same storage generation; transaction snapshots restore both together. Its optional decrypted cache is accepted only when it is bound to the exact current ciphertext, and zero cache timeout disables it.

### Expo Go boundary

Regular encrypted storage works in Expo Go.

`requireAuthOnAccess: true` is strict. When the current runtime cannot enforce per-access authentication, the library throws `AUTH_ON_ACCESS_UNSUPPORTED`.

Strict access is a separate key scope, not an in-place upgrade for existing regular encrypted tables. Migrate application data explicitly: read it with the regular encrypted surface while its key is still available, write and verify it in a separately created strict table, then retire the old table and key. The library never silently reuses a regular master key for strict access.

That means:

- Expo Go is suitable for plain storage, chunked storage, and regular encrypted storage validation;
- Expo Go is not the right environment for validating biometric or strict per-access authentication guarantees;
- native-performance validation with `react-native-quick-crypto` belongs in a native dev client or standalone app.

### Existing on-device data

Stable 3.x runtime logic keeps compatibility with earlier beta output formats, including:

- metadata files;
- plain table files;
- chunked table layouts;
- encrypted payload variants produced by earlier beta builds.

Bulk field decryption detects legacy CTR and current GCM payloads per item, decrypts mixed batches in grouped provider calls, and restores the original item order. This keeps upgraded tables readable when one stored batch contains both formats.

This compatibility does not convert regular encrypted data into strict-access data or any other encryption policy. Enabling `requireAuthOnAccess`, switching field-level and full-table encryption, or changing `encryptedFields` for an existing encrypted table without an application-controlled data migration fails with `MIGRATION_FAILED`. Requesting strict access from an adapter that was not created for it fails with `PERMISSION_DENIED`; the runtime never substitutes a weaker key.

When the stable default root `lite-data-store` does not already exist, the runtime can migrate legacy `expo-lite-data` content automatically.

## Performance and Monitoring

The package exports `performanceMonitor` for advanced consumers and maintainers. This is not required for normal CRUD usage, but it is useful when profiling local workloads.

Available monitor capabilities include:

- `configure()`
- `getMetrics()`
- `getOperationStats()`
- `getGroupStats()`
- `getOverallStats()`
- `getThresholds()`
- `getSampleRate()`
- `performHealthCheck()`
- `clear()`
- `setEnabled()`
- `isEnabled()`

If you only need release-grade runtime evidence, prefer the repository QA baselines instead of building a custom monitoring setup from scratch.

## Troubleshooting

### The package installed but throws `EXPO_MODULE_MISSING`

The consumer app almost certainly installed only the tarball name instead of the documented Expo dependency set. Re-run:

```bash
npx expo install expo-lite-data-store expo-file-system expo-constants expo-crypto expo-secure-store
```

### `requireAuthOnAccess` fails in Expo Go

This is expected. Expo Go does not support the strict authentication contract required by `requireAuthOnAccess: true`. Use a native dev client or standalone build for that validation path.

### Encrypted operations feel slower in Expo Go

This is also expected. The runtime intentionally reduces PBKDF2 iterations in Expo Go for usability. Native builds with `react-native-quick-crypto` are the correct surface for higher-performance crypto validation.

## Release Validation

The repository ships explicit QA baselines for release and prepublish validation:

```bash
npm run qa:baseline:expo-go
npm run qa:baseline:native-flagship
```

To run both baselines in sequence:

```bash
npm run qa:baseline:release
```

These commands generate artifact bundles under `artifacts/expo-runtime-qa/`. The release source of truth is the generated `summary.json`, not a transient device screenshot or manual clipboard capture.

## Documentation

- Consumer and maintainer API reference: [docs/API.en.md](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/API.en.md)
- Simplified Chinese API reference: [docs/API.zh-CN.md](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/API.zh-CN.md)
- Runtime QA process, lanes, verdict semantics, and artifact layout: [docs/EXPO_RUNTIME_QA.en.md](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/EXPO_RUNTIME_QA.en.md)
- CI/CD triggers, npm credentials, release steps, and failure recovery: [docs/CI_CD.en.md](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/CI_CD.en.md)
- Changelog: [docs/CHANGELOG.en.md](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/CHANGELOG.en.md)
- Simplified Chinese changelog: [docs/CHANGELOG.zh-CN.md](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/CHANGELOG.zh-CN.md)
- Architecture notes: [docs/ARCHITECTURE.en.md](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/docs/ARCHITECTURE.en.md)
- Contributing guide: [CONTRIBUTING.en.md](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/CONTRIBUTING.en.md)
- Security policy: [SECURITY.en.md](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/SECURITY.en.md)
- Simplified Chinese guide: [README.zh-CN.md](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/README.zh-CN.md)

## License

[MIT](https://github.com/QinIndexCode/expo-lite-data-store/blob/main/LICENSE.txt)
