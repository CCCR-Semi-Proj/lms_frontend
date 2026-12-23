import type { ApiErrorBody } from './types'

/**
 * 백엔드 HTTP 클라이언트.
 * - 화면 코드는 이 클라이언트(와 endpoints/*)만 사용한다.
 * - mock 모드에서는 MSW가 같은 요청을 네트워크 단에서 가로채므로 이 코드는 목인지 실제 서버인지 모른다.
 */

const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api'

let tokenProvider: () => string | null = () => null
let unauthorizedHandler: () => void = () => {}

export function configureApiClient(opts: { getToken: () => string | null; onUnauthorized: () => void }) {
  tokenProvider = opts.getToken
  unauthorizedHandler = opts.onUnauthorized
}

export class ApiError extends Error {
  status: number
  code: string
  requestId: string
  constructor(status: number, body: ApiErrorBody) {
    super(body.message)
    this.status = status
    this.code = body.code
    this.requestId = body.request_id
  }
}

export function newRequestId() {
  return 'req_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16)
}

export function newIdempotencyKey() {
  return 'idem_' + crypto.randomUUID()
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: Record<string, string | number | boolean | undefined>
  /** 상태를 바꾸는 요청(승인·정정·신고)의 중복 실행 방지 키 */
  idempotencyKey?: string
  signal?: AbortSignal
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const url = new URL(BASE_URL + path, window.location.origin)
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined) url.searchParams.set(k, String(v))
  }

  const requestId = newRequestId()
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Request-Id': requestId,
  }
  const token = tokenProvider()
  if (token) headers.Authorization = `Bearer ${token}`
  // FormData는 브라우저가 boundary가 든 Content-Type을 직접 붙인다
  const isForm = opts.body instanceof FormData
  if (opts.body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey

  let res: Response
  try {
    res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
      signal: opts.signal,
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ApiError(0, { code: 'NETWORK_ERROR', message: '서버에 연결할 수 없습니다.', request_id: requestId })
  }

  if (res.status === 204) return undefined as T

  const text = await res.text()
  const data = text ? JSON.parse(text) : undefined

  if (!res.ok) {
    const body: ApiErrorBody = data?.code
      ? data
      : { code: `HTTP_${res.status}`, message: res.statusText || '요청 실패', request_id: requestId }
    if (res.status === 401) unauthorizedHandler()
    throw new ApiError(res.status, body)
  }
  return data as T
}

export const api = {
  get: <T>(path: string, query?: RequestOptions['query']) => request<T>(path, { query }),
  post: <T>(path: string, body?: unknown, extra?: Pick<RequestOptions, 'idempotencyKey'>) =>
    request<T>(path, { method: 'POST', body, ...extra }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
}
