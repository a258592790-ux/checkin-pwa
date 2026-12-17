import React, { useEffect, useRef, useState } from 'react'
import { isValidSignaturePath, SIGNATURE_VIEWBOX } from '../lib/codes'

const SIG_W = 360
const SIG_H = 140
const RENDER_SCALE = 2 // 內部以 720x280 高解析繪製，輸出壓縮為 360x140 輕量 SVG 座標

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

function drawStrokesOnCanvas(canvas, strokes) {
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const scaleX = canvas.width / SIG_W
  const scaleY = canvas.height / SIG_H
  ctx.strokeStyle = '#0f172a'
  ctx.lineWidth = 3.2 * scaleX
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  for (const stroke of strokes) {
    if (!stroke || stroke.length === 0) continue
    ctx.beginPath()
    ctx.moveTo(stroke[0][0] * scaleX, stroke[0][1] * scaleY)
    if (stroke.length === 1) {
      ctx.lineTo((stroke[0][0] + 0.8) * scaleX, (stroke[0][1] + 0.8) * scaleY)
    } else {
      for (let i = 1; i < stroke.length; i++) {
        ctx.lineTo(stroke[i][0] * scaleX, stroke[i][1] * scaleY)
      }
    }
    ctx.stroke()
  }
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

export default function SignaturePad({
  value = '',
  onChange,
  required = false,
  label = '手寫電子簽名'
}) {
  const inlineCanvasRef = useRef(null)
  const fsCanvasRef = useRef(null)
  const drawingRef = useRef(false)
  const strokesRef = useRef([])
  const [strokeCount, setStrokeCount] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 390,
    height: typeof window !== 'undefined' ? window.innerHeight : 844
  }))

  const isPortrait = viewport.height > viewport.width

  const syncAllCanvases = (strokes) => {
    drawStrokesOnCanvas(inlineCanvasRef.current, strokes)
    drawStrokesOnCanvas(fsCanvasRef.current, strokes)
  }

  // 當外部清空 value（例如重置表單或切換簽到／簽退）時同步清除畫布
  useEffect(() => {
    if (!value && strokesRef.current.length > 0) {
      strokesRef.current = []
      setStrokeCount(0)
      syncAllCanvases([])
    }
  }, [value])

  // 開啟全螢幕橫向簽名板時監聽螢幕尺寸並鎖定背景頁面捲動
  useEffect(() => {
    if (!isFullscreen) {
      drawStrokesOnCanvas(inlineCanvasRef.current, strokesRef.current)
      return
    }
    const updateSize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight })
    }
    updateSize()
    window.addEventListener('resize', updateSize)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // 確保彈窗掛載後將現有筆跡同步繪製到全螢幕大畫布
    const raf = window.requestAnimationFrame(() => {
      drawStrokesOnCanvas(fsCanvasRef.current, strokesRef.current)
    })
    return () => {
      window.removeEventListener('resize', updateSize)
      window.cancelAnimationFrame(raf)
      document.body.style.overflow = prevOverflow
    }
  }, [isFullscreen])

  // 裝置方向或視窗尺寸變動時重繪全螢幕畫布
  useEffect(() => {
    if (isFullscreen) {
      drawStrokesOnCanvas(fsCanvasRef.current, strokesRef.current)
    }
  }, [isFullscreen, viewport.width, viewport.height])

  const getLogicalPoint = (e, canvas, rotated90 = false) => {
    const rect = canvas.getBoundingClientRect()
    let relX
    let relY
    if (rotated90) {
      // 容器順時針旋轉 90deg（將手機頂端向左轉橫拿書寫）之螢幕座標精準反算
      relX = (e.clientY - rect.top) / (rect.height || 1)
      relY = 1 - (e.clientX - rect.left) / (rect.width || 1)
    } else {
      relX = (e.clientX - rect.left) / (rect.width || 1)
      relY = (e.clientY - rect.top) / (rect.height || 1)
    }
    const x = Math.max(0, Math.min(SIG_W, Math.round(relX * SIG_W)))
    const y = Math.max(0, Math.min(SIG_H, Math.round(relY * SIG_H)))
    return [x, y]
  }

  const createPointerHandlers = (getCanvas, rotated90 = false) => ({
    onPointerDown: (e) => {
      e.preventDefault()
      const canvas = getCanvas()
      if (!canvas) return
      if (canvas.setPointerCapture) {
        try {
          canvas.setPointerCapture(e.pointerId)
        } catch {
          // ignore capture errors
        }
      }
      drawingRef.current = true
      const pt = getLogicalPoint(e, canvas, rotated90)
      strokesRef.current = [...strokesRef.current, [pt]]
      syncAllCanvases(strokesRef.current)
    },
    onPointerMove: (e) => {
      if (!drawingRef.current) return
      e.preventDefault()
      const canvas = getCanvas()
      if (!canvas) return
      const pt = getLogicalPoint(e, canvas, rotated90)
      const strokes = strokesRef.current
      const current = strokes[strokes.length - 1]
      if (!current) return
      const prev = current[current.length - 1]
      // 適度節點抽稀（>= 2.2px），兼顧滑順筆跡與極致輕量 SVG 體積
      const dx = pt[0] - prev[0]
      const dy = pt[1] - prev[1]
      if (dx * dx + dy * dy < 5) return
      current.push(pt)
      syncAllCanvases(strokes)
    },
    onPointerUp: () => {
      if (!drawingRef.current) return
      drawingRef.current = false
      const strokes = strokesRef.current
      setStrokeCount(strokes.length)
      if (onChange) onChange(strokesToSvgPath(strokes))
    },
    onPointerCancel: () => {
      if (!drawingRef.current) return
      drawingRef.current = false
      const strokes = strokesRef.current
      setStrokeCount(strokes.length)
      if (onChange) onChange(strokesToSvgPath(strokes))
    },
    onPointerLeave: () => {
      if (!drawingRef.current) return
      drawingRef.current = false
      const strokes = strokesRef.current
      setStrokeCount(strokes.length)
      if (onChange) onChange(strokesToSvgPath(strokes))
    }
  })

  const inlineHandlers = createPointerHandlers(() => inlineCanvasRef.current, false)
  const fsHandlers = createPointerHandlers(() => fsCanvasRef.current, isPortrait)

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return
    const next = strokesRef.current.slice(0, -1)
    strokesRef.current = next
    setStrokeCount(next.length)
    syncAllCanvases(next)
    if (onChange) onChange(strokesToSvgPath(next))
  }

  const handleClear = () => {
    strokesRef.current = []
    setStrokeCount(0)
    syncAllCanvases([])
    if (onChange) onChange('')
  }

  const hasSigned = strokeCount > 0 || isValidSignaturePath(value)

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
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
            onClick={() => setIsFullscreen(true)}
            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold flex items-center gap-1 shadow-sm transition"
          >
            <span className="material-symbols-rounded text-[14px]">screen_rotation</span>
            <span>放大橫向簽名</span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokeCount === 0}
            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-600 text-[11px] font-bold transition"
          >
            復原
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={!hasSigned}
            className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-600 text-[11px] font-bold transition"
          >
            清除
          </button>
        </div>
      </div>

      {/* 表單內嵌快速簽名框 */}
      <div className="relative rounded-2xl border-2 border-dashed border-indigo-300 bg-slate-50/70 overflow-hidden">
        {!hasSigned && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400 select-none px-3 text-center">
            <span className="material-symbols-rounded text-[24px] opacity-60">draw</span>
            <span className="text-[11px] font-semibold mt-0.5">
              可直接簽寫，或點右上方「放大橫向簽名」使用超大白板
            </span>
          </div>
        )}
        <canvas
          ref={inlineCanvasRef}
          width={SIG_W * RENDER_SCALE}
          height={SIG_H * RENDER_SCALE}
          {...inlineHandlers}
          style={{ touchAction: 'none' }}
          className="w-full h-36 block cursor-crosshair select-none"
        />
        <div className="pointer-events-none absolute bottom-2 left-4 right-4 border-b border-slate-300/70" />
      </div>
      <p className="text-[10px] text-slate-400">
        向量筆跡將加密納入 SHA-256 防竄改鏈並印於政府核銷清冊；手機端推薦點擊「放大橫向簽名」更好寫。
      </p>

      {/* 全螢幕橫向放大簽名白板（手機直拿時無視系統直向鎖定強制旋轉 90° 鋪滿螢幕） */}
      {isFullscreen && (
        <div className="fixed inset-0 z-[100] bg-slate-900/95">
          {isPortrait ? (
            <div
              style={{
                position: 'fixed',
                top: '50%',
                left: '50%',
                width: `${viewport.height}px`,
                height: `${viewport.width}px`,
                transform: 'translate(-50%, -50%) rotate(90deg)',
                transformOrigin: 'center center'
              }}
              className="flex flex-col bg-slate-100 select-none overflow-hidden"
            >
              {/* 橫向全螢幕頂部操作列 */}
              <div className="h-12 px-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="material-symbols-rounded text-emerald-400 text-[20px]">
                    draw
                  </span>
                  <span className="font-extrabold text-xs sm:text-sm truncate">
                    橫向放大簽名板（請將手機轉橫書寫真實姓名）
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={strokeCount === 0}
                    className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-white text-xs font-bold transition"
                  >
                    復原
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    disabled={!hasSigned}
                    className="px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-bold transition"
                  >
                    清除重簽
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsFullscreen(false)}
                    className="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1 shadow-sm transition"
                  >
                    <span className="material-symbols-rounded text-[16px]">check</span>
                    <span>完成簽名</span>
                  </button>
                </div>
              </div>

              {/* 超大橫向手寫畫布區 */}
              <div className="flex-1 p-3 flex items-center justify-center overflow-hidden">
                <div
                  className="relative w-full h-full max-w-full max-h-full bg-white rounded-2xl border-2 border-dashed border-indigo-400 shadow-inner overflow-hidden flex items-center justify-center"
                  style={{ aspectRatio: `${SIG_W} / ${SIG_H}` }}
                >
                  {!hasSigned && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-300 select-none">
                      <span className="material-symbols-rounded text-[42px]">draw</span>
                      <span className="text-sm font-extrabold mt-1">
                        請在此超大白板簽寫您的姓名
                      </span>
                    </div>
                  )}
                  <canvas
                    ref={fsCanvasRef}
                    width={SIG_W * RENDER_SCALE}
                    height={SIG_H * RENDER_SCALE}
                    {...fsHandlers}
                    style={{ touchAction: 'none' }}
                    className="w-full h-full block cursor-crosshair select-none"
                  />
                  <div className="pointer-events-none absolute bottom-5 left-8 right-8 border-b-2 border-slate-200" />
                </div>
              </div>
            </div>
          ) : (
            /* 橫拿手機／平板／電腦端：直接呈現寬螢幕全螢幕簽名板 */
            <div className="w-full h-full flex flex-col items-center justify-center p-3 sm:p-6">
              <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-full">
                <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-rounded text-emerald-400 text-[20px]">
                      draw
                    </span>
                    <span className="font-extrabold text-sm">
                      寬版放大簽名白板（{label}）
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={strokeCount === 0}
                      className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-white text-xs font-bold transition"
                    >
                      復原
                    </button>
                    <button
                      type="button"
                      onClick={handleClear}
                      disabled={!hasSigned}
                      className="px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 disabled:opacity-40 text-white text-xs font-bold transition"
                    >
                      清除重簽
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsFullscreen(false)}
                      className="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1 shadow-sm transition"
                    >
                      <span className="material-symbols-rounded text-[16px]">check</span>
                      <span>完成簽名</span>
                    </button>
                  </div>
                </div>

                <div className="p-4 sm:p-6 bg-slate-100 flex items-center justify-center flex-1 overflow-hidden">
                  <div
                    className="relative w-full max-h-[72vh] bg-white rounded-2xl border-2 border-dashed border-indigo-400 shadow-inner overflow-hidden"
                    style={{ aspectRatio: `${SIG_W} / ${SIG_H}` }}
                  >
                    {!hasSigned && (
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-300 select-none">
                        <span className="material-symbols-rounded text-[44px]">draw</span>
                        <span className="text-base font-extrabold mt-1">
                          請在此寬版白板簽寫您的姓名
                        </span>
                      </div>
                    )}
                    <canvas
                      ref={fsCanvasRef}
                      width={SIG_W * RENDER_SCALE}
                      height={SIG_H * RENDER_SCALE}
                      {...fsHandlers}
                      style={{ touchAction: 'none' }}
                      className="w-full h-full block cursor-crosshair select-none"
                    />
                    <div className="pointer-events-none absolute bottom-6 left-8 right-8 border-b-2 border-slate-200" />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
