import { useState, useEffect, useCallback } from 'react'
import type { Chat, ApiConfig } from './types'
import { loadConfig, saveConfig } from './storage'
import { listChats, createChat, deleteChat, updateChat } from './api'
import { Sidebar } from './components/Sidebar'
import { ChatWindow } from './components/ChatWindow'
import { ConfigModal } from './components/ConfigModal'

const PAGE_SIZE = 20

export default function App() {
  const [chats, setChats] = useState<Chat[]>([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [chatKey, setChatKey] = useState<string | null>(null)
  const [config, setConfig] = useState<ApiConfig>(() => loadConfig())
  const [showConfig, setShowConfig] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchChats = useCallback(async () => {
    if (!config.sessionToken) return
    setLoading(true)
    setError(null)
    try {
      const result = await listChats(config, { page, limit: PAGE_SIZE })
      setChats(result.items)
      setTotal(result.total)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [config, page])

  useEffect(() => {
    fetchChats()
  }, [fetchChats])

  function handleNewChat() {
    setChatKey('__new__')
    setActiveId('__new__')
  }

  function handleSelectChat(id: string) {
    setChatKey(id)
    setActiveId(id)
  }

  async function handleFirstMessage(text: string): Promise<string> {
    const chat = await createChat(config, text.slice(0, 60))
    setActiveId(chat.id)
    if (page !== 1) setPage(1)
    else fetchChats()
    return chat.id
  }

  async function handleDeleteChat(id: string) {
    try {
      await deleteChat(config, id)
      if (activeId === id) {
        setActiveId(null)
        setChatKey(null)
      }
      fetchChats()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function handleRenameChat(id: string, title: string) {
    try {
      await updateChat(config, id, title)
      setChats((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title } : c)),
      )
    } catch {
      // non-critical
    }
  }

  function handleSaveConfig(cfg: ApiConfig) {
    setConfig(cfg)
    saveConfig(cfg)
    if (cfg.sessionToken !== config.sessionToken) {
      setActiveId(null)
      setChatKey(null)
      setChats([])
      setPage(1)
      setTotal(0)
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const missingConfig = !config.sessionToken
  const activeChat = chats.find((c) => c.id === activeId) ?? null
  const chatId = activeId === '__new__' ? null : activeId

  return (
    <div className="app">
      <Sidebar
        chats={chats}
        activeId={activeId}
        loading={loading}
        page={page}
        totalPages={totalPages}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onPageChange={setPage}
      />

      <main className="main">
        <header className="main-header">
          <span className="header-title">
            {activeChat ? activeChat.title : 'ASOC Chat'}
          </span>
          <div className="header-actions">
            {error && (
              <span className="header-error" title={error}>API error</span>
            )}
            <button
              className={`config-btn ${missingConfig ? 'warn' : ''}`}
              onClick={() => setShowConfig(true)}
              title="API Settings"
            >
              {missingConfig ? '⚠ Configure API' : '⚙'}
            </button>
          </div>
        </header>

        <div className="main-content">
          {chatKey !== null ? (
            <ChatWindow
              key={chatKey}
              chatId={chatId}
              config={config}
              onRename={(title) => activeChat && handleRenameChat(activeChat.id, title)}
              onFirstMessage={chatKey === '__new__' ? handleFirstMessage : undefined}
            />
          ) : (
            <div className="no-chat">
              <h1>ASOC Chat</h1>
              <p>Select a chat or start a new one.</p>
              <button className="start-btn" onClick={handleNewChat}>
                New Chat
              </button>
            </div>
          )}
        </div>
      </main>

      {showConfig && (
        <ConfigModal
          config={config}
          onSave={handleSaveConfig}
          onClose={() => setShowConfig(false)}
        />
      )}
    </div>
  )
}
