import React, { useEffect, useState, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import Swal from 'sweetalert2'
import { rpcGetCourseForLeave, rpcSubmitLeaveRequest } from '../lib/dataService'
import { getTaiwanDateString, PROFILE_CACHE_KEY, normalizeLeaveFields } from '../lib/codes'

export default function LeavePage() {
  const { leaveCode } = useParams()
  const [loading, setLoading] = useState(true)
  const [courseInfo, setCourseInfo] = useState(null)
  const [agreedNotice, setAgreedNotice] = useState(false)

  // 主辦方自訂的請假欄位填寫值：{ [field.id]: value }
  const [formValues, setFormValues] = useState({})
  // 系統核心時數計算欄位（固定保留以計算請假與累計時數）
  const [leaveDate, setLeaveDate] = useState(getTaiwanDateString())
  const [timeStart, setTimeStart] = useState('09:00')
  const [timeEnd, setTimeEnd] = useState('12:00')

  const [submitting, setSubmitting] = useState(false)
  const [submittedResult, setSubmittedResult] = useState(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    rpcGetCourseForLeave(leaveCode)
      .then((info) => {
        if (!active) return
        setCourseInfo(info)
        if (info?.valid) {
          const lFields = normalizeLeaveFields(info.leaveFields)
          const primaryField = lFields.find((f) => f.isPrimary) || lFields[0]

          // 自動帶入學員先前快取的基本資料
          let cachedProfile = {}
          try {
            cachedProfile = JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) || '{}') || {}
          } catch {
            cachedProfile = {}
          }

          const initVals = {}
          lFields.forEach((f) => {
            const isReasonField =
              f.id === 'leave_reason' || f.label.includes('事由') || f.label.includes('原因')
            const cachedVal = isReasonField
              ? ''
              : cachedProfile[`label:${f.label}`] ||
                (f.isPrimary ? cachedProfile.studentName : '') ||
                (f.id === 'leave_company' ? cachedProfile.companyName : '') ||
                (f.id === 'leave_title' ? cachedProfile.jobTitle : '') ||
                ''

            if (f.type === 'select') {
              const opts = f.options || []
              initVals[f.id] = opts.includes(cachedVal)
                ? cachedVal
                : f.required && opts.length > 0
                  ? opts[0]
                  : ''
            } else {
              initVals[f.id] = cachedVal
            }
          })
          setFormValues(initVals)

          const limit = info.leaveHourLimit || 6
          Swal.fire({
            icon: 'info',
            title: '📋 課程線上請假注意需知',
            html: `
              <div class="text-left text-xs sm:text-sm text-slate-600 space-y-2.5 leading-relaxed">
                <p>1. 本表單僅供「<strong>${info.courseName}</strong>」學員辦理正式請假登記。</p>
                <p>2. <strong>請假時數上限提醒</strong>：本課程規定請假累計上限為 <strong class="text-rose-600">${limit} 小時</strong>。系統將自動加總您於本課程的歷次請假時數。</p>
                <p>3. 送出前請確認「<strong>${primaryField.label}</strong>」與平時簽到退填寫一致，以利系統準確歸戶統計。</p>
                <p>4. 您所填寫的資料受資料庫安全機制保護，僅供主辦單位課務管理使用。</p>
              </div>
            `,
            confirmButtonText: '我已閱讀並同意',
            confirmButtonColor: '#4f46e5',
            allowOutsideClick: false
          }).then(() => {
            if (active) setAgreedNotice(true)
          })
        }
      })
      .catch((err) => {
        if (!active) return
        setCourseInfo({ valid: false, message: err.message || '讀取請假資訊失敗' })
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [leaveCode])

  // 即時試算本次請假時數
  const previewHours = useMemo(() => {
    if (!timeStart || !timeEnd) return 0
    const [sh, sm] = timeStart.split(':').map(Number)
    const [eh, em] = timeEnd.split(':').map(Number)
    const diff = Math.round((((eh * 60 + em) - (sh * 60 + sm)) / 60) * 100) / 100
    return diff > 0 ? diff : 0
  }, [timeStart, timeEnd])

  const fields = normalizeLeaveFields(courseInfo?.leaveFields)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return

    if (previewHours <= 0) {
      Swal.fire({
        icon: 'warning',
        title: '請假時段設定錯誤',
        text: '結束時間必須晚於開始時間！',
        confirmButtonColor: '#4f46e5'
      })
      return
    }

    let primaryValue = ''
    let companyVal = ''
    let titleVal = ''
    let phoneVal = ''
    let emailVal = ''
    let reasonVal = ''
    const customData = {}
    const receiptEntries = []

    for (const f of fields) {
      const val = String(formValues[f.id] ?? '').trim()
      if ((f.isPrimary || f.required) && !val) {
        Swal.fire({ icon: 'warning', title: `請填寫「${f.label}」` })
        return
      }
      if (f.isPrimary) {
        primaryValue = val
      } else {
        customData[f.id] = val
        customData[f.label] = val
        if (f.id === 'leave_company' || f.label.includes('公司') || f.label.includes('單位')) {
          companyVal = val
        }
        if (f.id === 'leave_title' || f.label.includes('職稱')) {
          titleVal = val
        }
        if (f.id === 'leave_phone' || f.label.includes('手機') || f.label.includes('電話')) {
          phoneVal = val
        }
        if (
          f.id === 'leave_email' ||
          f.label.toLowerCase().includes('email') ||
          f.label.includes('信箱')
        ) {
          emailVal = val
        }
        if (f.id === 'leave_reason' || f.label.includes('事由') || f.label.includes('原因')) {
          reasonVal = val
        }
      }
      receiptEntries.push({ label: f.label, value: val || '-' })
    }

    setSubmitting(true)
    try {
      const res = await rpcSubmitLeaveRequest({
        leaveCode,
        company: companyVal,
        name: primaryValue,
        title: titleVal,
        phone: phoneVal,
        email: emailVal,
        leaveDate,
        timeStart,
        timeEnd,
        reason: reasonVal,
        customData
      })

      if (!res?.success) {
        Swal.fire({
          icon: 'error',
          title: '請假單送出失敗',
          text: res?.message || '請檢查欄位是否正確',
          confirmButtonColor: '#4f46e5'
        })
        return
      }

      // 儲存非事由類個人資料至快取方便下次免重填
      try {
        const prevCache = JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) || '{}') || {}
        const nextCache = {
          ...prevCache,
          studentName: primaryValue || prevCache.studentName || '',
          companyName: companyVal || prevCache.companyName || '',
          jobTitle: titleVal || prevCache.jobTitle || ''
        }
        fields.forEach((f) => {
          const isReason =
            f.id === 'leave_reason' || f.label.includes('事由') || f.label.includes('原因')
          const v = String(formValues[f.id] ?? '').trim()
          if (v && !isReason) nextCache[`label:${f.label}`] = v
        })
        localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(nextCache))
      } catch {
        // ignore
      }

      const usedHours = Number(res.usedHours || previewHours)
      const limit = Number(courseInfo?.leaveHourLimit || 6)
      const isOverLimit = usedHours >= limit

      setSubmittedResult({
        name: primaryValue,
        entries: receiptEntries,
        leaveDate,
        timeStart,
        timeEnd,
        previewHours,
        usedHours
      })

      // 彈出 AI 小提醒顯示累計請假時數
      await Swal.fire({
        icon: isOverLimit ? 'warning' : 'success',
        title: '🤖 AI 課務小提醒：請假單已送出！',
        html: `
          <div class="text-left text-sm text-slate-700 space-y-2.5 leading-relaxed mt-2">
            <p>親愛的 <strong>${primaryValue}</strong> 您好，系統已收到您的請假申請：</p>
            <div class="p-3.5 rounded-xl ${
              isOverLimit ? 'bg-amber-50 border border-amber-300' : 'bg-indigo-50 border border-indigo-100'
            }">
              <p>● 本次請假時數：<strong>${previewHours} 小時</strong></p>
              <p class="mt-1">● 本課程累計請假總時數：<strong class="${
                isOverLimit ? 'text-rose-600 text-base' : 'text-indigo-700 text-base'
              }">${usedHours} 小時</strong>（規定上限：${limit} 小時）</p>
            </div>
            ${
              isOverLimit
                ? `<p class="text-xs text-rose-600 font-semibold">⚠️ 溫馨提醒：您的累計請假時數已達或超過 ${limit} 小時上限，請留意結業證書或出勤考核規範，建議主動與課務助教聯繫確認。</p>`
                : `<p class="text-xs text-slate-500">距離請假上限尚餘 <strong>${Math.max(
                    0,
                    Math.round((limit - usedHours) * 100) / 100
                  )} 小時</strong>，祝您諸事順心！</p>`
            }
          </div>
        `,
        confirmButtonText: '我知道了',
        confirmButtonColor: '#4f46e5'
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: '系統連線失敗', text: err.message })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50/60 to-violet-100/70 py-8 px-4 flex items-center justify-center">
      <div className="max-w-xl w-full bg-white rounded-3xl shadow-xl shadow-indigo-100/80 border border-white overflow-hidden">
        {/* 頂部橫幅 */}
        <div className="p-6 sm:p-7 bg-gradient-to-r from-indigo-700 to-violet-600 text-white">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/20 text-xs font-bold mb-2.5">
            <span className="material-symbols-rounded text-[16px]">event_busy</span>
            學員線上請假申請單
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold leading-snug">
            {loading ? '正在載入課程資訊...' : courseInfo?.courseName || '課程線上請假'}
          </h1>
          {courseInfo?.valid && (
            <p className="text-xs text-indigo-100 mt-1">
              系統已自動綁定本課程・請假時數提醒上限：{courseInfo.leaveHourLimit || 6} 小時
            </p>
          )}
        </div>

        <div className="p-6 sm:p-8">
          {loading ? (
            <div className="py-12 text-center text-slate-400">正在載入請假表單...</div>
          ) : !courseInfo?.valid ? (
            <div className="text-center py-8 space-y-3">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <span className="material-symbols-rounded text-[34px]">lock</span>
              </div>
              <h2 className="text-lg font-extrabold text-slate-800">
                {courseInfo?.message || '此課程目前未開放線上請假'}
              </h2>
              <p className="text-xs text-slate-500">
                請確認連結是否正確，或直接聯繫課程主辦單位協助辦理。
              </p>
            </div>
          ) : submittedResult ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <span className="material-symbols-rounded text-[38px]">task_alt</span>
              </div>
              <h2 className="text-xl font-extrabold text-slate-800">請假申請已完成登記</h2>
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-left text-xs space-y-2">
                {(submittedResult.entries || []).map((entry, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span className="text-slate-400">{entry.label}</span>
                    <span className="font-semibold text-slate-800 text-right max-w-[240px]">
                      {entry.value}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between pt-1.5 border-t border-slate-200/70">
                  <span className="text-slate-400">請假時段</span>
                  <span className="font-mono font-semibold text-slate-700">
                    {submittedResult.leaveDate} {submittedResult.timeStart}~{submittedResult.timeEnd}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">本次時數／累計總時數</span>
                  <span className="font-bold text-indigo-600">
                    {submittedResult.previewHours}h ／ 累計 {submittedResult.usedHours}h
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubmittedResult(null)}
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800 underline"
              >
                繼續申請其他日期請假
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {!agreedNotice && (
                <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs font-semibold">
                  請先閱讀並確認請假需知視窗。
                </div>
              )}

              {/* 動態渲染主辦方為本課程自訂的請假欄位 */}
              <div className="grid sm:grid-cols-2 gap-3.5">
                {fields.map((field) => {
                  const isWide =
                    field.id === 'leave_reason' ||
                    field.label.includes('事由') ||
                    field.label.includes('原因') ||
                    field.label.includes('說明')

                  return (
                    <div key={field.id} className={isWide ? 'sm:col-span-2' : ''}>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {field.label}{' '}
                        {field.isPrimary || field.required ? (
                          <span className="text-rose-500">*</span>
                        ) : (
                          <span className="text-slate-400 font-normal">（選填）</span>
                        )}
                      </label>

                      {field.type === 'select' ? (
                        <select
                          required={Boolean(field.required)}
                          value={formValues[field.id] ?? ''}
                          onChange={(e) =>
                            setFormValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-sm"
                        >
                          {!field.required && <option value="">-- 請選擇（選填）--</option>}
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : isWide ? (
                        <textarea
                          rows="2"
                          required={Boolean(field.isPrimary || field.required)}
                          value={formValues[field.id] ?? ''}
                          onChange={(e) =>
                            setFormValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                          }
                          placeholder={field.placeholder || `請輸入${field.label}`}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-sm"
                        />
                      ) : (
                        <input
                          type="text"
                          required={Boolean(field.isPrimary || field.required)}
                          value={formValues[field.id] ?? ''}
                          onChange={(e) =>
                            setFormValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                          }
                          placeholder={field.placeholder || `請輸入${field.label}`}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-sm"
                        />
                      )}
                    </div>
                  )
                })}
              </div>

              {/* 系統核心時數計算區塊：請假日期＋起迄時段 */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">
                    請假日期與起迄時間 <span className="text-rose-500">*</span>
                  </label>
                  <span
                    className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full ${
                      previewHours > 0
                        ? 'bg-indigo-100 text-indigo-700'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {previewHours > 0 ? `預計請假：${previewHours} 小時` : '時段設定無效'}
                  </span>
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <span className="block text-[11px] text-slate-500 mb-1">請假日期</span>
                    <input
                      type="date"
                      required
                      value={leaveDate}
                      onChange={(e) => setLeaveDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 mb-1">開始時間</span>
                    <input
                      type="time"
                      required
                      value={timeStart}
                      onChange={(e) => setTimeStart(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 mb-1">結束時間</span>
                    <input
                      type="time"
                      required
                      value={timeEnd}
                      onChange={(e) => setTimeEnd(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 disabled:opacity-60 text-white font-extrabold text-sm shadow-md shadow-indigo-200 flex items-center justify-center gap-2 transition"
              >
                <span className="material-symbols-rounded text-[19px]">send</span>
                <span>{submitting ? '正在送出請假單...' : '送出線上請假申請'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
