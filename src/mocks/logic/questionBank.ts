/**
 * 단원별 확인 문제 출제·채점 규칙 (목).
 * 실제로는 문제은행 MCP 도구가 같은 규칙으로 문항을 고르고, 서술형은 LLM 채점 노드가 채점한다.
 */
import type { QuizAttempt, UnitQuizResult, UnitQuizSession, UnitQuizSessionSummary } from '@/api/types'
import { UNITS } from '../db/content'
import { ESSAYS_PER_SESSION, QUESTION_BANK, QUIZ_SESSION_SIZE, findQuestion, type BankQuestion } from '../db/questionBank'
import type { MockDb, UnitQuizSessionRow } from '../db'
import { toQuestion } from './grading'

/** 단원의 활성 문항 (QUESTIONS.unit_id, is_active) */
export const unitPool = (unitId: string) => QUESTION_BANK.filter((q) => q.unitId === unitId && q.isActive)

/** 이미 맞힌 문항: 그 문항 답안 중 최종 점수가 만점인 것이 있음 */
export function isCorrect(db: MockDb, userId: string, questionId: string) {
  return db.attempts.some((a) => a.userId === userId && a.question.id === questionId && a.finalScore === a.maxScore)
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
  return [...shuffle(list.filter((q) => !isCorrect(db, userId, q.id))), ...shuffle(list.filter((q) => isCorrect(db, userId, q.id)))]
}

/** 회차 구성: 서술형 최대 ESSAYS_PER_SESSION개 + 나머지 객관식, 합계 최대 QUIZ_SESSION_SIZE개 */
export function pickQuestions(db: MockDb, userId: string, unitId: string) {
  const pool = unitPool(unitId)
  const essays = prioritized(db, userId, pool.filter((q) => q.questionType === 'essay'))
  const mcqs = prioritized(db, userId, pool.filter((q) => q.questionType === 'mcq'))
  let essayCount = Math.min(ESSAYS_PER_SESSION, essays.length)
  const mcqCount = Math.min(QUIZ_SESSION_SIZE - essayCount, mcqs.length)
  essayCount = Math.min(essays.length, QUIZ_SESSION_SIZE - mcqCount)
  return [...shuffle(mcqs.slice(0, mcqCount)), ...essays.slice(0, essayCount)]
}

export const sessionAttempts = (db: MockDb, row: UnitQuizSessionRow): QuizAttempt[] => db.attempts.filter((a) => a.sessionId === row.id)

/** 결과는 조회할 때마다 계산한다. 서술형은 이의신청 정정을 반영한 최종 점수를 쓴다 */
export function buildResult(row: UnitQuizSessionRow, attempts: QuizAttempt[]): UnitQuizResult {
  const mcq = attempts.filter((a) => a.question.questionType === 'mcq')
  const essay = attempts.filter((a) => a.question.questionType === 'essay')
  const mcqTotal = row.items.filter((it) => findQuestion(it.questionId)?.questionType === 'mcq').length
  const essayItems = row.items.filter((it) => findQuestion(it.questionId)?.questionType === 'essay')
  const points = attempts.reduce((s, a) => s + a.finalScore / a.maxScore, 0)
  return {
    mcq: { total: mcqTotal, correct: mcq.filter((a) => a.finalScore === a.maxScore).length },
    essay: {
      total: essayItems.length,
      score: essay.reduce((s, a) => s + a.finalScore, 0),
      maxScore: essayItems.reduce((s, it) => s + (findQuestion(it.questionId)?.maxScore ?? 0), 0),
    },
    answered: attempts.length,
    accuracy: row.items.length ? points / row.items.length : 0,
  }
}

export function toSession(db: MockDb, row: UnitQuizSessionRow): UnitQuizSession {
  const submitted = !!row.submittedAt
  const attempts = submitted ? sessionAttempts(db, row) : undefined
  return {
    id: row.id,
    unitId: row.unitId,
    unitTitle: UNITS.find((u) => u.id === row.unitId)!.title,
    courseId: row.courseId,
    roundNo: row.roundNo,
    startedAt: row.startedAt,
    submittedAt: row.submittedAt,
    // 객관식 정답·해설은 제출한 뒤에만 공개
    items: row.items.map((it) => ({ position: it.position, question: toQuestion(findQuestion(it.questionId)!, submitted) })),
    attempts,
    result: attempts ? buildResult(row, attempts) : undefined,
  }
}

export function toSummary(db: MockDb, row: UnitQuizSessionRow): UnitQuizSessionSummary {
  return {
    id: row.id,
    unitId: row.unitId,
    unitTitle: UNITS.find((u) => u.id === row.unitId)!.title,
    roundNo: row.roundNo,
    itemCount: row.items.length,
    startedAt: row.startedAt,
    submittedAt: row.submittedAt,
    accuracy: row.submittedAt ? buildResult(row, sessionAttempts(db, row)).accuracy : undefined,
  }
}
