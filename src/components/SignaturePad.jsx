import React, { useEffect, useRef, useState } from 'react'
import { isValidSignaturePath, SIGNATURE_VIEWBOX } from '../lib/codes'

const SIG_W = 360
const SIG_H = 140

function strokesToSvgPath(strokes) {
  const parts = []
  for (const stroke of strokes) {
    if (!stroke || stroke.length === 0) continue
    if (stroke.length === 1) {
      const [x, y] = stroke[0]
      parts.push(`M${x},${y}L${x + 1},${y + 1}`)
      continue
    }
    const [x0, y0] = stroke[0]
    let seg = `M${x0},${y0}`
    for (let i = 1; i < stroke.length; i++) {
      const [x, y] = stroke[i]
      seg += `L${x},${y}`
    }
    parts.push(seg)
  }
  return parts.join('')
}

export function SignaturePreviewSvg({ pathData, className = 'w-24 h-9' }) {
  if (!isValidSignaturePath(pathData)) return null
  return (
    <svg
      viewBox={SIGNATURE_VIEWBOX}
      className={`${className} inline-block align-middle bg-white border border-slate-200 rounded-md`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="學員手寫電子簽名"
    >
      <path
        d={pathData}
        fill="none"
        stroke="#0f172a"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function SignaturePad({ value = '', onChange, required = false, label = '手寫電子簽名' }) {
  const canvasRef = useRef(null)
  const drawingRef = useRef(false)
  const strokesRef = useRef([])
  const [strokeCount, setStrokeCount] = useState(0)

  const redrawCanvas = (strokes) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, SIG_W, SIG_H)
    ctx.strokeStyle = '#0f172a'
    ctx.lineWidth = 3.2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    for (const stroke of strokes) {
      if (!stroke || stroke.length === 0) continue
      ctx.beginPath()
      ctx.moveTo(stroke[0][0], stroke[0][1])
      if (stroke.length === 1) {
        ctx.lineTo(stroke[0][0] + 0.8, stroke[0][1] + 0.8)
      } else {
        for (let i = 1; i < stroke.length; i++) {
          ctx.lineTo(stroke[i][0], stroke[i][1])
        }
      }
      ctx.stroke()
    }
  }

  // 當外部清空 value（例如重置表單或切換動作）時同步清除畫布
  useEffect(() => {
    if (!value && strokesRef.current.length > 0) {
      strokesRef.current = []
      setStrokeCount(0)
      redrawCanvas([])
    }
  }, [value])

  const getLogicalPoint = (e) => {
    const canvas = canvasRef.current
    const rect = canvas.getBoundingClientRect()
    const scaleX = SIG_W / (rect.width || SIG_W)
    const scaleY = SIG_H / (rect.height || SIG_H)
    const x = Math.max(0, Math.min(SIG_W, Math.round((e.clientX - rect.left) * scaleX)))
    const y = Math.max(0, Math.min(SIG_H, Math.round((e.clientY - rect.top) * scaleY)))
    return [x, y]
  }

  const handlePointerDown = (e) => {
    e.preventDefault()
    const canvas = canvasRef.current
    if (canvas && canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {
        // ignore capture errors
      }
    }
    drawingRef.current = true
    const pt = getLogicalPoint(e)
    strokesRef.current = [...strokesRef.current, [pt]]
    redrawCanvas(strokesRef.current)
  }

  const handlePointerMove = (e) => {
    if (!drawingRef.current) return
    e.preventDefault()
    const pt = getLogicalPoint(e)
    const strokes = strokesRef.current
    const current = strokes[strokes.length - 1]
    if (!current) return
    const prev = current[current.length - 1]
    // 適度節點抽稀（>= 2.2px），兼顧滑順筆跡與極致輕量 SVG 體積
    const dx = pt[0] - prev[0]
    const dy = pt[1] - prev[1]
    if (dx * dx + dy * dy < 5) return
    current.push(pt)
    redrawCanvas(strokes)
  }

  const finishStroke = () => {
    if (!drawingRef.current) return
    drawingRef.current = false
    const strokes = strokesRef.current
    setStrokeCount(strokes.length)
    const pathStr = strokesToSvgPath(strokes)
    if (onChange) onChange(pathStr)
  }

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return
    const next = strokesRef.current.slice(0, -1)
    strokesRef.current = next
    setStrokeCount(next.length)
    redrawCanvas(next)
    if (onChange) onChange(strokesToSvgPath(next))
  }

  const handleClear = () => {
    strokesRef.current = []
    setStrokeCount(0)
    redrawCanvas([])
    if (onChange) onChange('')
  }

  const hasSigned = strokeCount > 0 || isValidSignaturePath(value)

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-bold text-slate-700">
          ✍️ {label}{' '}
          {required ? (
            <span className="text-rose-500">*</span>
          ) : (
            <span className="text-slate-400 font-normal">（選填）</span>
          )}
        </label>
        <div className="flex items-center gap-1.5">
          {hasSigned && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold">
              ✓ 已簽名
            </span>
          )}
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokeCount === 0}
            className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-600 text-[11px] font-bold transition"
          >
            復原
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={!hasSigned}
            className="px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-600 text-[11px] font-bold transition"
          >
            清除重簽
          </button>
        </div>
      </div>

      <div className="relative rounded-2xl border-2 border-dashed border-indigo-300 bg-slate-50/70 overflow-hidden">
        {!hasSigned && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400 select-none">
            <span className="material-symbols-rounded text-[24px] opacity-60">draw</span>
            <span className="text-[11px] font-semibold mt-0.5">
              請以手指或觸控筆於框內簽寫真實姓名
            </span>
          </div>
        )}
        <canvas
          ref={canvasRef}
          width={SIG_W}
          height={SIG_H}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          onPointerLeave={finishStroke}
          style={{ touchAction: 'none' }}
          className="w-full h-36 block cursor-crosshair select-none"
        />
        <div className="pointer-events-none absolute bottom-2 left-4 right-4 border-b border-slate-300/70" />
      </div>
      <p className="text-[10px] text-slate-400">
        向量筆跡將加密納入 SHA-256 防竄改鏈並印於政府核銷清冊，請勿任意塗鴉。
      </p>
    </div>
  )
}
