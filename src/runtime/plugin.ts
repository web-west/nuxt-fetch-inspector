import { defineNuxtPlugin, useRuntimeConfig, useNuxtApp, useState } from '#app'
import type { FetchLog, FetchInspectorRuntimeConfig } from './types'
import { PAYLOAD_KEY } from './types'

// ─── Утиліти ─────────────────────────────────────────────────────────────────

function generateId(): string {
  return Math.random().toString(36).slice(2, 10)
}

function isFiltered(url: string, filterUrls: string[]): boolean {
  if (!filterUrls.length) return false
  return filterUrls.some((pattern) => url.includes(pattern))
}

function safeSerialize(value: unknown): unknown {
  try {
    JSON.stringify(value)
    return value
  } catch {
    return '[Unserializable]'
  }
}

function normalizeHeaders(headers: HeadersInit | undefined): Record<string, string> | undefined {
  if (!headers) return undefined
  if (headers instanceof Headers) {
    const result: Record<string, string> = {}
    headers.forEach((val, key) => { result[key] = val })
    return result
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers)
  }
  return headers as Record<string, string>
}

/**
 * Витягує реальний IP клієнта безпосередньо з headers кожного $fetch запиту.
 * Nginx передає його через X-Forwarded-For або X-Real-Ip, а defaultOptions()
 * пробрасовує ці headers у кожен $fetch — тому IP є у кожному запиті.
 */
function extractIpFromHeaders(headers: HeadersInit | undefined): string | undefined {
  const normalized = normalizeHeaders(headers)
  if (!normalized) return undefined

  // Нормалізуємо ключ до нижнього регістру для порівняння
  const lowered: Record<string, string> = {}
  for (const key in normalized) {
    lowered[key.toLowerCase()] = normalized[key]
  }

  const forwarded = lowered['x-forwarded-for']
  const realIp = lowered['x-real-ip']
  const ip = forwarded || realIp
  if (!ip) return undefined
  // x-forwarded-for може бути списком "1.2.3.4, 5.6.7.8" — беремо перший
  return ip.includes(',') ? ip.split(',')[0].trim() : ip
}

// ─── Форматування виводу в console ───────────────────────────────────────────

const LABEL = 'nuxt-fetch-inspector'

const ENV_STYLES = {
  SSR: 'color: #fff; background: #059669; padding: 1px 5px; border-radius: 3px; font-size: 10px; font-weight: bold',
  CSR: 'color: #fff; background: #2563eb; padding: 1px 5px; border-radius: 3px; font-size: 10px; font-weight: bold',
}

function getStatusStyle(status?: number): string {
  if (!status) return 'color: #6b7280'
  if (status < 300) return 'color: #059669; font-weight: bold'
  if (status < 400) return 'color: #d97706; font-weight: bold'
  return 'color: #dc2626; font-weight: bold'
}

function getMethodStyle(method: string): string {
  const colors: Record<string, string> = {
    GET: '#6366f1',
    POST: '#f59e0b',
    PUT: '#8b5cf6',
    PATCH: '#ec4899',
    DELETE: '#ef4444',
  }
  const color = colors[method.toUpperCase()] ?? '#6b7280'
  return `color: ${color}; font-weight: bold`
}

function formatTime(ms: number): string {
  const d = new Date(ms)
  return (
    String(d.getHours()).padStart(2, '0') + ':' +
    String(d.getMinutes()).padStart(2, '0') + ':' +
    String(d.getSeconds()).padStart(2, '0') + '.' +
    String(d.getMilliseconds()).padStart(3, '0')
  )
}

/**
 */
function printLog(log: FetchLog, config: FetchInspectorRuntimeConfig): void {
  const statusText = log.status ? ` → ${log.status}` : log.errorMessage ? ' → ERROR' : ''
  const durationText = log.duration !== undefined ? ` | ${log.duration}ms` : ''
  const timeText = ` | ${formatTime(log.timestamp)}`
  const ipText = log.ip ? ` | ${log.ip}` : ''
  const errorText = log.errorMessage ? ` | ${log.errorMessage}` : ''

  const title = `%c${LABEL} %c${log.environment}%c ${log.method} %c${log.url}%c${statusText}${durationText}${timeText}${ipText}${errorText}`
  const styles = [
    'color: #7c3aed; font-weight: bold',
    ENV_STYLES[log.environment],
    getMethodStyle(log.method),
    'color: #111827',
    getStatusStyle(log.status),
  ]

  console.group(title, ...styles)

  const endTime = log.duration !== undefined ? formatTime(log.timestamp + log.duration) : null
  const timeline = endTime
    ? `⬆ ${formatTime(log.timestamp)}  →  ⬇ ${endTime}`
    : `⬆ ${formatTime(log.timestamp)}`
  console.log('%cTimeline:', 'color: #6b7280; font-style: italic', timeline)

  if (log.ip) {
    console.log('%cClient IP:', 'color: #6b7280; font-style: italic', log.ip)
  }
  if (config.logHeaders && log.requestHeaders) {
    console.log('%cHeaders:', 'color: #6b7280; font-style: italic', log.requestHeaders)
  }
  if (config.logBody && log.requestBody !== undefined) {
    console.log('%cRequest body:', 'color: #6b7280; font-style: italic', log.requestBody)
  }
  if (config.logBody && log.responseBody !== undefined) {
    console.log('%cResponse body:', 'color: #6b7280; font-style: italic', log.responseBody)
  }
  if (log.errorMessage) {
    console.warn('%cError:', 'color: #dc2626; font-style: italic', log.errorMessage)
  }

  console.groupEnd()
}

// ─── Плагін ───────────────────────────────────────────────────────────────────

// Зберігаємо оригінальний $fetch один раз на рівні модуля.
// globalThis на сервері — shared між запитами, тому без цього кожен запит
// накладає новий Proxy поверх вже-проксованого → дублювання логів (x2, x3...).
let _originalServerFetch: (typeof $fetch) | null = null
let _originalClientFetch: (typeof $fetch) | null = null

export default defineNuxtPlugin({
  name: 'nuxt-fetch-inspector',
  enforce: 'pre',

  setup(nuxtApp) {
    const config = useRuntimeConfig().public.fetchInspector as FetchInspectorRuntimeConfig

    // Сховище логів (реактивне, доступне через useFetchInspector)
    const logHistory = useState<FetchLog[]>('__fetchInspectorHistory', () => [])

    function addLog(log: FetchLog): void {
      logHistory.value.unshift(log)
      // Обрізаємо якщо перевищено ліміт
      if (logHistory.value.length > config.maxLogs) {
        logHistory.value = logHistory.value.slice(0, config.maxLogs)
      }
    }

    // ── SSR: виводимо в Node.js console і зберігаємо в payload ──────────────
    if (import.meta.server) {
      // Ініціалізуємо масив логів в payload для передачі на клієнт
      ;(nuxtApp.payload as Record<string, unknown>)[PAYLOAD_KEY] = []

      // Перший запит: зберігаємо оригінал. Наступні запити використовують той самий.
      if (!_originalServerFetch) {
        _originalServerFetch = globalThis.$fetch as typeof $fetch
      }
      if (!_originalServerFetch) return

      // Завжди обгортаємо ОРИГІНАЛ, а не вже-проксований $fetch
      globalThis.$fetch = new Proxy(_originalServerFetch, {
        apply(target, thisArg, [url, options = {}]) {
          // Нормалізуємо URL до рядка
          const urlStr = String(url)

          // Пропускаємо якщо в фільтрі
          if (isFiltered(urlStr, config.filterUrls)) {
            return Reflect.apply(target, thisArg, [url, options])
          }

          const id = generateId()
          const startTime = Date.now()
          const method = (options.method ?? 'GET').toString().toUpperCase()

          // Зберігаємо оригінальні interceptors щоб не перетерти
          const originalOnRequest = options.onRequest
          const originalOnResponse = options.onResponse
          const originalOnRequestError = options.onRequestError
          const originalOnResponseError = options.onResponseError

          const patchedOptions = {
            ...options,

            onRequest(ctx: Parameters<NonNullable<typeof options.onRequest>>[0]) {
              // Викликаємо оригінальний першим
              if (typeof originalOnRequest === 'function') originalOnRequest(ctx)
              else if (Array.isArray(originalOnRequest)) originalOnRequest.forEach(fn => fn(ctx))
            },

            onResponse(ctx: Parameters<NonNullable<typeof options.onResponse>>[0]) {
              const duration = Date.now() - startTime
              // ctx.request — це фінальний Request після merge всіх default headers
              // options.headers — тільки те що передали явно, може бути undefined
              const finalHeaders = ctx.request instanceof Request
                ? normalizeHeaders(ctx.request.headers)
                : normalizeHeaders(options.headers as HeadersInit)
              const ip = extractIpFromHeaders(finalHeaders)
              const log: FetchLog = {
                id,
                environment: 'SSR',
                method,
                url: urlStr,
                status: ctx.response.status,
                duration,
                timestamp: startTime,
                ip,
                requestBody: config.logBody ? safeSerialize(options.body) : undefined,
                requestHeaders: finalHeaders,
                responseBody: config.logBody ? safeSerialize(ctx.response._data) : undefined,
              }

              // Виводимо в Node.js terminal
              const statusTag = log.status ? ` ${log.status}` : ''
              const durationTag = ` ${duration}ms`
              const ipTag = ip ? ` [${ip}]` : ''
              // eslint-disable-next-line no-console
              console.log(`  \x1b[35m${LABEL}\x1b[0m \x1b[32m[SSR]\x1b[0m \x1b[1m${method}\x1b[0m ${urlStr}\x1b[90m${statusTag}${durationTag}${ipTag}\x1b[0m`)

              // Додаємо в payload для передачі на клієнт
              const payloadLogs = (nuxtApp.payload as Record<string, unknown>)[PAYLOAD_KEY] as FetchLog[]
              payloadLogs.push(log)
              addLog(log)

              // Викликаємо оригінальний
              if (typeof originalOnResponse === 'function') originalOnResponse(ctx)
              else if (Array.isArray(originalOnResponse)) originalOnResponse.forEach(fn => fn(ctx))
            },

            onRequestError(ctx: Parameters<NonNullable<typeof options.onRequestError>>[0]) {
              const duration = Date.now() - startTime
              const finalHeaders = ctx.request instanceof Request
                ? normalizeHeaders(ctx.request.headers)
                : normalizeHeaders(options.headers as HeadersInit)
              const ip = extractIpFromHeaders(finalHeaders)
              const log: FetchLog = {
                id,
                environment: 'SSR',
                method,
                url: urlStr,
                duration,
                timestamp: startTime,
                ip,
                errorMessage: ctx.error?.message ?? 'Request failed',
                requestBody: config.logBody ? safeSerialize(options.body) : undefined,
                requestHeaders: finalHeaders,
              }

              // eslint-disable-next-line no-console
              console.error(`  \x1b[35m${LABEL}\x1b[0m \x1b[32m[SSR]\x1b[0m \x1b[1m${method}\x1b[0m ${urlStr} \x1b[31mREQUEST ERROR\x1b[0m`)

              const payloadLogs = (nuxtApp.payload as Record<string, unknown>)[PAYLOAD_KEY] as FetchLog[]
              payloadLogs.push(log)
              addLog(log)

              if (typeof originalOnRequestError === 'function') originalOnRequestError(ctx)
              else if (Array.isArray(originalOnRequestError)) originalOnRequestError.forEach(fn => fn(ctx))
            },

            onResponseError(ctx: Parameters<NonNullable<typeof options.onResponseError>>[0]) {
              const duration = Date.now() - startTime
              const finalHeaders = ctx.request instanceof Request
                ? normalizeHeaders(ctx.request.headers)
                : normalizeHeaders(options.headers as HeadersInit)
              const ip = extractIpFromHeaders(finalHeaders)
              const log: FetchLog = {
                id,
                environment: 'SSR',
                method,
                url: urlStr,
                status: ctx.response?.status,
                duration,
                timestamp: startTime,
                ip,
                errorMessage: ctx.error?.message ?? `HTTP ${ctx.response?.status}`,
                requestBody: config.logBody ? safeSerialize(options.body) : undefined,
                requestHeaders: finalHeaders,
                responseBody: config.logBody ? safeSerialize(ctx.response?._data) : undefined,
              }

              // eslint-disable-next-line no-console
              console.error(`  \x1b[35m${LABEL}\x1b[0m \x1b[32m[SSR]\x1b[0m \x1b[1m${method}\x1b[0m ${urlStr} \x1b[31m${ctx.response?.status} RESPONSE ERROR\x1b[0m`)

              const payloadLogs = (nuxtApp.payload as Record<string, unknown>)[PAYLOAD_KEY] as FetchLog[]
              payloadLogs.push(log)
              addLog(log)

              if (typeof originalOnResponseError === 'function') originalOnResponseError(ctx)
              else if (Array.isArray(originalOnResponseError)) originalOnResponseError.forEach(fn => fn(ctx))
            },
          }

          return Reflect.apply(target, thisArg, [url, patchedOptions])
        },
      }) as typeof $fetch
    }

    // ── CSR: виводимо SSR логи з payload + перехоплюємо клієнтські ──────────
    if (import.meta.client) {
      // Виводимо SSR логи які пришли з hydration payload
      nuxtApp.hook('app:mounted', () => {
        const ssrLogs = (nuxtApp.payload as Record<string, unknown>)[PAYLOAD_KEY] as FetchLog[] | undefined

        if (ssrLogs?.length) {
          console.group(
            `%c${LABEL} %c${ssrLogs.length} SSR request${ssrLogs.length > 1 ? 's' : ''} (server-side)`,
            'color: #7c3aed; font-weight: bold',
            'color: #6b7280; font-style: italic',
          )
          ssrLogs.forEach(log => printLog(log, config))
          console.groupEnd()
        }
      })

      // Перехоплюємо клієнтські запити
      if (!_originalClientFetch) {
        _originalClientFetch = globalThis.$fetch as typeof $fetch
      }
      if (!_originalClientFetch) return

      globalThis.$fetch = new Proxy(_originalClientFetch, {
        apply(target, thisArg, [url, options = {}]) {
          const urlStr = String(url)

          if (isFiltered(urlStr, config.filterUrls)) {
            return Reflect.apply(target, thisArg, [url, options])
          }

          const id = generateId()
          const startTime = Date.now()
          const method = (options.method ?? 'GET').toString().toUpperCase()

          const originalOnRequest = options.onRequest
          const originalOnResponse = options.onResponse
          const originalOnRequestError = options.onRequestError
          const originalOnResponseError = options.onResponseError

          const patchedOptions = {
            ...options,

            onRequest(ctx: Parameters<NonNullable<typeof options.onRequest>>[0]) {
              if (typeof originalOnRequest === 'function') originalOnRequest(ctx)
              else if (Array.isArray(originalOnRequest)) originalOnRequest.forEach(fn => fn(ctx))
            },

            onResponse(ctx: Parameters<NonNullable<typeof options.onResponse>>[0]) {
              const duration = Date.now() - startTime
              const finalHeaders = ctx.request instanceof Request
                ? normalizeHeaders(ctx.request.headers)
                : normalizeHeaders(options.headers as HeadersInit)
              const log: FetchLog = {
                id,
                environment: 'CSR',
                method,
                url: urlStr,
                status: ctx.response.status,
                duration,
                timestamp: startTime,
                ip: extractIpFromHeaders(finalHeaders),
                requestBody: config.logBody ? safeSerialize(options.body) : undefined,
                requestHeaders: finalHeaders,
                responseBody: config.logBody ? safeSerialize(ctx.response._data) : undefined,
              }

              printLog(log, config)
              addLog(log)

              if (typeof originalOnResponse === 'function') originalOnResponse(ctx)
              else if (Array.isArray(originalOnResponse)) originalOnResponse.forEach(fn => fn(ctx))
            },

            onRequestError(ctx: Parameters<NonNullable<typeof options.onRequestError>>[0]) {
              const duration = Date.now() - startTime
              const finalHeaders = ctx.request instanceof Request
                ? normalizeHeaders(ctx.request.headers)
                : normalizeHeaders(options.headers as HeadersInit)
              const log: FetchLog = {
                id,
                environment: 'CSR',
                method,
                url: urlStr,
                duration,
                timestamp: startTime,
                ip: extractIpFromHeaders(finalHeaders),
                errorMessage: ctx.error?.message ?? 'Request failed',
                requestBody: config.logBody ? safeSerialize(options.body) : undefined,
                requestHeaders: finalHeaders,
              }

              printLog(log, config)
              addLog(log)

              if (typeof originalOnRequestError === 'function') originalOnRequestError(ctx)
              else if (Array.isArray(originalOnRequestError)) originalOnRequestError.forEach(fn => fn(ctx))
            },

            onResponseError(ctx: Parameters<NonNullable<typeof options.onResponseError>>[0]) {
              const duration = Date.now() - startTime
              const finalHeaders = ctx.request instanceof Request
                ? normalizeHeaders(ctx.request.headers)
                : normalizeHeaders(options.headers as HeadersInit)
              const log: FetchLog = {
                id,
                environment: 'CSR',
                method,
                url: urlStr,
                status: ctx.response?.status,
                duration,
                timestamp: startTime,
                ip: extractIpFromHeaders(finalHeaders),
                errorMessage: ctx.error?.message ?? `HTTP ${ctx.response?.status}`,
                requestBody: config.logBody ? safeSerialize(options.body) : undefined,
                requestHeaders: finalHeaders,
                responseBody: config.logBody ? safeSerialize(ctx.response?._data) : undefined,
              }

              printLog(log, config)
              addLog(log)

              if (typeof originalOnResponseError === 'function') originalOnResponseError(ctx)
              else if (Array.isArray(originalOnResponseError)) originalOnResponseError.forEach(fn => fn(ctx))
            },
          }

          return Reflect.apply(target, thisArg, [url, patchedOptions])
        },
      }) as typeof $fetch
    }
  },
})
