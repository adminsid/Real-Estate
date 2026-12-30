import { useEffect, useRef, useState } from 'react'
import * as Y from 'yjs'
import type { ProjectTask } from '@/domain/operations'
import type { ProjectLive, LiveMessage } from './useProjectLive'
const encode = (bytes: Uint8Array) => {
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(raw)
}
const decode = (value: string) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
export function replaceSharedText(text: Y.Text, value: string) {
  const old = text.toString()
  if (old === value) return
  let start = 0,
    end = 0
  while (
    start < old.length &&
    start < value.length &&
    old[start] === value[start]
  )
    start++
  while (
    end < old.length - start &&
    end < value.length - start &&
    old[old.length - 1 - end] === value[value.length - 1 - end]
  )
    end++
  text.doc!.transact(() => {
    text.delete(start, old.length - start - end)
    text.insert(start, value.slice(start, value.length - end))
  })
}
export default function SharedTaskText({
  task,
  field,
  live,
  onValue,
  onSaved,
  onPending,
}: {
  task: ProjectTask
  field: 'description' | 'caption'
  live: ProjectLive
  onValue: (value: string) => void
  onSaved: (task: ProjectTask, version?: number) => void
  onPending: (field: string, pending: boolean) => void
}) {
  const [value, setValue] = useState(task[field]),
    [status, setStatus] = useState('Connecting shared editor…'),
    [error, setError] = useState(''),
    [review, setReview] = useState<{
      state: string
      generation: string
      task: ProjectTask
    } | null>(null),
    [layout, setLayout] = useState(0)
  const input = useRef<HTMLTextAreaElement>(null),
    mirror = useRef<HTMLDivElement>(null),
    doc = useRef(new Y.Doc()),
    generation = useRef(''),
    initialized = useRef(false),
    dirty = useRef(false),
    sequence = useRef(0),
    readId = useRef(''),
    pending = useRef<{ id: string; sequence: number }>(),
    timer = useRef<ReturnType<typeof setTimeout>>(),
    callbacks = useRef({ onValue, onSaved, onPending }),
    liveRef = useRef(live),
    composing = useRef(false)
  callbacks.current = { onValue, onSaved, onPending }
  liveRef.current = live
  const updateValue = (next: string) => {
    setValue(next)
    callbacks.current.onValue(next)
    setLayout((v) => v + 1)
  }
  const schedule = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(sendEdit, 250)
  }
  const sendEdit = () => {
    if (!dirty.current || pending.current || !initialized.current) return
    if (liveRef.current.state !== 'connected') {
      setStatus('Reconnecting · draft retained')
      return
    }
    const id = crypto.randomUUID()
    pending.current = { id, sequence: sequence.current }
    setStatus('Saving…')
    if (
      !liveRef.current.send({
        type: 'text-edit',
        id,
        taskId: task.id,
        generation: generation.current,
        update: encode(Y.encodeStateAsUpdate(doc.current)),
      })
    ) {
      pending.current = undefined
      setStatus('Reconnecting · draft retained')
    }
  }
  useEffect(() => {
    const unsubscribe = live.subscribe((message: LiveMessage) => {
      if (message.type === 'disconnected') {
        pending.current = undefined
        setStatus('Reconnecting · draft retained')
        return
      }
      if (message.taskId !== task.id) return
      if (message.type === 'error') {
        if (message.id !== pending.current?.id && message.id !== readId.current)
          return
        pending.current = undefined
        setError(message.error || 'Shared text could not be saved')
        setStatus('Changes need attention')
        if (dirty.current) {
          readId.current = crypto.randomUUID()
          liveRef.current.send({
            type: 'text-read',
            taskId: task.id,
            id: readId.current,
          })
        }
        return
      }
      if (
        message.type !== 'text' ||
        !message.state ||
        !message.generation ||
        !message.task
      )
        return
      if (
        initialized.current &&
        message.generation !== generation.current &&
        dirty.current
      ) {
        setReview({
          state: message.state,
          generation: message.generation,
          task: message.task,
        })
        setError(
          'The saved text changed outside this session. Copy your draft before choosing the saved version.',
        )
        setStatus('Review required')
        return
      }
      if (!initialized.current || message.generation !== generation.current) {
        doc.current.destroy()
        doc.current = new Y.Doc()
      }
      const element = input.current,
        text = doc.current.getText(field)
      const start =
        initialized.current && element
          ? Y.createRelativePositionFromTypeIndex(text, element.selectionStart)
          : undefined
      const end =
        initialized.current && element
          ? Y.createRelativePositionFromTypeIndex(text, element.selectionEnd)
          : undefined
      const local = element?.value || ''
      Y.applyUpdate(doc.current, decode(message.state), 'remote')
      generation.current = message.generation
      if (!initialized.current && dirty.current)
        replaceSharedText(doc.current.getText(field), local)
      initialized.current = true
      updateValue(doc.current.getText(field).toString())
      if (start && end && element) {
        const a = Y.createAbsolutePositionFromRelativePosition(
            start,
            doc.current,
          ),
          b = Y.createAbsolutePositionFromRelativePosition(end, doc.current)
        if (a && b)
          requestAnimationFrame(() =>
            element.setSelectionRange(a.index, b.index),
          )
      }
      callbacks.current.onSaved(message.task, message.version)
      const acknowledged = pending.current
      if (acknowledged && acknowledged.id === message.id) {
        if (sequence.current === acknowledged.sequence) {
          dirty.current = false
          callbacks.current.onPending(field, false)
        }
        pending.current = undefined
      }
      setStatus(dirty.current ? 'Saving…' : 'Saved')
      if (dirty.current) schedule()
    })
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', beforeUnload)
    return () => {
      unsubscribe()
      clearTimeout(timer.current)
      window.removeEventListener('beforeunload', beforeUnload)
      doc.current.destroy()
    }
    // Each mounted editor owns its document; changing connection state must retain unsaved text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id, field, live.subscribe])
  const connectionState = live.state,
    sendMessage = live.send
  useEffect(() => {
    if (connectionState === 'connected') {
      readId.current = crypto.randomUUID()
      sendMessage({ type: 'text-read', taskId: task.id, id: readId.current })
    } else setStatus('Reconnecting · draft retained')
  }, [connectionState, sendMessage, task.id])
  const sendSelection = () => {
    const element = input.current
    if (!element || !initialized.current) return
    const text = doc.current.getText(field)
    live.focus(task.id, field, {
      anchor: encode(
        Y.encodeRelativePosition(
          Y.createRelativePositionFromTypeIndex(text, element.selectionStart),
        ),
      ),
      head: encode(
        Y.encodeRelativePosition(
          Y.createRelativePositionFromTypeIndex(text, element.selectionEnd),
        ),
      ),
    })
  }
  const peers = live.peers.filter(
    (peer) =>
      peer.id !== live.ownId &&
      peer.taskId === task.id &&
      peer.field === field &&
      peer.selection,
  )
  function locationFor(index: number) {
    const element = input.current,
      layer = mirror.current
    if (!element || !layer) return null
    const style = getComputedStyle(element)
    for (const key of [
      'font',
      'letter-spacing',
      'line-height',
      'padding',
      'border',
      'box-sizing',
      'word-spacing',
    ])
      layer.style.setProperty(key, style.getPropertyValue(key))
    layer.style.width = element.clientWidth + 'px'
    layer.textContent = value.slice(0, index)
    const marker = document.createElement('span')
    marker.textContent = '|'
    layer.append(marker)
    return {
      left: Math.max(
        3,
        Math.min(
          element.clientWidth - 4,
          marker.offsetLeft - element.scrollLeft,
        ),
      ),
      top: Math.max(
        3,
        Math.min(
          element.clientHeight - 20,
          marker.offsetTop - element.scrollTop,
        ),
      ),
    }
  }
  return (
    <div className="ops-shared-text" data-layout={layout}>
      <div className="ops-shared-input">
        <textarea
          ref={input}
          readOnly={!initialized.current}
          aria-label={
            field === 'description'
              ? 'Shared instructions'
              : 'Shared caption / content'
          }
          value={value}
          maxLength={5000}
          rows={field === 'caption' ? 5 : 4}
          onCompositionStart={() => {
            composing.current = true
          }}
          onCompositionEnd={(event) => {
            composing.current = false
            if (initialized.current)
              replaceSharedText(
                doc.current.getText(field),
                event.currentTarget.value,
              )
            sequence.current++
            dirty.current = true
            callbacks.current.onPending(field, true)
            schedule()
            sendSelection()
          }}
          onChange={(event) => {
            updateValue(event.target.value)
            dirty.current = true
            sequence.current++
            callbacks.current.onPending(field, true)
            if (initialized.current && !composing.current) {
              replaceSharedText(doc.current.getText(field), event.target.value)
              schedule()
            }
          }}
          onFocus={sendSelection}
          onSelect={sendSelection}
          onKeyUp={sendSelection}
          onClick={sendSelection}
          onScroll={() => setLayout((v) => v + 1)}
          onBlur={() => live.focus(task.id, 'task')}
        />
        <div ref={mirror} className="ops-caret-mirror" aria-hidden="true" />
        {peers.map((peer) => {
          try {
            const point = Y.createAbsolutePositionFromRelativePosition(
              Y.decodeRelativePosition(decode(peer.selection!.head)),
              doc.current,
            )
            const position = point ? locationFor(point.index) : null
            return position ? (
              <span key={peer.id} className="ops-live-caret" style={position}>
                <small>{peer.name}</small>
              </span>
            ) : null
          } catch {
            return null
          }
        })}
      </div>
      <div className="ops-shared-status" role="status">
        {status}
        {peers.length > 0 &&
          ` · ${peers.map((peer) => peer.name).join(', ')} editing`}
      </div>
      {error && (
        <div className="ops-error" role="alert">
          {error}
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard
                .writeText(value)
                .then(() => setStatus('Draft copied'))
            }}
          >
            Copy my draft
          </button>
          {review && (
            <button
              type="button"
              onClick={() => {
                doc.current.destroy()
                doc.current = new Y.Doc()
                Y.applyUpdate(doc.current, decode(review.state))
                generation.current = review.generation
                dirty.current = false
                pending.current = undefined
                callbacks.current.onPending(field, false)
                updateValue(doc.current.getText(field).toString())
                callbacks.current.onSaved(review.task)
                setReview(null)
                setError('')
                setStatus('Saved')
              }}
            >
              Use saved version
            </button>
          )}
          {!review && (
            <button
              type="button"
              onClick={() => {
                setError('')
                sendEdit()
              }}
            >
              Retry
            </button>
          )}
        </div>
      )}
    </div>
  )
}
