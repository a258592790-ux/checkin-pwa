import React, { useState, useMemo } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  buildAppUrl,
  formatTaiwanDateTime,
  normalizeCheckinFields,
  formatDistanceText,
  normalizeRosterList,
  isValidSignaturePath
} from '../lib/codes'
import { SignaturePreviewSvg } from './SignaturePad'

function renderPdfGpsTag(gpsStatus, distanceMeters) {
  if (!gpsStatus || gpsStatus === 'off') return null
  const distText = formatDistanceText(distanceMeters)
  if (gpsStatus === 'ok') {
    return (
      <span className="ml-1 px-1 py-0.2 rounded text-[9px] font-sans font-bold bg-sky-50 text-sky-800 border border-sky-300">
        📍 {distText}
      </span>
    )
  }
  if (gpsStatus === 'out_of_range') {
    return (
      <span className="ml-1 px-1 py-0.2 rounded text-[9px] font-sans font-bold bg-amber-100 text-amber-900 border border-amber-400">
        ⚠️ 超距 {distText}
      </span>
    )
  }
  if (gpsStatus === 'no_permission') {
    return (
      <span className="ml-1 px-1 py-0.2 rounded text-[9px] font-sans font-bold bg-slate-100 text-slate-700 border border-slate-400">
        ⚠️ 未授權定位
      </span>
    )
  }
  return null
}

function readAttCell(att, field) {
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

export default function AuditPdfModal({
  course,
  attendances = [],
  auditLogs = [],
  leaveRequests = [],
  onClose
}) {
  const [dateFilter, setDateFilter] = useState('ALL')
  const fields = normalizeCheckinFields(course.checkin_fields)
  const rosterList = useMemo(() => normalizeRosterList(course.roster_list), [course.roster_list])
  const verifyUrl = buildAppUrl(`/verify/${course.verify_code}`)

  const availableDates = useMemo(() => {
    const set = new Set(attendances.map((a) => a.attendance_date))
    return Array.from(set).sort()
  }, [attendances])

  const filteredAttendances = useMemo(() => {
    if (dateFilter === 'ALL') return attendances
    return attendances.filter((a) => a.attendance_date === dateFilter)
  }, [attendances, dateFilter])

  const filteredLeaves = useMemo(() => {
    if (dateFilter === 'ALL') return leaveRequests
    return leaveRequests.filter((l) => l.leave_date === dateFilter)
  }, [leaveRequests, dateFilter])

  const tailHash = auditLogs.length > 0 ? auditLogs[auditLogs.length - 1].audit_hash : 'GENESIS (尚無紀錄)'
  const printedAt = formatTaiwanDateTime(new Date().toISOString())

  return (
    <div className="print-only-container fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center">
      <div className="print-sheet bg-white rounded-3xl max-w-5xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* 頂部操作工具列（列印 PDF 時自動隱藏 .no-print） */}
        <div className="no-print px-6 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="material-symbols-rounded text-emerald-400">verified</span>
            <div>
              <h3 className="font-extrabold text-sm">政府委訓／補助課程「防偽核銷 PDF 清冊」預覽</h3>
              <p className="text-[11px] text-slate-300">
                點擊右側「列印／另存為 PDF」，於印表機目的地選擇「另存為 PDF」即可產出高解析防偽清冊
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-white"
            >
              <option value="ALL">全部上課日期（共 {attendances.length} 筆）</option>
              {availableDates.map((d) => (
                <option key={d} value={d}>
                  篩選日期：{d}
                </option>
              ))}
            </select>

            <a
              href={verifyUrl}
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1 transition"
            >
              <span className="material-symbols-rounded text-[16px]">open_in_new</span>
              開啟查核員驗證頁
            </a>

            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition"
            >
              <span className="material-symbols-rounded text-[17px]">print</span>
              列印 ／ 另存為防偽 PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <span className="material-symbols-rounded">close</span>
            </button>
          </div>
        </div>

        {/* 正式 A4 核銷清冊本體 */}
        <div className="p-6 sm:p-10 text-slate-900 space-y-6">
          {/* 表頭與右上角政府查核防偽 QR Code */}
          <div className="flex items-start justify-between gap-6 pb-5 border-b-2 border-slate-800">
            <div className="space-y-2 flex-1">
              <div className="inline-block px-2.5 py-0.5 border border-slate-800 text-[11px] font-extrabold tracking-widest">
                政府計畫核銷專用・伺服器標準時間與 SHA-256 不可竄改簽章清冊
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">
                {course.name} — 數位出勤簽到退核銷清冊
              </h1>
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-slate-700 pt-1">
                <p>
                  <strong>統計日期範圍：</strong>
                  {dateFilter === 'ALL' ? '全期課程紀錄' : dateFilter}
                </p>
                <p>
                  <strong>報表產出時間：</strong>
                  <span className="font-mono">{printedAt} (Asia/Taipei)</span>
                </p>
                <p>
                  <strong>出勤總筆數：</strong>共 {filteredAttendances.length} 筆（稽核鏈累計{' '}
                  {auditLogs.length} 次事件）
                </p>
                <p>
                  <strong>線上查核編號：</strong>
                  <span className="font-mono font-bold">{course.verify_code}</span>
                </p>
              </div>
              <p className="text-[10px] font-mono text-slate-500 break-all pt-0.5">
                <strong>課程末端防偽雜湊章 (Chain Tail SHA-256)：</strong>
                {tailHash}
              </p>
            </div>

            {/* 查核員掃碼區 */}
            <div className="shrink-0 flex flex-col items-center p-3 border-2 border-slate-800 rounded-xl bg-white">
              <QRCodeSVG value={verifyUrl} size={96} level="M" />
              <span className="text-[10px] font-extrabold text-slate-800 mt-1.5">
                政府查核線上驗證碼
              </span>
              <span className="text-[9px] font-mono text-slate-500">{course.verify_code}</span>
            </div>
          </div>

          {/* 簽到退明細總表 */}
          <div>
            <h2 className="text-sm font-extrabold text-slate-800 mb-2">
              一、學員簽到／簽退明細表（含紀錄來源與防竄改數位指紋）
            </h2>
            <table className="w-full text-left border-collapse border border-slate-400 text-[11px]">
              <thead>
                <tr className="bg-slate-100 text-slate-800">
                  <th className="border border-slate-400 py-2 px-2 text-center w-9">序</th>
                  <th className="border border-slate-400 py-2 px-2 whitespace-nowrap">日期</th>
                  {fields.map((f) => (
                    <th key={f.id} className="border border-slate-400 py-2 px-2">
                      {f.label}
                    </th>
                  ))}
                  <th className="border border-slate-400 py-2 px-2 whitespace-nowrap">
                    簽到時間（伺服器時間）
                  </th>
                  <th className="border border-slate-400 py-2 px-2 whitespace-nowrap">
                    簽退時間（伺服器時間）
                  </th>
                  <th className="border border-slate-400 py-2 px-2">來源／異常補登備註</th>
                  <th className="border border-slate-400 py-2 px-2 font-mono whitespace-nowrap">
                    SHA-256 指紋
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredAttendances.length === 0 ? (
                  <tr>
                    <td
                      colSpan={fields.length + 6}
                      className="border border-slate-400 py-8 text-center text-slate-400"
                    >
                      本區間尚無出勤簽到紀錄
                    </td>
                  </tr>
                ) : (
                  filteredAttendances.map((att, idx) => {
                    const isManualIn = att.checked_in_at && att.checkin_source === 'manual'
                    const isManualOut = att.checked_out_at && att.checkout_source === 'manual'
                    const hasManual = isManualIn || isManualOut
                    const shortHash = (att.checkout_hash || att.checkin_hash || '').slice(0, 10)
                    return (
                      <tr key={att.id || idx}>
                        <td className="border border-slate-400 py-1.5 px-2 text-center font-mono">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-400 py-1.5 px-2 font-mono whitespace-nowrap">
                          {att.attendance_date}
                        </td>
                        {fields.map((f) => (
                          <td
                            key={f.id}
                            className={`border border-slate-400 py-1.5 px-2 ${
                              f.isPrimary ? 'font-bold' : ''
                            }`}
                          >
                            <span>{readAttCell(att, f)}</span>
                            {f.isPrimary && att.is_walkin && (
                              <span className="ml-1 px-1 py-0.2 rounded text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-400">
                                臨時插班
                              </span>
                            )}
                          </td>
                        ))}
                        <td className="border border-slate-400 py-1.5 px-2 font-mono whitespace-nowrap">
                          {att.checked_in_at ? (
                            <div>
                              <span>{formatTaiwanDateTime(att.checked_in_at).slice(11)}</span>
                              <span
                                className={`ml-1 px-1 py-0.2 rounded text-[9px] font-sans font-bold ${
                                  isManualIn
                                    ? 'bg-amber-100 text-amber-900 border border-amber-400'
                                    : 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                                }`}
                              >
                                {isManualIn ? '人工補登' : '本人掃碼'}
                              </span>
                              {renderPdfGpsTag(att.checkin_gps_status, att.checkin_distance_m)}
                              {isValidSignaturePath(att.checkin_signature_svg) && (
                                <div className="mt-1">
                                  <SignaturePreviewSvg
                                    pathData={att.checkin_signature_svg}
                                    className="w-24 h-8"
                                  />
                                </div>
                              )}
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="border border-slate-400 py-1.5 px-2 font-mono whitespace-nowrap">
                          {att.checked_out_at ? (
                            <div>
                              <span>{formatTaiwanDateTime(att.checked_out_at).slice(11)}</span>
                              <span
                                className={`ml-1 px-1 py-0.2 rounded text-[9px] font-sans font-bold ${
                                  isManualOut
                                    ? 'bg-amber-100 text-amber-900 border border-amber-400'
                                    : 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                                }`}
                              >
                                {isManualOut ? '人工補登' : '本人掃碼'}
                              </span>
                              {renderPdfGpsTag(att.checkout_gps_status, att.checkout_distance_m)}
                              {isValidSignaturePath(att.checkout_signature_svg) && (
                                <div className="mt-1">
                                  <SignaturePreviewSvg
                                    pathData={att.checkout_signature_svg}
                                    className="w-24 h-8"
                                  />
                                </div>
                              )}
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="border border-slate-400 py-1.5 px-2 text-[10px]">
                          {hasManual ? (
                            <span className="text-amber-900 font-semibold">
                              補登原因：{att.manual_reason || '現場確認出席'}
                            </span>
                          ) : (
                            <span className="text-slate-500">限時動態短碼驗證通過</span>
                          )}
                        </td>
                        <td className="border border-slate-400 py-1.5 px-2 font-mono text-[10px] text-slate-600">
                          {shortHash ? `${shortHash}...` : '-'}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>

            {/* 若課程有建立白名單，自動於核銷清冊附註「應到／實到／缺席名單」 */}
            {rosterList.length > 0 && (() => {
              const targetDate =
                dateFilter !== 'ALL'
                  ? dateFilter
                  : availableDates[availableDates.length - 1] || ''
              const signedSet = new Set(
                attendances
                  .filter((a) => (!targetDate || a.attendance_date === targetDate) && a.checked_in_at)
                  .map((a) => (a.student_name || '').trim().toLowerCase())
              )
              const absentPeople = rosterList.filter((p) => !signedSet.has(p.name.toLowerCase()))
              const presentCount = rosterList.length - absentPeople.length
              return (
                <div className="mt-3 p-3 rounded-lg border border-slate-300 bg-slate-50/80 text-[10px] space-y-1">
                  <div className="font-extrabold text-slate-800">
                    👥 預建白名單出勤統計{targetDate ? `（統計日期：${targetDate}）` : ''}：應到{' '}
                    {rosterList.length} 人 ／ 實到 {presentCount} 人 ／ 未簽到（缺席）{' '}
                    {absentPeople.length} 人
                  </div>
                  {absentPeople.length > 0 ? (
                    <div className="text-slate-600 leading-relaxed">
                      <strong>未簽到名單：</strong>
                      {absentPeople
                        .map((p) => (p.company ? `${p.name}(${p.company})` : p.name))
                        .join('、')}
                    </div>
                  ) : (
                    <div className="text-emerald-700 font-semibold">
                      全員到齊（名單內學員均已完成簽到）。
                    </div>
                  )}
                </div>
              )
            })()}
          </div>

          {/* 若有請假紀錄一併附錄於核銷單 */}
          {filteredLeaves.length > 0 && (
            <div>
              <h2 className="text-sm font-extrabold text-slate-800 mb-2">
                二、同期線上請假核備紀錄（共 {filteredLeaves.length} 筆）
              </h2>
              <table className="w-full text-left border-collapse border border-slate-400 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    <th className="border border-slate-400 py-1.5 px-2 w-9 text-center">序</th>
                    <th className="border border-slate-400 py-1.5 px-2">學員識別</th>
                    <th className="border border-slate-400 py-1.5 px-2">請假日期與時段</th>
                    <th className="border border-slate-400 py-1.5 px-2">本次時數 / 累計時數</th>
                    <th className="border border-slate-400 py-1.5 px-2">申請登記時間</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLeaves.map((lv, idx) => (
                    <tr key={lv.id || idx}>
                      <td className="border border-slate-400 py-1.5 px-2 text-center font-mono">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-400 py-1.5 px-2 font-bold">
                        {lv.student_name}
                      </td>
                      <td className="border border-slate-400 py-1.5 px-2 font-mono">
                        {lv.leave_date} {lv.time_start?.slice(0, 5)}~{lv.time_end?.slice(0, 5)}
                      </td>
                      <td className="border border-slate-400 py-1.5 px-2 font-mono">
                        {lv.request_hours} hr（累計 {lv.cumulative_hours} hr）
                      </td>
                      <td className="border border-slate-400 py-1.5 px-2 font-mono">
                        {formatTaiwanDateTime(lv.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 查核說明與紙本核章欄 */}
          <div className="pt-4 space-y-6">
            <div className="p-3 border border-slate-300 rounded-lg bg-slate-50 text-[10px] text-slate-600 leading-relaxed">
              <strong>🔍 政府查核委員防偽驗證說明：</strong>
              本清冊所有簽到退時間均以雲端資料庫伺服器標準時間（UTC+8 台灣時區）即時寫入並透過資料庫觸發器鎖定禁止竄改。查核人員可使用手機掃描右上角 QR Code（或開啟網址{' '}
              <span className="font-mono underline">{verifyUrl}</span>
              ），直接連線雲端資料庫比對原始紀錄並自動執行 SHA-256 區塊鏈雜湊完整性驗算。
            </div>

            <div className="grid grid-cols-3 gap-6 pt-4 text-xs font-bold text-slate-800">
              <div className="border-t border-slate-400 pt-2">課務助教／承辦人簽章：</div>
              <div className="border-t border-slate-400 pt-2">授課講師簽章：</div>
              <div className="border-t border-slate-400 pt-2">計畫主持人／單位主管覆核：</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
