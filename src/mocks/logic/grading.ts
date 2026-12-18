/**
 * 목 채점기. 실제로는 LangGraph의 채점 노드(LLM)가 같은 채점 기준으로 채점한다.
 * 최초 채점은 핵심 용어 위주(엄격), 이의신청 재평가는 같은 기준을 풀어쓴 표현까지 확인(관대)해
 * "AI가 용어 차이로 점수를 누락 → 재평가로 근거를 찾음" 흐름을 재현한다.
 */
import type { AiReviewItem, EssayQuestion, GradedItem, McqQuestion, Question } from '@/api/types'
import { UNITS } from '../db/content'
import type { BankEssay, BankMcq, BankQuestion } from '../db/questionBank'

const unitTitle = (unitId: string) => UNITS.find((u) => u.id === unitId)!.title

/** 서술형 문항을 API 응답 형태로 (인정 조건·채점 키워드는 빼고) */
export function essayToQuestion(e: BankEssay): EssayQuestion {
  return {
    id: e.id,
    questionType: 'essay',
    unitId: e.unitId,
    unitTitle: unitTitle(e.unitId),
    prompt: e.prompt,
    difficulty: e.difficulty,
    maxScore: e.maxScore,
    sourceRefs: e.sourceRefs,
    rubric: e.rubric.map(({ rubricId, criterion, points }) => ({ rubricId, criterion, points })),
  }
}

/** 객관식 문항을 API 응답 형태로. reveal=true(제출 후)일 때만 정답·해설을 넣는다 */
export function mcqToQuestion(q: BankMcq, reveal: boolean): McqQuestion {
  return {
    id: q.id,
    questionType: 'mcq',
    unitId: q.unitId,
    unitTitle: unitTitle(q.unitId),
    prompt: q.prompt,
    difficulty: q.difficulty,
    maxScore: 1,
    sourceRefs: q.sourceRefs,
    choices: q.choices,
    ...(reveal ? { correctChoice: q.correctChoice, explanation: q.explanation } : {}),
  }
}

export const toQuestion = (q: BankQuestion, reveal: boolean): Question => (q.questionType === 'mcq' ? mcqToQuestion(q, reveal) : essayToQuestion(q))

function sentences(answer: string) {
  return answer
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function findSentence(answer: string, keywords: string[]) {
  const lower = keywords.map((k) => k.toLowerCase())
  return sentences(answer).find((s) => lower.some((k) => s.toLowerCase().includes(k)))
}

function unitSource(unitId: string) {
  const unit = UNITS.find((u) => u.id === unitId)!
  const sec = [...unit.sections].reverse().find((s) => s.source)
  return sec?.source ? `${sec.source.title} (${sec.source.docId} v${sec.source.docVersion}) · ${unit.title}` : unit.title
}

export function gradeStrict(e: BankEssay, answer: string): GradedItem[] {
  const unitId = e.unitId
  return e.rubric.map((r) => {
    const sentence = findSentence(answer, r.strict)
    return {
      rubricId: r.rubricId,
      criterion: r.criterion,
      points: r.points,
      earned: sentence ? r.points : 0,
      rationale: sentence
        ? `채점 기준의 핵심 내용을 답안에서 확인했습니다.`
        : `채점 기준에 해당하는 핵심 용어(${r.strict.slice(0, 2).join(', ')})를 답안에서 찾지 못했습니다.`,
      evidence: { answerSentence: sentence, source: unitSource(unitId) },
    }
  })
}

export function reviewLenient(e: BankEssay, answer: string, original: GradedItem[]) {
  const unitId = e.unitId
  const items: AiReviewItem[] = e.rubric.map((r) => {
    const orig = original.find((o) => o.rubricId === r.rubricId)
    const sentence = findSentence(answer, r.lenient)
    const suggested = sentence ? r.points : 0
    return {
      rubricId: r.rubricId,
      criterion: r.criterion,
      points: r.points,
      originalEarned: orig?.earned ?? 0,
      suggestedEarned: suggested,
      matchedSentence: sentence,
      source: unitSource(unitId),
      rationale:
        suggested > (orig?.earned ?? 0)
          ? '채점 기준은 원리를 묻고 특정 용어를 요구하지 않습니다. 답안 문장이 학습 자료의 같은 원리를 설명합니다.'
          : suggested === (orig?.earned ?? 0) && suggested === r.points
            ? '최초 채점과 같이 기준을 충족합니다.'
            : '학습 자료와 대조해도 기준에 해당하는 설명을 찾지 못했습니다.',
    }
  })
  const suggestedScore = items.reduce((s, i) => s + i.suggestedEarned, 0)
  return { items, suggestedScore }
}
