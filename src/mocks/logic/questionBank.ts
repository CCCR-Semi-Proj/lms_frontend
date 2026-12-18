/**
 * 문제은행 출제·채점 규칙 (목).
 * 실제로는 문제은행 MCP 도구가 같은 규칙으로 문항을 고르고, 서술형은 LLM 채점 노드가 채점한다.
 */
import type { ChoiceQuestion, QuizSet, QuizSetItem, QuizSetItemResult, QuizSetResult } from '@/api/types'
import { UNITS } from '../db/content'
import { ESSAYS_PER_SET, QUESTION_BANK, QUIZ_SET_SIZE, UNIT_TAGS, type BankChoice, type BankQuestion } from '../db/questionBank'
import type { MockDb, QuizSetRow } from '../db'
import { essayToQuestion } from './grading'

export const findQuestion = (id: string) => QUESTION_BANK.find((q) => q.id === id)

export const unitTags = (unitId: string) => UNIT_TAGS[unitId] ?? []

/** 문항 태그와 겹치는 태그를 가진 같은 과목의 단원들 */
export function unitsOfQuestion(q: BankQuestion) {
  return UNITS.filter((u) => u.courseId === q.courseId && unitTags(u.id).some((t) => q.tags.includes(t))).map((u) => u.id)
}

/** 단원 태그가 붙은 문항 전체 */
export function unitPool(unitId: string) {
  const tags = unitTags(unitId)
  return QUESTION_BANK.filter((q) => q.tags.some((t) => tags.includes(t)))
}

/** 출제 범위 = 완료 단원: 문항이 속한 단원을 모두 완료해야 출제 가능 */
export function isEligible(q: BankQuestion, completedUnitIds: string[]) {
  return unitsOfQuestion(q).every((u) => completedUnitIds.includes(u))
}

/** 이미 맞힌 문항: 객관식은 제출한 세트에서 한 번이라도 정답, 서술형은 최종 점수 만점 */
export function isCorrect(db: MockDb, userId: string, q: BankQuestion) {
  if (q.type === 'essay') return db.attempts.some((a) => a.userId === userId && a.question.id === q.id && a.correct)
  return db.quizSets.some((s) => s.userId === userId && s.choiceResults?.some((r) => r.questionId === q.id && r.correct))
}

function shuffle<T>(arr: T[]) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 아직 못 맞힌 문항을 먼저(무작위), 그다음 맞힌 문항(무작위) */
function prioritized(db: MockDb, userId: string, list: BankQuestion[]) {
  const notYet = list.filter((q) => !isCorrect(db, userId, q))
  const done = list.filter((q) => isCorrect(db, userId, q))
  return [...shuffle(notYet), ...shuffle(done)]
}

/**
 * 세트 구성: 서술형 최대 ESSAYS_PER_SET개 + 나머지 객관식, 합계 최대 QUIZ_SET_SIZE개.
 * 객관식이 모자라면 서술형으로, 서술형이 모자라면 객관식으로 채운다.
 */
export function pickSet(db: MockDb, userId: string, unitId: string, completedUnitIds: string[]) {
  const pool = unitPool(unitId).filter((q) => isEligible(q, completedUnitIds))
  const essays = prioritized(db, userId, pool.filter((q) => q.type === 'essay'))
  const choices = prioritized(db, userId, pool.filter((q) => q.type === 'choice'))
  let essayCount = Math.min(ESSAYS_PER_SET, essays.length)
  const choiceCount = Math.min(QUIZ_SET_SIZE - essayCount, choices.length)
  essayCount = Math.min(essays.length, QUIZ_SET_SIZE - choiceCount)
  const picked = [...shuffle(choices.slice(0, choiceCount)), ...essays.slice(0, essayCount)]
  return {
    picked,
    pool: { total: pool.length, correct: pool.filter((q) => isCorrect(db, userId, q)).length },
  }
}

export function toChoiceQuestion(q: BankChoice, unitId: string): ChoiceQuestion {
  const unit = UNITS.find((u) => u.id === unitId)!
  return { id: q.id, courseId: q.courseId, unitId, unitTitle: unit.title, tags: q.tags, prompt: q.prompt, choices: q.choices }
}

export function toSetItems(row: QuizSetRow): QuizSetItem[] {
  return row.items.map((it) => {
    const q = findQuestion(it.questionId)!
    return q.type === 'choice'
      ? { no: it.no, type: 'choice' as const, question: toChoiceQuestion(q, row.unitId) }
      : { no: it.no, type: 'essay' as const, question: essayToQuestion(q, row.unitId) }
  })
}

/** 결과는 조회할 때마다 계산한다. 서술형은 이의신청 정정을 반영한 최종 점수를 쓴다 */
export function buildSetResult(db: MockDb, row: QuizSetRow): QuizSetResult | undefined {
  if (row.status !== 'submitted') return undefined
  const items: QuizSetItemResult[] = row.items.map((it) => {
    const q = findQuestion(it.questionId)!
    if (q.type === 'choice') {
      const r = row.choiceResults?.find((x) => x.questionId === q.id)
      return { no: it.no, type: 'choice', questionId: q.id, chosen: r?.chosen ?? null, answer: q.answer, correct: !!r?.correct, explanation: q.explanation }
    }
    const attemptId = row.essayAttemptIds?.[q.id]
    const a = db.attempts.find((x) => x.id === attemptId)
    const max = q.rubric.reduce((s, r) => s + r.points, 0)
    return { no: it.no, type: 'essay', questionId: q.id, attemptId: attemptId ?? '', finalScore: a?.finalScore ?? 0, maxScore: max, correct: !!a?.correct }
  })
  const ch = items.filter((i) => i.type === 'choice')
  const es = items.filter((i) => i.type === 'essay')
  const essayScore = es.reduce((s, i) => s + (i.type === 'essay' ? i.finalScore : 0), 0)
  const essayMax = es.reduce((s, i) => s + (i.type === 'essay' ? i.maxScore : 0), 0)
  const points = ch.filter((i) => i.correct).length + es.reduce((s, i) => s + (i.type === 'essay' && i.maxScore ? i.finalScore / i.maxScore : 0), 0)
  return {
    choice: { total: ch.length, correct: ch.filter((i) => i.correct).length },
    essay: { total: es.length, score: essayScore, maxScore: essayMax },
    accuracy: items.length ? points / items.length : 0,
    items,
  }
}

export function toQuizSet(db: MockDb, row: QuizSetRow): QuizSet {
  const unit = UNITS.find((u) => u.id === row.unitId)!
  return {
    id: row.id,
    courseId: row.courseId,
    unitId: row.unitId,
    unitTitle: unit.title,
    status: row.status,
    items: toSetItems(row),
    pool: row.pool,
    createdAt: row.createdAt,
    submittedAt: row.submittedAt,
    result: buildSetResult(db, row),
  }
}
