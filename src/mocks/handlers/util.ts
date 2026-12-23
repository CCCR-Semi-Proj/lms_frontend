import { delay, http, HttpResponse } from 'msw'
import type { AdminUser, ApiErrorBody, Role } from '@/api/types'
import { loadDb, now, saveDb, toAdminUser, type MockDb } from '../db'
import { runDueJobs } from '../logic/jobs'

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
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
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
    // 재개 작업(WORKFLOW_JOBS) 워커 흉내: 실행 시각이 지난 작업을 요청이 올 때 처리한다
    runDueJobs(db)
    try {
      let user = null as unknown as AdminUser
      if (access !== 'public') {
        const token = request.headers.get('Authorization')?.replace('Bearer ', '')
        const userId = token?.startsWith('mock.') ? token.slice(5) : null
        const found = db.users.find((u) => u.id === userId && u.active)
        if (!found) fail(401, 'UNAUTHORIZED', '로그인이 필요합니다.')
        user = toAdminUser(db, found!)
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

function hashText(s: string) {
  let h = 0x811c9dc5
  for (const ch of s) {
    h ^= ch.codePointAt(0)!
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16)
}

/**
 * 중복 실행 방지 (ERD: IDEMPOTENCY_RECORDS).
 * 키 범위 = 요청자 + 작업(메서드·경로) + Idempotency-Key.
 * 같은 키·같은 본문이면 저장된 응답을 그대로 돌려주고, 같은 키·다른 본문이면 422로 거부한다.
 */
export async function idempotent(ctx: Ctx, fn: () => unknown | Promise<unknown>, status = 200) {
  const key = ctx.request.headers.get('Idempotency-Key')
  if (!key) {
    const body = await fn()
    return status === 200 ? body : HttpResponse.json(body as never, { status })
  }
  const scope = `${ctx.user.id}|${ctx.request.method} ${ctx.url.pathname}|${key}`
  const requestHash = hashText(await ctx.request.clone().text())
  const saved = ctx.db.idempotency[scope]
  if (saved) {
    if (saved.requestHash !== requestHash) fail(422, 'IDEMPOTENCY_KEY_REUSED', '같은 Idempotency-Key로 다른 내용의 요청을 보냈습니다.')
    return HttpResponse.json(saved.body as never, { status: saved.status, headers: { 'Idempotent-Replayed': 'true' } })
  }
  const body = await fn()
  ctx.db.idempotency[scope] = { requestHash, status, body, createdAt: now() }
  return status === 200 ? body : HttpResponse.json(body as never, { status })
}
