import type { Chat, ChatPage, Message, MessagePage, ApiConfig } from './types'

function makeHeaders(config: ApiConfig): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (config.sessionToken) h['X-ASOC-Session'] = config.sessionToken
  return h
}

async function checkResponse(res: Response): Promise<void> {
  if (!res.ok) {
    let msg = res.statusText
    try {
      const data = await res.json()
      msg = (data.error as string) ?? msg
    } catch { /* noop */ }
    throw new Error(`${res.status}: ${msg}`)
  }
}

// ─── Chats ───────────────────────────────────────────────────────────────────

export interface ListChatsParams {
  page?: number
  limit?: number
  sort?: 'last_message_at' | 'started_at' | 'title'
  order?: 'asc' | 'desc'
}

export async function listChats(config: ApiConfig, params: ListChatsParams = {}): Promise<ChatPage> {
  const qs = new URLSearchParams()
  if (params.page !== undefined) qs.set('page', String(params.page))
  if (params.limit !== undefined) qs.set('limit', String(params.limit))
  if (params.sort) qs.set('sort', params.sort)
  if (params.order) qs.set('order', params.order)
  const url = `${config.baseUrl}/chats${qs.size ? `?${qs}` : ''}`
  const res = await fetch(url, { headers: makeHeaders(config) })
  await checkResponse(res)
  const data = await res.json()
  const items: Chat[] = (data.items ?? []).map((c: Record<string, unknown>) => ({
    id: c.id as string,
    title: (c.title as string) ?? 'New chat',
    created_at: (c.created_at as string | null) ?? null,
    last_message_at: (c.last_message_at as string | null) ?? null,
  }))
  return { total: (data.total as number) ?? 0, page: (data.page as number) ?? 1, items }
}

export async function createChat(config: ApiConfig, title?: string): Promise<Chat> {
  const res = await fetch(`${config.baseUrl}/chats`, {
    method: 'POST',
    headers: makeHeaders(config),
    body: JSON.stringify(title ? { title } : {}),
  })
  await checkResponse(res)
  const data = await res.json()
  return {
    id: data.id,
    title: data.title ?? 'New chat',
    created_at: data.created_at ?? new Date().toISOString(),
    last_message_at: null,
  }
}

export async function deleteChat(config: ApiConfig, id: string): Promise<void> {
  const res = await fetch(`${config.baseUrl}/chats/${id}`, {
    method: 'DELETE',
    headers: makeHeaders(config),
  })
  await checkResponse(res)
}

export async function updateChat(
  config: ApiConfig,
  id: string,
  title: string,
): Promise<void> {
  const res = await fetch(`${config.baseUrl}/chats/${id}`, {
    method: 'PATCH',
    headers: makeHeaders(config),
    body: JSON.stringify({ title }),
  })
  await checkResponse(res)
}

// ─── Messages ────────────────────────────────────────────────────────────────

export interface GetMessagesParams {
  page?: number
  limit?: number
  sort?: 'created_at' | 'id'
  order?: 'asc' | 'desc'
}

export async function getMessages(
  config: ApiConfig,
  chatId: string,
  params: GetMessagesParams = {},
): Promise<MessagePage> {
  const qs = new URLSearchParams()
  if (params.page !== undefined) qs.set('page', String(params.page))
  if (params.limit !== undefined) qs.set('limit', String(params.limit))
  if (params.sort) qs.set('sort', params.sort)
  if (params.order) qs.set('order', params.order)
  const url = `${config.baseUrl}/chats/${chatId}/messages${qs.size ? `?${qs}` : ''}`
  const res = await fetch(url, { headers: makeHeaders(config) })
  await checkResponse(res)
  const data = await res.json()
  const raw: Record<string, unknown>[] = data.items ?? []
  return {
    total: (data.total as number) ?? 0,
    page: (data.page as number) ?? 1,
    items: raw.map((m, i) => ({
      id: `${m.role}-${m.created_at ?? i}`,
      role: (m.role ?? 'user') as Message['role'],
      content: (m.content ?? '') as string,
      tool_name: (m.tool_name ?? null) as string | null,
      timestamp: (m.created_at ?? '') as string,
      server_id: m.id != null ? (m.id as number) : undefined,
    })),
  }
}

// ─── Turn (SSE streaming) ────────────────────────────────────────────────────

export interface TurnCallbacks {
  onRunStarted?: () => void
  onUserMessageSaved?: (id: number) => void
  onToken: (delta: string) => void
  onToolExecuting?: (tool: string) => void
  onToolResult?: (tool: string, duration: number) => void
  onToolProposed?: (tool: string, description: string, args: Record<string, unknown>) => void
  onApprovalResponded?: (action: string) => void
  onDone: (output: string) => void
  onError: (err: Error) => void
}

async function streamSSE(response: Response, callbacks: TurnCallbacks): Promise<void> {
  const reader = response.body?.getReader()
  if (!reader) {
    callbacks.onError(new Error('No response body'))
    return
  }

  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith(':')) continue
        if (!trimmed.startsWith('data: ')) continue

        let event: Record<string, unknown>
        try {
          event = JSON.parse(trimmed.slice(6))
        } catch {
          continue
        }

        switch (event.event) {
          case 'run_started':
            callbacks.onRunStarted?.()
            break
          case 'user_message_saved':
            callbacks.onUserMessageSaved?.(event.id as number)
            break
          case 'token':
            callbacks.onToken((event.delta as string) ?? '')
            break
          case 'tool_executing':
            callbacks.onToolExecuting?.(event.tool as string)
            break
          case 'tool_result':
            callbacks.onToolResult?.(event.tool as string, (event.duration as number) ?? 0)
            break
          case 'tool_proposed':
            callbacks.onToolProposed?.(
              (event.tool_name ?? event.tool) as string,
              (event.tool_description ?? event.description ?? '') as string,
              (event.args ?? {}) as Record<string, unknown>,
            )
            break
          case 'approval_responded':
            callbacks.onApprovalResponded?.(event.action as string)
            break
          case 'done':
            callbacks.onDone((event.output as string) ?? '')
            return
          case 'error':
            callbacks.onError(new Error((event.error as string) ?? 'Run failed'))
            return
        }
      }
    }
    callbacks.onDone('')
  } catch (err) {
    if ((err as Error).name === 'AbortError') return
    callbacks.onError(err instanceof Error ? err : new Error(String(err)))
  } finally {
    reader.releaseLock()
  }
}

export async function startTurn(
  config: ApiConfig,
  chatId: string,
  userMessage: string,
  callbacks: TurnCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${config.baseUrl}/turn`, {
      method: 'POST',
      headers: makeHeaders(config),
      body: JSON.stringify({ chat_id: chatId, user_message: userMessage }),
      signal,
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') return
    callbacks.onError(err instanceof Error ? err : new Error(String(err)))
    return
  }

  if (!response.ok) {
    let msg = response.statusText
    try { const data = await response.json(); msg = (data.error as string) ?? msg } catch { /* noop */ }
    callbacks.onError(new Error(`${response.status}: ${msg}`))
    return
  }

  await streamSSE(response, callbacks)
}

export async function retryTurn(
  config: ApiConfig,
  chatId: string,
  messageId: number,
  callbacks: TurnCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${config.baseUrl}/retry`, {
      method: 'POST',
      headers: makeHeaders(config),
      body: JSON.stringify({ chat_id: chatId, message_id: messageId }),
      signal,
    })
  } catch (err) {
    if ((err as Error).name === 'AbortError') return
    callbacks.onError(err instanceof Error ? err : new Error(String(err)))
    return
  }

  if (!response.ok) {
    let msg = response.statusText
    try { const data = await response.json(); msg = (data.error as string) ?? msg } catch { /* noop */ }
    callbacks.onError(new Error(`${response.status}: ${msg}`))
    return
  }

  await streamSSE(response, callbacks)
}

// ─── Decision ────────────────────────────────────────────────────────────────

export async function sendDecision(
  config: ApiConfig,
  chatId: string,
  action: 'approve' | 'reject',
): Promise<void> {
  const res = await fetch(`${config.baseUrl}/decision`, {
    method: 'POST',
    headers: makeHeaders(config),
    body: JSON.stringify({ chat_id: chatId, action }),
  })
  await checkResponse(res)
}

// ─── Cancel ──────────────────────────────────────────────────────────────────

export async function cancelRun(config: ApiConfig, chatId: string): Promise<void> {
  const res = await fetch(`${config.baseUrl}/cancel`, {
    method: 'POST',
    headers: makeHeaders(config),
    body: JSON.stringify({ chat_id: chatId }),
  })
  await checkResponse(res)
}
