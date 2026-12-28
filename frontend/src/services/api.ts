import type {
  AuthResponse,
  Poll,
  PollDetailResponse,
  User,
  VoteResponse,
} from '../types'

const rawBase = (import.meta.env.VITE_API_URL as string | undefined) || '/api'
export const API_BASE_URL = rawBase.replace(/\/+$/, '')

export function buildWebSocketUrl(pollId: string): string {
  if (API_BASE_URL.startsWith('http://') || API_BASE_URL.startsWith('https://')) {
    const wsBase = API_BASE_URL.replace(/^http/, 'ws')
    return `${wsBase}/polls/${pollId}/live`
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${window.location.host}${API_BASE_URL}/polls/${pollId}/live`
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status)
  }
  return data as T
}

export const api = {
  register: (name: string, email: string, password: string) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),

  login: (email: string, password: string) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: (token: string) => request<{ user: User }>('/auth/me', {}, token),

  createPoll: (
    payload: {
      title: string
      description?: string
      options: string[]
      expiresAt?: string | null
    },
    token: string
  ) =>
    request<{ poll: Poll }>(
      '/polls',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token
    ),

  getMyPolls: (token: string) => request<{ polls: Poll[] }>('/my-polls', {}, token),

  getPoll: (pollId: string) => request<PollDetailResponse>(`/polls/${pollId}`),

  vote: (pollId: string, optionId: string) =>
    request<VoteResponse>(`/polls/${pollId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionId }),
    }),

  updatePollStatus: (pollId: string, isOpen: boolean, token: string) =>
    request<{ poll: Poll }>(
      `/polls/${pollId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ isOpen }),
      },
      token
    ),

  deletePoll: (pollId: string, token: string) =>
    request<{ deleted: boolean; id: string }>(
      `/polls/${pollId}`,
      { method: 'DELETE' },
      token
    ),
}
