import React, { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import Swal from 'sweetalert2'
import {
  rpcGetSessionInfo,
  rpcSubmitAttendance,
  rpcSubmitDailyFeedback
} from '../lib/dataService'
import {
  formatCountdown,
  formatTaiwanDateTime,
  PROFILE_CACHE_KEY,
  normalizeCheckinFields,
  formatDistanceText,
  normalizeRosterList,
  isValidSignaturePath
} from '../lib/codes'
import SignaturePad, { SignaturePreviewSvg } from '../components/SignaturePad'

function requestCheckInGpsPosition() {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ lat: null, lng: null })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6))
        })
      },
      () => {
        resolve({ lat: null, lng: null })
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 15000
      }
    )
  })
}

export default function CheckInPage() {
  const { shortCode } = useParams()
  const [loading, setLoading] = useState(true)
  const [sessionInfo, setSessionInfo] = useState(null)
  const [secondsLeft, setSecondsLeft] = useState(0)

  // 動態欄位填寫值：{ [field.id]: value }
  const [formValues, setFormValues] = useState({})
  const [action, setAction] = useState('簽到')
  const [submitting, setSubmitting] = useState(false)
  const [locatingGps, setLocatingGps] = useState(false)
  const [signatureSvg, setSignatureSvg] = useState('')
  const [rosterSearch, setRosterSearch] = useState('')
  const [useWalkinInput, setUseWalkinInput] = useState(false)
  const [receipt, setReceipt] = useState(null)

  // 載入本場次已完成的電子憑證
  useEffect(() => {
    try {
      const savedReceipt = JSON.parse(
        localStorage.getItem(`checkin_receipt_${shortCode}`) || 'null'
      )
      if (savedReceipt) {
        setReceipt(savedReceipt)
      }
    } catch {
      // ignore storage errors
    }
  }, [shortCode])

  // 驗證限時場次狀態並初始化自訂欄位預設快取值
  useEffect(() => {
    let active = true
    setLoading(true)
    rpcGetSessionInfo(shortCode)
      .then((info) => {
        if (!active) return
        setSessionInfo(info)
        if (info?.valid) {
          if (info.actionType === 'checkout') setAction('簽退')
          else setAction('簽到')

          const fields = normalizeCheckinFields(info.checkinFields)
          let cachedProfile = {}
          try {
            cachedProfile = JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) || '{}') || {}
          } catch {
            cachedProfile = {}
          }

          const initialValues = {}
          fields.forEach((f) => {
            const cachedVal =
              cachedProfile[`label:${f.label}`] ||
              (f.isPrimary ? cachedProfile.studentName : '') ||
              (f.id === 'field_company' ? cachedProfile.companyName : '') ||
              (f.id === 'field_title' ? cachedProfile.jobTitle : '') ||
              ''

            if (f.type === 'select') {
              const opts = f.options || []
              initialValues[f.id] = opts.includes(cachedVal)
                ? cachedVal
                : f.required && opts.length > 0
                  ? opts[0]
                  : ''
            } else {
              initialValues[f.id] = cachedVal
            }
          })
          setFormValues(initialValues)
        }
      })
      .catch((err) => {
        if (!active) return
        setSessionInfo({ valid: false, message: err.message || '無法連線驗證場次' })
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [shortCode])

  // 即時倒數計時
  useEffect(() => {
    if (!sessionInfo?.valid || !sessionInfo?.expiresAt) return
    const tick = () => {
      const diff = Math.floor((new Date(sessionInfo.expiresAt).getTime() - Date.now()) / 1000)
      setSecondsLeft(Math.max(0, diff))
      if (diff <= 0) {
        setSessionInfo((prev) => ({
          ...prev,
          valid: false,
          expired: true,
          message: '本場次簽到已截止'
        }))
      }
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [sessionInfo?.valid, sessionInfo?.expiresAt])

  const promptDailyFeedback = async (primaryValue) => {
    const { value: feedbackText, isConfirmed } = await Swal.fire({
      title: '📝 今日課程回饋',
      html: `<p class="text-xs text-slate-500 mb-2">感謝完成今日簽退！歡迎留下您對今日課程的心得或建議（若無可直接點擊送出）：</p>`,
      input: 'textarea',
      inputValue: '無',
      inputPlaceholder: '請輸入今日學習心得或建議...',
      confirmButtonText: '送出回饋',
      confirmButtonColor: '#4f46e5',
      allowOutsideClick: false
    })

    if (isConfirmed) {
      try {
        const fbRes = await rpcSubmitDailyFeedback({
          shortCode,
          studentName: primaryValue,
          feedback: feedbackText || '無'
        })
        if (fbRes?.success) {
          await Swal.fire({
            icon: 'success',
            title: '感謝您的寶貴回饋！',
            text: '祝您今日歸途平安順心。',
            timer: 2000,
            showConfirmButton: false
          })
        } else {
          await Swal.fire({
            icon: 'warning',
            title: '回饋未寫入',
            text: fbRes?.message || '已超過回饋提交寬限時間'
          })
        }
      } catch (err) {
        await Swal.fire({ icon: 'error', title: '回饋送出失敗', text: err.message })
      }
    }
  }

  const fields = normalizeCheckinFields(sessionInfo?.checkinFields)
  const rosterList = normalizeRosterList(sessionInfo?.rosterList)
  const isDropdownRoster = sessionInfo?.rosterMode === 'dropdown' && rosterList.length > 0
  const isVerifyOnlyRoster = sessionInfo?.rosterMode === 'verify_only'
  const requireSignature =
    sessionInfo?.signatureMode === 'both' ||
    (sessionInfo?.signatureMode === 'checkin_only' && action === '簽到')

  const signedNamesForAction =
    action === '簽退' ? sessionInfo?.checkedOutNames || [] : sessionInfo?.checkedInNames || []
  const signedSetForAction = new Set(signedNamesForAction.map((n) => String(n).trim().toLowerCase()))

  const primaryField = fields.find((f) => f.isPrimary) || fields[0]
  const currentPrimaryName = primaryField ? String(formValues[primaryField.id] ?? '').trim() : ''

  const handleSelectRosterPerson = (person) => {
    setFormValues((prev) => {
      const next = { ...prev }
      fields.forEach((f) => {
        if (f.isPrimary) {
          next[f.id] = person.name
        } else if (
          person.company &&
          (f.id === 'field_company' || f.label.includes('公司') || f.label.includes('單位'))
        ) {
          next[f.id] = person.company
        } else if (person.title && (f.id === 'field_title' || f.label.includes('職稱'))) {
          next[f.id] = person.title
        }
      })
      return next
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submitting) return

    // 驗證必填欄位並組裝資料
    let primaryValue = ''
    let companyValue = ''
    let titleValue = ''
    const customData = {}
    const receiptEntries = []

    for (const f of fields) {
      const val = String(formValues[f.id] ?? '').trim()
      if ((f.isPrimary || f.required) && !val) {
        Swal.fire({
          icon: 'warning',
          title:
            f.isPrimary && isDropdownRoster && !useWalkinInput
              ? `請先由名單點選您的「${f.label}」`
              : `請填寫「${f.label}」`
        })
        return
      }
      if (f.isPrimary) {
        primaryValue = val
      } else {
        customData[f.id] = val
        customData[f.label] = val
        if (f.id === 'field_company' || f.label.includes('公司') || f.label.includes('單位')) {
          companyValue = val
        }
        if (f.id === 'field_title' || f.label.includes('職稱')) {
          titleValue = val
        }
      }
      receiptEntries.push({ label: f.label, value: val || '-' })
    }

    if (requireSignature && !isValidSignaturePath(signatureSvg)) {
      Swal.fire({
        icon: 'warning',
        title: '請先完成手寫電子簽名',
        text: '本場次需要學員於下方簽名框親筆簽名後才能送出。',
        confirmButtonColor: '#4f46e5'
      })
      return
    }

    setSubmitting(true)
    try {
      let lat = null
      let lng = null
      const gpsMode = sessionInfo?.gpsMode || 'off'
      if (gpsMode !== 'off') {
        setLocatingGps(true)
        const coords = await requestCheckInGpsPosition()
        lat = coords.lat
        lng = coords.lng
        setLocatingGps(false)
      }

      const res = await rpcSubmitAttendance({
        shortCode,
        studentName: primaryValue,
        companyName: companyValue,
        jobTitle: titleValue,
        customData,
        action,
        lat,
        lng,
        signatureSvg: requireSignature ? signatureSvg : ''
      })

      if (!res?.success) {
        await Swal.fire({
          icon: 'error',
          title: '無法完成' + action,
          text: res?.message || '請確認場次是否仍在有效時間內',
          confirmButtonColor: '#4f46e5'
        })
        if (res?.message?.includes('過期') || res?.message?.includes('關閉')) {
          const latest = await rpcGetSessionInfo(shortCode)
          setSessionInfo(latest)
        }
        return
      }

      // 記憶學員填過的欄位方便下次簽退或請假免重打
      try {
        const prevCache = JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) || '{}') || {}
        const nextCache = {
          ...prevCache,
          studentName: primaryValue,
          companyName: companyValue || prevCache.companyName || '',
          jobTitle: titleValue || prevCache.jobTitle || ''
        }
        fields.forEach((f) => {
          const v = String(formValues[f.id] ?? '').trim()
          if (v) nextCache[`label:${f.label}`] = v
        })
        localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(nextCache))
      } catch {
        // ignore
      }

      // 同步更新本頁已簽名單（避免同裝置幫隔壁填寫時重選）
      setSessionInfo((prev) => {
        if (!prev) return prev
        if (action === '簽退') {
          return {
            ...prev,
            checkedOutNames: [...(prev.checkedOutNames || []), primaryValue]
          }
        }
        return {
          ...prev,
          checkedInNames: [...(prev.checkedInNames || []), primaryValue]
        }
      })

      const newReceipt = {
        courseName: sessionInfo.courseName,
        studentName: primaryValue,
        entries: receiptEntries,
        action,
        auditHash: res.auditHash || '',
        gpsStatus: res.gpsStatus || 'off',
        distanceMeters: res.distanceMeters ?? null,
        isWalkin: Boolean(res.isWalkin),
        signatureSvg: requireSignature ? signatureSvg : '',
        completedAt: new Date().toISOString()
      }
      localStorage.setItem(`checkin_receipt_${shortCode}`, JSON.stringify(newReceipt))
      setReceipt(newReceipt)
      setSignatureSvg('')

      if (action === '簽退') {
        await promptDailyFeedback(primaryValue)
      } else {
        await Swal.fire({
          icon: 'success',
          title: res.message,
          text: '系統已記錄您的出勤時間。',
          timer: 1800,
          showConfirmButton: false
        })
      }
    } catch (err) {
      Swal.fire({ icon: 'error', title: '系統連線異常', text: err.message })
    } finally {
      setLocatingGps(false)
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50/70 to-violet-100/80 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-3xl shadow-xl shadow-indigo-100/80 border border-white overflow-hidden">
        {/* 漸層頂部卡片頭 */}
        <div className="p-6 sm:p-7 bg-gradient-to-r from-indigo-600 to-sky-600 text-white relative">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/20 text-xs font-bold">
              <span className="material-symbols-rounded text-[16px]">how_to_reg</span>
              課程限時出勤系統
            </span>
            {sessionInfo?.valid && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/95 text-slate-900 text-xs font-extrabold font-mono shadow-sm">
                <span className="material-symbols-rounded text-[15px]">schedule</span>
                剩餘 {formatCountdown(secondsLeft)}
              </span>
            )}
          </div>
          <h1 className="text-xl font-extrabold leading-snug">
            {loading
              ? '正在驗證限時場次...'
              : sessionInfo?.courseName || '課程簽到／簽退'}
          </h1>
          <p className="text-xs text-indigo-100 mt-1">
            免登入快速登記・以伺服器標準時間（Asia/Taipei）為準
          </p>
        </div>

        {/* 內容主體 */}
        <div className="p-6 sm:p-7">
          {loading ? (
            <div className="py-12 text-center text-slate-400 space-y-2">
              <span className="material-symbols-rounded text-4xl animate-spin text-indigo-500">
                progress_activity
              </span>
              <p className="text-sm font-semibold">正在確認連結有效性...</p>
            </div>
          ) : receipt ? (
            /* 已完成簽到／簽退電子憑證畫面 */
            <div className="text-center space-y-4 py-2">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <span className="material-symbols-rounded text-[38px]">check_circle</span>
              </div>
              <div>
                <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-extrabold border border-emerald-200">
                  電子出勤憑證（已完成{receipt.action}）
                </span>
                <h2 className="text-2xl font-black text-slate-800 mt-3">{receipt.studentName}</h2>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-left text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">課程名稱</span>
                  <span className="font-bold text-slate-700 text-right max-w-[200px]">
                    {receipt.courseName}
                  </span>
                </div>
                {(receipt.entries || []).map((entry, i) => (
                  <div key={i} className="flex justify-between">
                    <span className="text-slate-400">{entry.label}</span>
                    <span className="font-semibold text-slate-700 text-right max-w-[200px]">
                      {entry.value}
                    </span>
                  </div>
                ))}
                <div className="flex justify-between pt-1 border-t border-slate-200/70">
                  <span className="text-slate-400">登記動作</span>
                  <span className="font-bold text-indigo-600">{receipt.action}成功</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">紀錄時間</span>
                  <span className="font-mono font-semibold text-slate-700">
                    {formatTaiwanDateTime(receipt.completedAt)}
                  </span>
                </div>
                {receipt.gpsStatus && receipt.gpsStatus !== 'off' && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">GPS 距離檢核</span>
                    <span
                      className={`font-bold ${
                        receipt.gpsStatus === 'ok'
                          ? 'text-emerald-600'
                          : receipt.gpsStatus === 'out_of_range'
                            ? 'text-amber-600'
                            : 'text-slate-500'
                      }`}
                    >
                      {receipt.gpsStatus === 'ok'
                        ? `📍 現場驗證通過（距離約 ${formatDistanceText(receipt.distanceMeters)}）`
                        : receipt.gpsStatus === 'out_of_range'
                          ? `⚠️ 超出設定範圍（距離約 ${formatDistanceText(receipt.distanceMeters)}・已記錄）`
                          : '⚠️ 未授權位置資訊（已記錄）'}
                    </span>
                  </div>
                )}
                {receipt.isWalkin && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">名單身分別</span>
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[11px]">
                      臨時插班／代理出席
                    </span>
                  </div>
                )}
                {isValidSignaturePath(receipt.signatureSvg) && (
                  <div className="pt-1.5 border-t border-slate-200/70">
                    <span className="block text-[10px] text-slate-400 mb-1">
                      本次親筆電子簽名存證：
                    </span>
                    <SignaturePreviewSvg
                      pathData={receipt.signatureSvg}
                      className="w-full max-w-[220px] h-14"
                    />
                  </div>
                )}
                {receipt.auditHash && (
                  <div className="pt-1.5 border-t border-slate-200/70">
                    <span className="block text-[10px] text-slate-400">SHA-256 防竄改數位指紋憑證：</span>
                    <span className="block font-mono text-[10px] text-slate-600 break-all mt-0.5">
                      {receipt.auditHash}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 underline pt-2"
              >
                需要切換簽退或協助同裝置其他學員填寫？點此返回表單
              </button>
            </div>
          ) : !sessionInfo?.valid ? (
            /* 過期或無效連結截止卡片 */
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
                <span className="material-symbols-rounded text-[36px]">timer_off</span>
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-slate-800">
                  {sessionInfo?.message || '本場次簽到已截止'}
                </h2>
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                  限時點名連結已超過開放時間或已由講師關閉。若有特殊原因需補登或請假，請洽詢現場課程助教。
                </p>
              </div>

              {sessionInfo?.allowLeave && sessionInfo?.leaveCode && (
                <div className="pt-2">
                  <Link
                    to={`/leave/${sessionInfo.leaveCode}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition"
                  >
                    <span className="material-symbols-rounded text-[17px]">event_busy</span>
                    前往本課程線上請假單
                  </Link>
                </div>
              )}
            </div>
          ) : (
            /* 動態自訂欄位簽到／簽退填寫表單 */
            <form onSubmit={handleSubmit} className="space-y-4">
              {sessionInfo.actionType === 'both' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">
                    選擇登記項目
                  </label>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100">
                    {['簽到', '簽退'].map((act) => (
                      <button
                        key={act}
                        type="button"
                        onClick={() => {
                          setAction(act)
                          setSignatureSvg('')
                        }}
                        className={`py-2.5 rounded-xl text-xs font-extrabold transition ${
                          action === act
                            ? 'bg-white text-indigo-700 shadow-sm'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        我要{act}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-indigo-50/80 border border-indigo-100 flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">本場次鎖定動作：</span>
                  <span className="font-extrabold text-indigo-700 text-sm">【{action}】</span>
                </div>
              )}

              {sessionInfo.gpsMode && sessionInfo.gpsMode !== 'off' && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 leading-relaxed ${
                    sessionInfo.gpsMode === 'enforce'
                      ? 'bg-rose-50/90 border-rose-200 text-rose-800'
                      : 'bg-sky-50/90 border-sky-200 text-sky-800'
                  }`}
                >
                  <span className="material-symbols-rounded text-[18px] shrink-0 mt-0.5">
                    my_location
                  </span>
                  <div>
                    {sessionInfo.gpsMode === 'enforce' ? (
                      <>
                        <strong>現場 GPS 距離驗證中：</strong>本場次限定教室現場（半徑{' '}
                        {sessionInfo.gpsRadiusMeters || 200} 公尺內）簽到，按下送出時請點選
                        <strong>「允許」</strong>位置權限。
                      </>
                    ) : (
                      <>
                        <strong>GPS 出勤距離核實中：</strong>本場次已啟用位置距離紀錄（標準範圍{' '}
                        {sessionInfo.gpsRadiusMeters || 200} 公尺），按下送出時請點選
                        <strong>「允許」</strong>位置權限。
                      </>
                    )}
                  </div>
                </div>
              )}

              {isVerifyOnlyRoster && (
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/80 text-emerald-900 text-xs flex items-start gap-2 leading-relaxed">
                  <span className="material-symbols-rounded text-[18px] shrink-0 mt-0.5">
                    verified_user
                  </span>
                  <div>
                    <strong>白名單隱私核對模式：</strong>為保護學員個資不公開名單，請直接輸入您報名時填寫的真實姓名進行核對。
                  </div>
                </div>
              )}

              {/* 依主辦方設定動態渲染每個欄位 */}
              {fields.map((field) => {
                // 小班白名單下拉點選模式（僅套用於主識別欄位，且未切換臨時插班時）
                if (field.isPrimary && isDropdownRoster && !useWalkinInput) {
                  const kw = rosterSearch.trim().toLowerCase()
                  const filteredRoster = kw
                    ? rosterList.filter(
                        (p) =>
                          p.name.toLowerCase().includes(kw) ||
                          (p.company || '').toLowerCase().includes(kw)
                      )
                    : rosterList
                  return (
                    <div key={field.id} className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-xs font-bold text-slate-700">
                          {field.label}（請從課程名單點選） <span className="text-rose-500">*</span>
                        </label>
                        {sessionInfo.rosterAllowWalkin && (
                          <button
                            type="button"
                            onClick={() => {
                              setUseWalkinInput(true)
                              setFormValues((prev) => ({ ...prev, [field.id]: '' }))
                            }}
                            className="text-[11px] font-bold text-amber-700 hover:text-amber-900 underline"
                          >
                            不在名單？改填臨時插班
                          </button>
                        )}
                      </div>

                      {/* 快速關鍵字搜尋框 */}
                      <div className="relative">
                        <span className="material-symbols-rounded text-slate-400 text-[18px] absolute left-3 top-1/2 -translate-y-1/2">
                          search
                        </span>
                        <input
                          type="text"
                          value={rosterSearch}
                          onChange={(e) => setRosterSearch(e.target.value)}
                          placeholder={`輸入關鍵字快速尋找（共 ${rosterList.length} 人）...`}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white focus:border-indigo-500 outline-none text-xs"
                        />
                      </div>

                      {/* 可點選學員名單卡片列表（自動標註已簽到防誤點） */}
                      <div className="max-h-48 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/60 p-1.5 space-y-1">
                        {filteredRoster.length === 0 ? (
                          <div className="py-5 text-center text-xs text-slate-400">
                            查無符合「{rosterSearch}」的學員姓名
                          </div>
                        ) : (
                          filteredRoster.map((person, idx) => {
                            const isSelected =
                              currentPrimaryName.toLowerCase() === person.name.toLowerCase()
                            const alreadySigned = signedSetForAction.has(person.name.toLowerCase())
                            return (
                              <button
                                key={`${person.name}-${idx}`}
                                type="button"
                                onClick={() => handleSelectRosterPerson(person)}
                                className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition ${
                                  isSelected
                                    ? 'bg-indigo-600 text-white shadow-sm'
                                    : alreadySigned
                                      ? 'bg-slate-100/90 text-slate-400 hover:bg-slate-200/70'
                                      : 'bg-white text-slate-800 hover:bg-indigo-50 border border-slate-200/70'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="text-sm font-extrabold truncate">
                                    {person.name}
                                  </div>
                                  {(person.company || person.title) && (
                                    <div
                                      className={`text-[10px] truncate ${
                                        isSelected ? 'text-indigo-100' : 'text-slate-400'
                                      }`}
                                    >
                                      {[person.company, person.title].filter(Boolean).join('・')}
                                    </div>
                                  )}
                                </div>
                                {alreadySigned ? (
                                  <span
                                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      isSelected
                                        ? 'bg-white/20 text-white'
                                        : 'bg-emerald-100 text-emerald-700'
                                    }`}
                                  >
                                    ✓ 已{action}
                                  </span>
                                ) : isSelected ? (
                                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-bold">
                                    已選取
                                  </span>
                                ) : null}
                              </button>
                            )
                          })
                        )}
                      </div>
                    </div>
                  )
                }

                return (
                  <div key={field.id}>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-bold text-slate-700">
                        {field.label}{' '}
                        {field.isPrimary || field.required ? (
                          <span className="text-rose-500">*</span>
                        ) : (
                          <span className="text-slate-400 font-normal">（選填）</span>
                        )}
                      </label>
                      {field.isPrimary && isDropdownRoster && useWalkinInput && (
                        <button
                          type="button"
                          onClick={() => setUseWalkinInput(false)}
                          className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline"
                        >
                          ← 返回名單點選
                        </button>
                      )}
                    </div>

                    {field.type === 'select' ? (
                      <select
                        required={Boolean(field.required)}
                        value={formValues[field.id] ?? ''}
                        onChange={(e) =>
                          setFormValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                        }
                        className="w-full px-3.5 py-3 rounded-xl border border-slate-300 bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-sm"
                      >
                        {!field.required && <option value="">-- 請選擇（選填）--</option>}
                        {(field.options || []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="relative">
                        <span className="material-symbols-rounded text-slate-400 text-[19px] absolute left-3.5 top-1/2 -translate-y-1/2">
                          {field.isPrimary ? 'person' : 'edit_note'}
                        </span>
                        <input
                          type="text"
                          required={Boolean(field.isPrimary || field.required)}
                          value={formValues[field.id] ?? ''}
                          onChange={(e) =>
                            setFormValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                          }
                          placeholder={field.placeholder || `請輸入${field.label}`}
                          className="w-full pl-10 pr-3.5 py-3 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-sm"
                        />
                      </div>
                    )}
                  </div>
                )
              })}

              {/* 選配：輕量級 SVG 向量手寫電子簽名板 */}
              {requireSignature && (
                <div className="pt-1">
                  <SignaturePad
                    value={signatureSvg}
                    onChange={setSignatureSvg}
                    required={true}
                    label={`${action}親筆電子簽名`}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-700 hover:to-sky-700 disabled:opacity-60 text-white font-extrabold text-sm shadow-md shadow-indigo-200 flex items-center justify-center gap-2 transition mt-2"
              >
                {submitting ? (
                  <>
                    <span className="material-symbols-rounded text-[19px] animate-spin">
                      progress_activity
                    </span>
                    <span>{locatingGps ? '正在定位教室距離...' : '送出處理中...'}</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-rounded text-[19px]">send</span>
                    <span>
                      {isDropdownRoster && currentPrimaryName
                        ? `確認以【${currentPrimaryName}】身分${action}`
                        : `確認送出${action}`}
                    </span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
