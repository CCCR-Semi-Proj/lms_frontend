import { clsx } from 'clsx'
import { Loader2, Info } from 'lucide-react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { ApiError } from '@/api/client'
import { errorMessage } from '@/lib/query'

export const cn = clsx

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/50',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:text-slate-400',
  ghost: 'text-slate-600 hover:bg-slate-100',
  danger: 'bg-rose-600 text-white hover:bg-rose-700 disabled:bg-rose-600/50',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-emerald-600/50',
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:cursor-not-allowed',
        size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm',
        variants[variant],
        className,
      )}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  )
}

export function Card({ title, actions, children, className, bodyClassName }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn('rounded-xl border border-slate-200 bg-white shadow-sm', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={cn('p-4', bodyClassName)}>{children}</div>
    </section>
  )
}

type Tone = 'gray' | 'blue' | 'green' | 'amber' | 'red' | 'violet'
const tones: Record<Tone, string> = {
  gray: 'bg-slate-100 text-slate-600 ring-slate-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-rose-50 text-rose-700 ring-rose-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
}
export function Badge({ tone = 'gray', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset', tones[tone], className)}>{children}</span>
}

const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-slate-50'
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cn(field, p.className)} />
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cn(field, 'resize-y', p.className)} />
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cn(field, 'pr-8', p.className)} />

export function Label({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="mb-1 block text-xs font-medium text-slate-600">
      {children} {hint && <span className="font-normal text-slate-400">{hint}</span>}
    </label>
  )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className="flex gap-1 border-b border-slate-200">
      {items.map((it) => (
        <button
          key={it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
            value === it.value ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700',
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  )
}

export function Spinner({ label = '불러오는 중…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
      <Loader2 className="size-4 animate-spin" /> {label}
    </div>
  )
}

export function ErrorBox({ error, className }: { error: unknown; className?: string }) {
  if (!error) return null
  return (
    <div className={cn('rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700', className)}>
      {errorMessage(error)}
      {error instanceof ApiError && error.requestId && <div className="mt-0.5 font-mono text-[10px] text-rose-400">문의 시 참조 코드: {error.requestId}</div>}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-400">{children}</div>
}

/**
 * 필요할 때만 읽는 설명. 정보 아이콘에 마우스를 올리거나 키보드로 포커스하면 말풍선으로 보인다.
 * 화면에 상시 두기에는 길지만 지우면 안 되는 안내(규칙, 범위, 계산 방식)에 쓴다.
 */
export function InfoTip({ children, label = '설명 보기', className, align = 'left' }: { children: ReactNode; label?: string; className?: string; align?: 'left' | 'right' }) {
  return (
    <span className={cn('group relative inline-flex align-middle', className)}>
      <button type="button" aria-label={label} className="rounded-full p-0.5 text-slate-400 hover:text-brand-600 focus:text-brand-600 focus:outline-none">
        <Info className="size-4" />
      </button>
      <span
        role="tooltip"
        className={cn(
          'invisible absolute top-full z-30 mt-1 w-72 rounded-lg bg-slate-900 px-3 py-2 text-xs font-normal leading-relaxed text-white opacity-0 shadow-lg transition group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100',
          align === 'left' ? 'left-0' : 'right-0',
        )}
      >
        {children}
      </span>
    </span>
  )
}

export function PageHeader({ title, desc, info, actions }: { title: ReactNode; desc?: ReactNode; info?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-1.5 text-xl font-bold text-slate-900">{title}{info && <InfoTip>{info}</InfoTip>}</h1>
        {desc && <p className="mt-1 text-sm text-slate-500">{desc}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'red' | 'green' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={cn('mt-1 text-2xl font-bold', tone === 'red' ? 'text-rose-600' : tone === 'green' ? 'text-emerald-600' : 'text-slate-900')}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-400">{sub}</div>}
    </div>
  )
}

/** 사용자가 문의할 때 말하는 접수번호. 내부 추적 ID(thread_id 등)는 사용자 화면에 두지 않는다 */
export function ReceiptNo({ id, className }: { id: string; className?: string }) {
  return <span className={cn('font-mono text-[11px] text-slate-400', className)}>접수번호 {id}</span>
}

export function ProgressBar({ value, tone = 'brand' }: { value: number; tone?: 'brand' | 'green' | 'amber' | 'red' }) {
  const color = { brand: 'bg-brand-500', green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-rose-500' }[tone]
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={cn('h-full rounded-full transition-all', color)} style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }} />
    </div>
  )
}

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs text-slate-500">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  )
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cn('px-3 py-2 align-top', className)}>{children}</td>

export function Modal({ open, onClose, title, children, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: string }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      {/* 화면보다 길어지지 않게 높이를 제한하고, 제목은 고정한 채 본문만 스크롤한다 */}
      <div className={cn('flex max-h-[calc(100dvh-2rem)] w-full flex-col rounded-xl bg-white shadow-xl', width)} onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-3">
          <h3 className="font-semibold">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            ✕
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  )
}

/** 마크다운 렌더 (GFM: 표·취소선·체크리스트). 원본 HTML은 렌더하지 않는다 */
export const proseComponents: Components = {
  h1: ({ children }) => <h3 className="pt-3 text-lg font-semibold text-slate-900">{children}</h3>,
  h2: ({ children }) => <h4 className="pt-2 text-base font-semibold text-slate-900">{children}</h4>,
  h3: ({ children }) => <h5 className="pt-1 text-[15px] font-semibold text-slate-900">{children}</h5>,
  h4: ({ children }) => <h5 className="pt-1 text-[15px] font-semibold text-slate-900">{children}</h5>,
  ul: ({ children }) => <ul className="list-disc space-y-1 pl-6 marker:text-brand-500">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-1 pl-6 marker:text-slate-500">{children}</ol>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand-600 underline underline-offset-2 hover:text-brand-700">
      {children}
    </a>
  ),
  blockquote: ({ children }) => <blockquote className="border-l-4 border-slate-200 pl-3 text-slate-600">{children}</blockquote>,
  pre: ({ children }) => <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-[13px] leading-6 text-slate-100">{children}</pre>,
  code: ({ className, children }) =>
    className ? (
      <code className={className}>{children}</code>
    ) : (
      <code className="rounded bg-slate-100 px-1 py-0.5 text-[13px] text-slate-800">{children}</code>
    ),
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border border-slate-200 bg-slate-50 px-3 py-1.5 text-left font-semibold text-slate-900">{children}</th>,
  td: ({ children }) => <td className="border border-slate-200 px-3 py-1.5">{children}</td>,
  hr: () => <hr className="border-slate-200" />,
}

export function Prose({ text }: { text: string }) {
  return (
    <div className="space-y-2 text-[15px] leading-7 text-slate-700">
      <Markdown remarkPlugins={[remarkGfm]} components={proseComponents}>
        {text}
      </Markdown>
    </div>
  )
}
