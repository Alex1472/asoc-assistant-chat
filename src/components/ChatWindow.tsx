import { useEffect, useRef, useState } from 'react'
import type { Message, ApiConfig, ToolStatus, ToolProposal } from '../types'
import { getMessages, startTurn, retryTurn, sendDecision, cancelRun } from '../api'

const PAGE_SIZE = 50

interface Props {
  chatId: string | null
  config: ApiConfig
  onRename: (title: string) => void
  onFirstMessage?: (text: string) => Promise<string>
}

export function ChatWindow({ chatId, config, onRename, onFirstMessage }: Props) {
  const [messages, setMessages] = useState<Message[]>([])
  const [msgPage, setMsgPage] = useState(1)
  const [msgTotal, setMsgTotal] = useState(0)
  const [input, setInput] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [streamingContent, setStreamingContent] = useState('')
  const [toolStatuses, setToolStatuses] = useState<ToolStatus[]>([])
  const [pendingTool, setPendingTool] = useState<ToolProposal | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const renamedRef = useRef(false)
  const pinBottomRef = useRef(true)
  const selfCreatedRef = useRef(false)
  const resolvedChatIdRef = useRef<string | null>(chatId)

  useEffect(() => {
    resolvedChatIdRef.current = chatId

    if (chatId === null) {
      setLoading(false)
      return
    }

    if (selfCreatedRef.current) {
      selfCreatedRef.current = false
      return
    }

    let cancelled = false
    setLoading(true)
    setMessages([])
    setMsgPage(1)
    setMsgTotal(0)
    setError(null)
    renamedRef.current = false
    pinBottomRef.current = true

    getMessages(config, chatId, { page: 1, limit: PAGE_SIZE, order: 'desc' })
      .then((result) => {
        if (cancelled) return
        setMessages([...result.items].reverse())
        setMsgTotal(result.total)
        setMsgPage(1)
      })
      .catch((err) => { if (!cancelled) setError((err as Error).message) })
      .finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [chatId, config])

  useEffect(() => {
    if (pinBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, streamingContent, toolStatuses.length])

  async function loadOlderMessages() {
    if (loadingMore || messages.length >= msgTotal || resolvedChatIdRef.current === null) return
    const nextPage = msgPage + 1
    const el = scrollRef.current
    const prevScrollHeight = el?.scrollHeight ?? 0
    setLoadingMore(true)
    pinBottomRef.current = false
    try {
      const result = await getMessages(config, resolvedChatIdRef.current, { page: nextPage, limit: PAGE_SIZE, order: 'desc' })
      setMessages((prev) => [...[...result.items].reverse(), ...prev])
      setMsgPage(nextPage)
      setMsgTotal(result.total)
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevScrollHeight
      })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoadingMore(false)
    }
  }

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    if (e.currentTarget.scrollTop === 0 && !loadingMore && messages.length < msgTotal) {
      loadOlderMessages()
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  async function submit() {
    const text = input.trim()
    if (!text || streaming) return

    setError(null)
    setInput('')
    setStreamingContent('')
    setToolStatuses([])
    pinBottomRef.current = true

    const userMsg: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      tool_name: null,
      timestamp: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, userMsg])
    setStreaming(true)

    if (resolvedChatIdRef.current === null) {
      if (!onFirstMessage) {
        setStreaming(false)
        return
      }
      selfCreatedRef.current = true
      try {
        resolvedChatIdRef.current = await onFirstMessage(text)
        renamedRef.current = true
      } catch (err) {
        selfCreatedRef.current = false
        setError((err as Error).message)
        setStreaming(false)
        return
      }
    } else if (!renamedRef.current) {
      renamedRef.current = true
      onRename(text.slice(0, 60))
    }

    const activeChatId = resolvedChatIdRef.current

    const controller = new AbortController()
    abortRef.current = controller

    startTurn(config, activeChatId, text, makeTurnCallbacks(userMsg.id), controller.signal)
  }

  function makeTurnCallbacks(pendingUserMsgId?: string) {
    return {
      onUserMessageSaved(id: number) {
        if (!pendingUserMsgId) return
        setMessages((prev) =>
          prev.map((m) => m.id === pendingUserMsgId ? { ...m, server_id: id } : m),
        )
      },
      onToken(delta: string) {
        setStreamingContent((prev) => prev + delta)
      },
      onToolExecuting(tool: string) {
        setToolStatuses((prev) => [...prev, { tool, status: 'executing' }])
      },
      onToolResult(tool: string, duration: number) {
        setToolStatuses((prev) =>
          prev.map((t) =>
            t.tool === tool && t.status === 'executing'
              ? { ...t, status: 'done', duration }
              : t,
          ),
        )
      },
      onToolProposed(tool: string, description: string, args: Record<string, unknown>) {
        setPendingTool({ tool, description, args })
      },
      onApprovalResponded(_action: string) {
        setPendingTool(null)
      },
      onDone(output: string) {
        if (output) {
          setMessages((prev) => [...prev, {
            id: `assistant-${Date.now()}`,
            role: 'assistant' as const,
            content: output,
            tool_name: null,
            timestamp: new Date().toISOString(),
          }])
        }
        setStreamingContent('')
        setToolStatuses([])
        setStreaming(false)
        setPendingTool(null)
        abortRef.current = null
      },
      onError(err: Error) {
        setError(err.message)
        setStreamingContent('')
        setToolStatuses([])
        setStreaming(false)
        setPendingTool(null)
        abortRef.current = null
      },
    }
  }

  function handleRetry(msg: Message) {
    if (!msg.server_id || streaming || resolvedChatIdRef.current === null) return

    setMessages((prev) => prev.slice(0, prev.findIndex((m) => m.id === msg.id)))
    setStreamingContent('')
    setToolStatuses([])
    setError(null)
    setPendingTool(null)
    pinBottomRef.current = true
    setStreaming(true)

    const controller = new AbortController()
    abortRef.current = controller

    const placeholderId = `user-retry-${Date.now()}`
    retryTurn(
      config,
      resolvedChatIdRef.current,
      msg.server_id,
      {
        ...makeTurnCallbacks(placeholderId),
        onUserMessageSaved(id: number) {
          setMessages((prev) => {
            const existing = prev.find((m) => m.id === placeholderId)
            if (existing) return prev.map((m) => m.id === placeholderId ? { ...m, server_id: id } : m)
            return [...prev, { ...msg, id: placeholderId, server_id: id }]
          })
        },
      },
      controller.signal,
    )
  }

  async function handleStop() {
    if (resolvedChatIdRef.current) {
      try { await cancelRun(config, resolvedChatIdRef.current) } catch { /* already gone */ }
    }
    abortRef.current?.abort()
    abortRef.current = null
    setStreamingContent('')
    setToolStatuses([])
    setStreaming(false)
    setPendingTool(null)
  }

  async function handleDecision(action: 'approve' | 'reject') {
    if (!pendingTool) return
    setPendingTool(null)
    try {
      await sendDecision(config, resolvedChatIdRef.current!, action)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <div className="chat-window">
      <div className="messages" ref={scrollRef} onScroll={handleScroll}>
        {loadingMore && <div className="loading-hint">Loading…</div>}
        {loading && <div className="loading-hint">Loading messages…</div>}
        {!loading && messages.length === 0 && !streaming && (
          <div className="welcome">
            <h2>Start a conversation</h2>
            <p>Type a message below to begin.</p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`message ${msg.role}`}>
            <div className="message-role">
              {msg.role === 'user' ? 'You' : 'Assistant'}
              {msg.role === 'user' && msg.server_id && !streaming && (
                <button
                  className="retry-btn"
                  onClick={() => handleRetry(msg)}
                  title="Regenerate from here"
                >
                  ↩
                </button>
              )}
            </div>
            <div className="message-content">{msg.content}</div>
          </div>
        ))}

        {streaming && (
          <>
            {toolStatuses.length > 0 && (
              <div className="tool-activity">
                {toolStatuses.map((t, i) => (
                  <div key={i} className={`tool-status ${t.status}`}>
                    <span className="tool-icon">{t.status === 'executing' ? '⚙' : '✓'}</span>
                    <span className="tool-name">{t.tool}</span>
                    {t.duration !== undefined && (
                      <span className="tool-duration">{t.duration.toFixed(2)}s</span>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="message assistant">
              <div className="message-role">Assistant</div>
              <div className="message-content">
                {streamingContent || <span className="cursor" />}
              </div>
            </div>
          </>
        )}

        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="error-banner">
          {error}
          <button onClick={() => setError(null)}>×</button>
        </div>
      )}

      {pendingTool ? (
        <div className="tool-approval">
          <div className="tool-approval-info">
            <span className="tool-approval-icon">⚠</span>
            <div className="tool-approval-details">
              <div className="tool-approval-name">
                Agent wants to run <strong>{pendingTool.tool}</strong>
              </div>
              {pendingTool.description && (
                <div className="tool-approval-description">
                  <span className="tool-approval-description-label">Description:</span>{' '}
                  {pendingTool.description}
                </div>
              )}
            </div>
          </div>
          <div className="tool-approval-actions">
            <button className="approve-btn" onClick={() => handleDecision('approve')}>
              Approve
            </button>
            <button className="reject-btn" onClick={() => handleDecision('reject')}>
              Reject
            </button>
          </div>
        </div>
      ) : (
        <div className="input-area">
          <textarea
            className="input-box"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message… (Enter to send, Shift+Enter for newline)"
            rows={1}
            disabled={streaming || loading}
          />
          {streaming ? (
            <button className="send-btn stop" onClick={handleStop} title="Stop">
              ■
            </button>
          ) : (
            <button
              className="send-btn"
              onClick={submit}
              disabled={!input.trim() || loading}
              title="Send"
            >
              ↑
            </button>
          )}
        </div>
      )}
    </div>
  )
}
