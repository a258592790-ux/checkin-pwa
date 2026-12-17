import React, { useState, useEffect } from 'react'
import {
  normalizeRosterList,
  parseRosterBulkText,
  formatRosterToText
} from '../lib/codes'

export default function RosterEditor({
  rosterMode = 'open',
  rosterAllowWalkin = true,
  rosterList = [],
  signatureMode = 'off',
  onChange
}) {
  const safeList = normalizeRosterList(rosterList)
  const [bulkText, setBulkText] = useState(() => formatRosterToText(safeList))

  // 當外部切換課程時重新同步文字框內容
  useEffect(() => {
    setBulkText(formatRosterToText(normalizeRosterList(rosterList)))
  }, [rosterList?.length])

  const emit = (patch) => {
    if (!onChange) return
    onChange({
      rosterMode,
      rosterAllowWalkin,
      rosterList: safeList,
      signatureMode,
      ...patch
    })
  }

  const handleTextChange = (val) => {
    setBulkText(val)
    const parsed = parseRosterBulkText(val)
    emit({ rosterList: parsed })
  }

  const handleRemovePerson = (idx) => {
    const next = safeList.filter((_, i) => i !== idx)
    setBulkText(formatRosterToText(next))
    emit({ rosterList: next })
  }

  return (
    <div className="space-y-4 text-xs">
      {/* 1. 預設電子簽名模式 */}
      <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-200/80 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-extrabold text-indigo-900 flex items-center gap-1.5">
            <span className="material-symbols-rounded text-[18px]">draw</span>
            本課程預設「手寫電子簽名」模式（開啟場次時仍可臨時調整）
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { key: 'off', title: '關閉簽名', sub: '快速填寫不需簽名' },
            { key: 'checkin_only', title: '僅簽到須簽名', sub: '簽到留筆跡、簽退快閃' },
            { key: 'both', title: '簽到＋簽退皆簽', sub: '政府核銷最完整' }
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => emit({ signatureMode: opt.key })}
              className={`p-2.5 rounded-xl border text-left transition ${
                signatureMode === opt.key
                  ? 'bg-white border-indigo-600 ring-2 ring-indigo-100'
                  : 'bg-white/70 border-slate-200 hover:bg-white'
              }`}
            >
              <div
                className={`font-extrabold ${
                  signatureMode === opt.key ? 'text-indigo-700' : 'text-slate-700'
                }`}
              >
                {opt.title}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">{opt.sub}</div>
            </button>
          ))}
        </div>
      </div>

      {/* 2. 學員白名單模式選擇 */}
      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-3">
        <div className="flex items-center justify-between">
          <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
            <span className="material-symbols-rounded text-[18px] text-emerald-600">groups</span>
            學員預建名單（白名單）點名模式
          </span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
            目前名單：{safeList.length} 人
          </span>
        </div>

        <div className="grid sm:grid-cols-3 gap-1.5">
          {[
            { key: 'open', title: '自由填寫（不限名單）', sub: '公開課／大班適用' },
            { key: 'dropdown', title: '白名單下拉點選', sub: '小班推薦！零錯字＋防誤選' },
            { key: 'verify_only', title: '白名單隱私比對', sub: '政府公開班！不外洩名單' }
          ].map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => emit({ rosterMode: m.key })}
              className={`p-2.5 rounded-xl border text-left transition ${
                rosterMode === m.key
                  ? 'bg-white border-emerald-600 ring-2 ring-emerald-100'
                  : 'bg-white/70 border-slate-200 hover:bg-white'
              }`}
            >
              <div
                className={`font-extrabold ${
                  rosterMode === m.key ? 'text-emerald-700' : 'text-slate-700'
                }`}
              >
                {m.title}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">{m.sub}</div>
            </button>
          ))}
        </div>

        {rosterMode !== 'open' && (
          <label className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(rosterAllowWalkin)}
              onChange={(e) => emit({ rosterAllowWalkin: e.target.checked })}
              className="mt-0.5 rounded text-emerald-600"
            />
            <span className="text-[11px] text-amber-900 leading-relaxed">
              <strong>允許名單外「臨時插班／代理出席」學員登記</strong>（推薦開啟）：若公司臨時改派其他同仁上課，可切換自行填寫並自動在名單與核銷清冊標記為
              <span className="px-1 mx-0.5 rounded bg-amber-200/80 font-bold">臨時插班</span>；若取消勾選則嚴格阻擋名單外人員。
            </span>
          </label>
        )}

        {/* 批次貼上名單區 */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="font-bold text-slate-700">
              批次建立學員名單（支援直接從 Excel 複製一整欄或多欄貼上，一行一人）：
            </label>
            {safeList.length > 0 && (
              <button
                type="button"
                onClick={() => handleTextChange('')}
                className="text-[11px] font-bold text-rose-500 hover:text-rose-700"
              >
                清空名單
              </button>
            )}
          </div>
          <textarea
            rows={5}
            value={bulkText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder={
              '支援單純貼姓名，或用逗號／Excel 複製帶入「姓名, 公司單位, 職稱」：\n王小明, 未來科技股份有限公司, 專案經理\n林美玲, 數位轉型辦公室, 專員\n陳大文'
            }
            className="w-full p-3 rounded-xl bg-white border border-slate-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none font-mono text-xs leading-relaxed"
          />
          <p className="text-[10px] text-slate-500 leading-relaxed">
            💡 只要建立名單，後台「名單檢視」與「防偽核銷 PDF」就會自動計算<strong>應到／實到／缺席名單</strong>！（名單內若有附單位與職稱，在下拉點選模式下學員選完姓名會自動帶入，省時又零錯字。）
          </p>
        </div>

        {/* 已解析名單預覽標籤 */}
        {safeList.length > 0 && (
          <div className="pt-2 border-t border-slate-200/70">
            <div className="text-[11px] font-bold text-slate-500 mb-1.5">
              已辨識名單預覽（共 {safeList.length} 人，點擊 × 可快速移除）：
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-1">
              {safeList.map((person, idx) => (
                <span
                  key={`${person.name}-${idx}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700"
                >
                  <span>{person.name}</span>
                  {person.company && (
                    <span className="text-[10px] text-slate-400">({person.company})</span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemovePerson(idx)}
                    className="text-slate-400 hover:text-rose-600 ml-0.5"
                    title="移除此人"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
