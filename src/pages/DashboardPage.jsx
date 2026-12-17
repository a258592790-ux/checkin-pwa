import React, { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import Swal from 'sweetalert2'
import {
  getCurrentOrganizer,
  signOutOrganizer,
  fetchOrganizerCourses,
  createCourse,
  updateCourseConfig,
  toggleCourseLeave,
  deleteCourse,
  createAttendanceSession,
  extendAttendanceSession,
  closeAttendanceSession,
  fetchCourseAllRecords,
  subscribeCourseAttendances,
  loginAsDemoUser
} from '../lib/dataService'
import { exportCourseToExcel } from '../lib/excelExport'
import {
  buildAppUrl,
  formatCountdown,
  formatTaiwanDateTime,
  formatDistanceText,
  DEFAULT_CHECKIN_FIELDS,
  DEFAULT_LEAVE_FIELDS,
  normalizeCheckinFields,
  normalizeLeaveFields,
  normalizeRosterList,
  isValidSignaturePath
} from '../lib/codes'
import InstallPwaButton from '../components/InstallPwaButton'
import FieldConfigEditor from '../components/FieldConfigEditor'
import RosterEditor from '../components/RosterEditor'
import { SignaturePreviewSvg } from '../components/SignaturePad'
import ManualMakeUpModal from '../components/ManualMakeUpModal'
import AuditPdfModal from '../components/AuditPdfModal'

const ACTION_LABELS = {
  checkin: { text: '僅開放【簽到】', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  checkout: { text: '僅開放【簽退】', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  both: { text: '開放【簽到＋簽退】', badge: 'bg-indigo-100 text-indigo-800 border-indigo-200' }
}

// 從單筆簽到資料取出指定自訂欄位的值（向下相容舊欄位 company_name / job_title）
function getAttendanceFieldValue(att, field) {
  if (field.isPrimary) return att.student_name || '-'
  if (att.custom_data && att.custom_data[field.id] !== undefined && att.custom_data[field.id] !== '') {
    return att.custom_data[field.id]
  }
  if (att.custom_data && att.custom_data[field.label] !== undefined && att.custom_data[field.label] !== '') {
    return att.custom_data[field.label]
  }
  if (field.id === 'field_company' || field.label.includes('公司') || field.label.includes('單位')) {
    return att.company_name || '-'
  }
  if (field.id === 'field_title' || field.label.includes('職稱')) {
    return att.job_title || '-'
  }
  return '-'
}

// 從單筆請假資料取出指定自訂欄位的值（向下相容舊欄位）
function getLeaveFieldValue(leave, field) {
  if (field.isPrimary) return leave.student_name || '-'
  if (leave.custom_data && leave.custom_data[field.id] !== undefined && leave.custom_data[field.id] !== '') {
    return leave.custom_data[field.id]
  }
  if (leave.custom_data && leave.custom_data[field.label] !== undefined && leave.custom_data[field.label] !== '') {
    return leave.custom_data[field.label]
  }
  if (field.id === 'leave_company' || field.label.includes('公司') || field.label.includes('單位')) {
    return leave.company_name || '-'
  }
  if (field.id === 'leave_title' || field.label.includes('職稱')) {
    return leave.job_title || '-'
  }
  if (field.id === 'leave_phone' || field.label.includes('手機') || field.label.includes('電話')) {
    return leave.phone || '-'
  }
  if (field.id === 'leave_email' || field.label.toLowerCase().includes('email') || field.label.includes('信箱')) {
    return leave.email || '-'
  }
  if (field.id === 'leave_reason' || field.label.includes('事由') || field.label.includes('原因')) {
    return leave.reason || '-'
  }
  return '-'
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const [user, setUser] = useState(null)
  const [courses, setCourses] = useState([])
  const [loading, setLoading] = useState(true)

  // 新增課程表單與自訂欄位展開狀態
  const [newCourseName, setNewCourseName] = useState('')
  const [newLeaveLimit, setNewLeaveLimit] = useState(6)
  const [newCourseFields, setNewCourseFields] = useState(() =>
    DEFAULT_CHECKIN_FIELDS.map((f) => ({ ...f }))
  )
  const [newLeaveFields, setNewLeaveFields] = useState(() =>
    DEFAULT_LEAVE_FIELDS.map((f) => ({ ...f }))
  )
  const [newEditorTab, setNewEditorTab] = useState('checkin')
  const [newRosterMode, setNewRosterMode] = useState('open')
  const [newRosterAllowWalkin, setNewRosterAllowWalkin] = useState(true)
  const [newRosterList, setNewRosterList] = useState([])
  const [newSignatureMode, setNewSignatureMode] = useState('off')
  const [showNewFieldsEditor, setShowNewFieldsEditor] = useState(false)
  const [creating, setCreating] = useState(false)

  // 編輯既有課程自訂欄位、白名單與電子簽名彈窗
  const [editingCourse, setEditingCourse] = useState(null)
  const [editCourseName, setEditCourseName] = useState('')
  const [editLeaveLimit, setEditLeaveLimit] = useState(6)
  const [editFields, setEditFields] = useState([])
  const [editLeaveFields, setEditLeaveFields] = useState([])
  const [editRosterMode, setEditRosterMode] = useState('open')
  const [editRosterAllowWalkin, setEditRosterAllowWalkin] = useState(true)
  const [editRosterList, setEditRosterList] = useState([])
  const [editSignatureMode, setEditSignatureMode] = useState('off')
  const [editModalTab, setEditModalTab] = useState('checkin')
  const [savingConfig, setSavingConfig] = useState(false)

  // 開啟限時點名設定視窗（含選配 GPS、電子簽名與白名單控制）
  const [setupCourse, setSetupCourse] = useState(null)
  const [selectedAction, setSelectedAction] = useState('checkin')
  const [selectedDuration, setSelectedDuration] = useState(20)
  const [gpsMode, setGpsMode] = useState('off') // 'off' | 'warn' | 'enforce'
  const [gpsCoordsInput, setGpsCoordsInput] = useState('')
  const [gpsRadius, setGpsRadius] = useState(200)
  const [locatingClassroom, setLocatingClassroom] = useState(false)
  const [sessionSignatureMode, setSessionSignatureMode] = useState('off') // 'off' | 'checkin_only' | 'both'
  const [sessionRosterMode, setSessionRosterMode] = useState('open') // 'open' | 'dropdown' | 'verify_only'
  const [sessionRosterAllowWalkin, setSessionRosterAllowWalkin] = useState(true)

  // 投影幕進行中場次視窗 & 卡片即時倒數時鐘
  const [activeModal, setActiveModal] = useState(null)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [liveAttendances, setLiveAttendances] = useState([])
  const [nowTick, setNowTick] = useState(() => Date.now())

  // 檢視課程紀錄視窗
  const [recordsModal, setRecordsModal] = useState(null)

  // 政府核銷：人工異常補登視窗 & 防偽 PDF 清冊視窗
  const [manualMakeUpCourse, setManualMakeUpCourse] = useState(null)
  const [auditPdfData, setAuditPdfData] = useState(null)

  const loadDashboard = useCallback(async (currentUser) => {
    setLoading(true)
    try {
      const list = await fetchOrganizerCourses(currentUser)
      setCourses(list)
    } catch (err) {
      Swal.fire({ icon: 'error', title: '載入課程失敗', text: err.message })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    getCurrentOrganizer().then((u) => {
      if (!u) {
        navigate('/', { replace: true })
        return
      }
      setUser(u)
      loadDashboard(u)
    })
  }, [navigate, loadDashboard])

  // 投影幕倒數計時器
  useEffect(() => {
    if (!activeModal?.session) return
    const tick = () => {
      if (!activeModal.session.is_active) {
        setSecondsLeft(0)
        return
      }
      const diff = Math.floor((new Date(activeModal.session.expires_at).getTime() - Date.now()) / 1000)
      setSecondsLeft(Math.max(0, diff))
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [activeModal])

  // 後台卡片進行中場次即時倒數（縮小投影視窗或重整頁面後仍可隨時控制）
  useEffect(() => {
    const hasAnyActive = courses.some((c) => (c.activeSessions || []).length > 0)
    if (!hasAnyActive) return
    const timer = setInterval(() => {
      setNowTick(Date.now())
    }, 1000)
    return () => clearInterval(timer)
  }, [courses])

  // 投影幕 Realtime 即時簽到人數訂閱
  useEffect(() => {
    if (!activeModal?.course || !activeModal?.session || !user) return
    const unsubscribe = subscribeCourseAttendances(
      user,
      activeModal.course.id,
      activeModal.session.id,
      (list) => {
        setLiveAttendances(list)
      }
    )
    return () => {
      if (unsubscribe) unsubscribe()
    }
  }, [activeModal?.course?.id, activeModal?.session?.id, user])

  const validateFields = (fields) => {
    for (const f of fields) {
      if (!f.label || !f.label.trim()) {
        Swal.fire({ icon: 'warning', title: '請為每個自訂欄位填寫「欄位名稱」' })
        return false
      }
      if (f.type === 'select' && (!f.options || f.options.length === 0)) {
        Swal.fire({ icon: 'warning', title: `請為下拉選單「${f.label}」設定至少一個選項` })
        return false
      }
    }
    return true
  }

  const handleCreateCourse = async (e) => {
    e.preventDefault()
    if (!newCourseName.trim()) return
    if (!validateFields(newCourseFields) || !validateFields(newLeaveFields)) return

    setCreating(true)
    try {
      await createCourse(user, {
        name: newCourseName,
        leaveHourLimit: newLeaveLimit,
        checkinFields: newCourseFields,
        leaveFields: newLeaveFields,
        signatureMode: newSignatureMode,
        rosterMode: newRosterMode,
        rosterAllowWalkin: newRosterAllowWalkin,
        rosterList: newRosterList
      })
      setNewCourseName('')
      setNewLeaveLimit(6)
      setNewCourseFields(DEFAULT_CHECKIN_FIELDS.map((f) => ({ ...f })))
      setNewLeaveFields(DEFAULT_LEAVE_FIELDS.map((f) => ({ ...f })))
      setNewRosterMode('open')
      setNewRosterAllowWalkin(true)
      setNewRosterList([])
      setNewSignatureMode('off')
      setShowNewFieldsEditor(false)
      await loadDashboard(user)
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: '課程與簽到／白名單／電子簽名設定已建立！',
        showConfirmButton: false,
        timer: 2200
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: '新增失敗', text: err.message })
    } finally {
      setCreating(false)
    }
  }

  const handleOpenEditFields = (course, initialTab = 'checkin') => {
    setEditingCourse(course)
    setEditModalTab(initialTab)
    setEditCourseName(course.name)
    setEditLeaveLimit(course.leave_hour_limit || 6)
    setEditFields(
      normalizeCheckinFields(course.checkin_fields).map((f) => ({
        ...f,
        options: [...(f.options || [])]
      }))
    )
    setEditLeaveFields(
      normalizeLeaveFields(course.leave_fields).map((f) => ({
        ...f,
        options: [...(f.options || [])]
      }))
    )
    setEditRosterMode(course.roster_mode || 'open')
    setEditRosterAllowWalkin(course.roster_allow_walkin !== false)
    setEditRosterList(normalizeRosterList(course.roster_list))
    setEditSignatureMode(course.signature_mode || 'off')
  }

  const handleSaveCourseConfig = async (e) => {
    e.preventDefault()
    if (!editingCourse) return
    if (!validateFields(editFields) || !validateFields(editLeaveFields)) return

    setSavingConfig(true)
    try {
      await updateCourseConfig(user, editingCourse.id, {
        name: editCourseName,
        leaveHourLimit: editLeaveLimit,
        checkinFields: editFields,
        leaveFields: editLeaveFields,
        signatureMode: editSignatureMode,
        rosterMode: editRosterMode,
        rosterAllowWalkin: editRosterAllowWalkin,
        rosterList: editRosterList
      })
      setEditingCourse(null)
      await loadDashboard(user)
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: '課程欄位、白名單與電子簽名設定已更新！',
        showConfirmButton: false,
        timer: 2000
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: '儲存設定失敗', text: err.message })
    } finally {
      setSavingConfig(false)
    }
  }

  const handleToggleLeave = async (course) => {
    try {
      const nextState = !course.allow_leave
      await toggleCourseLeave(user, course.id, nextState)
      setCourses((prev) =>
        prev.map((c) => (c.id === course.id ? { ...c, allow_leave: nextState } : c))
      )
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: nextState ? '已開放線上請假' : '已關閉線上請假',
        showConfirmButton: false,
        timer: 1800
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: '更新失敗', text: err.message })
    }
  }

  const handleDeleteCourse = async (course) => {
    const res = await Swal.fire({
      icon: 'warning',
      title: '確定要刪除此課程嗎？',
      html: `即將刪除「<strong>${course.name}</strong>」及其所有簽到退、請假與每日回饋紀錄，此動作無法復原！`,
      showCancelButton: true,
      confirmButtonText: '確認永久刪除',
      cancelButtonText: '取消',
      confirmButtonColor: '#dc2626'
    })
    if (!res.isConfirmed) return
    try {
      await deleteCourse(user, course.id)
      await loadDashboard(user)
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: '課程已刪除',
        showConfirmButton: false,
        timer: 1800
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: '刪除失敗', text: err.message })
    }
  }

  const handleCopyUrl = async (url, label) => {
    try {
      await navigator.clipboard.writeText(url)
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: `已複製${label}！`,
        showConfirmButton: false,
        timer: 1800
      })
    } catch {
      Swal.fire({ title: label, input: 'text', inputValue: url })
    }
  }

  const handleGrabCurrentClassroomGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      Swal.fire({ icon: 'warning', title: '此瀏覽器不支援自動定位，請直接貼上 Google 地圖經緯度座標' })
      return
    }
    setLocatingClassroom(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6)
        const lng = pos.coords.longitude.toFixed(6)
        setGpsCoordsInput(`${lat}, ${lng}`)
        setLocatingClassroom(false)
        Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'success',
          title: `已抓取目前教室座標 (${lat}, ${lng})`,
          showConfirmButton: false,
          timer: 2000
        })
      },
      (err) => {
        setLocatingClassroom(false)
        Swal.fire({
          icon: 'warning',
          title: '無法自動取得目前定位',
          text:
            err.code === 1
              ? '請於瀏覽器網址列左側允許「位置資訊」權限，或直接由 Google 地圖右鍵複製教室經緯度貼上！'
              : '室內訊號較弱，建議直接從 Google 地圖右鍵點選教室位置複製經緯度貼上。'
        })
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    )
  }

  const handleStartSession = async () => {
    if (!setupCourse) return
    let parsedLat = null
    let parsedLng = null

    if (gpsMode !== 'off') {
      const parts = gpsCoordsInput
        .split(/[,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (parts.length < 2 || Number.isNaN(Number(parts[0])) || Number.isNaN(Number(parts[1]))) {
        Swal.fire({
          icon: 'warning',
          title: '請設定教室中心 GPS 座標',
          text: '開啟 GPS 驗證時，請點擊「抓取目前所在位置」或貼上 Google 地圖經緯度（例如：25.03396, 121.56447）'
        })
        return
      }
      parsedLat = Number(parts[0])
      parsedLng = Number(parts[1])
      if (parsedLat < -90 || parsedLat > 90 || parsedLng < -180 || parsedLng > 180) {
        Swal.fire({ icon: 'warning', title: '經緯度數字超出合理範圍，請確認格式為「緯度, 經度」' })
        return
      }
    }

    try {
      const rosterCount = normalizeRosterList(setupCourse.roster_list).length
      const effectiveRosterMode =
        sessionRosterMode !== 'open' && rosterCount === 0 ? 'open' : sessionRosterMode
      const session = await createAttendanceSession(user, {
        courseId: setupCourse.id,
        actionType: selectedAction,
        durationMinutes: selectedDuration,
        gpsMode,
        gpsLat: parsedLat,
        gpsLng: parsedLng,
        gpsRadiusMeters: gpsRadius,
        signatureMode: sessionSignatureMode,
        rosterMode: effectiveRosterMode,
        rosterAllowWalkin: sessionRosterAllowWalkin
      })
      setActiveModal({ course: setupCourse, session })
      setSetupCourse(null)
      loadDashboard(user)
    } catch (err) {
      Swal.fire({ icon: 'error', title: '建立限時場次失敗', text: err.message })
    }
  }

  const handleExtendSession = async (targetSession = null) => {
    const session = targetSession && targetSession.id ? targetSession : activeModal?.session
    if (!session) return
    try {
      const nextExpiresAt = await extendAttendanceSession(
        user,
        session.id,
        session.expires_at,
        5
      )
      if (activeModal?.session?.id === session.id) {
        setActiveModal((prev) => ({
          ...prev,
          session: { ...prev.session, expires_at: nextExpiresAt, is_active: true }
        }))
      }
      setNowTick(Date.now())
      await loadDashboard(user)
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: '已延長 5 分鐘！',
        showConfirmButton: false,
        timer: 1600
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: '延長時間失敗', text: err.message })
    }
  }

  const handleCloseSessionEarly = async (targetSession = null) => {
    const session = targetSession && targetSession.id ? targetSession : activeModal?.session
    if (!session) return
    const res = await Swal.fire({
      icon: 'question',
      title: '確定提前結束本場次點名？',
      text: '結束後此 QR Code 短網址將立即失效，學員無法再送出簽到。（已簽退學員仍保有回饋填寫寬限）',
      showCancelButton: true,
      confirmButtonText: '立即截止',
      cancelButtonText: '繼續開放',
      confirmButtonColor: '#dc2626'
    })
    if (!res.isConfirmed) return
    try {
      await closeAttendanceSession(user, session.id)
      if (activeModal?.session?.id === session.id) {
        setActiveModal((prev) => ({
          ...prev,
          session: { ...prev.session, is_active: false }
        }))
      }
      await loadDashboard(user)
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: '已提前截止本場次點名！',
        showConfirmButton: false,
        timer: 1800
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: '關閉失敗', text: err.message })
    }
  }

  const handleExportExcel = async (course) => {
    try {
      const records = await fetchCourseAllRecords(user, course.id)
      exportCourseToExcel(course, records)
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: '已匯出 3 分頁 Excel 報表！',
        showConfirmButton: false,
        timer: 2200
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: '匯出失敗', text: err.message })
    }
  }

  const handleOpenRecordsModal = async (course) => {
    try {
      const records = await fetchCourseAllRecords(user, course.id)
      setRecordsModal({
        course,
        ...records,
        tab: 'attendances'
      })
    } catch (err) {
      Swal.fire({ icon: 'error', title: '讀取紀錄失敗', text: err.message })
    }
  }

  const handleOpenAuditPdf = async (course) => {
    try {
      const records = await fetchCourseAllRecords(user, course.id)
      setAuditPdfData({ course, ...records })
    } catch (err) {
      Swal.fire({ icon: 'error', title: '讀取核銷清冊失敗', text: err.message })
    }
  }

  const handleSwitchDemoTenant = async () => {
    const nextKey = user?.id === 'demo-owner-a' ? 'organizerB' : 'organizerA'
    const switched = loginAsDemoUser(nextKey)
    setUser(switched)
    await loadDashboard(switched)
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'info',
      title: `已切換為：${switched.name}`,
      showConfirmButton: false,
      timer: 2000
    })
  }

  const handleLogout = async () => {
    await signOutOrganizer()
    navigate('/', { replace: true })
  }

  if (!user) return null

  const sessionUrl = activeModal?.session
    ? buildAppUrl(`/s/${activeModal.session.short_code}`)
    : ''
  const isSessionExpired = !activeModal?.session?.is_active || secondsLeft <= 0
  const checkedInCount = liveAttendances.filter((a) => Boolean(a.checked_in_at)).length
  const checkedOutCount = liveAttendances.filter((a) => Boolean(a.checked_out_at)).length

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 to-slate-100 pb-16">
      {/* 頂部導覽列 */}
      <header className="no-print sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-slate-200/80 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <span className="material-symbols-rounded text-[20px]">qr_code_2</span>
            </div>
            <div>
              <h1 className="font-extrabold text-slate-800 text-sm sm:text-base leading-tight">
                主辦方課程點名後台
              </h1>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span>{user.name}</span>
                {user.isDemo ? (
                  <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-semibold">
                    本機體驗模式
                  </span>
                ) : (
                  <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 font-semibold">
                    雲端正式連線
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <InstallPwaButton className="hidden sm:inline-flex" />
            {user.isDemo && (
              <button
                type="button"
                onClick={handleSwitchDemoTenant}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition flex items-center gap-1"
                title="測試多租戶資料隔離：切換不同主辦方帳號"
              >
                <span className="material-symbols-rounded text-[16px]">swap_horiz</span>
                <span>切換體驗帳號</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 transition flex items-center gap-1"
            >
              <span className="material-symbols-rounded text-[16px]">logout</span>
              <span>登出</span>
            </button>
          </div>
        </div>
      </header>

      <main className="no-print max-w-6xl mx-auto px-4 sm:px-6 mt-6 space-y-6">
        {/* 新增課程卡片（支援直接自訂該堂課要填的欄位） */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <span className="material-symbols-rounded text-indigo-600">add_circle</span>
              <h2 className="font-extrabold text-slate-800 text-base">新增課程</h2>
            </div>
            <button
              type="button"
              onClick={() => setShowNewFieldsEditor((prev) => !prev)}
              className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1 transition"
            >
              <span className="material-symbols-rounded text-[16px]">tune</span>
              <span>
                {showNewFieldsEditor
                  ? '收合表單欄位設定'
                  : `自訂本課程「簽到／請假」欄位（簽到 ${newCourseFields.length} 欄・請假 ${newLeaveFields.length} 欄）`}
              </span>
            </button>
          </div>

          <form onSubmit={handleCreateCourse} className="space-y-4">
            <div className="grid sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-7">
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  課程名稱 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newCourseName}
                  onChange={(e) => setNewCourseName(e.target.value)}
                  placeholder="例如：115年度數位專案管理實務班（第一梯次）"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-sm"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  請假累計提醒上限（小時）
                </label>
                <input
                  type="number"
                  min="1"
                  max="200"
                  step="0.5"
                  value={newLeaveLimit}
                  onChange={(e) => setNewLeaveLimit(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={creating}
                  className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm shadow-indigo-200 transition flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-rounded text-[18px]">add</span>
                  <span>建立課程</span>
                </button>
              </div>
            </div>

            {showNewFieldsEditor && (
              <div className="pt-4 border-t border-slate-100 space-y-4">
                <div className="inline-flex flex-wrap p-1 rounded-2xl bg-slate-100 gap-1">
                  <button
                    type="button"
                    onClick={() => setNewEditorTab('checkin')}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                      newEditorTab === 'checkin'
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    📝 簽到／簽退欄位 ({newCourseFields.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewEditorTab('leave')}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                      newEditorTab === 'leave'
                        ? 'bg-white text-violet-700 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    📋 線上請假單欄位 ({newLeaveFields.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewEditorTab('roster')}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                      newEditorTab === 'roster'
                        ? 'bg-white text-emerald-700 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    👥 白名單與電子簽名 ({newRosterList.length}人)
                  </button>
                </div>

                {newEditorTab === 'checkin' ? (
                  <FieldConfigEditor
                    mode="checkin"
                    fields={newCourseFields}
                    onChange={setNewCourseFields}
                  />
                ) : newEditorTab === 'leave' ? (
                  <FieldConfigEditor
                    mode="leave"
                    fields={newLeaveFields}
                    onChange={setNewLeaveFields}
                  />
                ) : (
                  <RosterEditor
                    rosterMode={newRosterMode}
                    rosterAllowWalkin={newRosterAllowWalkin}
                    rosterList={newRosterList}
                    signatureMode={newSignatureMode}
                    onChange={(next) => {
                      setNewRosterMode(next.rosterMode)
                      setNewRosterAllowWalkin(next.rosterAllowWalkin)
                      setNewRosterList(next.rosterList)
                      setNewSignatureMode(next.signatureMode)
                    }}
                  />
                )}
              </div>
            )}
          </form>
        </section>

        {/* 課程列表 */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold text-slate-800 text-base flex items-center gap-2">
              <span className="material-symbols-rounded text-indigo-600">school</span>
              我的課程清單（共 {courses.length} 門）
            </h2>
            <button
              type="button"
              onClick={() => loadDashboard(user)}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
            >
              <span className="material-symbols-rounded text-[16px]">refresh</span>
              重新整理統計
            </button>
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl p-12 text-center text-slate-400 border border-slate-200/70">
              正在載入課程資料...
            </div>
          ) : courses.length === 0 ? (
            <div className="bg-white rounded-2xl p-12 text-center border border-dashed border-slate-300">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                <span className="material-symbols-rounded text-[30px]">inbox</span>
              </div>
              <p className="font-bold text-slate-700">目前尚無任何課程</p>
              <p className="text-xs text-slate-500 mt-1">
                請由上方輸入課程名稱建立第一門課程，即可開啟限時 QR Code 點名與自訂簽到欄位！
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {courses.map((course) => {
                const leaveUrl = buildAppUrl(`/leave/${course.leave_code}`)
                const cFields = normalizeCheckinFields(course.checkin_fields)
                const lFields = normalizeLeaveFields(course.leave_fields)
                return (
                  <div
                    key={course.id}
                    className="bg-white rounded-2xl shadow-sm hover:shadow-md border border-slate-200/90 p-5 flex flex-col justify-between transition"
                  >
                    <div>
                      {/* 標題、欄位設定與刪除 */}
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-extrabold text-slate-800 text-base leading-snug">
                          {course.name}
                        </h3>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenEditFields(course, 'roster')}
                            title="設定學員白名單與手寫電子簽名開關"
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold flex items-center gap-1 transition"
                          >
                            <span className="material-symbols-rounded text-[16px]">groups</span>
                            <span>白名單／簽名</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditFields(course, 'checkin')}
                            title="修改簽到退與請假單自訂欄位"
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1 transition"
                          >
                            <span className="material-symbols-rounded text-[16px]">tune</span>
                            <span>自訂欄位</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCourse(course)}
                            title="刪除課程"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                          >
                            <span className="material-symbols-rounded text-[19px]">delete</span>
                          </button>
                        </div>
                      </div>

                      {/* 目前簽到與請假欄位預覽列 */}
                      <div className="mt-2.5 space-y-1.5 text-[11px]">
                        <div className="flex items-center flex-wrap gap-1">
                          <span className="text-slate-400 font-semibold">簽到欄位：</span>
                          {cFields.map((f) => (
                            <span
                              key={f.id}
                              className="px-2 py-0.5 rounded-md font-semibold bg-slate-50 text-slate-600 border border-slate-200/80"
                            >
                              {f.label}
                            </span>
                          ))}
                        </div>
                        <div className="flex items-center flex-wrap gap-1">
                          <span className="text-slate-400 font-semibold">請假欄位：</span>
                          {lFields.map((f) => (
                            <span
                              key={f.id}
                              className="px-2 py-0.5 rounded-md font-semibold bg-violet-50/60 text-violet-700 border border-violet-200/70"
                            >
                              {f.label}
                            </span>
                          ))}
                          <span className="text-slate-400">＋日期起迄時段</span>
                        </div>
                      </div>

                      {/* 即時數據與功能狀態標籤 */}
                      <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                        <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold">
                          簽到退：{course.attendanceCount || 0} 筆
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-semibold">
                          請假單：{course.leaveCount || 0} 筆（上限 {course.leave_hour_limit}h）
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold">
                          課後回饋：{course.feedbackCount || 0} 則
                        </span>
                        {normalizeRosterList(course.roster_list).length > 0 && (
                          <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 font-bold">
                            👥 白名單：{normalizeRosterList(course.roster_list).length} 人
                          </span>
                        )}
                        {course.signature_mode && course.signature_mode !== 'off' && (
                          <span className="px-2.5 py-1 rounded-lg bg-violet-50 text-violet-800 border border-violet-200 font-bold">
                            ✍️ 電子簽名已啟用
                          </span>
                        )}
                      </div>

                      {/* 固定請假短網址列 */}
                      <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
                            <span className="material-symbols-rounded text-[16px] text-indigo-600">
                              event_busy
                            </span>
                            專屬請假連結（固定短碼：{course.leave_code}）
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleLeave(course)}
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition ${
                              course.allow_leave
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                            }`}
                          >
                            {course.allow_leave ? '● 開放受理中' : '○ 已關閉請假'}
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            readOnly
                            value={leaveUrl}
                            className="flex-1 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 select-all"
                          />
                          <button
                            type="button"
                            onClick={() => handleCopyUrl(leaveUrl, '課程請假網址')}
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1 shrink-0"
                          >
                            <span className="material-symbols-rounded text-[15px]">content_copy</span>
                            複製
                          </button>
                          <a
                            href={leaveUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-indigo-50 border border-slate-200 text-xs font-semibold text-indigo-600 flex items-center gap-0.5 shrink-0"
                            title="新分頁開啟學員請假頁"
                          >
                            <span className="material-symbols-rounded text-[15px]">open_in_new</span>
                          </a>
                        </div>
                      </div>
                      {/* 若本課程有「進行中」的限時點名場次，顯示可隨時重開 QR、延長與提前關閉的控制條 */}
                      {(() => {
                        const liveSessions = (course.activeSessions || []).filter(
                          (s) => s.is_active && new Date(s.expires_at).getTime() > nowTick
                        )
                        if (liveSessions.length === 0) return null
                        return (
                          <div className="mt-3 space-y-2">
                            {liveSessions.map((sess) => {
                              const remainSec = Math.max(
                                0,
                                Math.floor((new Date(sess.expires_at).getTime() - nowTick) / 1000)
                              )
                              return (
                                <div
                                  key={sess.id}
                                  className="p-3 rounded-xl bg-emerald-50/95 border-2 border-emerald-400/80 shadow-sm space-y-2"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                                    <span className="font-extrabold text-emerald-900 flex items-center gap-1.5">
                                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                                      進行中・{ACTION_LABELS[sess.action_type]?.text || '限時點名'}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full bg-amber-300/90 text-slate-900 font-mono font-black text-[11px]">
                                      剩餘 {formatCountdown(remainSec)}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setActiveModal({ course, session: sess })}
                                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-1 shadow-sm transition"
                                    >
                                      <span className="material-symbols-rounded text-[16px]">
                                        open_in_full
                                      </span>
                                      <span>重開 QR 投影（{sess.short_code}）</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleExtendSession(sess)}
                                      className="py-1.5 px-2.5 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold transition"
                                      title="延長此場次 5 分鐘"
                                    >
                                      +5分
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCloseSessionEarly(sess)}
                                      className="py-1.5 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-0.5 transition"
                                      title="立即關閉此場次短網址"
                                    >
                                      <span className="material-symbols-rounded text-[15px]">
                                        stop_circle
                                      </span>
                                      <span>提前結束</span>
                                    </button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )
                      })()}
                    </div>

                    {/* 核心操作按鈕列（支援限時掃碼、人工留痕補登、防偽核銷 PDF 與 Excel 雙軌匯出） */}
                    <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                      <div className="grid grid-cols-12 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSetupCourse(course)
                            setSelectedAction('checkin')
                            setSelectedDuration(20)
                            setGpsMode(course.gps_mode || 'off')
                            setGpsRadius(Number(course.gps_radius_meters) || 200)
                            setSessionSignatureMode(course.signature_mode || 'off')
                            setSessionRosterMode(course.roster_mode || 'open')
                            setSessionRosterAllowWalkin(course.roster_allow_walkin !== false)
                            if (course.gps_lat && course.gps_lng) {
                              setGpsCoordsInput(`${course.gps_lat}, ${course.gps_lng}`)
                            } else {
                              setGpsCoordsInput('')
                            }
                          }}
                          className="col-span-8 py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-700 hover:to-sky-700 text-white font-bold text-xs shadow-sm flex items-center justify-center gap-1.5 transition"
                        >
                          <span className="material-symbols-rounded text-[18px]">qr_code_2</span>
                          <span>開啟限時簽到／簽退</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setManualMakeUpCourse(course)}
                          title="學員手機沒電或異常無法掃碼時，由助教人工補登並強制填寫原因留痕"
                          className="col-span-4 py-2.5 px-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-xs flex items-center justify-center gap-1 transition"
                        >
                          <span className="material-symbols-rounded text-[17px]">edit_document</span>
                          <span>人工補登</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-12 gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenRecordsModal(course)}
                          className="col-span-3 py-2 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1 transition"
                        >
                          <span className="material-symbols-rounded text-[16px]">visibility</span>
                          <span>名單</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenAuditPdf(course)}
                          className="col-span-5 py-2 px-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs flex items-center justify-center gap-1 shadow-sm transition"
                        >
                          <span className="material-symbols-rounded text-[16px] text-emerald-400">
                            verified
                          </span>
                          <span>防偽核銷 PDF</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleExportExcel(course)}
                          className="col-span-4 py-2 px-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs flex items-center justify-center gap-1 transition"
                        >
                          <span className="material-symbols-rounded text-[16px]">download</span>
                          <span>匯出 .xlsx</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </main>

      {/* ======================================================== */}
      {/* 彈窗 0：編輯單一課程簽到欄位設定（隨時增減／改名／調順序） */}
      {/* ======================================================== */}
      {editingCourse && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCourseConfig}
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden"
          >
            <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-indigo-600">自訂每堂課專屬表單</span>
                <h3 className="font-extrabold text-slate-800 text-lg">課程與簽到欄位設定</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingCourse(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <span className="material-symbols-rounded">close</span>
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
              <div className="grid sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8">
                  <label className="block text-xs font-bold text-slate-700 mb-1">課程名稱</label>
                  <input
                    type="text"
                    required
                    value={editCourseName}
                    onChange={(e) => setEditCourseName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    請假提醒上限（小時）
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="200"
                    step="0.5"
                    value={editLeaveLimit}
                    onChange={(e) => setEditLeaveLimit(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-4">
                <div className="inline-flex flex-wrap p-1 rounded-2xl bg-slate-100 gap-1">
                  <button
                    type="button"
                    onClick={() => setEditModalTab('checkin')}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                      editModalTab === 'checkin'
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    📝 簽到／簽退欄位 ({editFields.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditModalTab('leave')}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                      editModalTab === 'leave'
                        ? 'bg-white text-violet-700 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    📋 線上請假單欄位 ({editLeaveFields.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditModalTab('roster')}
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold transition ${
                      editModalTab === 'roster'
                        ? 'bg-white text-emerald-700 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    👥 白名單與電子簽名 ({editRosterList.length}人)
                  </button>
                </div>

                {editModalTab === 'checkin' ? (
                  <FieldConfigEditor mode="checkin" fields={editFields} onChange={setEditFields} />
                ) : editModalTab === 'leave' ? (
                  <FieldConfigEditor
                    mode="leave"
                    fields={editLeaveFields}
                    onChange={setEditLeaveFields}
                  />
                ) : (
                  <RosterEditor
                    rosterMode={editRosterMode}
                    rosterAllowWalkin={editRosterAllowWalkin}
                    rosterList={editRosterList}
                    signatureMode={editSignatureMode}
                    onChange={(next) => {
                      setEditRosterMode(next.rosterMode)
                      setEditRosterAllowWalkin(next.rosterAllowWalkin)
                      setEditRosterList(next.rosterList)
                      setEditSignatureMode(next.signatureMode)
                    }}
                  />
                )}
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingCourse(null)}
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-sm flex items-center gap-1.5"
              >
                <span className="material-symbols-rounded text-[17px]">save</span>
                <span>{savingConfig ? '儲存中...' : '儲存欄位設定'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================================================== */}
      {/* 彈窗 1：選擇限時簽到動作、有效時間與選配 GPS 開關 */}
      {/* ======================================================== */}
      {setupCourse && (
        <div className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl space-y-5 my-auto">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-bold text-indigo-600">建立動態限時短網址</span>
                <h3 className="text-lg font-extrabold text-slate-800 mt-0.5">{setupCourse.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSetupCourse(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <span className="material-symbols-rounded">close</span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                1. 選擇本場次開放動作
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { key: 'checkin', label: '僅簽到', icon: 'login' },
                  { key: 'checkout', label: '僅簽退', icon: 'logout' },
                  { key: 'both', label: '兩者皆可', icon: 'swap_vert' }
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setSelectedAction(opt.key)}
                    className={`py-2.5 px-2 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1 transition ${
                      selectedAction === opt.key
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span className="material-symbols-rounded text-[20px]">{opt.icon}</span>
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                2. 選擇有效倒數時間（時間到伺服器自動鎖定）
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {[
                  { mins: 10, text: '10 分鐘' },
                  { mins: 20, text: '20 分鐘' },
                  { mins: 30, text: '30 分鐘' },
                  { mins: 60, text: '60 分鐘' },
                  { mins: 1, text: '1 分(測試)' }
                ].map((d) => (
                  <button
                    key={d.mins}
                    type="button"
                    onClick={() => setSelectedDuration(d.mins)}
                    className={`py-2 px-2 rounded-xl border text-xs font-bold transition ${
                      selectedDuration === d.mins
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {d.text}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. GPS 教室現場定位防代簽開關 */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-extrabold text-slate-800 flex items-center gap-1">
                  <span className="material-symbols-rounded text-[18px] text-indigo-600">
                    location_on
                  </span>
                  3. GPS 現場定位防代簽（選配開關）
                </label>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { key: 'off', title: '關閉 GPS', sub: '線上課／不限位置' },
                  { key: 'warn', title: '軟性記錄警示', sub: '推薦！防飄移卡關' },
                  { key: 'enforce', title: '硬性距離阻擋', sub: '超距禁止簽到' }
                ].map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setGpsMode(m.key)}
                    className={`p-2 rounded-xl border text-left transition ${
                      gpsMode === m.key
                        ? 'bg-white border-indigo-600 ring-2 ring-indigo-100'
                        : 'bg-white/60 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <div
                      className={`text-xs font-extrabold ${
                        gpsMode === m.key ? 'text-indigo-700' : 'text-slate-700'
                      }`}
                    >
                      {m.title}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{m.sub}</div>
                  </button>
                ))}
              </div>

              {gpsMode !== 'off' && (
                <div className="pt-2 border-t border-slate-200/80 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-700">教室中心座標（緯度, 經度）：</span>
                    <button
                      type="button"
                      disabled={locatingClassroom}
                      onClick={handleGrabCurrentClassroomGps}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold flex items-center gap-1 transition"
                    >
                      <span className="material-symbols-rounded text-[15px]">my_location</span>
                      {locatingClassroom ? '定位中...' : '抓取我目前位置'}
                    </button>
                  </div>

                  <input
                    type="text"
                    value={gpsCoordsInput}
                    onChange={(e) => setGpsCoordsInput(e.target.value)}
                    placeholder="例：25.033964, 121.564468（可從 Google 地圖右鍵複製貼上）"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 font-mono text-xs"
                  />

                  <div>
                    <span className="block font-bold text-slate-700 mb-1.5">
                      允許教室半徑範圍（室內高樓建議 200m～500m）：
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[100, 200, 500, 1000].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setGpsRadius(r)}
                          className={`py-1.5 rounded-lg border font-bold text-xs transition ${
                            gpsRadius === r
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {r >= 1000 ? '1 公里' : `${r} 公尺`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {gpsMode === 'warn'
                      ? '💡 軟性模式：若室內訊號飄移或未開定位仍允許學員送出，但會在防偽核銷 PDF 與查核頁明確印出每位學員離教室幾公尺及超距警示！'
                      : '🔒 硬性模式：學員必須開啟手機定位且位於半徑內才可送出；地下室無訊號者需由助教點「人工補登」。'}
                  </p>
                </div>
              )}
            </div>

            {/* 4. 手寫電子簽名開關 */}
            <div className="p-4 rounded-2xl bg-violet-50/60 border border-violet-200/80 space-y-2.5">
              <label className="text-xs font-extrabold text-violet-900 flex items-center gap-1">
                <span className="material-symbols-rounded text-[18px] text-violet-600">draw</span>
                4. 手寫電子簽名（選配開關）
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { key: 'off', title: '關閉簽名', sub: '快速免手寫' },
                  { key: 'checkin_only', title: '僅簽到須簽', sub: '簽到留筆跡' },
                  { key: 'both', title: '簽到＋簽退皆簽', sub: '政府核銷推薦' }
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setSessionSignatureMode(opt.key)}
                    className={`p-2 rounded-xl border text-left transition ${
                      sessionSignatureMode === opt.key
                        ? 'bg-white border-violet-600 ring-2 ring-violet-100'
                        : 'bg-white/70 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <div
                      className={`text-xs font-extrabold ${
                        sessionSignatureMode === opt.key ? 'text-violet-700' : 'text-slate-700'
                      }`}
                    >
                      {opt.title}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{opt.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* 5. 學員白名單控制開關 */}
            {(() => {
              const rosterCount = normalizeRosterList(setupCourse.roster_list).length
              return (
                <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-emerald-900 flex items-center gap-1">
                      <span className="material-symbols-rounded text-[18px] text-emerald-600">
                        groups
                      </span>
                      5. 學員白名單模式（已建 {rosterCount} 人）
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const target = setupCourse
                        setSetupCourse(null)
                        handleOpenEditFields(target, 'roster')
                      }}
                      className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 underline"
                    >
                      {rosterCount > 0 ? '管理名單' : '+ 匯入名單'}
                    </button>
                  </div>

                  {rosterCount === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      此課程尚未建立預建名單，目前為「自由填寫模式」。若為小班制，可點右上方「+ 匯入名單」直接貼上 Excel 姓名清單。
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { key: 'open', title: '自由填寫', sub: '不限制名單' },
                          { key: 'dropdown', title: '下拉點選名單', sub: '小班零錯字' },
                          { key: 'verify_only', title: '隱私比對', sub: '不公開全名單' }
                        ].map((m) => (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => setSessionRosterMode(m.key)}
                            className={`p-2 rounded-xl border text-left transition ${
                              sessionRosterMode === m.key
                                ? 'bg-white border-emerald-600 ring-2 ring-emerald-100'
                                : 'bg-white/70 border-slate-200 hover:bg-white'
                            }`}
                          >
                            <div
                              className={`text-xs font-extrabold ${
                                sessionRosterMode === m.key ? 'text-emerald-700' : 'text-slate-700'
                              }`}
                            >
                              {m.title}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">{m.sub}</div>
                          </button>
                        ))}
                      </div>
                      {sessionRosterMode !== 'open' && (
                        <label className="flex items-center gap-2 text-[11px] text-emerald-900 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={sessionRosterAllowWalkin}
                            onChange={(e) => setSessionRosterAllowWalkin(e.target.checked)}
                            className="rounded text-emerald-600"
                          />
                          <span>允許名單外學員登記（自動標註「臨時插班」）</span>
                        </label>
                      )}
                    </>
                  )}
                </div>
              )
            })()}

            <div className="pt-1 flex gap-2.5">
              <button
                type="button"
                onClick={() => setSetupCourse(null)}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleStartSession}
                className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md shadow-indigo-200 flex items-center justify-center gap-1.5"
              >
                <span className="material-symbols-rounded text-[18px]">bolt</span>
                立即產生 QR Code
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 彈窗 2：大尺寸投影幕限時 QR Code 與即時簽到人數 */}
      {/* ======================================================== */}
      {activeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl border border-slate-100 my-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                      ACTION_LABELS[activeModal.session.action_type]?.badge
                    }`}
                  >
                    {ACTION_LABELS[activeModal.session.action_type]?.text}
                  </span>
                  <span className="text-xs text-slate-400 font-mono">
                    短碼：{activeModal.session.short_code}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-800 mt-1.5">
                  {activeModal.course.name}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveModal(null)
                  loadDashboard(user)
                }}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1"
              >
                <span className="material-symbols-rounded text-[18px]">close_fullscreen</span>
                縮小回後台（背景繼續計時・隨時可重開）
              </button>
            </div>

            <div className="grid md:grid-cols-12 gap-6 items-center mt-6">
              <div className="md:col-span-6 flex flex-col items-center">
                <div
                  className={`p-5 rounded-3xl border-4 shadow-inner transition ${
                    isSessionExpired
                      ? 'border-slate-200 bg-slate-100 opacity-40 grayscale'
                      : 'border-indigo-600 bg-white'
                  }`}
                >
                  <QRCodeSVG value={sessionUrl} size={256} level="H" includeMargin={false} />
                </div>

                <div className="mt-4 w-full max-w-xs space-y-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={sessionUrl}
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-600"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopyUrl(sessionUrl, '本場次限時網址')}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
                    >
                      複製
                    </button>
                  </div>
                  <a
                    href={sessionUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                  >
                    <span className="material-symbols-rounded text-[16px]">smartphone</span>
                    模擬學員掃碼（於新分頁開啟簽到頁）
                  </a>
                </div>
              </div>

              <div className="md:col-span-6 space-y-5">
                <div
                  className={`p-5 rounded-2xl border text-center ${
                    isSessionExpired
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : secondsLeft <= 120
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-sky-50/70 border-sky-200 text-slate-800'
                  }`}
                >
                  <p className="text-xs font-bold uppercase tracking-wider opacity-75">
                    {isSessionExpired ? '本場次連結已失效截止' : '距離連結自動失效剩餘'}
                  </p>
                  <div className="text-5xl sm:text-6xl font-black font-mono tracking-tight my-2">
                    {isSessionExpired ? '已截止' : formatCountdown(secondsLeft)}
                  </div>
                  <div className="flex items-center justify-center gap-2.5 mt-3">
                    <button
                      type="button"
                      onClick={() => handleExtendSession()}
                      className="px-4 py-2 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-extrabold shadow-sm flex items-center gap-1 transition"
                    >
                      <span className="material-symbols-rounded text-[17px]">more_time</span>
                      延長 5 分鐘
                    </button>
                    {!isSessionExpired && (
                      <button
                        type="button"
                        onClick={() => handleCloseSessionEarly()}
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm flex items-center gap-1 transition"
                      >
                        <span className="material-symbols-rounded text-[17px]">stop_circle</span>
                        提前結束
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200/90">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      今日即時出勤統計（Realtime 自動推播）
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-white p-3.5 rounded-xl border border-slate-200/70 text-center">
                      <p className="text-xs text-slate-500 font-semibold">今日已簽到</p>
                      <p className="text-3xl font-black text-emerald-600 mt-1">
                        {checkedInCount}
                        {normalizeRosterList(activeModal.course.roster_list).length > 0 ? (
                          <span className="text-xs font-bold text-slate-400 ml-1">
                            / {normalizeRosterList(activeModal.course.roster_list).length} 人
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-slate-400 ml-1">人</span>
                        )}
                      </p>
                    </div>
                    <div className="bg-white p-3.5 rounded-xl border border-slate-200/70 text-center">
                      <p className="text-xs text-slate-500 font-semibold">今日已簽退</p>
                      <p className="text-3xl font-black text-indigo-600 mt-1">
                        {checkedOutCount}
                        <span className="text-xs font-bold text-slate-400 ml-1">人</span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    {activeModal.session.gps_mode && activeModal.session.gps_mode !== 'off' && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-bold">
                        📍 GPS：{activeModal.session.gps_mode === 'enforce' ? '硬性阻擋' : '軟性警示'}
                      </span>
                    )}
                    {activeModal.session.signature_mode &&
                      activeModal.session.signature_mode !== 'off' && (
                        <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 font-bold">
                          ✍️ 手寫電子簽名開啟中
                        </span>
                      )}
                    {activeModal.session.roster_mode &&
                      activeModal.session.roster_mode !== 'open' && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                          👥{' '}
                          {activeModal.session.roster_mode === 'dropdown'
                            ? '白名單下拉點選'
                            : '白名單隱私比對'}
                        </span>
                      )}
                  </div>

                  {liveAttendances.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-200/70">
                      <p className="text-[11px] font-bold text-slate-400 mb-1.5">最新完成名單：</p>
                      <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
                        {liveAttendances.slice(0, 12).map((item) => (
                          <span
                            key={item.id}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700"
                          >
                            {item.student_name}
                            {item.checked_out_at ? ' (已簽退)' : ' (已簽到)'}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 彈窗 3：線上檢視三表紀錄（動態對應課程自訂欄位！） */}
      {/* ======================================================== */}
      {recordsModal && (
        <div className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-slate-800 text-lg">{recordsModal.course.name}</h3>
                <p className="text-xs text-slate-500">課程即時明細檢視（自動對應本課程自訂欄位）</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportExcel(recordsModal.course)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1"
                >
                  <span className="material-symbols-rounded text-[16px]">download</span>
                  匯出 3 分頁 Excel
                </button>
                <button
                  type="button"
                  onClick={() => setRecordsModal(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <span className="material-symbols-rounded">close</span>
                </button>
              </div>
            </div>

            <div className="px-6 pt-3 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-2">
              {[
                { key: 'attendances', label: `簽到退紀錄 (${recordsModal.attendances.length})` },
                ...(normalizeRosterList(recordsModal.course.roster_list).length > 0
                  ? [
                      {
                        key: 'absent',
                        label: `缺席統計（名單 ${normalizeRosterList(recordsModal.course.roster_list).length} 人）`
                      }
                    ]
                  : []),
                { key: 'leaves', label: `請假紀錄 (${recordsModal.leaveRequests.length})` },
                { key: 'feedbacks', label: `每日回饋 (${recordsModal.dailyFeedbacks.length})` }
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setRecordsModal((prev) => ({ ...prev, tab: t.key }))}
                  className={`px-4 py-2.5 rounded-t-xl text-xs font-extrabold border-t border-x transition ${
                    recordsModal.tab === t.key
                      ? 'bg-white text-indigo-700 border-slate-200 -mb-px'
                      : 'bg-transparent text-slate-500 border-transparent hover:text-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="p-6 overflow-y-auto flex-1 text-xs">
              {recordsModal.tab === 'absent' && (() => {
                const roster = normalizeRosterList(recordsModal.course.roster_list)
                const dates = Array.from(
                  new Set(recordsModal.attendances.map((a) => a.attendance_date))
                ).sort()
                const targetDate = recordsModal.absentDate || dates[dates.length - 1] || ''
                const signedSet = new Set(
                  recordsModal.attendances
                    .filter((a) => (!targetDate || a.attendance_date === targetDate) && a.checked_in_at)
                    .map((a) => (a.student_name || '').trim().toLowerCase())
                )
                const absentList = roster.filter((p) => !signedSet.has(p.name.toLowerCase()))
                const presentCount = roster.length - absentList.length
                return (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="px-3 py-1 rounded-xl bg-white border border-slate-200 font-bold text-slate-700">
                          應到：{roster.length} 人
                        </span>
                        <span className="px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200 font-bold text-emerald-700">
                          實到：{presentCount} 人
                        </span>
                        <span className="px-3 py-1 rounded-xl bg-rose-50 border border-rose-200 font-bold text-rose-700">
                          未簽到／缺席：{absentList.length} 人
                        </span>
                      </div>
                      {dates.length > 0 && (
                        <select
                          value={targetDate}
                          onChange={(e) =>
                            setRecordsModal((prev) => ({ ...prev, absentDate: e.target.value }))
                          }
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 font-bold text-slate-700"
                        >
                          {dates.map((d) => (
                            <option key={d} value={d}>
                              比對日期：{d}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    {absentList.length === 0 ? (
                      <div className="py-10 text-center text-emerald-600 font-extrabold">
                        🎉 全員到齊！名單內學員皆已完成簽到。
                      </div>
                    ) : (
                      <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                        {absentList.map((p, i) => (
                          <div
                            key={`${p.name}-${i}`}
                            className="p-3 rounded-xl bg-rose-50/50 border border-rose-200/80 flex items-center justify-between gap-2"
                          >
                            <div>
                              <div className="font-extrabold text-slate-800">{p.name}</div>
                              {(p.company || p.title) && (
                                <div className="text-[11px] text-slate-500">
                                  {[p.company, p.title].filter(Boolean).join('・')}
                                </div>
                              )}
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold shrink-0">
                              未簽到
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })()}

              {recordsModal.tab === 'attendances' && (() => {
                const modalFields = normalizeCheckinFields(recordsModal.course.checkin_fields)
                return (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2.5 px-3 whitespace-nowrap">上課日期</th>
                          {modalFields.map((f) => (
                            <th key={f.id} className="py-2.5 px-3 whitespace-nowrap">
                              {f.label}
                            </th>
                          ))}
                          <th className="py-2.5 px-3 whitespace-nowrap">簽到時間與簽名</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">簽退時間與簽名</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {recordsModal.attendances.length === 0 ? (
                          <tr>
                            <td
                              colSpan={modalFields.length + 3}
                              className="py-8 text-center text-slate-400"
                            >
                              尚無簽到退資料
                            </td>
                          </tr>
                        ) : (
                          recordsModal.attendances.map((a) => (
                            <tr key={a.id} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                                {a.attendance_date}
                              </td>
                              {modalFields.map((f) => (
                                <td
                                  key={f.id}
                                  className={`py-2.5 px-3 ${
                                    f.isPrimary ? 'font-bold text-slate-800' : 'text-slate-600'
                                  }`}
                                >
                                  <span>{getAttendanceFieldValue(a, f)}</span>
                                  {f.isPrimary && a.is_walkin && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                                      臨時插班
                                    </span>
                                  )}
                                </td>
                              ))}
                              <td className="py-2.5 px-3 text-emerald-700 font-mono whitespace-nowrap">
                                <div>{formatTaiwanDateTime(a.checked_in_at)}</div>
                                {a.checkin_gps_status && a.checkin_gps_status !== 'off' && (
                                  <span
                                    className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-sans font-bold ${
                                      a.checkin_gps_status === 'ok'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {a.checkin_gps_status === 'ok'
                                      ? `📍 ${formatDistanceText(a.checkin_distance_m)}`
                                      : a.checkin_gps_status === 'out_of_range'
                                        ? `⚠️ 超距 ${formatDistanceText(a.checkin_distance_m)}`
                                        : '⚠️ 未授權定位'}
                                  </span>
                                )}
                                {isValidSignaturePath(a.checkin_signature_svg) && (
                                  <div className="mt-1">
                                    <SignaturePreviewSvg
                                      pathData={a.checkin_signature_svg}
                                      className="w-24 h-9"
                                    />
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-indigo-700 font-mono whitespace-nowrap">
                                <div>{formatTaiwanDateTime(a.checked_out_at)}</div>
                                {a.checkout_gps_status && a.checkout_gps_status !== 'off' && (
                                  <span
                                    className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-sans font-bold ${
                                      a.checkout_gps_status === 'ok'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-amber-100 text-amber-800'
                                    }`}
                                  >
                                    {a.checkout_gps_status === 'ok'
                                      ? `📍 ${formatDistanceText(a.checkout_distance_m)}`
                                      : a.checkout_gps_status === 'out_of_range'
                                        ? `⚠️ 超距 ${formatDistanceText(a.checkout_distance_m)}`
                                        : '⚠️ 未授權定位'}
                                  </span>
                                )}
                                {isValidSignaturePath(a.checkout_signature_svg) && (
                                  <div className="mt-1">
                                    <SignaturePreviewSvg
                                      pathData={a.checkout_signature_svg}
                                      className="w-24 h-9"
                                    />
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )
              })()}

              {recordsModal.tab === 'leaves' && (() => {
                const modalLeaveFields = normalizeLeaveFields(recordsModal.course.leave_fields)
                return (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          {modalLeaveFields.map((f) => (
                            <th key={f.id} className="py-2.5 px-3 whitespace-nowrap">
                              {f.label}
                            </th>
                          ))}
                          <th className="py-2.5 px-3 whitespace-nowrap">請假日期與時段</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">本次 / 累計時數</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {recordsModal.leaveRequests.length === 0 ? (
                          <tr>
                            <td
                              colSpan={modalLeaveFields.length + 2}
                              className="py-8 text-center text-slate-400"
                            >
                              尚無請假紀錄
                            </td>
                          </tr>
                        ) : (
                          recordsModal.leaveRequests.map((l) => (
                            <tr key={l.id} className="hover:bg-slate-50">
                              {modalLeaveFields.map((f) => (
                                <td
                                  key={f.id}
                                  className={`py-2.5 px-3 ${
                                    f.isPrimary ? 'font-bold text-slate-800' : 'text-slate-600'
                                  }`}
                                >
                                  {getLeaveFieldValue(l, f)}
                                </td>
                              ))}
                              <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                                {l.leave_date} <br />
                                {l.time_start?.slice(0, 5)} ~ {l.time_end?.slice(0, 5)}
                              </td>
                              <td className="py-2.5 px-3 font-bold whitespace-nowrap">
                                <span className="text-indigo-600">{l.request_hours}h</span> /{' '}
                                <span
                                  className={
                                    Number(l.cumulative_hours) >=
                                    Number(recordsModal.course.leave_hour_limit)
                                      ? 'text-rose-600'
                                      : 'text-slate-700'
                                  }
                                >
                                  累計 {l.cumulative_hours}h
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )
              })()}

              {recordsModal.tab === 'feedbacks' && (
                <div className="space-y-2.5">
                  {recordsModal.dailyFeedbacks.length === 0 ? (
                    <div className="py-8 text-center text-slate-400">尚無每日回饋紀錄</div>
                  ) : (
                    recordsModal.dailyFeedbacks.map((f) => (
                      <div
                        key={f.id}
                        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start justify-between gap-4"
                      >
                        <div>
                          <span className="font-bold text-slate-800">{f.student_name}</span>
                          <p className="text-slate-600 mt-1 leading-relaxed">{f.feedback}</p>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">
                          {formatTaiwanDateTime(f.created_at)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 彈窗 4：助教人工異常補登視窗 */}
      {manualMakeUpCourse && (
        <ManualMakeUpModal
          user={user}
          course={manualMakeUpCourse}
          onClose={() => setManualMakeUpCourse(null)}
          onSuccess={() => {
            setManualMakeUpCourse(null)
            loadDashboard(user)
          }}
        />
      )}

      {/* 彈窗 5：政府委訓／補助課程「防偽核銷 PDF 清冊」預覽列印視窗 */}
      {auditPdfData && (
        <AuditPdfModal
          course={auditPdfData.course}
          attendances={auditPdfData.attendances}
          auditLogs={auditPdfData.auditLogs}
          leaveRequests={auditPdfData.leaveRequests}
          onClose={() => setAuditPdfData(null)}
        />
      )}
    </div>
  )
}
