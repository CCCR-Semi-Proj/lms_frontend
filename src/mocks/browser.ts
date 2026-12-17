import { http, HttpResponse } from 'msw'
import { setupWorker } from 'msw/browser'
import { learnerHandlers } from './handlers/learner'
import { hitlHandlers } from './handlers/hitl'
import { adminHandlers } from './handlers/admin'
import { API } from './handlers/util'
import { resetDb } from './db'

/** 목 전용: 데이터 초기화 (실제 백엔드에는 없는 엔드포인트) */
const devHandlers = [
  http.post(API + '/__mock/reset', () => {
    resetDb()
    return HttpResponse.json({ ok: true })
  }),
]

export const worker = setupWorker(...devHandlers, ...learnerHandlers, ...hitlHandlers, ...adminHandlers)
