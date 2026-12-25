import defaultConfig from '../../defaultConfig';
import { LiteStoreConfig, DeepPartial } from '../../types/config';
import logger from '../../utils/logger';
import { assertValidStorageFolderName, pathHelper } from '../../utils/PathHelper';

type LiteStoreExtraConfig = {
  extra?: {
    liteStore?: DeepPartial<LiteStoreConfig>;
  };
};

type ExpoConstantsConfigLike = LiteStoreExtraConfig & {
  getConfig?: () => LiteStoreExtraConfig | null;
  expoConfig?: LiteStoreExtraConfig | null;
  manifest?: LiteStoreExtraConfig | null;
  default?: ExpoConstantsConfigLike;
};

type LiteStoreGlobals = {
  __expoConfig?: LiteStoreExtraConfig;
  expo?: LiteStoreExtraConfig;
  liteStoreConfig?: DeepPartial<LiteStoreConfig>;
};

/** Resolves configuration sources in precedence order while rejecting unsafe property names. */
export class ConfigManager {
  private static readonly UNSAFE_CONFIG_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  private static instance: ConfigManager | null = null;
  // Held on the class instead of the instance so subscriptions survive resetInstance().
  private static listeners: Set<() => void> = new Set();
  private currentConfig: LiteStoreConfig;
  private customConfig: DeepPartial<LiteStoreConfig> = Object.create(null) as DeepPartial<LiteStoreConfig>;

  private constructor() {
    this.currentConfig = this.deepFreeze(this.sanitizeConfigValue(defaultConfig as LiteStoreConfig));
    this.loadConfig();
  }

  public static getInstance(): ConfigManager {
    if (!ConfigManager.instance) {
      ConfigManager.instance = new ConfigManager();
    }
    return ConfigManager.instance;
  }

  private createConfigContainer<T extends object>(): T {
    return Object.create(null) as T;
  }

  private isConfigObject(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  private assertConfigObject(value: unknown): asserts value is Record<string, unknown> {
    if (!this.isConfigObject(value)) {
      throw new TypeError('Configuration must be a non-array object.');
    }
  }

  private isUnsafeConfigKey(key: string): boolean {
    return ConfigManager.UNSAFE_CONFIG_KEYS.has(key);
  }

  private assertSafeConfigKey(key: string): void {
    if (this.isUnsafeConfigKey(key)) {
      throw new Error(`Invalid configuration key: ${key}`);
    }
  }

  private parseConfigPath(path: string): string[] {
    const keys = path.split('.');
    if (keys.some(key => key.length === 0)) {
      throw new Error('Configuration path must not contain empty keys.');
    }

    keys.forEach(key => this.assertSafeConfigKey(key));
    return keys;
  }

  private sanitizeConfigValue<T>(value: T): T {
    if (Array.isArray(value)) {
      const values: unknown[] = value;
      return values.map(item => this.sanitizeConfigValue(item)) as T;
    }

    if (this.isConfigObject(value)) {
      const sanitized = this.createConfigContainer<Record<string, unknown>>();
      for (const [key, nestedValue] of Object.entries(value)) {
        if (this.isUnsafeConfigKey(key)) {
          logger.warn(`Ignoring unsafe configuration key during merge: ${key}`);
          continue;
        }
        sanitized[key] = this.sanitizeConfigValue(nestedValue);
      }
      return sanitized as T;
    }

    return value;
  }

  /**
   * Recursively freezes objects and arrays in place and returns the same
   * reference (scalars pass through untouched). Callers must not mutate the
   * returned value afterwards: strict-mode writes throw a TypeError.
   */
  private deepFreeze<T>(value: T): T {
    if (Array.isArray(value)) {
      const items = value as unknown[];
      for (const item of items) {
        this.deepFreeze(item);
      }
      Object.freeze(items);
      return value;
    }

    if (this.isConfigObject(value)) {
      const container = value as Record<string, unknown>;
      for (const nestedValue of Object.values(container)) {
        this.deepFreeze(nestedValue);
      }
      Object.freeze(container);
      return value;
    }

    return value;
  }

  private getGlobalLiteStoreConfig(): LiteStoreGlobals | undefined {
    if (typeof global === 'undefined') {
      return undefined;
    }

    return global as LiteStoreGlobals;
  }

  private extractLiteStoreConfig(
    config: LiteStoreExtraConfig | null | undefined
  ): DeepPartial<LiteStoreConfig> | undefined {
    const liteStoreConfig = config?.extra?.liteStore;
    return this.isConfigObject(liteStoreConfig) ? liteStoreConfig : undefined;
  }

  private loadConfig(): void {
    // Later sources override earlier sources: defaults, environment, Expo/global, then programmatic values.
    let mergedConfig = this.sanitizeConfigValue(defaultConfig as LiteStoreConfig);
    mergedConfig = this.mergeConfigFromEnvironment(mergedConfig);
    mergedConfig = this.mergeConfigFromFile(mergedConfig);
    mergedConfig = this.mergeConfig(mergedConfig, this.customConfig);

    assertValidStorageFolderName(mergedConfig.storageFolder);

    // Update current config and its root together so a rejected configuration
    // cannot leave one singleton pointed at a different directory. The merged
    // tree is fully built by this point, so it is deep-frozen once here and
    // handed out shared (zero copy) by getConfig().
    pathHelper.setStorageFolder(mergedConfig.storageFolder);
    this.currentConfig = this.deepFreeze(mergedConfig);

    logger.success('Configuration loaded successfully');
  }

  private static readonly VALID_SORT_METHODS: ReadonlySet<LiteStoreConfig['sortMethods']> = new Set([
    'default',
    'fast',
    'counting',
    'merge',
    'slow',
  ]);

  private parseEnvInt(name: string, raw: string, min: number): number | undefined {
    const trimmed = raw.trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isInteger(parsed) || parsed < min) {
      logger.warn(`[ConfigManager] Ignoring invalid ${name} environment value: "${raw}"`);
      return undefined;
    }
    return parsed;
  }

  private parseEnvFloat(name: string, raw: string, min: number): number | undefined {
    const trimmed = raw.trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isFinite(parsed) || parsed < min) {
      logger.warn(`[ConfigManager] Ignoring invalid ${name} environment value: "${raw}"`);
      return undefined;
    }
    return parsed;
  }

  private mergeConfigFromEnvironment(baseConfig: LiteStoreConfig): LiteStoreConfig {
    if (typeof process === 'undefined' || !process.env) {
      return baseConfig;
    }

    const env = process.env;
    const envConfig: DeepPartial<LiteStoreConfig> = {};

    if (env.LITE_STORE_CHUNK_SIZE) {
      const parsed = this.parseEnvInt('LITE_STORE_CHUNK_SIZE', env.LITE_STORE_CHUNK_SIZE, 1);
      if (parsed !== undefined) {
        envConfig.chunkSize = parsed;
      }
    }
    if (env.LITE_STORE_STORAGE_FOLDER) {
      envConfig.storageFolder = env.LITE_STORE_STORAGE_FOLDER;
    }
    if (env.LITE_STORE_SORT_METHODS) {
      const rawSortMethod = env.LITE_STORE_SORT_METHODS as LiteStoreConfig['sortMethods'];
      if (ConfigManager.VALID_SORT_METHODS.has(rawSortMethod)) {
        envConfig.sortMethods = rawSortMethod;
      } else {
        logger.warn(`[ConfigManager] Ignoring invalid LITE_STORE_SORT_METHODS environment value: "${rawSortMethod}"`);
      }
    }
    if (env.LITE_STORE_TIMEOUT) {
      const parsed = this.parseEnvInt('LITE_STORE_TIMEOUT', env.LITE_STORE_TIMEOUT, 0);
      if (parsed !== undefined) {
        envConfig.timeout = parsed;
      }
    }

    if (env.LITE_STORE_ENCRYPTION_KEY_ITERATIONS) {
      const parsed = this.parseEnvInt(
        'LITE_STORE_ENCRYPTION_KEY_ITERATIONS',
        env.LITE_STORE_ENCRYPTION_KEY_ITERATIONS,
        1
      );
      if (parsed !== undefined) {
        envConfig.encryption = envConfig.encryption || {};
        envConfig.encryption.keyIterations = parsed;
      }
    }

    if (env.LITE_STORE_PERFORMANCE_MAX_CONCURRENT_OPERATIONS) {
      const parsed = this.parseEnvInt(
        'LITE_STORE_PERFORMANCE_MAX_CONCURRENT_OPERATIONS',
        env.LITE_STORE_PERFORMANCE_MAX_CONCURRENT_OPERATIONS,
        1
      );
      if (parsed !== undefined) {
        envConfig.performance = envConfig.performance || {};
        envConfig.performance.maxConcurrentOperations = parsed;
      }
    }
    if (env.LITE_STORE_PERFORMANCE_MEMORY_WARNING_THRESHOLD) {
      const parsed = this.parseEnvFloat(
        'LITE_STORE_PERFORMANCE_MEMORY_WARNING_THRESHOLD',
        env.LITE_STORE_PERFORMANCE_MEMORY_WARNING_THRESHOLD,
        0
      );
      if (parsed !== undefined) {
        envConfig.performance = envConfig.performance || {};
        envConfig.performance.memoryWarningThreshold = parsed;
      }
    }

    if (env.LITE_STORE_CACHE_MAX_SIZE) {
      const parsed = this.parseEnvInt('LITE_STORE_CACHE_MAX_SIZE', env.LITE_STORE_CACHE_MAX_SIZE, 1);
      if (parsed !== undefined) {
        envConfig.cache = envConfig.cache || {};
        envConfig.cache.maxSize = parsed;
      }
    }
    if (env.LITE_STORE_CACHE_DEFAULT_EXPIRY) {
      const parsed = this.parseEnvInt('LITE_STORE_CACHE_DEFAULT_EXPIRY', env.LITE_STORE_CACHE_DEFAULT_EXPIRY, 0);
      if (parsed !== undefined) {
        envConfig.cache = envConfig.cache || {};
        envConfig.cache.defaultExpiry = parsed;
      }
    }

    if (env.LITE_STORE_AUTO_SYNC_ENABLED) {
      envConfig.autoSync = envConfig.autoSync || {};
      envConfig.autoSync.enabled = env.LITE_STORE_AUTO_SYNC_ENABLED === 'true';
    }
    if (env.LITE_STORE_AUTO_SYNC_INTERVAL) {
      const parsed = this.parseEnvInt('LITE_STORE_AUTO_SYNC_INTERVAL', env.LITE_STORE_AUTO_SYNC_INTERVAL, 1);
      if (parsed !== undefined) {
        envConfig.autoSync = envConfig.autoSync || {};
        envConfig.autoSync.interval = parsed;
      }
    }

    return this.mergeConfig(baseConfig, envConfig);
  }

  private mergeConfigFromFile(baseConfig: LiteStoreConfig): LiteStoreConfig {
    try {
      const isReactNative =
        typeof window !== 'undefined' ||
        typeof navigator !== 'undefined' ||
        (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test');

      if (isReactNative) {
        try {
          const globalConfig = this.getGlobalLiteStoreConfig();
          const globalExpoConfig = this.extractLiteStoreConfig(globalConfig?.__expoConfig);
          if (globalExpoConfig) {
            logger.info('Configuration loaded from app.json via expo-constants');
            return this.mergeConfig(baseConfig, globalExpoConfig);
          }

          try {
            let Constants = require('expo-constants') as ExpoConstantsConfigLike;

            if (
              typeof Constants === 'object' &&
              Constants &&
              'default' in Constants &&
              typeof Constants.default === 'object'
            ) {
              Constants = Constants.default;
            }

            let expoConfig: LiteStoreExtraConfig | null = null;

            if (typeof Constants.getConfig === 'function') {
              try {
                expoConfig = Constants.getConfig();
              } catch (error) {
                // An unavailable Expo config is treated as absent, but the
                // failure stays visible at debug level for configuration drift.
                logger.debug(
                  '[ConfigManager] expo-constants getConfig() unavailable; falling back to other sources',
                  error
                );
              }
            }

            if (!expoConfig && Constants.expoConfig) {
              // Expo SDK 49+ exposes expoConfig; older SDKs use manifest.
              expoConfig = Constants.expoConfig;
            } else if (!expoConfig && Constants.manifest) {
              expoConfig = Constants.manifest;
            }

            if (!expoConfig && Constants.extra) {
              const liteStoreConfig = this.extractLiteStoreConfig(Constants);
              if (liteStoreConfig) {
                logger.info('Configuration loaded from app.json via expo-constants');
                return this.mergeConfig(baseConfig, liteStoreConfig);
              }
            }

            if (expoConfig) {
              const liteStoreConfig = this.extractLiteStoreConfig(expoConfig);
              if (liteStoreConfig) {
                logger.info('Configuration loaded from app.json via expo-constants');
                return this.mergeConfig(baseConfig, liteStoreConfig);
              }
            }
          } catch (error) {
            // expo-constants is optional in some runtimes; keep the fallback
            // observable without failing configuration loading.
            logger.debug('[ConfigManager] expo-constants could not be read; falling back to other sources', error);
          }

          const globalExpoFallback = this.extractLiteStoreConfig(globalConfig?.expo);
          if (globalExpoFallback) {
            logger.info('Configuration loaded from app.json via expo-constants');
            return this.mergeConfig(baseConfig, globalExpoFallback);
          }

          if (this.isConfigObject(globalConfig?.liteStoreConfig)) {
            logger.info('Configuration loaded from global.liteStoreConfig');
            return this.mergeConfig(baseConfig, globalConfig.liteStoreConfig);
          }
        } catch (error) {
          // A throwing global config getter is unexpected; warn so the silent
          // fallback to defaults does not hide a broken host configuration.
          logger.warn('[ConfigManager] Failed to read the global Expo configuration; continuing with defaults', error);
        }
      }
    } catch (error) {
      logger.warn('[ConfigManager] Failed to resolve file-based configuration; continuing with defaults', error);
    }

    return baseConfig;
  }

  private mergeConfig<T extends object>(baseConfig: T, newConfig: DeepPartial<T>): T {
    this.assertConfigObject(newConfig);
    const merged = this.sanitizeConfigValue(baseConfig);

    for (const key of Object.keys(newConfig) as string[]) {
      if (this.isUnsafeConfigKey(key)) {
        logger.warn(`Ignoring unsafe configuration key during merge: ${key}`);
        continue;
      }

      const typedKey = key as keyof T;
      const baseValue = merged[typedKey];
      const newValue = newConfig[typedKey];

      if (this.isConfigObject(baseValue) && newValue !== undefined) {
        if (!this.isConfigObject(newValue)) {
          throw new TypeError(`Configuration section "${key}" must be an object.`);
        }
        merged[typedKey] = this.mergeConfig(baseValue as object, newValue as DeepPartial<object>) as typeof baseValue;
      } else if (newValue !== undefined) {
        merged[typedKey] = this.sanitizeConfigValue(newValue) as typeof baseValue;
      }
    }

    return merged;
  }

  /**
   * Returns the shared, deeply frozen configuration — zero copy. Any mutation
   * of the returned value throws a TypeError (strict mode: ESM / React Native).
   * Because the reference is shared, configuration changes (setConfig,
   * updateConfig, resetConfig, set — each rebuilds and re-freezes the whole
   * tree) are only visible by calling getConfig() again to pick up the new
   * reference; holding an old reference keeps serving the old snapshot.
   */
  public getConfig(): LiteStoreConfig {
    return this.currentConfig;
  }

  /**
   * Whether the engine was chosen programmatically at runtime. When false, the
   * engine value is the untouched default and the persisted engine marker (see
   * EnginePreference) may promote the SQLite engine after a migration.
   */
  public hasExplicitEngineChoice(): boolean {
    return Object.prototype.hasOwnProperty.call(this.customConfig, 'engine');
  }

  private applyCustomConfig(nextConfig: DeepPartial<LiteStoreConfig>): void {
    const previousConfig = this.customConfig;
    this.customConfig = nextConfig;

    try {
      this.loadConfig();
    } catch (error) {
      // Rejected configurations never reach subscribers: the override is rolled back first.
      this.customConfig = previousConfig;
      throw error;
    }

    this.notifyListeners();
  }

  private notifyListeners(): void {
    for (const listener of [...ConfigManager.listeners]) {
      try {
        listener();
      } catch (error) {
        logger.error(`Configuration listener failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  /**
   * Subscribes to committed configuration changes and returns an idempotent unsubscribe
   * function. Listeners are stored on the class so they keep receiving changes after
   * `resetInstance()` replaces the singleton.
   */
  public subscribe(listener: () => void): () => void {
    ConfigManager.listeners.add(listener);
    return () => {
      ConfigManager.listeners.delete(listener);
    };
  }

  public setConfig(customConfig: DeepPartial<LiteStoreConfig>): void {
    this.assertConfigObject(customConfig);
    this.applyCustomConfig(this.sanitizeConfigValue(customConfig));
  }

  public updateConfig(partialConfig: DeepPartial<LiteStoreConfig>): void {
    this.assertConfigObject(partialConfig);
    this.applyCustomConfig(this.mergeConfig(this.customConfig, this.sanitizeConfigValue(partialConfig)));
  }

  public resetConfig(): void {
    this.applyCustomConfig(this.createConfigContainer<DeepPartial<LiteStoreConfig>>());
  }

  static resetInstance(): void {
    ConfigManager.instance = null;
  }

  /** Reads a defensive copy from a dot-separated configuration path. */
  public get<T>(path: string): T | undefined {
    const keys = this.parseConfigPath(path);
    let value: unknown = this.currentConfig;

    for (const key of keys) {
      if (value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, key)) {
        value = (value as Record<string, unknown>)[key];
      } else {
        return undefined;
      }
    }

    return this.sanitizeConfigValue(value) as T;
  }

  /** Sets a programmatic override at a dot-separated configuration path. */
  public set(path: string, value: unknown): void {
    const keys = this.parseConfigPath(path);
    const lastKey = keys.pop();
    if (!lastKey) {
      throw new Error('Configuration path must contain at least one key.');
    }

    const nextConfig = this.sanitizeConfigValue(this.customConfig) as Record<string, unknown>;
    let config = nextConfig;
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(config, key) || !this.isConfigObject(config[key])) {
        Object.defineProperty(config, key, {
          value: this.createConfigContainer<Record<string, unknown>>(),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
      config = config[key] as Record<string, unknown>;
    }
    Object.defineProperty(config, lastKey, {
      value: this.sanitizeConfigValue(value),
      enumerable: true,
      configurable: true,
      writable: true,
    });
    this.applyCustomConfig(nextConfig as DeepPartial<LiteStoreConfig>);
  }
}

export const configManager = ConfigManager.getInstance();
