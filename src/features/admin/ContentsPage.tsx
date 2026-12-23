import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileJson, FolderPlus, Plus, RefreshCw, Upload } from 'lucide-react'
import { useState } from 'react'
import { adminApi } from '@/api/endpoints'
import type { AdminUnit, ContentDocument, ContentStatus, Course, ImportSectionsRequest } from '@/api/types'
import { Badge, Button, Card, cn, ErrorBox, Input, Label, Modal, PageHeader, Prose, Select, Spinner, Table, Td, Textarea } from '@/components/ui'
import { dateTime } from '@/lib/format'

const STATUS: Record<ContentStatus, [string, 'gray' | 'blue' | 'green' | 'red']> = {
  uploaded: ['업로드됨', 'gray'],
  pending: ['처리 대기', 'gray'],
  processing: ['처리 중', 'blue'],
  completed: ['임베딩 완료', 'green'],
  failed: ['실패', 'red'],
}

// 서버가 받는 파일 크기 상한(10 MiB). Markdown 본문 길이(50만 자)는 서버가 검사한다.
const MAX_FILE_BYTES = 10 * 1024 * 1024

const KIND: Record<string, string> = { lesson: '강의', lab: '실습', reference: '참고' }

const IMPORT_SAMPLE = JSON.stringify(
  {
    sections: [
      { key: 'subnet-routing', title: '서브넷과 라우팅', kind: 'lesson', body: '## 서브넷\n퍼블릭 서브넷은 인터넷 게이트웨이로 가는 경로가 있다.\n\n| 구분 | 설명 |\n| --- | --- |\n| 퍼블릭 | IGW 경로 있음 |\n| 프라이빗 | IGW 경로 없음 |' },
      { key: 'sg-lab', title: '실습: 보안 그룹', kind: 'lab', body: '## 실습\n1. 보안 그룹을 만든다.\n2. 인바운드 규칙을 추가한다.' },
    ],
  },
  null,
  2,
)

type Tab = 'sections' | 'questions' | 'docs'

export function ContentsPage() {
  const units = useQuery({ queryKey: ['admin', 'units'], queryFn: adminApi.units })
  const courses = useQuery({ queryKey: ['admin', 'courses'], queryFn: adminApi.courses })
  const docs = useQuery({
    queryKey: ['admin', 'contents'],
    queryFn: adminApi.contents,
    refetchInterval: (q) => (q.state.data?.some((d) => d.status === 'processing') ? 1500 : false),
  })

  const [selected, setSelected] = useState<string>('')
  const [tab, setTab] = useState<Tab>('sections')
  const [creating, setCreating] = useState(false)
  const unit = units.data?.find((u) => u.id === selected) ?? units.data?.[0]

  const docsOf = (unitId: string) => docs.data?.filter((d) => d.unitId === unitId) ?? []
  const courseIds = [...new Set(units.data?.map((u) => u.courseId))]

  return (
    <>
      <PageHeader title="콘텐츠 관리" desc="단원을 고르면 그 단원의 섹션(학습 화면용)과 문서(튜터 근거용)를 따로 관리합니다. 섹션은 임베딩하지 않고, 문서만 임베딩합니다." />
      {units.isLoading ? <Spinner /> : (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div className="space-y-4">
            <Card title="단원" bodyClassName="p-2" actions={<Button size="sm" variant="secondary" onClick={() => setCreating((v) => !v)}><Plus className="size-3.5" /> 새 단원</Button>}>
              {courseIds.map((courseId) => (
                <div key={courseId} className="mb-2 last:mb-0">
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{courseId}</div>
                  {units.data?.filter((u) => u.courseId === courseId).map((u) => {
                    const ds = docsOf(u.id)
                    const failed = ds.filter((d) => d.status === 'failed').length
                    const processing = ds.filter((d) => d.status === 'processing').length
                    return (
                      <button
                        key={u.id}
                        onClick={() => { setSelected(u.id); setCreating(false) }}
                        className={cn('flex w-full flex-col items-start gap-0.5 rounded-lg px-2 py-2 text-left', unit?.id === u.id && !creating ? 'bg-brand-50 ring-1 ring-inset ring-brand-500' : 'hover:bg-slate-200')}
                      >
                        <span className="text-sm font-medium text-slate-800">{u.sortOrder}. {u.title}</span>
                        <span className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                          섹션 {u.sectionCount} · 문서 {u.docCount}
                          {!u.isActive && <Badge tone="gray">비활성</Badge>}
                          {failed > 0 && <Badge tone="red">실패 {failed}</Badge>}
                          {processing > 0 && <Badge tone="blue">처리 중 {processing}</Badge>}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </Card>
          </div>

          <div className="min-w-0 space-y-4">
            {creating ? (
              <CreateUnit courses={courses.data ?? []} coursesLoading={courses.isLoading} coursesError={courses.error} units={units.data ?? []} onCreated={(u) => { setSelected(u.id); setTab('sections'); setCreating(false) }} />
            ) : unit ? (
              <>
                <UnitHeader unit={unit} />
                <div className="flex gap-1 border-b border-slate-200">
                  {([['sections', `섹션 (${unit.sectionCount})`], ['questions', `단원 문제 (${unit.questionCount})`], ['docs', `문서 (${unit.docCount})`]] as const).map(([k, label]) => (
                    <button
                      key={k}
                      onClick={() => setTab(k)}
                      className={cn('-mb-px border-b-2 px-4 py-2 text-sm font-medium', tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700')}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {tab === 'sections' ? <SectionsTab key={unit.id} unit={unit} /> : tab === 'questions' ? <QuestionsTab key={unit.id} unit={unit} /> : <DocsTab key={unit.id} unit={unit} docs={docsOf(unit.id)} loading={docs.isLoading} onRefresh={() => docs.refetch()} />}
              </>
            ) : (
              <Card>단원이 없습니다. "새 단원"으로 만드세요.</Card>
            )}
          </div>
        </div>
      )}
    </>
  )
}

function UnitHeader({ unit }: { unit: AdminUnit }) {
  const qc = useQueryClient()
  const edit = useMutation({
    mutationFn: (body: { title?: string; summary?: string }) => adminApi.updateUnit(unit.id, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'units'] }),
  })
  const deactivate = useMutation({
    mutationFn: () => adminApi.deactivateUnit(unit.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'units'] }),
  })
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <span>{unit.courseId} · {unit.sortOrder}단원</span>
        <span className="font-mono">{unit.id}</span>
        <Badge tone={unit.isActive ? 'green' : 'gray'}>{unit.isActive ? '활성' : '비활성'}</Badge>
      </div>
      <input
        key={`t-${unit.id}-${unit.title}`}
        defaultValue={unit.title}
        onBlur={(e) => e.target.value.trim() && e.target.value !== unit.title && edit.mutate({ title: e.target.value })}
        className="mt-1 w-full rounded border border-transparent px-1 py-0.5 text-lg font-bold text-slate-900 hover:border-slate-200 focus:border-brand-500 focus:outline-none"
      />
      <input
        key={`s-${unit.id}-${unit.summary}`}
        defaultValue={unit.summary}
        placeholder="단원 요약"
        onBlur={(e) => e.target.value !== unit.summary && edit.mutate({ summary: e.target.value })}
        className="w-full rounded border border-transparent px-1 py-0.5 text-sm text-slate-600 hover:border-slate-200 focus:border-brand-500 focus:outline-none"
      />
      <ErrorBox error={edit.error} className="mt-2" />
      <ErrorBox error={deactivate.error} className="mt-2" />
      {unit.isActive && <Button size="sm" variant="secondary" className="mt-3" loading={deactivate.isPending} onClick={() => {
        if (window.confirm('이 단원을 비활성화할까요? 학습과 새 출제에서 제외되지만 기존 이력과 진행 중인 시험은 유지됩니다.')) deactivate.mutate()
      }}>단원 삭제</Button>}
    </Card>
  )
}

function CreateUnit({ courses, coursesLoading, coursesError, units, onCreated }: {
  courses: Course[]
  coursesLoading: boolean
  coursesError: unknown
  units: AdminUnit[]
  onCreated: (u: AdminUnit) => void
}) {
  const qc = useQueryClient()
  const [selectedCourseId, setCourseId] = useState('')
  const courseId = selectedCourseId || courses[0]?.id || ''
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const nextOrder = units.filter((u) => u.courseId === courseId).reduce((m, u) => Math.max(m, u.sortOrder), 0) + 1
  const create = useMutation({
    mutationFn: () => adminApi.createUnit({ courseId, title, summary: summary || undefined, sortOrder: nextOrder }),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ['admin', 'units'] })
      onCreated(u)
    },
  })
  return (
    <Card title={<span className="flex items-center gap-1.5"><FolderPlus className="size-4" /> 새 단원</span>}>
      <div className="max-w-md space-y-3">
        <div>
          <Label>과목</Label>
          <Select value={courseId} disabled={coursesLoading || !!coursesError || !courses.length} onChange={(e) => setCourseId(e.target.value)}>
            {!courses.length && <option value="">{coursesLoading ? '과목을 불러오는 중' : '등록된 과목이 없습니다'}</option>}
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </Select>
          <ErrorBox error={coursesError} className="mt-2" />
        </div>
        <div>
          <Label>제목</Label>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <Label>요약</Label>
          <Input value={summary} onChange={(e) => setSummary(e.target.value)} />
        </div>
        <p className="text-[11px] text-slate-400">표시 순서는 {nextOrder}번째로 자동 지정됩니다. 목 모드에서는 새로고침하면 사라집니다.</p>
        <ErrorBox error={create.error} />
        <Button disabled={!courseId || !title.trim()} loading={create.isPending} onClick={() => create.mutate()}>단원 만들기</Button>
      </div>
    </Card>
  )
}

function SectionsTab({ unit }: { unit: AdminUnit }) {
  const qc = useQueryClient()
  const sections = useQuery({ queryKey: ['admin', 'sections', unit.id], queryFn: () => adminApi.unitSections(unit.id) })
  const [preview, setPreview] = useState('')
  const [open, setOpen] = useState(false)
  const [json, setJson] = useState('')
  const [parseError, setParseError] = useState('')

  const importSections = useMutation({
    mutationFn: (req: ImportSectionsRequest) => adminApi.importSections(unit.id, req),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'units'] })
      qc.invalidateQueries({ queryKey: ['admin', 'sections', unit.id] })
    },
  })
  const run = () => {
    setParseError('')
    importSections.reset()
    try {
      importSections.mutate(JSON.parse(json) as ImportSectionsRequest)
    } catch {
      setParseError('JSON 형식이 올바르지 않습니다.')
    }
  }
  const shown = sections.data?.find((s) => s.id === preview)

  return (
    <div className="space-y-4">
      <Modal open={open} onClose={() => setOpen(false)} title={<span className="flex items-center gap-1.5"><FileJson className="size-4" /> 섹션 일괄 등록 (JSON) · {unit.title}</span>} width="max-w-2xl">
        <div className="max-h-[70vh] space-y-3 overflow-y-auto">
          <div className="flex items-center justify-between">
            <Label>JSON 파일 또는 붙여넣기</Label>
            <button type="button" className="text-[11px] text-brand-600 hover:underline" onClick={() => setJson(IMPORT_SAMPLE)}>예시 넣기</button>
          </div>
          <Input type="file" accept=".json,application/json" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setJson(await f.text()) }} />
          <Textarea rows={12} value={json} onChange={(e) => setJson(e.target.value)} className="font-mono text-xs" placeholder='{ "sections": [{ "key", "title", "kind", "body" }] }' />
          <p className="text-[11px] text-slate-400">같은 key는 수정, 새 key는 추가합니다. 삭제는 하지 않습니다. 섹션은 학습 화면용이며 문서·임베딩과 무관합니다.</p>
          {parseError && <p className="text-xs text-rose-600">{parseError}</p>}
          <ErrorBox error={importSections.error} />
          {importSections.data && <p className="text-xs text-emerald-700">추가 {importSections.data.created}개, 수정 {importSections.data.updated}개를 반영했습니다.</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>닫기</Button>
            <Button disabled={!json.trim()} loading={importSections.isPending} onClick={run}>섹션 등록</Button>
          </div>
        </div>
      </Modal>

      <Card
        title="섹션 목록"
        bodyClassName="p-0"
        actions={<Button size="sm" variant="secondary" onClick={() => { importSections.reset(); setParseError(''); setOpen(true) }}><FileJson className="size-3.5" /> JSON으로 일괄 등록</Button>}
      >
        {sections.isLoading ? <Spinner /> : sections.data?.length ? (
          <Table head={['순서', 'key', '제목', '종류', '본문']}>
            {sections.data.map((s) => (
              <tr key={s.id} onClick={() => setPreview(preview === s.id ? '' : s.id)} className={cn('cursor-pointer hover:bg-slate-50', preview === s.id && 'bg-brand-50')}>
                <Td>{s.sortOrder}</Td>
                <Td className="font-mono text-xs text-slate-500">{s.key}</Td>
                <Td className="font-medium">{s.title}</Td>
                <Td><Badge>{KIND[s.kind] ?? s.kind}</Badge></Td>
                <Td className="text-xs text-slate-500">{s.body.length.toLocaleString()}자</Td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="p-4 text-sm text-slate-500">등록된 섹션이 없습니다. "JSON으로 일괄 등록"으로 추가하세요.</p>
        )}
      </Card>

      {shown && (
        <Card title={`본문 미리보기 · ${shown.title}`} actions={<Button size="sm" variant="ghost" onClick={() => setPreview('')}>닫기</Button>}>
          <Prose text={shown.body} />
        </Card>
      )}

    </div>
  )
}

function QuestionsTab({ unit }: { unit: AdminUnit }) {
  const qc = useQueryClient()
  const questions = useQuery({ queryKey: ['admin', 'questions', unit.id], queryFn: () => adminApi.unitQuestions(unit.id) })
  const [selectedQuestion, setSelectedQuestion] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [json, setJson] = useState('')
  const [parseError, setParseError] = useState('')
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'questions', unit.id] })
    qc.invalidateQueries({ queryKey: ['admin', 'units'] })
  }
  const importQuestions = useMutation({ mutationFn: (items: unknown[]) => adminApi.importQuestions(unit.id, items), onSuccess: refresh })
  const deactivate = useMutation({ mutationFn: (id: string) => adminApi.deactivateQuestion(unit.id, id), onSuccess: refresh })
  const sample = JSON.stringify([{ question_id: 'example-001', question_type: 'mcq', prompt: '문제를 입력하세요.', difficulty: 'easy', is_active: true, max_score: 1, explanation: '정답 해설', private_grading_material: null, choices: ['보기 1', '보기 2'], correct_choice: 1, rubric: null, source_refs: [] }], null, 2)
  function run() {
    setParseError('')
    importQuestions.reset()
    try {
      const parsed: unknown = JSON.parse(json)
      if (!Array.isArray(parsed) || parsed.length === 0) {
        setParseError('문제 객체가 담긴 비어 있지 않은 JSON 배열을 입력하세요.')
        return
      }
      importQuestions.mutate(parsed)
    } catch {
      setParseError('JSON 형식이 올바르지 않습니다.')
    }
  }
  return (
    <div className="space-y-4">
    {selectedQuestion && <QuestionDetail unitId={unit.id} questionId={selectedQuestion} onClose={() => setSelectedQuestion(null)} />}
    <Card title="문제 목록" bodyClassName="p-0" actions={<Button size="sm" variant="secondary" onClick={() => { importQuestions.reset(); setParseError(''); setOpen(true) }}><FileJson className="size-3.5" /> JSON으로 일괄 등록</Button>}>
      <div id="unit-question-list">
      <p className="px-4 pt-4 text-xs text-slate-500">활성 문제만 새 단원 문제와 모의시험에 출제됩니다. 삭제한 문제의 기존 풀이 이력은 유지됩니다.</p>
      <ErrorBox error={questions.error} className="m-4" />
      <ErrorBox error={deactivate.error} className="m-4" />
      {questions.isLoading ? <Spinner /> : questions.data?.length ? (
        <ul className="divide-y divide-slate-100 mt-3">
          {questions.data.map((question) => (
            <li key={question.id} className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50">
              <button type="button" onClick={() => setSelectedQuestion(question.id)} className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-brand-500" aria-label={`${question.prompt} 상세 보기`}>
                <span className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><span className="font-mono">{question.id}</span><Badge>{question.questionType === 'mcq' ? '객관식' : '서술형'}</Badge><Badge tone={question.isActive ? 'green' : 'gray'}>{question.isActive ? '활성' : '비활성'}</Badge><span>{question.difficulty ?? '난이도 미설정'} · {question.maxScore}점</span></span>
                <span className="mt-2 block line-clamp-2 text-sm font-medium text-slate-800">{question.prompt}</span>
              </button>
              {question.isActive && <Button size="sm" variant="secondary" disabled={deactivate.isPending} onClick={() => {
                if (window.confirm('이 문제를 비활성화할까요? 새 문제에서는 제외되며 기존 풀이 이력은 유지됩니다.')) deactivate.mutate(question.id)
              }}>삭제</Button>}
            </li>
          ))}
        </ul>
      ) : !questions.error && <p className="p-4 text-sm text-slate-500">등록된 문제가 없습니다.</p>}
      </div>
    </Card>
    <Modal open={open} onClose={() => setOpen(false)} title={<span className="flex items-center gap-1.5"><FileJson className="size-4" /> 단원 문제 일괄 등록 (JSON) · {unit.title}</span>} width="max-w-2xl">
      <div className="max-h-[70vh] space-y-3 overflow-y-auto">
        <div className="flex items-center justify-between"><Label>JSON 파일 또는 붙여넣기</Label><button type="button" className="text-xs text-brand-600 hover:underline" onClick={() => setJson(sample)}>예시 넣기</button></div>
        <Input type="file" accept=".json,application/json" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { try { setJson(await file.text()); setParseError('') } catch { setParseError('파일을 읽지 못했습니다.') } } }} />
        <Textarea rows={12} value={json} onChange={(e) => setJson(e.target.value)} className="font-mono text-xs" placeholder={sample} />
        <p className="text-xs text-slate-500">문제 ID는 전체 단원에서 고유해야 합니다. 기존 ID가 있으면 전체 등록이 취소됩니다. 객관식 정답 번호는 0부터 시작합니다. 활성 객관식은 모의시험에도 출제될 수 있습니다.</p>
        {parseError && <p className="text-xs text-rose-600">{parseError}</p>}
        <ErrorBox error={importQuestions.error} />
        {importQuestions.data && <p className="text-xs text-emerald-700">문제 {importQuestions.data.created}개를 등록했습니다.</p>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>닫기</Button><Button disabled={!json.trim()} loading={importQuestions.isPending} onClick={run}>문제 등록</Button></div>
      </div>
    </Modal>
    </div>
  )
}

function QuestionDetail({ unitId, questionId, onClose }: { unitId: string; questionId: string; onClose: () => void }) {
  const detail = useQuery({ queryKey: ['admin', 'question', unitId, questionId], queryFn: () => adminApi.unitQuestion(unitId, questionId) })
  const q = detail.data
  return (
    <Modal open onClose={onClose} title="문제 상세" width="max-w-2xl">
      <div className="max-h-[70vh] space-y-5 overflow-y-auto pr-1">
        {detail.isLoading && <Spinner />}
        <ErrorBox error={detail.error} />
        {q && <>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><span className="font-mono">{q.id}</span><Badge>{q.questionType === 'mcq' ? '객관식' : '서술형'}</Badge><Badge tone={q.isActive ? 'green' : 'gray'}>{q.isActive ? '활성' : '비활성'}</Badge><span>{q.difficulty ?? '난이도 미설정'} · {q.maxScore}점</span></div>
          <div><h4 className="mb-2 text-xs font-semibold text-slate-500">문제</h4><p className="whitespace-pre-wrap text-sm leading-6 text-slate-900">{q.prompt}</p></div>
          {q.questionType === 'mcq' && <div><h4 className="mb-2 text-xs font-semibold text-slate-500">보기와 정답</h4><ol className="space-y-2">{q.choices?.map((choice, index) => <li key={index} className={cn('flex gap-3 rounded-lg border px-3 py-2 text-sm', index === q.correctChoice ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-slate-200 text-slate-700')}><span className="font-semibold">{index + 1}.</span><span className="flex-1 whitespace-pre-wrap">{choice}</span>{index === q.correctChoice && <Badge tone="green">정답</Badge>}</li>)}</ol></div>}
          {q.questionType === 'essay' && <div><h4 className="mb-2 text-xs font-semibold text-slate-500">채점 기준</h4>{q.rubric?.length ? <div className="space-y-2">{q.rubric.map((value, index) => {
            const row = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
            return <div key={index} className="rounded-lg border border-slate-200 p-3 text-sm"><p className="font-medium text-slate-800">{typeof row?.criterion === 'string' ? row.criterion : '채점 기준'}</p>{typeof row?.points === 'number' && <p className="mt-1 text-xs text-slate-500">배점 {row.points}점</p>}{typeof row?.acceptedAnswer === 'string' && <p className="mt-2 whitespace-pre-wrap text-slate-600">인정 답안: {row.acceptedAnswer}</p>}{Array.isArray(row?.strict) && <p className="mt-2 text-slate-600">필수 키워드: {row.strict.filter((v): v is string => typeof v === 'string').join(', ')}</p>}</div>
          })}</div> : <p className="text-sm text-slate-500">등록된 채점 기준이 없습니다.</p>}</div>}
          <div><h4 className="mb-2 text-xs font-semibold text-slate-500">해설</h4><p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-700">{q.explanation || '등록된 해설이 없습니다.'}</p></div>
        </>}
      </div>
    </Modal>
  )
}

function DocsTab({ unit, docs, loading, onRefresh }: { unit: AdminUnit; docs: ContentDocument[]; loading: boolean; onRefresh: () => void }) {
  const qc = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState('')
  const [fileKey, setFileKey] = useState(0)
  const [title, setTitle] = useState('')
  const upload = useMutation({
    mutationFn: () => adminApi.upload({ file: file!, title: title.trim() || undefined, unitId: unit.id }),
    onSuccess: () => {
      setFile(null)
      setFileKey((k) => k + 1) // 파일 입력 칸을 비운다
      setTitle('')
      qc.invalidateQueries({ queryKey: ['admin', 'contents'] })
      qc.invalidateQueries({ queryKey: ['admin', 'units'] })
    },
  })
  const reprocess = useMutation({
    mutationFn: adminApi.reprocess,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'contents'] }),
  })

  function pickFile(f: File | undefined) {
    setFile(null)
    setFileError('')
    if (!f) return
    if (!/\.(pdf|md|markdown)$/i.test(f.name)) return setFileError('.pdf, .md, .markdown 파일만 올릴 수 있습니다.')
    if (f.size === 0) return setFileError('빈 파일입니다.')
    if (f.size > MAX_FILE_BYTES) return setFileError(`파일은 10 MiB 이하여야 합니다. (현재 ${(f.size / 1024 / 1024).toFixed(1)} MiB)`)
    setFile(f)
  }

  const sorted = [...docs].sort((x, y) => Number(y.status === 'failed') - Number(x.status === 'failed'))
  const failed = docs.filter((d) => d.status === 'failed').length
  return (
    <div className="space-y-4">
      <Card
        title={<span className="flex items-center gap-2">문서와 임베딩 상태 {failed > 0 && <Badge tone="red">실패 {failed}건</Badge>}</span>}
        bodyClassName="p-0"
        actions={<Button size="sm" variant="ghost" onClick={onRefresh}><RefreshCw className="size-3.5" /></Button>}
      >
        {loading ? <Spinner /> : docs.length ? (
          <Table head={['문서', '버전', '상태', '청크', '시도', '갱신', '']}>
            {sorted.map((d) => (
              <tr key={`${d.docId}-${d.version}`} className={cn(d.status === 'failed' && 'bg-rose-50/50')}>
                <Td>
                  <div className="font-medium">{d.title}</div>
                  <div className="font-mono text-[11px] text-slate-400" title={d.s3Key}>{d.s3Key.split('/').slice(-2).join('/')}</div>
                  {d.error && (
                    <details className="mt-1 text-xs text-rose-600">
                      <summary className="cursor-pointer select-none font-medium">처리 실패 · 오류 보기</summary>
                      <p className="mt-1 whitespace-pre-wrap break-all text-rose-700">{d.error}</p>
                    </details>
                  )}
                </Td>
                <Td className="whitespace-nowrap">v{d.version}</Td>
                <Td><Badge className="whitespace-nowrap" tone={(STATUS[d.status] ?? ['gray', 'gray'])[1]}>{(STATUS[d.status] ?? [d.status])[0]}</Badge></Td>
                <Td>{d.chunkCount}</Td>
                <Td>{d.attempts}</Td>
                <Td className="whitespace-nowrap text-xs text-slate-500">{dateTime(d.updatedAt)}</Td>
                <Td>
                  <Button size="sm" className="whitespace-nowrap" variant={d.status === 'failed' ? 'primary' : 'secondary'} disabled={d.status !== 'failed'} onClick={() => reprocess.mutate(d.docId)}>재처리</Button>
                </Td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="p-4 text-sm text-slate-500">이 단원에 업로드한 문서가 없습니다.</p>
        )}
        <ErrorBox error={reprocess.error} className="m-3" />
      </Card>

      <Card title={<span className="flex items-center gap-1.5"><Upload className="size-4" /> 자료 업로드 <span className="text-xs font-normal text-slate-400">· {unit.title}</span></span>}>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
          <div>
            <DropZone key={fileKey} file={file} error={fileError} onPick={pickFile} onClear={() => { setFile(null); setFileKey((k) => k + 1) }} />
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">Markdown은 UTF-8이어야 합니다. 이미지로만 된 PDF는 텍스트를 추출하지 못해 처리에 실패합니다.</p>
          </div>
          <div className="flex flex-col gap-3">
            <div>
              <Label>제목 <span className="font-normal text-slate-400">(선택)</span></Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="비우면 파일 이름 사용" />
            </div>
            <ErrorBox error={upload.error} />
            <Button className="mt-auto w-full" disabled={!file} loading={upload.isPending} onClick={() => upload.mutate()}>업로드</Button>
          </div>
        </div>
      </Card>
    </div>
  )
}

/** 끌어다 놓거나 눌러서 고르는 파일 영역. 검증은 부모의 onPick이 한다 */
function DropZone({ file, error, onPick, onClear }: { file: File | null; error: string; onPick: (f: File | undefined) => void; onClear: () => void }) {
  const [over, setOver] = useState(false)
  return (
    <div>
      <label
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); onPick(e.dataTransfer.files?.[0]) }}
        className={cn('flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-4 py-6 text-center text-sm transition', over ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-slate-50/50 hover:border-brand-500 hover:bg-brand-50/50')}
      >
        <Upload className="size-5 text-slate-400" />
        {file ? (
          <span className="font-medium text-slate-800">{file.name} <span className="font-normal text-slate-400">· {(file.size / 1024).toFixed(file.size < 102400 ? 1 : 0)} KiB</span></span>
        ) : (
          <>
            <span className="text-slate-700">파일을 끌어다 놓거나 <span className="font-semibold text-brand-600">클릭해서 선택</span></span>
            <span className="text-[11px] text-slate-400">PDF · Markdown (.pdf .md .markdown), 최대 10 MiB</span>
          </>
        )}
        <input type="file" className="sr-only" accept=".pdf,.md,.markdown,application/pdf,text/markdown" onChange={(e) => onPick(e.target.files?.[0])} />
      </label>
      {file && <button type="button" onClick={onClear} className="mt-1 text-[11px] text-slate-400 hover:text-slate-600">선택 해제</button>}
      {error && <p className="mt-1 text-[11px] text-rose-600">{error}</p>}
    </div>
  )
}
