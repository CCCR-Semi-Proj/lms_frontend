import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/api/client'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      refetchOnWindowFocus: true,
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
})

export function errorMessage(e: unknown) {
  if (e instanceof ApiError) return `${e.message} (${e.code}, ${e.status})`
  return e instanceof Error ? e.message : String(e)
}
