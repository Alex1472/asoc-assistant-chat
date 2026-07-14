import type { Chat } from '../types'

interface Props {
  chats: Chat[]
  activeId: string | null
  loading: boolean
  page: number
  totalPages: number
  onSelectChat: (id: string) => void
  onNewChat: () => void
  onDeleteChat: (id: string) => void
  onPageChange: (page: number) => void
}

export function Sidebar({
  chats,
  activeId,
  loading,
  page,
  totalPages,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onPageChange,
}: Props) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span className="sidebar-title">ASOC</span>
        <button className="new-chat-btn" onClick={onNewChat} title="New chat">
          +
        </button>
      </div>

      <div className="chat-list">
        {loading && <p className="empty-hint">Loading…</p>}
        {!loading && chats.length === 0 && (
          <p className="empty-hint">No chats yet. Start one!</p>
        )}
        {chats.map((chat) => (
          <div
            key={chat.id}
            className={`chat-item ${chat.id === activeId ? 'active' : ''}`}
            onClick={() => onSelectChat(chat.id)}
          >
            <div className="chat-item-body">
              <span className="chat-item-title">{chat.title || 'Untitled'}</span>
              {chat.message_count > 0 && (
                <span className="chat-item-preview">{chat.message_count} messages</span>
              )}
            </div>
            <button
              className="delete-btn"
              onClick={(e) => {
                e.stopPropagation()
                onDeleteChat(chat.id)
              }}
              title="Delete"
            >
              ×
            </button>
          </div>
        ))}
      </div>

      {totalPages > 1 && (
        <div className="pagination">
          <button
            className="page-btn"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1 || loading}
            title="Previous page"
          >
            ‹
          </button>
          <span className="page-info">{page} / {totalPages}</span>
          <button
            className="page-btn"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages || loading}
            title="Next page"
          >
            ›
          </button>
        </div>
      )}
    </aside>
  )
}
