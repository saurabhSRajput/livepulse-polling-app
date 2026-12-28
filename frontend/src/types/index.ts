export interface User {
  id: string
  name: string
  email: string
  createdAt: string
}

export interface AuthResponse {
  token: string
  user: User
}

export interface PollOption {
  id: string
  text: string
  votes: number
}

export interface Poll {
  id: string
  slug?: string
  creatorId: string
  title: string
  description?: string
  options: PollOption[]
  totalVotes: number
  isOpen: boolean
  expiresAt?: string
  createdAt: string
  updatedAt: string
}

export interface PollDetailResponse {
  poll: Poll
  hasVoted: boolean
  activeViewers: number
  isExpired: boolean
}

export interface VoteResponse {
  poll: Poll
  hasVoted: boolean
  votedOptionId: string
}

export type RealtimeEventType = 'vote_update' | 'viewer_count' | 'poll_status' | 'poll_deleted'

export interface RealtimeEvent {
  type: RealtimeEventType
  pollId: string
  options?: PollOption[]
  totalVotes?: number
  activeViewers?: number
  isOpen?: boolean
  timestamp: string
}

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
