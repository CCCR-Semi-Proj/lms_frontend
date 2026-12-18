/**
 * 문제은행 출제 규칙 (목).
 * 실제로는 문제은행 MCP 도구가 같은 규칙으로 문항을 고른다.
 */
import type { EssayQuestion, QuestionStatus, ReviewPoolStats } from '@/api/types'
import { UNITS } from '../db/content'
import { QUESTION_BANK, UNIT_QUIZ, type BankQuestion } from '../db/questionBank'
import type { MockDb } from '../db'
import { essayToQuestion } from './grading'

export const findQuestion = (id: string) => QUESTION_BANK.find((q) => q.id === id)

export function unitTags(unitId: string) {
  return UNIT_QUIZ[unitId]?.tags ?? []
}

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

export function attemptsOf(db: MockDb, userId: string, questionId: string) {
  return db.attempts.filter((a) => a.userId === userId && a.question.id === questionId)
}

/** 정답 = 최종 점수 만점인 풀이가 한 번이라도 있음 */
export function isCorrect(db: MockDb, userId: string, questionId: string) {
  return attemptsOf(db, userId, questionId).some((a) => a.correct)
}

export function poolStats(db: MockDb, userId: string, pool: BankQuestion[]): ReviewPoolStats {
  const correct = pool.filter((q) => isCorrect(db, userId, q.id)).length
  return { total: pool.length, correct, remaining: pool.length - correct }
}

/** 복습 후보: 출제 범위(완료 단원) 안에서 아직 맞히지 못한 문항. 각 문항을 어느 단원으로 출제할지 함께 돌려준다 */
export function reviewCandidates(db: MockDb, userId: string, unitIds: string[], completedUnitIds: string[]) {
  const seen = new Map<string, { q: BankQuestion; unitId: string }>()
  for (const unitId of unitIds) {
    for (const q of unitPool(unitId)) {
      if (!seen.has(q.id) && isEligible(q, completedUnitIds)) seen.set(q.id, { q, unitId })
    }
  }
  const all = [...seen.values()]
  return { all, remaining: all.filter(({ q }) => !isCorrect(db, userId, q.id)) }
}

export function questionStatus(db: MockDb, userId: string, q: BankQuestion, unitId: string): QuestionStatus {
  const list = attemptsOf(db, userId, q.id)
  const question: EssayQuestion = essayToQuestion(q, unitId)
  return {
    question,
    attempts: list.length,
    bestScore: list.length ? Math.max(...list.map((a) => a.finalScore)) : null,
    correct: list.some((a) => a.correct),
  }
}
