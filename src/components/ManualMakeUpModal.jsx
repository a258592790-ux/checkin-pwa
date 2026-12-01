import React, { useState } from 'react'
import Swal from 'sweetalert2'
import { getTaiwanDateString, normalizeCheckinFields } from '../lib/codes'
import { submitManualAttendance } from '../lib/dataService'

const QUICK_REASONS = [
  '學員手機沒電，現場確認本人出席',
  '忘記攜帶手機，講師現場確認本人出席',
  '現場行動網路異常無法開啟網頁',
  '長者學員不熟悉手機掃碼操作'
]

export default function ManualMakeUpModal({ user, course, onClose, onSuccess }) {
  const fields = normalizeCheckinFields(course.checkin_fields)
  const [attendanceDate, setAttendanceDate] = useState(getTaiwanDateString())
  const [action, setAction] = useState('簽到')
  const [manualReason, setManualReason] = useState('')
  const [formValues, setFormValues] = useState(() => {
    const init = {}
    fields.forEach((f) => {
      init[f.id] = f.type === 'select' && f.options?.length ? f.options[0] : ''
    })
    return init
  })
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return

    let primaryVal = ''
    let companyVal = ''
    let titleVal = ''
    const customData = {}

    for (const f of fields) {
      const val = String(formValues[f.id] ?? '').trim()
      if ((f.isPrimary || f.required) && !val) {
        Swal.fire({ icon: 'warning', title: `請填寫「${f.label}」` })
        return
      }
      if (f.isPrimary) {
        primaryVal = val
      } else {
        customData[f.id] = val
        customData[f.label] = val
        if (f.id === 'field_company' || f.label.includes('公司') || f.label.includes('單位')) {
          companyVal = val
        }
        if (f.id === 'field_title' || f.label.includes('職稱')) {
          titleVal = val
        }
      }
    }

    if (manualReason.trim().length < 2) {
      Swal.fire({ icon: 'warning', title: '請填寫明確的「人工補登原因」以供政府稽核備查' })
      return
    }

    setSubmitting(true)
    try {
      const res = await submitManualAttendance(user, {
        courseId: course.id,
        attendanceDate,
        studentName: primaryVal,
        companyName: companyVal,
        jobTitle: titleVal,
        action,
        manualReason: manualReason.trim(),
        customData
      })

      if (!res?.success) {
        Swal.fire({
          icon: 'error',
          title: '無法執行補登',
          text: res?.message || '該時段已有紀錄，禁止覆蓋原始資料'
        })
        return
      }

      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: `已完成「${primaryVal}」人工補登並寫入防竄改稽核鏈！`,
        showConfirmButton: false,
        timer: 2500
      })
      onSuccess()
    } catch (err) {
      Swal.fire({ icon: 'error', title: '補登失敗', text: err.message })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
      >
        <div className="p-5 sm:p-6 bg-amber-50 border-b border-amber-200/80 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-200/80 text-amber-900 text-[11px] font-extrabold">
              <span className="material-symbols-rounded text-[14px]">edit_document</span>
              政府稽核異常留痕機制
            </span>
            <h3 className="font-extrabold text-slate-800 text-lg mt-1">助教人工異常補登</h3>
            <p className="text-xs text-slate-600 mt-0.5">{course.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700"
          >
            <span className="material-symbols-rounded">close</span>
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 leading-relaxed">
            🔒 <strong>防竄改說明</strong>：系統嚴禁修改既有掃碼時間。此處新增之紀錄將明確標示為「<strong className="text-amber-700">人工補登</strong>」並連同補登原因與實際操作時間寫入 SHA-256 稽核鏈，供查核委員公開檢視。
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">上課日期 *</label>
              <input
                type="date"
                required
                value={attendanceDate}
                onChange={(e) => setAttendanceDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">補登動作 *</label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
                {['簽到', '簽退'].map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setAction(act)}
                    className={`py-1.5 rounded-lg font-extrabold text-xs transition ${
                      action === act ? 'bg-white text-amber-700 shadow-sm' : 'text-slate-500'
                    }`}
                  >
                    補{act}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {fields.map((f) => (
            <div key={f.id}>
              <label className="block font-bold text-slate-700 mb-1">
                {f.label} {f.isPrimary || f.required ? <span className="text-rose-500">*</span> : ''}
              </label>
              {f.type === 'select' ? (
                <select
                  required={Boolean(f.required)}
                  value={formValues[f.id] ?? ''}
                  onChange={(e) => setFormValues((prev) => ({ ...prev, [f.id]: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  {(f.options || []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required={Boolean(f.isPrimary || f.required)}
                  value={formValues[f.id] ?? ''}
                  onChange={(e) => setFormValues((prev) => ({ ...prev, [f.id]: e.target.value }))}
                  placeholder={f.placeholder || `請輸入${f.label}`}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              )}
            </div>
          ))}

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              人工補登原因說明（必填，將印於核銷清冊） <span className="text-rose-500">*</span>
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setManualReason(r)}
                  className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-semibold transition"
                >
                  {r}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              value={manualReason}
              onChange={(e) => setManualReason(e.target.value)}
              placeholder="請填寫具體補登事由..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-amber-300 focus:border-amber-500 outline-none text-sm"
            />
          </div>
        </div>

        <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold shadow-sm flex items-center gap-1.5"
          >
            <span className="material-symbols-rounded text-[17px]">verified_user</span>
            <span>{submitting ? '寫入稽核鏈中...' : `確認人工補${action}並留痕`}</span>
          </button>
        </div>
      </form>
    </div>
  )
}
