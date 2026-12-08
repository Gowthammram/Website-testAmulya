import type {
  AlertOptions,
  AlertPreview,
  AlertResult,
  AppEvent,
  AuthUser,
  ChatMessage,
  ChatResponse,
  Contact,
  ContactInput,
  Health,
  LiveTrackState,
  LocationPreview,
  Resource,
  SafetyPlan,
  ThoughtResponse,
} from '../types'

const BASE = '/api'

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** FastAPI sends errors as { detail: "text" } or { detail: [ {msg: "..."} ] }. */
export function detailToMessage(detail: unknown, fallback: string): string {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0] as { msg?: string }
    if (first && typeof first.msg === 'string') return first.msg.replace(/^Value error, /, '')
  }
  return fallback
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(BASE + path, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      ...init,
    })
  } catch {
    throw new ApiError('Cannot reach the Amulya server. Is the backend running?', 0)
  }
  if (!response.ok) {
    let detail: unknown = null
    try {
      detail = (await response.json()).detail
    } catch {
      /* the server sent no JSON body */
    }
    throw new ApiError(detailToMessage(detail, 'Something went wrong. Please try again.'), response.status)
  }
  return (await response.json()) as T
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) })

export const api = {
  health: () => request<Health>('/health'),

  authMe: async () => (await request<{ user: AuthUser | null }>('/auth/me')).user,
  authRegister: async (username: string, password: string, display_name?: string) =>
    (
      await request<{ user: AuthUser }>('/auth/register', {
        method: 'POST',
        ...json({ username, password, display_name: display_name || null }),
      })
    ).user,
  authLogin: async (username: string, password: string) =>
    (
      await request<{ user: AuthUser }>('/auth/login', {
        method: 'POST',
        ...json({ username, password }),
      })
    ).user,
  authLogout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),

  chat: (message: string, history: ChatMessage[]) =>
    request<ChatResponse>('/chat', { method: 'POST', ...json({ message, history }) }),

  getContact: async () => (await request<{ contact: Contact | null }>('/contact')).contact,
  saveContact: async (input: ContactInput) =>
    (
      await request<{ contact: Contact }>('/contact', {
        method: 'PUT',
        ...json({
          name: input.name,
          phone: input.phone,
          relationship: input.relationship || null,
          consent: input.consent,
        }),
      })
    ).contact,
  deleteContact: () => request<{ contact: null }>('/contact', { method: 'DELETE' }),

  getPlan: () => request<SafetyPlan>('/safety-plan'),
  savePlan: (plan: SafetyPlan) => request<SafetyPlan>('/safety-plan', { method: 'PUT', ...json(plan) }),

  resources: async () => (await request<{ resources: Resource[] }>('/emergency/resources')).resources,
  alertPreview: (options: AlertOptions) =>
    request<AlertPreview>('/emergency/alert-preview', { method: 'POST', ...json(options) }),
  alertSend: (options: AlertOptions, confirm: boolean) =>
    request<AlertResult>('/emergency/alert-send', { method: 'POST', ...json({ ...options, confirm }) }),

  locationPreview: (latitude: number, longitude: number, accuracy_m: number) =>
    request<LocationPreview>('/location/preview', {
      method: 'POST',
      ...json({ latitude, longitude, accuracy_m }),
    }),
  locationDemoUpdate: (latitude: number, longitude: number, sequence: number) =>
    request<{ status: string }>('/location/demo-update', {
      method: 'POST',
      ...json({ latitude, longitude, sequence }),
    }),

  liveShareStart: (payload: {
    sender_name?: string
    latitude?: number
    longitude?: number
    accuracy_m?: number
  }) => request<{ token: string; active: boolean; updated_at: string }>('/location/share/start', { method: 'POST', ...json(payload) }),
  liveShareUpdate: (token: string, latitude: number, longitude: number, accuracy_m: number) =>
    request<{ active: boolean; updated_at: string }>('/location/share/update', {
      method: 'POST',
      ...json({ token, latitude, longitude, accuracy_m }),
    }),
  liveShareStop: (token: string) =>
    request<{ active: boolean }>('/location/share/stop', { method: 'POST', ...json({ token }) }),
  liveShareRead: (token: string) => request<LiveTrackState>(`/location/share/${encodeURIComponent(token)}`),

  nextThought: (exclude: string[]) =>
    request<ThoughtResponse>('/thought', {
      method: 'POST',
      ...json({ exclude }),
    }),

  events: async () => (await request<{ events: AppEvent[] }>('/events')).events,
  deleteAllData: () => request<{ deleted: boolean }>('/data', { method: 'DELETE' }),
}
