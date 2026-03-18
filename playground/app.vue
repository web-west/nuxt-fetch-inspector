<template>
  <div style="font-family: monospace; padding: 20px; max-width: 1000px;">
    <h1>nuxt-fetch-inspector playground</h1>

    <div style="margin-bottom: 12px; display: flex; gap: 8px; flex-wrap: wrap;">
      <button @click="fetchSimple">GET без заголовків</button>
      <button @click="fetchWithHeaders">GET з X-Forwarded-For + Authorization</button>
      <button @click="fetchPost">POST з body + заголовки</button>
      <button @click="fetchError">GET 404 з заголовками</button>
      <button @click="inspector.clear()">Очистити history</button>
    </div>

    <div style="margin-bottom: 12px; padding: 8px; background: #f3f4f6; border-radius: 4px;">
      <p style="margin: 0;">
        Всього: <strong>{{ inspector.totalCount.value }}</strong> |
        SSR: <strong>{{ inspector.ssrCount.value }}</strong> |
        CSR: <strong>{{ inspector.csrCount.value }}</strong> |
        Помилок: <strong style="color: red">{{ inspector.errorCount.value }}</strong>
      </p>
    </div>

    <details open>
      <summary style="cursor: pointer; font-weight: bold;">
        History ({{ inspector.logs.value.length }}) — також дивись DevTools Console
      </summary>
      <div
        v-for="log in inspector.logs.value"
        :key="log.id"
        :style="{
          background: log.errorMessage ? '#fee2e2' : log.environment === 'SSR' ? '#f0fdf4' : '#eff6ff',
          borderLeft: `3px solid ${log.errorMessage ? '#ef4444' : log.environment === 'SSR' ? '#22c55e' : '#3b82f6'}`,
          padding: '8px 12px',
          marginBottom: '6px',
          borderRadius: '0 4px 4px 0',
          fontSize: '12px',
        }"
      >
        <div style="font-weight: bold; margin-bottom: 4px;">
          [{{ log.environment }}] {{ log.method }} {{ log.url }}
          <span v-if="log.status"> → {{ log.status }}</span>
          <span v-if="log.duration"> | {{ log.duration }}ms</span>
          <span v-if="log.ip" style="color: #7c3aed;"> | IP: {{ log.ip }}</span>
          <span v-if="log.errorMessage" style="color: red;"> | {{ log.errorMessage }}</span>
        </div>
        <div v-if="log.requestHeaders" style="color: #6b7280;">
          <strong>Headers:</strong>
          <pre style="margin: 2px 0 0 12px; white-space: pre-wrap;">{{ JSON.stringify(log.requestHeaders, null, 2) }}</pre>
        </div>
        <div v-if="log.requestBody" style="color: #6b7280; margin-top: 4px;">
          <strong>Request body:</strong> {{ JSON.stringify(log.requestBody) }}
        </div>
      </div>
    </details>
  </div>
</template>

<script setup lang="ts">
import { useFetchInspector } from '../src/runtime/composables/useFetchInspector'

const inspector = useFetchInspector()

// SSR запит з реальними заголовками (імітація defaultOptions)
const { data: ssrData } = await useAsyncData('ssr-test', () =>
  $fetch('https://jsonplaceholder.typicode.com/todos/1', {
    headers: {
      'Accept': 'application/json',
      'Authorization': 'Bearer test-token-ssr',
      'X-Forwarded-For': '203.0.113.42',
      'X-Real-Ip': '203.0.113.42',
      'sHost': 'donpuer',
      'sLocale': 'uk',
    },
  }),
)

// GET без заголовків — headers будуть undefined або мінімальні
async function fetchSimple() {
  await $fetch('https://jsonplaceholder.typicode.com/todos/2')
}

// GET з повними заголовками як в defaultOptions
async function fetchWithHeaders() {
  await $fetch('https://jsonplaceholder.typicode.com/todos/3', {
    headers: {
      'Accept': 'application/json',
      'Cache-Control': 'no-cache',
      'Authorization': 'Bearer eyJhbGciOiJIUzI1NiJ9.test',
      'X-Forwarded-For': '198.51.100.77',
      'X-Real-Ip': '198.51.100.77',
      'sHost': 'donpuer',
      'sLocale': 'uk',
      'sCart': 'cart-abc-123',
    },
  })
}

// POST з body і заголовками
async function fetchPost() {
  await $fetch('https://jsonplaceholder.typicode.com/posts', {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Authorization': 'Bearer eyJhbGciOiJIUzI1NiJ9.test',
      'X-Forwarded-For': '198.51.100.77',
      'X-Real-Ip': '198.51.100.77',
      'sHost': 'donpuer',
    },
    body: { title: 'Test post', body: 'Hello world', userId: 1 },
  })
}

// 404 з заголовками
async function fetchError() {
  try {
    await $fetch('https://jsonplaceholder.typicode.com/nonexistent-404', {
      headers: {
        'Authorization': 'Bearer expired-token',
        'X-Forwarded-For': '198.51.100.77',
        'X-Real-Ip': '198.51.100.77',
      },
    })
  } catch {
    // лог зʼявиться в DevTools
  }
}
</script>

