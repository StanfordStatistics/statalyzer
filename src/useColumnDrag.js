import { useRef, useState } from 'react'
import { dragKey } from './ui.jsx'

const destinations = {
  ArrowUp: 'col',
  ArrowDown: 'x',
  ArrowLeft: 'y',
  ArrowRight: 'row',
  c: 'color',
  s: 'size',
  h: 'shape',
  p: 'extra',
}

// Pointer and keyboard drags use the same targets. Only a drop commits a change.
export function useColumnDrag(assign) {
  const [dragging, setIndex] = useState(null)
  const [keyboard, setKeyboard] = useState(false)
  const [hover, setHover] = useState(null)
  const over = useRef(null)
  const touch = useRef(null)
  const ignoreClick = useRef(false)

  function targetAt(element) {
    const target = element?.closest('[data-drop-role]') ?? null
    if (over.current !== target) {
      over.current?.classList.remove('over')
      target?.classList.add('over')
      over.current = target
      setHover(target?.dataset.dropRole ?? null)
    }
    return target
  }
  function setDragging(index) {
    targetAt(null)
    setKeyboard(false)
    setIndex(index)
  }
  function finish(target, index) {
    setDragging(null)
    if (!target) return
    const [role, k] = target.dataset.dropRole.split('-')
    assign(role, index, k == null ? undefined : Number(k))
  }
  function dragOver(e) {
    if (dragging == null || !e.dataTransfer.types.includes(dragKey)) return
    if (targetAt(e.target)) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    }
  }
  const events = {
    onDragEnter: dragOver,
    onDragOver: dragOver,
    onDragLeave(e) {
      if (!e.currentTarget.contains(e.relatedTarget)) targetAt(null)
    },
    onDrop(e) {
      if (dragging == null || !e.dataTransfer.types.includes(dragKey)) return
      e.preventDefault()
      e.stopPropagation()
      finish(targetAt(e.target), dragging)
    },
    onKeyDownCapture(e) {
      if (!e.target.matches('th[data-column][draggable="true"]') || e.metaKey || e.ctrlKey || e.altKey)
        return
      if (!keyboard) {
        if (e.key !== ' ' || dragging != null) return
        e.preventDefault()
        setDragging(Number(e.target.dataset.column))
        setKeyboard(true)
        return
      }
      const role = destinations[e.key]
      if (role) {
        targetAt(e.currentTarget.querySelector('[data-drop-role="' + role + '"]'))
      } else if (e.key === 'Escape') setDragging(null)
      else if (e.key === 'Enter' || e.key === ' ') {
        if (!e.repeat && over.current) finish(over.current, dragging)
      } else return
      e.preventDefault()
      e.stopPropagation()
    },
    onBlurCapture() {
      if (keyboard) setDragging(null)
    },
    onPointerDownCapture(e) {
      if (keyboard) setDragging(null)
      ignoreClick.current = false
      if (!e.isPrimary || e.pointerType === 'mouse') return
      const header = e.target.closest('th[data-column][draggable="true"]')
      if (header)
        touch.current = {
          header,
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          index: Number(header.dataset.column),
        }
    },
    onPointerMoveCapture(e) {
      const start = touch.current
      if (!start || start.id !== e.pointerId) return
      if (!start.moved) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return
        start.moved = true
        start.header.setPointerCapture(e.pointerId)
        setDragging(start.index)
        ignoreClick.current = true
      }
      targetAt(document.elementFromPoint(e.clientX, e.clientY))
    },
    onPointerUpCapture(e) {
      const start = touch.current
      if (!start || start.id !== e.pointerId) return
      touch.current = null
      if (start.moved) finish(targetAt(document.elementFromPoint(e.clientX, e.clientY)), start.index)
    },
    onPointerCancelCapture(e) {
      if (touch.current?.id === e.pointerId) {
        touch.current = null
        setDragging(null)
      }
    },
    onClickCapture(e) {
      if (ignoreClick.current && e.detail) {
        e.stopPropagation()
        e.preventDefault()
        ignoreClick.current = false
      }
    },
  }
  return { dragging, setDragging, hover, keyboard, events }
}
