/**
 * 목 채점기. 실제로는 LangGraph의 채점 노드(LLM)가 같은 채점 기준으로 채점한다.
 * 최초 채점은 핵심 용어 위주(엄격), 이의신청 재평가는 같은 기준을 풀어쓴 표현까지 확인(관대)해
 * "AI가 용어 차이로 점수를 누락 → 재평가로 근거를 찾음" 흐름을 재현한다.
 */
import type { AiReviewItem, EssayQuestion, GradedItem } from '@/api/types'
import { UNITS } from '../db/content'
import type { BankQuestion } from '../db/questionBank'

/** 문제은행 문항을 API 응답 형태로. unitId = 이번에 출제한 단원 */
export function essayToQuestion(e: BankQuestion, unitId: string): EssayQuestion {
  const unit = UNITS.find((u) => u.id === unitId)!
  return {
    id: e.id,
    courseId: e.courseId,
    unitId,
    unitTitle: unit.title,
    tags: e.tags,
    prompt: e.prompt,
    maxScore: e.rubric.reduce((s, r) => s + r.points, 0),
    rubric: e.rubric.map(({ id, criterion, points }) => ({ id, criterion, points })),
  }
}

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
  const sec = unit.sections[unit.sections.length - 1]
  return `${sec.source.title} (${sec.source.docId} v${sec.source.docVersion}) · ${unit.title}`
}

export function gradeStrict(e: BankQuestion, answer: string, unitId: string): GradedItem[] {
  return e.rubric.map((r) => {
    const sentence = findSentence(answer, r.strict)
    return {
      rubricId: r.id,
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

export function reviewLenient(e: BankQuestion, answer: string, original: GradedItem[], unitId: string) {
  const items: AiReviewItem[] = e.rubric.map((r) => {
    const orig = original.find((o) => o.rubricId === r.id)
    const sentence = findSentence(answer, r.lenient)
    const suggested = sentence ? r.points : 0
    return {
      rubricId: r.id,
      criterion: r.criterion,
      points: r.points,
      originalEarned: orig?.earned ?? 0,
      suggestedEarned: suggested,
      matchedSentence: sentence,
      source: unitSource(unitId),
      reason:
        suggested > (orig?.earned ?? 0)
          ? '채점 기준은 원리를 묻고 특정 용어를 요구하지 않습니다. 답안 문장이 학습 자료의 같은 원리를 설명합니다.'
          : suggested === (orig?.earned ?? 0) && suggested === r.points
            ? '최초 채점과 같이 기준을 충족합니다.'
            : '학습 자료와 대조해도 기준에 해당하는 설명을 찾지 못했습니다.',
    }
  })
  const suggestedScore = items.reduce((s, i) => s + i.suggestedEarned, 0)
  const originalScore = original.reduce((s, i) => s + i.earned, 0)
  return {
    items,
    suggestedScore,
    summary:
      suggestedScore > originalScore
        ? `채점 기준별로 학습 자료와 답안을 대조한 결과 ${originalScore}점 → ${suggestedScore}점 정정을 제안합니다.`
        : `재평가 결과 기존 점수(${originalScore}점) 유지를 제안합니다.`,
  }
}
