import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ProjectTask } from '@/domain/operations'
export interface LivePeer {
  id: string
  userId: string
  name: string
  avatarUrl?: string
  taskId?: string
  field?: string
  selection?: { anchor: string; head: string }
}
export interface LiveMessage {
  type: string
  version?: number
  id?: string
  taskId?: string
  editor?: string
  generation?: string
  state?: string
  task?: ProjectTask
  error?: string
  peers?: LivePeer[]
}
export interface ProjectLive {
  state: 'connecting' | 'connected' | 'reconnecting' | 'denied'
  peers: LivePeer[]
  ownId: string
  send: (message: Record<string, unknown>) => boolean
  subscribe: (listener: (message: LiveMessage) => void) => () => void
  focus: (
    taskId?: string,
    field?: string,
    selection?: { anchor: string; head: string },
  ) => void
}
export function useProjectLive(
  projectId: string | undefined,
  onChanged: () => void,
  onDenied: () => void,
): ProjectLive {
  const [state, setState] = useState<ProjectLive['state']>('connecting'),
    [peers, setPeers] = useState<LivePeer[]>([]),
    [ownId, setOwnId] = useState('')
  const socket = useRef<WebSocket>(),
    listeners = useRef(new Set<(message: LiveMessage) => void>()),
    callbacks = useRef({ onChanged, onDenied }),
    focusValue = useRef<Record<string, unknown>>({ type: 'presence' })
  const presenceTimer = useRef<ReturnType<typeof setTimeout>>(),
    lastPresence = useRef(0)
  callbacks.current = { onChanged, onDenied }
  const send = useCallback((message: Record<string, unknown>) => {
    if (socket.current?.readyState !== WebSocket.OPEN) return false
    socket.current.send(JSON.stringify(message))
    return true
  }, [])
  const subscribe = useCallback((listener: (message: LiveMessage) => void) => {
    listeners.current.add(listener)
    return () => {
      listeners.current.delete(listener)
    }
  }, [])
  const focus = useCallback(
    (
      taskId?: string,
      field?: string,
      selection?: { anchor: string; head: string },
    ) => {
      focusValue.current = {
        type: 'presence',
        taskId: taskId || null,
        field,
        selection,
      }
      const delay = Math.max(0, 500 - (Date.now() - lastPresence.current))
      if (!delay) {
        lastPresence.current = Date.now()
        send(focusValue.current)
      } else if (!presenceTimer.current)
        presenceTimer.current = setTimeout(() => {
          presenceTimer.current = undefined
          lastPresence.current = Date.now()
          send(focusValue.current)
        }, delay)
    },
    [send],
  )
  useEffect(() => {
    if (!projectId) return
    let disposed = false,
      retry = 500,
      reconnect: ReturnType<typeof setTimeout> | undefined,
      changed: ReturnType<typeof setTimeout> | undefined
    setPeers([])
    setOwnId('')
    setState('connecting')
    const connect = () => {
      if (disposed) return
      const url = new URL(
        `/api/operations/projects/${encodeURIComponent(projectId)}/live`,
        location.href,
      )
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      const connection = new WebSocket(url)
      socket.current = connection
      connection.onmessage = (event) => {
        let message: LiveMessage
        try {
          message = JSON.parse(String(event.data))
        } catch {
          return
        }
        if (message.type === 'hello') {
          setOwnId(message.id || '')
          setState('connected')
          retry = 500
          callbacks.current.onChanged()
          send(focusValue.current)
        }
        if (message.type === 'presence' && Array.isArray(message.peers))
          setPeers(message.peers)
        if (message.type === 'changed') {
          clearTimeout(changed)
          changed = setTimeout(() => callbacks.current.onChanged(), 300)
        }
        for (const listener of listeners.current) listener(message)
      }
      connection.onerror = () => connection.close()
      connection.onclose = (event) => {
        if (disposed) return
        setPeers([])
        if (event.code === 1008) {
          setState('denied')
          callbacks.current.onDenied()
          return
        }
        setState('reconnecting')
        callbacks.current.onChanged()
        for (const listener of listeners.current)
          listener({ type: 'disconnected' })
        reconnect = setTimeout(connect, retry)
        retry = Math.min(15000, retry * 2)
      }
    }
    connect()
    const heartbeat = setInterval(() => send(focusValue.current), 20000)
    const online = () => {
      if (socket.current?.readyState !== WebSocket.OPEN) {
        clearTimeout(reconnect)
        connect()
      }
    }
    window.addEventListener('online', online)
    return () => {
      disposed = true
      clearTimeout(reconnect)
      clearTimeout(changed)
      clearInterval(heartbeat)
      clearTimeout(presenceTimer.current)
      presenceTimer.current = undefined
      window.removeEventListener('online', online)
      socket.current?.close()
      socket.current = undefined
      setPeers([])
    }
  }, [projectId, send])
  return useMemo(
    () => ({ state, peers, ownId, send, subscribe, focus }),
    [state, peers, ownId, send, subscribe, focus],
  )
}
