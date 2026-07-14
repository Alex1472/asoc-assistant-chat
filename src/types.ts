export interface Chat {
  id: string
  title: string
  created_at: string | null
  message_count: number
  last_message_at: string | null
}

export interface ChatPage {
  total: number
  page: number
  items: Chat[]
}

export interface Message {
  id: string
  role: 'user' | 'assistant' | 'tool'
  content: string
  tool_name: string | null
  timestamp: string
}

export interface MessagePage {
  total: number
  page: number
  items: Message[]
}

export interface ApiConfig {
  baseUrl: string
  sessionToken: string
}

export interface ToolStatus {
  tool: string
  status: 'executing' | 'done'
  duration?: number
}

export interface ToolProposal {
  tool: string
  description: string
  args: Record<string, unknown>
}
