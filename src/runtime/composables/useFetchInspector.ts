import { useState, computed } from '#imports'
import type { FetchLog } from '../types'

/**
 * Composable для програмного доступу до history запитів.
 * Опціональний — використовуй якщо треба вивести статистику в UI.
 */
export function useFetchInspector() {
  const logs = useState<FetchLog[]>('__fetchInspectorHistory', () => [])

  const ssrLogs = computed(() => logs.value.filter(l => l.environment === 'SSR'))
  const csrLogs = computed(() => logs.value.filter(l => l.environment === 'CSR'))
  const errorLogs = computed(() => logs.value.filter(l => !!l.errorMessage))

  const totalCount = computed(() => logs.value.length)
  const ssrCount = computed(() => ssrLogs.value.length)
  const csrCount = computed(() => csrLogs.value.length)
  const errorCount = computed(() => errorLogs.value.length)

  /** Очистити всю history */
  function clear(): void {
    logs.value = []
  }

  /** Знайти конкретний запит за id */
  function findById(id: string): FetchLog | undefined {
    return logs.value.find(l => l.id === id)
  }

  return {
    logs,
    ssrLogs,
    csrLogs,
    errorLogs,
    totalCount,
    ssrCount,
    csrCount,
    errorCount,
    clear,
    findById,
  }
}
