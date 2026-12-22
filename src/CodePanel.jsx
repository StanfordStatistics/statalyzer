import React, { useEffect, useMemo, useRef, useState } from 'react'
import { LuCode2, LuCopy, LuCheck, LuDownload, LuX } from 'react-icons/lu'
import { plotCode } from './plotCode.js'
import { pythonRecipe } from './pythonRecipe.js'
import { rRecipe } from './rRecipe.js'
import { toCSV } from './data.js'
import { IconButton, download } from './ui.jsx'
import './code.css'

// Render text nodes only. A column name can contain arbitrary HTML and code.
// Limit highlighting to the recipe so large data vectors remain cheap to scroll.
const tokens =
  /("(?:[^"\\]|\\.)*"|#[^\n]*|\b(?:from|import|as|def|return|function|library|list|TRUE|FALSE|NULL|None|False|True)\b|\b\d+(?:\.\d+)?\b|\b\w+(?=\())/g
function highlight(source) {
  const end = source.indexOf('# Plotted values for this view')
  const stop = Math.min(24000, end < 0 ? source.length : end)
  const code = source.slice(0, stop)
  const pretty = code.split(tokens).map((part, i) => {
    if (i % 2 === 0) return part
    const tone = part.startsWith('#')
      ? 'comment'
      : part.startsWith('"')
        ? 'string'
        : /^\d/.test(part)
          ? 'number'
          : 'keyword'
    return (
      <span className={'token-' + tone} key={i}>
        {part}
      </span>
    )
  })
  return (
    <>
      {pretty}
      {source.slice(stop)}
    </>
  )
}

export function CodePanel({ plotExport, language, setLanguage, close }) {
  const [showExact, setExact] = useState(false)
  const { figure, recipe } = plotExport ?? {}
  const isR = language === 'r'
  const emptyPage = recipe?.frame.rows.length === 0
  const exact = !isR && (showExact || emptyPage)
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  const codeRef = useRef()
  const source = useMemo(() => {
    if (!recipe) return ''
    if (isR) return rRecipe(recipe)
    return exact ? plotCode(figure) : pythonRecipe(recipe)
  }, [figure, recipe, isR, exact])
  const content = useMemo(() => highlight(source), [source])
  const ext = isR ? 'R' : 'py'
  useEffect(() => {
    setCopied(false)
    setManual(false)
  }, [source])
  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(false), 2200)
    return () => clearTimeout(id)
  }, [copied])
  function selectCode() {
    const range = document.createRange()
    range.selectNodeContents(codeRef.current)
    const sel = window.getSelection()
    sel.removeAllRanges()
    sel.addRange(range)
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(source)
    } catch {
      if (!codeRef.current) return
      selectCode()
      if (!document.execCommand('copy')) return setManual(true)
      window.getSelection().removeAllRanges()
    }
    setCopied(true)
  }
  return (
    <aside
      className="code-panel"
      id="plot-code"
      aria-label="Plot code"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <div className="code-heading">
        <LuCode2 />
        <h2>Plot code</h2>
        <IconButton label="Close code panel" onClick={close}>
          <LuX />
        </IconButton>
      </div>
      <div className="code-actions">
        <div role="group" aria-label="Code language">
          {['python', 'r'].map((item) => (
            <button key={item} aria-pressed={language === item} onClick={() => setLanguage(item)}>
              {item === 'r' ? 'R' : 'Python'}
            </button>
          ))}
        </div>
        <button className="copy-code" disabled={!source} onClick={copy} aria-label="Copy code">
          {copied ? <LuCheck /> : <LuCopy />}
          {copied ? 'Copied' : 'Copy'}
        </button>
        <IconButton
          label={'Download plot.' + ext}
          disabled={!source}
          onClick={() => download(source, 'text/plain;charset=utf-8', 'plot.' + ext)}
        >
          <LuDownload />
        </IconButton>
      </div>
      {source ? (
        <>
          <pre
            key={language + exact}
            tabIndex={0}
            aria-label={isR ? 'R code' : 'Python code'}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
                e.preventDefault()
                selectCode()
              }
            }}
          >
            <code ref={codeRef}>{content}</code>
          </pre>
          {!exact && !emptyPage && (
            <div className="code-file">
              <button
                className="link"
                aria-label="Download plot-data.csv"
                onClick={() =>
                  download(toCSV(recipe.frame) + '\r\n', 'text/csv;charset=utf-8', 'plot-data.csv')
                }
              >
                <LuDownload /> plot-data.csv
              </button>
              <span>
                {recipe.frame.rows.length.toLocaleString()}{' '}
                {recipe.frame.rows.length === 1 ? 'row' : 'rows'}
              </span>
              <p>
                Save this CSV beside <b>plot.{ext}</b> and run the script there.
                {recipe.line && !isR && ' The fitted line uses statsmodels.'}
              </p>
            </div>
          )}
          <footer>
            <span role="status">
              {manual
                ? 'Press Ctrl+C or ⌘C to copy.'
                : copied
                  ? 'Code copied.'
                  : isR
                    ? 'Uses ggplot2. Styling may differ.'
                    : exact
                      ? 'Includes the plotted values.'
                      : 'Some plot details may differ.'}
            </span>
            {emptyPage
              ? 'Empty facet page'
              : !isR && (
                  <button
                    className="link"
                    onClick={() => setExact(!exact)}
                    title={
                      exact
                        ? 'Read the plot data from a CSV'
                        : 'Include the plotted values, annotations and styling'
                    }
                  >
                    {exact ? 'Simple code' : 'Exact code'}
                  </button>
                )}
          </footer>
        </>
      ) : (
        <p className="code-empty">Drag a column to an axis to see the code for your plot.</p>
      )}
    </aside>
  )
}
