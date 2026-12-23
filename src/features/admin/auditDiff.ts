/** 감사 로그의 before/after(JSON)에서 사람이 읽을 변경 내용을 뽑는다. 화면과 분리해 둔다 */

export interface DiffLine {
  label: string
  before?: string
  after?: string
  kind: 'changed' | 'added' | 'removed'
}

const KEY_LABEL: Record<string, string> = {
  perLearnerDailyTokenLimit: '학습자별 일일 토큰 상한',
  dailyBudgetUsd: '일 예산(USD)',
  configVersion: '설정 버전',
  enabled: '사용',
  threshold: '기준값',
  thresholdValue: '기준값',
  role: '역할',
  status: '상태',
  title: '제목',
  name: '이름',
  email: '이메일',
}

type Leaf = Map<string, string>

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** 배열 항목은 순번 대신 식별 가능한 값(label/feature/id/key)으로 이름을 붙인다 */
function itemName(item: unknown, index: number): string {
  if (isObj(item)) {
    for (const k of ['label', 'feature', 'name', 'id', 'key']) if (typeof item[k] === 'string') return item[k] as string
  }
  return `#${index + 1}`
}

function flatten(v: unknown, path: string[], out: Leaf): void {
  if (Array.isArray(v)) {
    v.forEach((item, i) => flatten(item, [...path, itemName(item, i)], out))
  } else if (isObj(v)) {
    for (const [k, val] of Object.entries(v)) {
      // 항목 이름으로 이미 쓴 식별 필드는 중복되므로 건너뛴다
      if (path.length && ['label', 'feature'].includes(k) && typeof val === 'string') continue
      flatten(val, [...path, k], out)
    }
  } else {
    out.set(path.join('\u0000'), v === null ? '없음' : typeof v === 'boolean' ? (v ? '켜짐' : '꺼짐') : typeof v === 'number' ? v.toLocaleString() : String(v))
  }
}

function labelOf(key: string): string {
  const segs = key.split('\u0000').map((s) => KEY_LABEL[s] ?? s)
  // "AI 튜터 · model" → "AI 튜터 모델"
  if (segs.length > 1 && segs[segs.length - 1] === 'model') return `${segs.slice(0, -1).join(' · ')} 모델`
  return segs.join(' · ')
}

function leaves(v: unknown): Leaf {
  const out: Leaf = new Map()
  if (v !== undefined) flatten(v, [], out)
  return out
}

/** 바뀐 값만 돌려준다. 값이 같은 항목은 제외한다 */
/** 변경 내용에서 뺄 부수 필드(저장할 때마다 자동으로 올라가는 값) */
const IGNORED = new Set(['configVersion'])

export function diffAudit(before: unknown, after: unknown): DiffLine[] {
  const b = leaves(before)
  const a = leaves(after)
  for (const m of [a, b]) for (const k of [...m.keys()]) if (IGNORED.has(k.split('\u0000').pop()!)) m.delete(k)
  const lines: DiffLine[] = []
  for (const [k, v] of a) {
    if (!b.has(k)) lines.push({ label: labelOf(k), after: v, kind: 'added' })
    else if (b.get(k) !== v) lines.push({ label: labelOf(k), before: b.get(k), after: v, kind: 'changed' })
  }
  for (const [k, v] of b) if (!a.has(k)) lines.push({ label: labelOf(k), before: v, kind: 'removed' })
  return lines
}
