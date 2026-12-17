import React, { useEffect, useState, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { rpcGetCourseAuditVerification } from '../lib/dataService'
import {
  formatTaiwanDateTime,
  normalizeCheckinFields,
  computeSha256Hex,
  buildAuditPayload,
  formatDistanceText,
  isValidSignaturePath
} from '../lib/codes'
import { SignaturePreviewSvg } from '../components/SignaturePad'

function renderVerifyGpsBadge(gpsStatus, distanceMeters) {
  if (!gpsStatus || gpsStatus === 'off') return null
  const distText = formatDistanceText(distanceMeters)
  if (gpsStatus === 'ok') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-100 text-sky-800">
        📍 現場 {distText}
      </span>
    )
  }
  if (gpsStatus === 'out_of_range') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800">
        ⚠️ 超距 {distText}
      </span>
    )
  }
  if (gpsStatus === 'no_permission') {
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-200 text-slate-700">
        ⚠️ 未授權定位
      </span>
    )
  }
  return null
}

function getVerifyCellValue(att, field) {
  if (field.isPrimary) return att.student_name || '-'
  if (att.custom_data && att.custom_data[field.id]) return att.custom_data[field.id]
  if (att.custom_data && att.custom_data[field.label]) return att.custom_data[field.label]
  if (field.id === 'field_company' || field.label.includes('公司') || field.label.includes('單位')) {
    return att.company_name || '-'
  }
  if (field.id === 'field_title' || field.label.includes('職稱')) {
    return att.job_title || '-'
  }
  return '-'
}

export default function VerifyPage() {
  const { verifyCode } = useParams()
  const [loading, setLoading] = useState(true)
  const [auditData, setAuditData] = useState(null)
  const [chainResult, setChainResult] = useState({
    checked: false,
    valid: true,
    verifiedCount: 0,
    brokenSeq: null,
    rowStatus: {}
  })
  const [activeTab, setActiveTab] = useState('roster')
  const [dateFilter, setDateFilter] = useState('ALL')
  const [keyword, setKeyword] = useState('')

  useEffect(() => {
    let mounted = true
    setLoading(true)
    rpcGetCourseAuditVerification(verifyCode)
      .then(async (res) => {
        if (!mounted) return
        setAuditData(res)
        if (res?.valid && Array.isArray(res.auditLogs)) {
          // 瀏覽器端現場逐筆獨立重新驗算整條 SHA-256 區塊鏈雜湊鏈
          let expectedPrev = 'GENESIS'
          let allOk = true
          let brokenSeq = null
          const rowStatus = {}

          for (const log of res.auditLogs) {
            const payload = buildAuditPayload({
              prevHash: log.prev_hash,
              courseId: log.course_id || res.courseId,
              seqNo: log.seq_no,
              attendanceDate: log.attendance_date,
              studentName: log.student_name,
              action: log.action,
              recordSource: log.record_source,
              manualReason: log.manual_reason,
              recordedAtIso: log.recorded_at
            })
            const recomputed = await computeSha256Hex(payload)
            const prevMatches = log.prev_hash === expectedPrev
            const hashMatches = recomputed === log.audit_hash
            const ok = prevMatches && hashMatches
            rowStatus[log.seq_no] = ok
            if (!ok && allOk) {
              allOk = false
              brokenSeq = log.seq_no
            }
            expectedPrev = log.audit_hash
          }

          if (mounted) {
            setChainResult({
              checked: true,
              valid: allOk,
              verifiedCount: res.auditLogs.length,
              brokenSeq,
              rowStatus
            })
          }
        }
      })
      .catch((err) => {
        if (!mounted) return
        setAuditData({ valid: false, message: err.message || '無法連線雲端查核伺服器' })
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })

    return () => {
      mounted = false
    }
  }, [verifyCode])

  const fields = normalizeCheckinFields(auditData?.checkinFields)
  const attendances = auditData?.attendances || []
  const auditLogs = auditData?.auditLogs || []

  const availableDates = useMemo(() => {
    const s = new Set(attendances.map((a) => a.attendance_date))
    return Array.from(s).sort()
  }, [attendances])

  const filteredAttendances = useMemo(() => {
    return attendances.filter((a) => {
      if (dateFilter !== 'ALL' && a.attendance_date !== dateFilter) return false
      if (keyword.trim()) {
        const kw = keyword.trim().toLowerCase()
        const matchName = (a.student_name || '').toLowerCase().includes(kw)
        const matchHash =
          (a.checkin_hash || '').toLowerCase().includes(kw) ||
          (a.checkout_hash || '').toLowerCase().includes(kw)
        return matchName || matchHash
      }
      return true
    })
  }, [attendances, dateFilter, keyword])

  const tailHash =
    auditLogs.length > 0 ? auditLogs[auditLogs.length - 1].audit_hash : 'GENESIS (尚無紀錄)'

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      {/* 政府查核頂部官方深色橫幅 */}
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 flex items-center justify-center">
              <span className="material-symbols-rounded text-[26px]">policy</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold tracking-wider text-emerald-400 uppercase">
                  政府委訓／補助計畫・雲端原始出勤唯讀查驗平台
                </span>
              </div>
              <h1 className="text-lg sm:text-xl font-black mt-0.5">
                {loading
                  ? '正在連線雲端資料庫驗證...'
                  : auditData?.courseName || '查無對應課程'}
              </h1>
            </div>
          </div>

          {auditData?.valid && (
            <div className="text-xs text-slate-300 font-mono bg-slate-800/90 px-3.5 py-2 rounded-xl border border-slate-700">
              <div>查核編號：{auditData.verifyCode}</div>
              <div>查驗時間：{formatTaiwanDateTime(auditData.serverVerifiedAt)}</div>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 mt-6 space-y-6">
        {loading ? (
          <div className="bg-white rounded-3xl p-14 text-center text-slate-500 shadow-sm border border-slate-200">
            正在從雲端資料庫讀取不可竄改稽核鏈並執行 SHA-256 密碼學驗算...
          </div>
        ) : !auditData?.valid ? (
          <div className="bg-white rounded-3xl p-12 text-center shadow-sm border border-rose-200 space-y-3">
            <span className="material-symbols-rounded text-5xl text-rose-500">gpp_bad</span>
            <h2 className="text-xl font-extrabold text-slate-800">
              {auditData?.message || '查無此核銷驗證碼'}
            </h2>
            <p className="text-xs text-slate-500">
              請確認您掃描的防偽核銷清冊 QR Code 是否完整且未經變造。
            </p>
          </div>
        ) : (
          <>
            {/* SHA-256 區塊鏈雜湊完整性自動驗算結果大看板 */}
            <section
              className={`rounded-3xl p-6 sm:p-7 border-2 shadow-sm ${
                chainResult.valid
                  ? 'bg-emerald-50/90 border-emerald-400 text-emerald-950'
                  : 'bg-rose-50 border-rose-400 text-rose-950'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                      chainResult.valid
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-200'
                        : 'bg-rose-600 text-white'
                    }`}
                  >
                    <span className="material-symbols-rounded text-[28px]">
                      {chainResult.valid ? 'verified_user' : 'report'}
                    </span>
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-black">
                      {chainResult.valid
                        ? '✅ 雲端原始紀錄比對通過・SHA-256 防竄改雜湊鏈 100% 完整'
                        : `⚠️ 警告：偵測到第 #${chainResult.brokenSeq} 筆稽核鏈雜湊不一致！`}
                    </h2>
                    <p className="text-xs opacity-85 mt-1 leading-relaxed">
                      本頁面資料直接取自雲端資料庫唯讀安全介面（非主辦方本機檔案），並已於您的瀏覽器現場逐筆重新計算{' '}
                      <strong>{chainResult.verifiedCount} 筆</strong> 出勤事件的 SHA-256 雜湊鏈。請將下方時間與紙本／PDF 核銷清冊比對，即可確認零事後竄改。
                    </p>
                    <p className="text-[11px] font-mono mt-2 bg-white/70 px-3 py-1.5 rounded-lg border border-emerald-200/80 break-all">
                      <strong>末端防偽雜湊章 (Chain Tail SHA-256)：</strong>
                      {tailHash}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* 篩選與檢視分頁切換 */}
            <section className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 sm:p-5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex p-1 rounded-2xl bg-slate-200/80 gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('roster')}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                      activeTab === 'roster'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    📋 簽到退核銷總表 ({attendances.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('chain')}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                      activeTab === 'chain'
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    🔗 SHA-256 稽核軌跡鏈 ({auditLogs.length})
                  </button>
                </div>

                {activeTab === 'roster' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={dateFilter}
                      onChange={(e) => setDateFilter(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700"
                    >
                      <option value="ALL">全部日期</option>
                      {availableDates.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                      placeholder="搜尋姓名或指紋碼..."
                      className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="p-5 sm:p-6 text-xs overflow-x-auto">
                {activeTab === 'roster' ? (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b-2 border-slate-200 text-slate-500">
                        <th className="py-2.5 px-3 whitespace-nowrap">序</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">日期</th>
                        {fields.map((f) => (
                          <th key={f.id} className="py-2.5 px-3 whitespace-nowrap">
                            {f.label}
                          </th>
                        ))}
                        <th className="py-2.5 px-3 whitespace-nowrap">雲端簽到時間與來源</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">雲端簽退時間與來源</th>
                        <th className="py-2.5 px-3">異常補登原因備註</th>
                        <th className="py-2.5 px-3 font-mono whitespace-nowrap">防偽指紋碼</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAttendances.length === 0 ? (
                        <tr>
                          <td
                            colSpan={fields.length + 6}
                            className="py-10 text-center text-slate-400"
                          >
                            無符合條件之出勤紀錄
                          </td>
                        </tr>
                      ) : (
                        filteredAttendances.map((a, idx) => {
                          const manualIn = a.checked_in_at && a.checkin_source === 'manual'
                          const manualOut = a.checked_out_at && a.checkout_source === 'manual'
                          const hashShort = (a.checkout_hash || a.checkin_hash || '').slice(0, 12)
                          return (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="py-3 px-3 font-mono text-slate-400">{idx + 1}</td>
                              <td className="py-3 px-3 font-mono whitespace-nowrap">
                                {a.attendance_date}
                              </td>
                              {fields.map((f) => (
                                <td
                                  key={f.id}
                                  className={`py-3 px-3 ${
                                    f.isPrimary ? 'font-bold text-slate-900' : 'text-slate-600'
                                  }`}
                                >
                                  <span>{getVerifyCellValue(a, f)}</span>
                                  {f.isPrimary && a.is_walkin && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                                      臨時插班
                                    </span>
                                  )}
                                </td>
                              ))}
                              <td className="py-3 px-3 whitespace-nowrap">
                                {a.checked_in_at ? (
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono font-semibold text-slate-800">
                                        {formatTaiwanDateTime(a.checked_in_at)}
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                          manualIn
                                            ? 'bg-amber-100 text-amber-800'
                                            : 'bg-emerald-100 text-emerald-800'
                                        }`}
                                      >
                                        {manualIn ? '人工補登' : '本人掃碼'}
                                      </span>
                                      {renderVerifyGpsBadge(a.checkin_gps_status, a.checkin_distance_m)}
                                    </div>
                                    {isValidSignaturePath(a.checkin_signature_svg) && (
                                      <SignaturePreviewSvg
                                        pathData={a.checkin_signature_svg}
                                        className="w-24 h-8"
                                      />
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-300">-</span>
                                )}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                {a.checked_out_at ? (
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono font-semibold text-slate-800">
                                        {formatTaiwanDateTime(a.checked_out_at)}
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                          manualOut
                                            ? 'bg-amber-100 text-amber-800'
                                            : 'bg-emerald-100 text-emerald-800'
                                        }`}
                                      >
                                        {manualOut ? '人工補登' : '本人掃碼'}
                                      </span>
                                      {renderVerifyGpsBadge(a.checkout_gps_status, a.checkout_distance_m)}
                                    </div>
                                    {isValidSignaturePath(a.checkout_signature_svg) && (
                                      <SignaturePreviewSvg
                                        pathData={a.checkout_signature_svg}
                                        className="w-24 h-8"
                                      />
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-300">-</span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-slate-600">
                                {a.manual_reason ? (
                                  <span className="text-amber-800 font-semibold">
                                    {a.manual_reason}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                              <td className="py-3 px-3 font-mono text-[11px] text-slate-500">
                                {hashShort ? `${hashShort}...` : '-'}
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                ) : (
                  <div className="space-y-2.5">
                    {auditLogs.length === 0 ? (
                      <div className="py-10 text-center text-slate-400">尚無任何稽核事件</div>
                    ) : (
                      auditLogs.map((log) => {
                        const isOk = chainResult.rowStatus[log.seq_no] !== false
                        return (
                          <div
                            key={log.seq_no}
                            className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="px-2.5 py-0.5 rounded-lg bg-slate-800 text-white font-mono font-bold text-[11px]">
                                  #{log.seq_no}
                                </span>
                                <span className="font-extrabold text-slate-800 text-sm">
                                  {log.student_name}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold text-[11px]">
                                  {log.action}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                                    log.record_source === 'manual'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {log.record_source === 'manual'
                                    ? `人工補登（原因：${log.manual_reason}）`
                                    : log.manual_reason
                                      ? `學員本人限時掃碼・${log.manual_reason}`
                                      : '學員本人限時掃碼'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-slate-500">
                                  {formatTaiwanDateTime(log.recorded_at)}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                                    isOk
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {isOk ? '✓ SHA-256 吻合' : '✗ 雜湊異常'}
                                </span>
                              </div>
                            </div>

                            <div className="grid sm:grid-cols-2 gap-2 text-[10px] font-mono text-slate-500 pt-1 border-t border-slate-200/60">
                              <div className="truncate" title={log.prev_hash}>
                                前筆指紋 (prev_hash)：{log.prev_hash}
                              </div>
                              <div className="truncate text-slate-700 font-semibold" title={log.audit_hash}>
                                本筆指紋 (audit_hash)：{log.audit_hash}
                              </div>
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  )
}
