import { delay, http, HttpResponse } from 'msw'
import type { AdminUser, ApiErrorBody, Role } from '@/api/types'
import { loadDb, saveDb, type MockDb } from '../db'

export const API = '/api'

export class MockHttpError {
  status: number
  code: string
  message: string
  constructor(status: number, code: string, message: string) {
    this.status = status
    this.code = code
    this.message = message
  }
}

export const fail = (status: number, code: string, message: string): never => {
  throw new MockHttpError(status, code, message)
}

export interface Ctx {
  request: Request
  params: Record<string, string>
  url: URL
  db: MockDb
  user: AdminUser
  requestId: string
  body: <T>() => Promise<T>
}

type Access = 'public' | 'any' | Role[]

/**
 * 목 라우트. 역할 검사(RBAC)는 서버에서 한다는 요구사항에 맞춰 화면과 별개로 여기서 다시 검사한다.
 */
export function route(
  method: 'get' | 'post' | 'put' | 'patch',
  path: string,
  access: Access,
  fn: (ctx: Ctx) => unknown | Promise<unknown>,
  opts: { latency?: [number, number] } = {},
) {
  return http[method](API + path, async ({ request, params }) => {
    const [min, max] = opts.latency ?? [150, 400]
    await delay(min + Math.random() * (max - min))
    const requestId = request.headers.get('X-Request-Id') ?? 'req_mock'
    const db = loadDb()
    try {
      let user = null as unknown as AdminUser
      if (access !== 'public') {
        const token = request.headers.get('Authorization')?.replace('Bearer ', '')
        const userId = token?.startsWith('mock.') ? token.slice(5) : null
        const found = db.users.find((u) => u.id === userId && u.active)
        if (!found) fail(401, 'UNAUTHORIZED', '로그인이 필요합니다.')
        user = found!
        if (Array.isArray(access) && !access.includes(user.role)) {
          fail(403, 'FORBIDDEN_ROLE', `이 작업은 ${access.map(roleName).join('·')} 역할만 할 수 있습니다.`)
        }
      }
      const result = await fn({
        request,
        params: params as Record<string, string>,
        url: new URL(request.url),
        db,
        user,
        requestId,
        body: async <T,>() => (await request.json()) as T,
      })
      saveDb(db)
      if (result instanceof Response) return result
      return HttpResponse.json(result as never)
    } catch (e) {
      if (e instanceof MockHttpError) {
        saveDb(db) // 거부 시에도 감사 로그 등은 남긴다
        const body: ApiErrorBody = { code: e.code, message: e.message, request_id: requestId }
        return HttpResponse.json(body, { status: e.status })
      }
      console.error('[mock]', e)
      return HttpResponse.json({ code: 'INTERNAL', message: String(e), request_id: requestId }, { status: 500 })
    }
  })
}

export function roleName(r: Role) {
  return r === 'learner' ? '수강생' : r === 'instructor' ? '강사' : '관리자'
}

/** Idempotency-Key가 같으면 저장된 응답을 그대로 돌려준다 (중복 실행 방지) */
export async function idempotent(ctx: Ctx, fn: () => unknown | Promise<unknown>) {
  const key = ctx.request.headers.get('Idempotency-Key')
  if (key && ctx.db.idempotency[key]) {
    const saved = ctx.db.idempotency[key]
    return HttpResponse.json(saved.body as never, { status: saved.status, headers: { 'Idempotent-Replayed': 'true' } })
  }
  const body = await fn()
  if (key) ctx.db.idempotency[key] = { status: 200, body }
  return body
}
