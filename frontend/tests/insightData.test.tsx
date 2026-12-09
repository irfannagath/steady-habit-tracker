// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { useData } from '../src/insightData'

const path = '/habits/1/stats/summary?range=30d'
const data = { total: 4 }
const response = () => Response.json(data)

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('sends one stats request when Strict Mode replays the mount effect', async () => {
  const fetchMock = vi.fn(async () => response())
  vi.stubGlobal('fetch', fetchMock)

  const { result } = renderHook(() => useData(path), { wrapper: StrictMode })

  await waitFor(() => expect(result.current.data).toEqual(data))
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/v1' + path, {
    signal: expect.objectContaining({ aborted: false }),
  })
})

it('cancels a superseded request and lets the active view retry a failure', async () => {
  const fetchMock = vi.fn<typeof fetch>()
    .mockImplementationOnce((_url, options) => new Promise((_resolve, reject) => {
      options?.signal?.addEventListener('abort', () => reject(options.signal?.reason))
    }))
    .mockResolvedValueOnce(Response.json({ detail: 'Stats unavailable' }, { status: 503 }))
    .mockResolvedValueOnce(response())
  vi.stubGlobal('fetch', fetchMock)

  const { result, rerender } = renderHook(useData, { initialProps: path, wrapper: StrictMode })
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  const firstSignal = fetchMock.mock.calls[0][1]?.signal

  rerender('/habits/1/stats/summary?range=3m')
  expect(firstSignal?.aborted).toBe(true)
  await waitFor(() => expect(result.current.error).toBe('Stats unavailable'))

  act(() => result.current.retry())
  expect(result.current.error).toBeUndefined()
  await waitFor(() => expect(result.current.data).toEqual(data))
  expect(fetchMock).toHaveBeenCalledTimes(3)
})
