export type Habit = { id: number; name: string; mode: 'once' | 'multiple'; polarity: 'positive' | 'negative'; archived_at: string | null; effective_target: number; tracking_start: string }
export type Card = { habit: Habit; today_count: number; target: number; current_streak: number; success: boolean }
export type Dashboard = { date: string; timezone: string; week_start?: string; habits: Card[] }

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch('/api/v1' + path, options)
  if (response.status === 204) return undefined as T
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Could not reach the habit tracker. Check that the backend is running.')
  }
  const data = await response.json()
  if (!response.ok) {
    const detail = Array.isArray(data.detail)
      ? data.detail.slice(0, 3).map((issue: { loc?: string[]; msg?: string }) => (issue.loc?.slice(1).join('.') || 'Request') + ': ' + issue.msg).join('; ')
      : data.detail
    throw new Error(typeof detail === 'string' ? detail : 'Request failed (' + response.status + ')')
  }
  return data
}

export function write<T = unknown>(path: string, method: string, body?: object) {
  return api<T>(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
}
