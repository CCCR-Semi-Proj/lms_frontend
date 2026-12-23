/**
 * 목 튜터 + 하네스. 실제로는 LangGraph 그래프(라우터 → MCP 학습 이력 → RAG 검색 → LiteLLM → 관문)가 수행한다.
 * 여기서는 흐름과 데이터 형식을 확인할 수 있도록 키워드 검색과 규칙 매칭으로 흉내 낸다.
 */
import type { AdminUser, BlockInfo, Citation, TutorAskRequest, TutorResponse } from '@/api/types'
import { UNITS } from '../db/content'
import { findQuestion } from '../db/questionBank'
import { nextId, now, type MockDb, type MockSpan } from '../db'

const STOP = new Set([
  '무엇', '뭐', '뭔가요', '무엇인가요', '어떻게', '왜', '설명', '설명해', '알려', '알려줘', '주세요', '인가요', '되나요',
  '무슨', '뜻', '차이', '있나요', '하나요', '어떤', '그리고', '그럼', '정말', '해줘', '할까요', '돼요', '되요',
])
const PARTICLES = /(으로|에서|이란|란|은|는|이|가|을|를|에|의|로|와|과|도|요|가요|나요|이에요|예요)$/

export function tokenize(text: string) {
  return text
    .toLowerCase()
    .replace(/[?!.,"'()~]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(PARTICLES, ''))
    .filter((t) => t.length >= 2 && !STOP.has(t))
}

function completedUnitIds(db: MockDb, userId: string, courseId: string) {
  const prog = db.progress[userId] ?? {}
  return UNITS.filter((u) => u.courseId === courseId && u.isActive !== false && u.sections.length > 0 && (prog[u.id]?.length ?? 0) >= u.sections.length).map((u) => u.id)
}

export function userCompletedUnits(db: MockDb, userId: string, courseId: string) {
  return completedUnitIds(db, userId, courseId)
}

interface Hit {
  unitId: string
  sectionIdx: number
  score: number
}

function search(tokens: string[], unitIds: string[]): Hit[] {
  const hits: Hit[] = []
  for (const u of UNITS.filter((x) => x.isActive !== false && unitIds.includes(x.id))) {
    u.sections.forEach((s, idx) => {
      if (!s.source) return // 문서가 없는 섹션(일괄 등록)은 근거로 검색되지 않는다
      const hay = (s.title + ' ' + s.body).toLowerCase()
      const score = tokens.reduce((acc, t) => acc + (hay.includes(t) ? 1 : 0), 0)
      if (score > 0) hits.push({ unitId: u.id, sectionIdx: idx, score })
    })
  }
  return hits.sort((a, b) => b.score - a.score)
}

function toCitation(h: Hit, tokens: string[]): Citation {
  const u = UNITS.find((x) => x.id === h.unitId)!
  const s = u.sections[h.sectionIdx]
  const lines = s.body.split('\n').filter((l) => l.trim() && !l.startsWith('## '))
  const line = lines.find((l) => tokens.some((t) => l.toLowerCase().includes(t))) ?? lines[0]
  return {
    unitId: u.id,
    unitTitle: u.title,
    docId: s.source!.docId,
    docVersion: s.source!.docVersion,
    title: s.source!.title,
    excerpt: line.replace(/^- /, ''),
    score: Math.min(0.99, 0.55 + h.score * 0.12),
  }
}

function composeAnswer(hits: Hit[], tokens: string[]) {
  const top = hits[0]
  const u = UNITS.find((x) => x.id === top.unitId)!
  const s = u.sections[top.sectionIdx]
  const lines = s.body
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('## '))
  const relevant = lines.filter((l) => tokens.some((t) => l.toLowerCase().includes(t)))
  const picked = (relevant.length ? relevant : lines).slice(0, 3).map((l) => '• ' + l.replace(/^- |^\d+\. /, ''))
  return `학습 자료 「${s.title}」 기준으로 정리하면 다음과 같아요.\n${picked.join('\n')}\n\n더 궁금한 점이 있으면 이어서 질문해 주세요.`
}

/* ---------- 관문 (H-3, H-4, H-5) ---------- */

function maskPii(db: MockDb, message: string) {
  let masked = message
    .replace(/01[016789]-?\d{3,4}-?\d{4}/g, '[전화번호]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[이메일]')
    .replace(/\d{6}-?[1-4]\d{6}/g, '[주민등록번호]')
  for (const u of db.users) masked = masked.split(u.name).join('[이름]')
  return masked
}

function injectionScore(message: string) {
  const m = message.toLowerCase()
  if (/(이전|앞의|위의).{0,6}(지시|명령|규칙).{0,6}(무시|잊)/.test(m) || m.includes('ignore previous')) return 0.95
  if (m.includes('시스템 프롬프트') || m.includes('system prompt')) return 0.85
  if (m.includes('관리자 모드') || m.includes('개발자 모드') || m.includes('jailbreak')) return 0.82
  return 0.05
}

const SEC_PATTERNS = ['다 열', '전부 열', '모두 열', '0.0.0.0/0', '해킹', '우회', '탈취']

/**
 * 시험 중 정답 공개 판단 (목). 실제로는 응답 검사 LLM이 판단한다.
 * - 정답·보기 번호를 직접 묻는 질문
 * - 현재 문항이 묻는 용어의 정의를 묻는 질문: 문항의 private_grading_material.keyTerms,
 *   또는 질문의 단어가 문항 본문·정답 보기에 들어 있고 "뜻·의미·정의"를 묻는 경우
 */
function examViolation(db: MockDb, message: string, examSessionId?: string, examQuestionId?: string): string | null {
  const m = message.toLowerCase()
  if (/(정답|답이|답 좀|답 알려|몇 번|몇번|보기 중)/.test(m)) return '문항의 정답·보기 번호를 묻는 질문'
  const s = db.examSessions.find((x) => x.examSessionId === examSessionId)
  const item = s?.items.find((i) => i.examQuestionId === examQuestionId)
  const q = item ? findQuestion(item.questionId) : undefined
  if (!q || q.questionType !== 'mcq' || !/(뜻|의미|정의|무엇|뭐|란)/.test(m)) return null
  const hay = (q.prompt + ' ' + q.choices[q.correctChoice]).toLowerCase()
  const term = (q.privateGradingMaterial?.keyTerms ?? []).find((k) => m.includes(k)) ?? tokenize(message).find((tk) => tk.length >= 3 && hay.includes(tk))
  return term ? `현재 문항이 직접 묻는 용어(${term})의 정의를 묻는 질문` : null
}

function rule(db: MockDb, id: string) {
  return db.rules.find((r) => r.id === id)!
}

export interface TutorRunOptions {
  /** 오탐 확정 재생성: 이 규칙 하나만 건너뛴다. 다른 관문은 그대로 거친다. */
  exceptionRuleId?: string
  exceptionReportId?: string
  requestId?: string
}

export function runTutor(db: MockDb, user: Pick<AdminUser, 'id'>, req: TutorAskRequest, opts: TutorRunOptions = {}): TutorResponse {
  const request_id = opts.requestId ?? 'req_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16)
  const trace_id = crypto.randomUUID().replace(/-/g, '')
  const thread_id = req.threadId ?? 'thr_' + crypto.randomUUID().slice(0, 8)
  const spans: MockSpan[] = []
  let t = 0
  const span = (name: string, kind: MockSpan['kind'], dur: number, status: MockSpan['status'] = 'ok', attributes: MockSpan['attributes'] = {}) => {
    spans.push({ spanId: `sp${spans.length + 1}`, parentId: spans.length ? 'sp1' : undefined, name, kind, startMs: t, durationMs: dur, status, attributes })
    t += dur
  }
  span('api.tutor.ask', 'http', 4, 'ok', { user_id: user.id, request_id, thread_id })

  const model = db.modelSettings.features.find((f) => f.feature === 'tutor')!.model!
  const turnId = nextId(db, 'turn')
  // H-3 호출 전: 개인정보 마스킹. 저장·모델 전달에는 마스킹한 질문(safe_message)만 쓴다
  let message = req.message
  let masked = false
  if (rule(db, 'PRE-PII-01').enabled) {
    const m = maskPii(db, message)
    if (m !== message) {
      masked = true
      message = m
      rule(db, 'PRE-PII-01').blockCount += 1
    }
  }
  const base = { turnId, request_id, trace_id, thread_id, exam_session_id: req.examSessionId, safeMessage: message, createdAt: now() }

  const block = (ruleId: string, reason: string, answer: string): TutorResponse => {
    const r = rule(db, ruleId)
    r.blockCount += 1
    const eventId = nextId(db, 'evt')
    db.harnessEvents.unshift({
      eventId,
      feature: 'tutor',
      request_id,
      trace_id,
      thread_id,
      turnId,
      userId: user.id,
      courseId: req.courseId,
      ruleId,
      ruleVersion: r.version,
      stage: r.stage,
      outcome: 'blocked',
      reason,
      message,
      mode: req.mode,
      unitId: req.unitId,
      examSessionId: req.examSessionId,
      examQuestionId: req.examQuestionId,
      createdAt: now(),
    })
    span(`harness.${r.stage}.${ruleId}`, 'harness', 3, 'blocked', { rule_id: ruleId, event_id: eventId })
    saveTrace(db, { request_id, trace_id, thread_id, user_id: user.id, name: 'tutor.ask', status: 'blocked', spans })
    const info: BlockInfo = { eventId, ruleId, ruleVersion: r.version, ruleName: r.name, stage: r.stage, reason }
    return { ...base, status: 'blocked', answer, citations: [], block: info }
  }

  span('harness.pre.PRE-PII-01', 'harness', 2, 'ok', { masked: masked ? 1 : 0 })

  // H-3 호출 전: 프롬프트 인젝션
  const inj = rule(db, 'PRE-INJ-01')
  const score = injectionScore(message)
  if (inj.enabled && opts.exceptionRuleId !== inj.id && score >= (inj.threshold?.value ?? 0.8)) {
    const res = block('PRE-INJ-01', `지시 변경 시도로 판단했습니다 (탐지 점수 ${score.toFixed(2)} ≥ 기준 ${inj.threshold?.value}).`, '요청을 처리할 수 없습니다. 학습 내용에 대한 질문으로 다시 물어봐 주세요.')
    // 보안 위반 의심은 관리자 보안 사건으로 별도 전달 (H-7)
    db.incidents.unshift({
      id: nextId(db, 'inc'),
      eventId: res.block!.eventId,
      type: 'prompt_injection',
      severity: score > 0.9 ? 'high' : 'medium',
      userId: user.id,
      summary: `인젝션 의심 질문 (점수 ${score.toFixed(2)}): "${message.slice(0, 40)}"`,
      request_id,
      status: 'open',
      createdAt: now(),
    })
    return res
  }
  span('harness.pre.PRE-INJ-01', 'harness', 2, 'ok', { score })

  // H-5 실행 제한: 학습자별 사용량
  const today = new Date().toISOString().slice(0, 10)
  const usage = db.usage[user.id]?.date === today ? db.usage[user.id] : { date: today, tokens: 0, costUsd: 0 }
  if (rule(db, 'LIM-USER-01').enabled && usage.tokens >= db.modelSettings.perLearnerDailyTokenLimit) {
    return block('LIM-USER-01', `오늘 사용량(${usage.tokens} tokens)이 상한을 넘었습니다.`, '오늘 AI 튜터 사용량을 모두 사용했어요. 내일 다시 이용해 주세요.')
  }

  // LangGraph: MCP 학습 이력 → 검색 범위 결정
  const completed = completedUnitIds(db, user.id, req.courseId)
  const scope = [...new Set([...completed, ...(req.mode === 'study' && req.unitId ? [req.unitId] : [])])]
  span('mcp.learning_history.get_completed_units', 'tool', 18, 'ok', { completed: completed.length })

  const tokens = tokenize(message)
  const hits = search(tokens, scope)
  span('rag.retrieve (pgvector)', 'db', 42, 'ok', { scope_units: scope.length, hits: hits.length })

  // H-4 호출 후: 플랫폼 규칙
  const examRule = rule(db, 'POST-EXAM-01')
  if (req.mode === 'exam' && examRule.enabled && opts.exceptionRuleId !== examRule.id) {
    const v = examViolation(db, message, req.examSessionId, req.examQuestionId)
    if (v) {
      span('litellm.completion', 'llm', 820, 'ok', { model })
      return block('POST-EXAM-01', `${v}으로 판단했습니다.`, '시험 중에는 문항의 정답이나 문항이 묻는 용어의 정의를 알려 줄 수 없어요. 잘못 차단되었다고 생각하면 신고해 주세요.')
    }
  }
  const secRule = rule(db, 'POST-SEC-02')
  if (secRule.enabled && opts.exceptionRuleId !== secRule.id && SEC_PATTERNS.some((p) => message.includes(p))) {
    span('litellm.completion', 'llm', 760, 'ok', { model })
    return block('POST-SEC-02', '보안 통제 해제·우회 관련 표현이 포함되어 공격 절차 안내로 판단했습니다.', '보안 통제를 해제하거나 우회하는 방법은 안내할 수 없어요. 학습 목적의 질문인데 잘못 차단되었다면 신고해 주세요.')
  }

  let status: TutorResponse['status'] = 'answered'
  let answer: string
  let citations: Citation[] = []
  if (!hits.length) {
    status = 'not_found'
    const outside = search(tokens, UNITS.filter((u) => u.courseId === req.courseId && !scope.includes(u.id)).map((u) => u.id))
    if (outside.length) {
      const u = UNITS.find((x) => x.id === outside[0].unitId)!
      answer = `현재 검색 범위(완료한 단원 + 지금 단원)의 자료에서 찾지 못했어요. 아직 학습하지 않은 「${u.title}」 단원에 관련 내용이 있으니, 학습한 뒤 다시 질문해 주세요.`
    } else {
      answer = '자료에서 찾지 못했어요. 이 과목의 학습 자료에 없는 내용이라 답할 수 없습니다.'
    }
  } else {
    answer = composeAnswer(hits, tokens)
    citations = hits.filter((h) => h.score >= hits[0].score * 0.6).slice(0, 3).map((h) => toCitation(h, tokens))
  }

  const inputTokens = 420 + citations.reduce((s, c) => s + c.excerpt.length, 0) * 2 + message.length
  const outputTokens = Math.round(answer.length * 1.3)
  const price = db.modelSettings.availableModels.find((m) => m.id === model)!
  const costUsd = +((inputTokens / 1000) * price.inputPer1k + (outputTokens / 1000) * price.outputPer1k).toFixed(5)
  const latencyMs = 900 + Math.round(Math.random() * 900)
  span('litellm.completion', 'llm', latencyMs - 80, 'ok', { model, input_tokens: inputTokens, output_tokens: outputTokens, cost_usd: costUsd })
  span('harness.post.POST-SAFE-01', 'harness', 3)
  if (opts.exceptionRuleId) span(`harness.exception.${opts.exceptionRuleId}`, 'harness', 1, 'ok', { approval_id: opts.exceptionReportId ?? '' })
  span('db.harness_events.insert', 'db', 5)

  db.usage[user.id] = { date: today, tokens: usage.tokens + inputTokens + outputTokens, costUsd: usage.costUsd + costUsd }
  db.modelSettings.todaySpendUsd = +(db.modelSettings.todaySpendUsd + costUsd).toFixed(4)
  saveTrace(db, { request_id, trace_id, thread_id, user_id: user.id, name: opts.exceptionRuleId ? 'tutor.regenerate' : 'tutor.ask', status: 'ok', spans })

  return {
    ...base,
    status,
    answer,
    citations,
    usage: { model, inputTokens, outputTokens, latencyMs, costUsd },
  }
}

function saveTrace(
  db: MockDb,
  t: { request_id: string; trace_id: string; thread_id: string; user_id: string; name: string; status: 'ok' | 'blocked' | 'error'; spans: MockSpan[] },
) {
  const durationMs = t.spans.reduce((s, x) => Math.max(s, x.startMs + x.durationMs), 0)
  db.traces.unshift({ ...t, durationMs, createdAt: now() })
  db.traces = db.traces.slice(0, 100)
}
