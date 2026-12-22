import React, { useEffect, useState, useRef, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { LuX, LuCheck, LuHash, LuDatabase } from 'react-icons/lu'
import { short } from './analysis.js'

export function IconButton({ label, children, className = '', ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={'icon-btn ' + className}
      {...props}
    >
      {children}
    </button>
  )
}
export function Type({ col }) {
  return col?.type === 'number' ? (
    <span className="type number" title="Quantitative">
      <LuHash />
    </span>
  ) : (
    <span className="type category" title="Categorical">
      Aa
    </span>
  )
}
export function DatasetIcon({ sample }) {
  return (
    <span className="dataset-icon">
      {!sample ? (
        <LuDatabase />
      ) : (
        <svg viewBox="0 0 48 48" width="42" height="42" aria-hidden="true">
          <ellipse cx="24" cy="43" rx="17" ry="2.6" fill="#c3d7fb" />
          <path fill="#f99a38" d="M12 43q0-5 10-4l1 4zM26 43l1-4q10-1 10 4z" />
          <path
            fill="#222a47"
            d="M13 17Q12 5 23 4q11-1 12 12c1 9 9 12 7 17-1 2-4-1-6-3 0 8-4 11-12 11s-12-3-12-11q-8 8-7 1c2-5 8-9 8-14Z"
          />
          <path
            d="M16 20Q11 9 21 10q3 .5 4 4c3-8 12-3 8 6 4 13 2 21-9 21-12 0-13-12-8-21Z"
            fill="#fff"
          />
          <circle fill="#232745" cx="20" cy="16" r="1.5" />
          <circle fill="#232745" cx="30" cy="16" r="1.5" />
          <path fill="#ff9830" d="m20 20 5-2 5 2-5 3z" />
          <path d="M15 20h4m12 0h3" stroke="#ffb3a0" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )}
    </span>
  )
}
export function Modal({ title, onClose, children, className = '' }) {
  const ref = useRef()
  useEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      className={'modal ' + className}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <section>
        <div className="modal-head">
          <h2>{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <LuX />
          </IconButton>
        </div>
        {children}
      </section>
    </dialog>
  )
}

export function Menu({ label, trigger, items, className = '', align = 'left', children, ...props }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef(),
    box = useRef()
  function close() {
    setOpen(false)
  }
  useLayoutEffect(() => {
    if (!open) return
    const el = box.current,
      a = anchor.current
    const outside = (e) => {
      if (!el.contains(e.target) && !a.contains(e.target)) close()
    }
    const key = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        e.preventDefault()
        close()
        a.focus()
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const btns = [...el.querySelectorAll('button:not([disabled])')]
        const i = btns.indexOf(document.activeElement)
        btns[(i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length]?.focus()
      }
    }
    const pos = () => {
      const r = a.getBoundingClientRect()
      const top = r.bottom + 6
      const above = innerHeight - top < Math.min(250, el.scrollHeight) && r.top > innerHeight - r.bottom
      Object.assign(el.style, {
        left:
          Math.max(
            8,
            Math.min(
              align === 'left' ? r.left : r.right - el.offsetWidth,
              innerWidth - el.offsetWidth - 10,
            ),
          ) + 'px',
        top: above ? 'auto' : top + 'px',
        bottom: above ? innerHeight - r.top + 6 + 'px' : 'auto',
        maxHeight: Math.min(365, above ? r.top - 15 : innerHeight - top - 10) + 'px',
      })
    }
    pos()
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('resize', pos)
    document.addEventListener('scroll', pos, true)
    el.querySelector('button:not([disabled])')?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', pos)
      document.removeEventListener('scroll', pos, true)
    }
  }, [open, align])
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        title={label}
        aria-expanded={open}
        ref={anchor}
        onClick={() => setOpen(!open)}
        {...props}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div
            ref={box}
            className="popup"
            onKeyDown={(e) => {
              if (e.key === 'Tab') close()
            }}
          >
            {items?.map(({ label, icon, selected, disabled, onClick, hint, heading }, i) =>
              heading ? (
                <div className="popup-heading" key={i}>
                  {heading}
                </div>
              ) : (
                <button
                  key={i}
                  disabled={disabled}
                  title={hint}
                  onClick={() => {
                    close()
                    anchor.current?.focus()
                    onClick?.()
                  }}
                >
                  {icon}
                  <span>{label}</span>
                  {selected && <LuCheck className="checked" />}
                </button>
              ),
            )}
            {typeof children === 'function' ? children(close) : children}
          </div>,
          anchor.current.closest('dialog') || document.body,
        )}
    </>
  )
}

export const dragKey = 'application/x-statalyzer-column'

export function DropSlot({ data, value, label, target, onClear, placeholder, compact, nameOnly }) {
  const col = data.columns[value]
  return (
    <div
      data-drop-role={target}
      title={col ? label + ' · ' + col.name : placeholder}
      className={'var-slot drop-slot ' + (compact ? 'compact ' : '') + (!col ? 'empty' : col.type)}
    >
      {col ? (
        <>
          <span>{nameOnly ? col.name : label + ' · ' + short(col.name)}</span>
          <IconButton label={'Clear ' + label} onClick={onClear}>
            <LuX />
          </IconButton>
        </>
      ) : (
        placeholder
      )}
    </div>
  )
}
export function download(content, type, name) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
