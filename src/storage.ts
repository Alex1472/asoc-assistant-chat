import type { ApiConfig } from './types'

const CONFIG_KEY = 'asoc_config'

const DEFAULT: ApiConfig = {
  baseUrl: 'http://127.0.0.1:8765',
  sessionToken: '',
}

export function loadConfig(): ApiConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY)
    return raw ? { ...DEFAULT, ...JSON.parse(raw) } : { ...DEFAULT }
  } catch {
    return { ...DEFAULT }
  }
}

export function saveConfig(config: ApiConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
}
