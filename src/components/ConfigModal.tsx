import { useState } from 'react'
import type { ApiConfig } from '../types'

interface Props {
  config: ApiConfig
  onSave: (config: ApiConfig) => void
  onClose: () => void
}

export function ConfigModal({ config, onSave, onClose }: Props) {
  const [baseUrl, setBaseUrl] = useState(config.baseUrl)
  const [sessionToken, setSessionToken] = useState(config.sessionToken)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    onSave({
      baseUrl: baseUrl.replace(/\/$/, ''),
      sessionToken,
    })
    onClose()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>API Settings</h2>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <form onSubmit={handleSubmit} className="modal-form">
          <label>
            Adapter URL
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="http://127.0.0.1:8765"
              required
            />
          </label>
          <label>
            ASOC Session Token <span className="optional">(X-ASOC-Session)</span>
            <input
              value={sessionToken}
              onChange={(e) => setSessionToken(e.target.value)}
              placeholder="Your ASOC session token"
              type="password"
              required
            />
          </label>
          <button type="submit" className="save-btn">Save</button>
        </form>
      </div>
    </div>
  )
}
