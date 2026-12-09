import { useEffect, useState } from 'react'
import { api } from './api'

export function useData<T>(path: string, revision = 0) {
  const [result, setResult] = useState<{ path: string; data?: T; error?: string }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    // Let Strict Mode clean up its first effect before starting a request.
    void Promise.resolve().then(async () => {
      if (controller.signal.aborted) return
      const data = await api<T>(path, { signal: controller.signal })
      if (!controller.signal.aborted) setResult({ path, data })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ path, error: error.message })
    })
    return () => controller.abort()
  }, [path, revision, attempt])
  return {
    data: result?.path === path ? result.data : undefined,
    error: result?.path === path ? result.error : undefined,
    retry: () => { setResult(undefined); setAttempt(value => value + 1) },
  }
}

export function rangeQuery(params: URLSearchParams) {
  const next = new URLSearchParams()
  for (const name of ['range', 'from', 'to']) {
    const value = params.get(name)
    if (value) next.set(name, value)
  }
  return next.toString()
}

export const number = (value: number | null) => value == null ? '—' : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)
export const percent = (value: number | null) => value == null ? '—' : new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 }).format(value)
export const dayLabel = (day: string) => new Date(day + 'T00:00:00Z').toLocaleDateString(undefined, { timeZone: 'UTC', dateStyle: 'medium' })
export const hourLabel = (minute: number) => String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0')
export const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export const checkInLabel = (count: number) => count > 0 ? 'Logged' : 'Unlogged'

export function meetsTarget(count: number, target: number, positive: boolean) {
  return positive ? count >= target : count <= target
}

export function dayOutcome(count: number, target: number, positive: boolean) {
  const met = meetsTarget(count, target, positive)
  if (positive) return met ? 'Goal met' : 'Below goal'
  return met ? 'Within limit' : 'Over limit'
}

export function heatLevel(count: number) {
  return Math.min(4, count)
}
