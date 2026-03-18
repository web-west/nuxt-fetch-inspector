// Налаштування модуля
export interface ModuleOptions {
  /** Вмикає/вимикає модуль повністю. При false — нічого не додається до бандлу */
  enabled: boolean
  /** Логувати тіло запиту/відповіді */
  logBody: boolean
  /** Логувати заголовки запиту */
  logHeaders: boolean
  /** Максимальна кількість логів що зберігаються в history */
  maxLogs: number
  /** URL-патерни які треба виключити з логування (підрядки або regex-рядки) */
  filterUrls: string[]
}

// Публічний runtimeConfig (без enabled — він потрібен тільки на build-часі)
export interface FetchInspectorRuntimeConfig {
  logBody: boolean
  logHeaders: boolean
  maxLogs: number
  filterUrls: string[]
}

// Один запис лога
export interface FetchLog {
  /** Унікальний ідентифікатор запиту */
  id: string
  /** Середовище де виконався запит */
  environment: 'SSR' | 'CSR'
  /** HTTP метод */
  method: string
  /** Повний URL */
  url: string
  /** Query параметри (якщо є в URL) */
  query?: string
  /** HTTP статус відповіді */
  status?: number
  /** Час виконання в мс */
  duration?: number
  /** Тіло запиту */
  requestBody?: unknown
  /** Заголовки запиту */
  requestHeaders?: Record<string, string>
  /** Тіло відповіді */
  responseBody?: unknown
  /** Повідомлення помилки якщо запит провалився */
  errorMessage?: string
  /** Unix timestamp (мілісекунди) */
  timestamp: number
  /** IP адреса клієнта (тільки для SSR, береться з X-Forwarded-For або X-Real-IP) */
  ip?: string
}

// Ключ для зберігання логів в Nuxt payload (SSR → Client)
export const PAYLOAD_KEY = '__fetchInspectorSSRLogs'
