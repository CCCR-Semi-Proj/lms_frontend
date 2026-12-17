import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, Upload } from 'lucide-react'
import { useState } from 'react'
import { adminApi } from '@/api/endpoints'
import type { ContentStatus } from '@/api/types'
import { Badge, Button, Card, ErrorBox, Input, Label, PageHeader, Select, Spinner, Table, Td } from '@/components/ui'
import { dateTime } from '@/lib/format'

const STATUS: Record<ContentStatus, [string, 'gray' | 'blue' | 'green' | 'red']> = {
  uploaded: ['업로드됨', 'gray'],
  processing: ['처리 중', 'blue'],
  completed: ['임베딩 완료', 'green'],
  failed: ['실패', 'red'],
}

export function ContentsPage() {
  const qc = useQueryClient()
  const units = useQuery({ queryKey: ['admin', 'units'], queryFn: adminApi.units })
  const docs = useQuery({
    queryKey: ['admin', 'contents'],
    queryFn: adminApi.contents,
    refetchInterval: (q) => (q.state.data?.some((d) => d.status === 'processing') ? 1500 : false),
  })
  const [file, setFile] = useState('')
  const [title, setTitle] = useState('')
  const [unitId, setUnitId] = useState('')

  const upload = useMutation({
    mutationFn: () => adminApi.upload({ fileName: file, title, unitId }),
    onSuccess: () => {
      setFile('')
      setTitle('')
      qc.invalidateQueries({ queryKey: ['admin', 'contents'] })
    },
  })
  const reprocess = useMutation({
    mutationFn: adminApi.reprocess,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'contents'] }),
  })
  const editUnit = useMutation({
    mutationFn: ({ id, t }: { id: string; t: string }) => adminApi.updateUnit(id, { title: t }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'units'] }),
  })

  return (
    <>
      <PageHeader title="콘텐츠 관리" desc="S3에 업로드하면 Lambda가 전처리·임베딩을 시작합니다. (doc_id, version, chunk_no) 기준으로 저장해 재처리해도 청크가 중복되지 않습니다." />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card title="문서와 임베딩 상태" bodyClassName="p-0" actions={<Button size="sm" variant="ghost" onClick={() => docs.refetch()}><RefreshCw className="size-3.5" /></Button>}>
          {docs.isLoading ? <Spinner /> : (
            <Table head={['문서', '단원', '버전', '상태', '청크', '중복', '시도', '갱신', '']}>
              {docs.data?.map((d) => (
                <tr key={`${d.docId}-${d.version}`}>
                  <Td>
                    <div className="font-medium">{d.title}</div>
                    <div className="font-mono text-[10px] text-slate-400">{d.s3Key}</div>
                    {d.error && <div className="mt-1 text-xs text-rose-600">{d.error}</div>}
                  </Td>
                  <Td className="text-xs">{d.unitTitle}</Td>
                  <Td>v{d.version}</Td>
                  <Td><Badge tone={STATUS[d.status][1]}>{STATUS[d.status][0]}</Badge></Td>
                  <Td>{d.chunkCount}</Td>
                  <Td>{d.duplicateChunks}</Td>
                  <Td>{d.attempts}</Td>
                  <Td className="whitespace-nowrap text-xs text-slate-500">{dateTime(d.updatedAt)}</Td>
                  <Td>
                    <Button size="sm" variant={d.status === 'failed' ? 'primary' : 'secondary'} disabled={d.status === 'processing'} onClick={() => reprocess.mutate(d.docId)}>
                      재처리
                    </Button>
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          <ErrorBox error={reprocess.error} className="m-3" />
        </Card>

        <div className="space-y-4">
          <Card title={<span className="flex items-center gap-1.5"><Upload className="size-4" /> 자료 업로드</span>}>
            <div className="space-y-3">
              <div>
                <Label>파일</Label>
                <Input type="file" onChange={(e) => setFile(e.target.files?.[0]?.name ?? '')} />
                <p className="mt-1 text-[11px] text-slate-400">목 모드: 파일 이름만 전송합니다. 이름에 "fail"이 있으면 처리 실패를 재현합니다.</p>
              </div>
              <div>
                <Label>제목</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div>
                <Label>단원</Label>
                <Select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                  <option value="">선택</option>
                  {units.data?.map((u) => <option key={u.id} value={u.id}>[{u.courseId}] {u.order}. {u.title}</option>)}
                </Select>
              </div>
              <ErrorBox error={upload.error} />
              <Button className="w-full" disabled={!file || !unitId} loading={upload.isPending} onClick={() => upload.mutate()}>
                업로드
              </Button>
            </div>
          </Card>
          <Card title="단원">
            <div className="space-y-2">
              {units.data?.map((u) => (
                <div key={u.id} className="flex items-center gap-2 text-sm">
                  <span className="w-12 shrink-0 text-xs text-slate-400">{u.courseId}-{u.order}</span>
                  <input
                    defaultValue={u.title}
                    onBlur={(e) => e.target.value !== u.title && editUnit.mutate({ id: u.id, t: e.target.value })}
                    className="min-w-0 flex-1 rounded border border-transparent px-1 py-0.5 hover:border-slate-200 focus:border-brand-500 focus:outline-none"
                  />
                  <span className="text-[11px] text-slate-400">문서 {u.docCount}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </>
  )
}
