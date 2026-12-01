import React from 'react'
import { generateShortCode } from '../lib/codes'

const CHECKIN_TEMPLATES = [
  {
    name: '🏢 企業培訓（姓名＋公司＋職稱）',
    fields: [
      { id: 'primary_name', label: '學員姓名', placeholder: '請輸入真實姓名', type: 'text', options: [], required: true, isPrimary: true },
      { id: 'field_company', label: '公司／單位名稱', placeholder: '請輸入任職公司或機構', type: 'text', options: [], required: true, isPrimary: false },
      { id: 'field_title', label: '職稱', placeholder: '例如：專員、工程師、經理', type: 'text', options: [], required: true, isPrimary: false }
    ]
  },
  {
    name: '🎓 校園課程（姓名＋學號＋系級）',
    fields: [
      { id: 'primary_name', label: '學生姓名', placeholder: '請輸入真實姓名', type: 'text', options: [], required: true, isPrimary: true },
      { id: 'field_sid', label: '學號', placeholder: '例如：B11205001', type: 'text', options: [], required: true, isPrimary: false },
      { id: 'field_dept', label: '系所年級', placeholder: '例如：資管系三年級', type: 'text', options: [], required: true, isPrimary: false }
    ]
  },
  {
    name: '🍱 活動講座（含電話＋便當葷素選單）',
    fields: [
      { id: 'primary_name', label: '參加者姓名', placeholder: '請輸入姓名', type: 'text', options: [], required: true, isPrimary: true },
      { id: 'field_company', label: '服務單位', placeholder: '選填單位名稱', type: 'text', options: [], required: false, isPrimary: false },
      { id: 'field_phone', label: '聯絡手機', placeholder: '09xx-xxx-xxx', type: 'text', options: [], required: true, isPrimary: false },
      { id: 'field_meal', label: '餐飲偏好', placeholder: '請選擇餐點', type: 'select', options: ['葷食', '素食', '不用餐'], required: true, isPrimary: false }
    ]
  },
  {
    name: '⚡ 極簡簽到（只填姓名）',
    fields: [
      { id: 'primary_name', label: '姓名', placeholder: '請輸入您的姓名', type: 'text', options: [], required: true, isPrimary: true }
    ]
  }
]

const LEAVE_TEMPLATES = [
  {
    name: '🏢 企業標準請假單（姓名＋公司＋職稱＋手機＋Email＋事由）',
    fields: [
      { id: 'primary_name', label: '學員姓名', placeholder: '請填寫真實姓名（須與簽到一致）', type: 'text', options: [], required: true, isPrimary: true },
      { id: 'leave_company', label: '公司／單位名稱', placeholder: '請填寫任職單位', type: 'text', options: [], required: true, isPrimary: false },
      { id: 'leave_title', label: '職稱', placeholder: '例如：專員、經理', type: 'text', options: [], required: true, isPrimary: false },
      { id: 'leave_phone', label: '聯絡手機', placeholder: '0912-345-678', type: 'text', options: [], required: true, isPrimary: false },
      { id: 'leave_email', label: '電子信箱 (Email)', placeholder: 'name@example.com', type: 'text', options: [], required: true, isPrimary: false },
      { id: 'leave_reason', label: '請假事由', placeholder: '請說明請假原因', type: 'text', options: [], required: true, isPrimary: false }
    ]
  },
  {
    name: '🎓 校園學生請假單（姓名＋學號＋假別選單＋事由）',
    fields: [
      { id: 'primary_name', label: '學生姓名', placeholder: '請填寫真實姓名', type: 'text', options: [], required: true, isPrimary: true },
      { id: 'leave_sid', label: '學號', placeholder: '例如：B11205001', type: 'text', options: [], required: true, isPrimary: false },
      { id: 'leave_type', label: '請假類別', placeholder: '請選擇假別', type: 'select', options: ['事假', '病假', '公假', '喪假'], required: true, isPrimary: false },
      { id: 'leave_reason', label: '詳細事由說明', placeholder: '請簡述原因', type: 'text', options: [], required: true, isPrimary: false }
    ]
  },
  {
    name: '⚡ 精簡快速請假單（姓名＋聯絡電話＋請假事由）',
    fields: [
      { id: 'primary_name', label: '姓名', placeholder: '請輸入姓名', type: 'text', options: [], required: true, isPrimary: true },
      { id: 'leave_phone', label: '聯絡電話', placeholder: '09xx-xxx-xxx', type: 'text', options: [], required: true, isPrimary: false },
      { id: 'leave_reason', label: '請假事由', placeholder: '請輸入請假原因', type: 'text', options: [], required: true, isPrimary: false }
    ]
  }
]

export default function FieldConfigEditor({ fields, onChange, mode = 'checkin' }) {
  const templates = mode === 'leave' ? LEAVE_TEMPLATES : CHECKIN_TEMPLATES

  const handleUpdateField = (index, patch) => {
    const next = fields.map((item, i) => (i === index ? { ...item, ...patch } : item))
    onChange(next)
  }

  const handleRemoveField = (index) => {
    if (fields[index]?.isPrimary) return
    onChange(fields.filter((_, i) => i !== index))
  }

  const handleMoveField = (index, direction) => {
    const targetIdx = index + direction
    if (index === 0 || targetIdx < 1 || targetIdx >= fields.length) return
    const next = [...fields]
    const [moved] = next.splice(index, 1)
    next.splice(targetIdx, 0, moved)
    onChange(next)
  }

  const handleAddField = () => {
    const newField = {
      id: `${mode}_${generateShortCode(5)}`,
      label: '',
      placeholder: '請輸入內容',
      type: 'text',
      options: [],
      required: true,
      isPrimary: false
    }
    onChange([...fields, newField])
  }

  return (
    <div className="space-y-4">
      {mode === 'leave' && (
        <div className="p-3 rounded-xl bg-violet-50 border border-violet-200/80 text-xs text-violet-900 flex items-start gap-2">
          <span className="material-symbols-rounded text-violet-600 text-[18px] shrink-0">
            schedule
          </span>
          <span>
            系統已自動內建「<strong>請假日期 ＋ 開始時間 ～ 結束時間</strong>」區塊以自動計算請假時數與累計上限；下方可自由增減您想額外向學員收集的所有文字或選單欄位！
          </span>
        </div>
      )}

      {/* 快速套用常用範本 */}
      <div>
        <span className="block text-xs font-bold text-slate-600 mb-2">
          ✨ 快速套用常用欄位範本（套用後仍可於下方自由增減修改）：
        </span>
        <div className="flex flex-wrap gap-2">
          {templates.map((tpl) => (
            <button
              key={tpl.name}
              type="button"
              onClick={() =>
                onChange(tpl.fields.map((f) => ({ ...f, options: [...(f.options || [])] })))
              }
              className="px-3 py-1.5 rounded-xl bg-indigo-50/80 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 text-xs font-bold transition"
            >
              {tpl.name}
            </button>
          ))}
        </div>
      </div>

      {/* 欄位清單編輯區 */}
      <div className="space-y-2.5">
        {fields.map((field, idx) => (
          <div
            key={field.id || idx}
            className={`p-3.5 rounded-2xl border ${
              field.isPrimary
                ? 'bg-indigo-50/50 border-indigo-200'
                : 'bg-slate-50 border-slate-200/90'
            }`}
          >
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              <div className="shrink-0">
                {field.isPrimary ? (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-extrabold"
                    title="系統用來歸戶比對同一位學員的主欄位，可改名但不可刪除"
                  >
                    <span className="material-symbols-rounded text-[14px]">key</span>
                    主識別欄位
                  </span>
                ) : (
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-500">
                    {idx + 1}
                  </span>
                )}
              </div>

              <input
                type="text"
                required
                value={field.label}
                onChange={(e) => handleUpdateField(idx, { label: e.target.value })}
                placeholder={
                  field.isPrimary
                    ? '例如：姓名、學號或員工編號'
                    : '輸入欄位名稱（如：部門、假別、代理人、手機）'
                }
                className="flex-1 min-w-[140px] px-3 py-2 rounded-xl bg-white border border-slate-300 focus:border-indigo-500 outline-none text-xs font-bold text-slate-800"
              />

              {!field.isPrimary && (
                <select
                  value={field.type || 'text'}
                  onChange={(e) =>
                    handleUpdateField(idx, {
                      type: e.target.value,
                      options:
                        e.target.value === 'select' && (!field.options || field.options.length === 0)
                          ? ['選項一', '選項二']
                          : field.options || []
                    })
                  }
                  className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  <option value="text">單行文字</option>
                  <option value="select">下拉選單</option>
                </select>
              )}

              {field.isPrimary ? (
                <span className="text-[11px] font-bold text-indigo-700 px-2">固定必填</span>
              ) : (
                <label className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 cursor-pointer select-none px-1">
                  <input
                    type="checkbox"
                    checked={Boolean(field.required)}
                    onChange={(e) => handleUpdateField(idx, { required: e.target.checked })}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  必填
                </label>
              )}

              {!field.isPrimary && (
                <div className="flex items-center gap-1 ml-auto sm:ml-0">
                  <button
                    type="button"
                    disabled={idx <= 1}
                    onClick={() => handleMoveField(idx, -1)}
                    title="上移"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white disabled:opacity-30"
                  >
                    <span className="material-symbols-rounded text-[17px]">arrow_upward</span>
                  </button>
                  <button
                    type="button"
                    disabled={idx === fields.length - 1}
                    onClick={() => handleMoveField(idx, 1)}
                    title="下移"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white disabled:opacity-30"
                  >
                    <span className="material-symbols-rounded text-[17px]">arrow_downward</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveField(idx)}
                    title="刪除此欄位"
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                  >
                    <span className="material-symbols-rounded text-[18px]">delete</span>
                  </button>
                </div>
              )}
            </div>

            <div className="mt-2.5 grid sm:grid-cols-12 gap-2">
              {field.type === 'select' ? (
                <div className="sm:col-span-12">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">
                    下拉選單選項（請用逗號「,」或頓號「、」分隔）：
                  </label>
                  <input
                    type="text"
                    value={(field.options || []).join('、')}
                    onChange={(e) => {
                      const list = e.target.value
                        .split(/[,，、]/)
                        .map((s) => s.trim())
                        .filter(Boolean)
                      handleUpdateField(idx, { options: list })
                    }}
                    placeholder={
                      mode === 'leave' ? '例如：事假、病假、公假' : '例如：葷食、素食、不用餐'
                    }
                    className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700"
                  />
                </div>
              ) : (
                <div className="sm:col-span-12 flex items-center gap-2">
                  <span className="text-[11px] text-slate-400 shrink-0">輸入框提示字：</span>
                  <input
                    type="text"
                    value={field.placeholder || ''}
                    onChange={(e) => handleUpdateField(idx, { placeholder: e.target.value })}
                    placeholder="選填提示說明"
                    className="flex-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs text-slate-600"
                  />
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={handleAddField}
          className="px-4 py-2 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-dashed border-indigo-300 text-xs font-extrabold flex items-center gap-1.5 transition"
        >
          <span className="material-symbols-rounded text-[18px]">add_circle</span>
          新增一個自訂欄位
        </button>
        <span className="text-[11px] text-slate-400">
          {mode === 'leave'
            ? '💡 第一列「主識別欄位」用於自動累加同一人之歷史請假總時數。'
            : '💡 第一列「主識別欄位」用於自動合併同一人早晚簽到與簽退。'}
        </span>
      </div>
    </div>
  )
}
