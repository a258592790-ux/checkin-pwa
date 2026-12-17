import { supabase, isSupabaseConfigured } from './supabase'
import {
  generateShortCode,
  getTaiwanDateString,
  DEFAULT_CHECKIN_FIELDS,
  DEFAULT_LEAVE_FIELDS,
  normalizeCheckinFields,
  normalizeLeaveFields,
  computeSha256Hex,
  buildAuditPayload,
  calculateHaversineMeters,
  normalizeRosterList,
  isValidSignaturePath
} from './codes'

const DEMO_DB_KEY = 'checkin_pwa_demo_db_v1'
const DEMO_USER_KEY = 'checkin_pwa_demo_user'
const CHANNEL_NAME = 'checkin_pwa_realtime'

export const DEMO_USERS = {
  organizerA: {
    id: 'demo-owner-a',
    email: 'teacher.wang@example.com',
    name: '王老師（主辦方 A）',
    isDemo: true
  },
  organizerB: {
    id: 'demo-owner-b',
    email: 'assistant.lin@example.com',
    name: '林助教（主辦方 B）',
    isDemo: true
  }
}

function createUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

function loadDemoDb() {
  let db = null
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY)
    if (raw) db = JSON.parse(raw)
  } catch (e) {
    console.error('Failed to read demo DB:', e)
  }

  if (!db) {
    const initialCourseId = createUuid()
    db = {
      courses: [
        {
          id: initialCourseId,
          owner_id: DEMO_USERS.organizerA.id,
          name: 'AI 生成式應用與企業自動化實戰班（範例課程）',
          leave_code: 'LV88KP',
          verify_code: 'VF88KP99',
          allow_leave: true,
          leave_hour_limit: 6,
          checkin_fields: DEFAULT_CHECKIN_FIELDS.map((f) => ({ ...f })),
          leave_fields: DEFAULT_LEAVE_FIELDS.map((f) => ({ ...f })),
          created_at: new Date().toISOString()
        }
      ],
      attendance_sessions: [],
      attendances: [],
      attendance_audit_logs: [],
      daily_feedbacks: [
        {
          id: createUuid(),
          course_id: initialCourseId,
          session_id: null,
          student_name: '陳小明（範例學員）',
          feedback: '實作案例非常實用，節奏清楚！',
          created_at: new Date(Date.now() - 1800 * 1000).toISOString()
        }
      ],
      leave_requests: []
    }
    localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db))
  }

  // 自動相容舊版快取結構
  let mutated = false
  if (!Array.isArray(db.attendance_audit_logs)) {
    db.attendance_audit_logs = []
    mutated = true
  }
  db.courses.forEach((c) => {
    if (!c.verify_code) {
      c.verify_code = `VF${generateShortCode(6).toUpperCase()}`
      mutated = true
    }
  })
  if (mutated) {
    localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db))
  }
  return db
}

function saveDemoDb(db, eventPayload = null) {
  localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db))
  if (eventPayload && typeof BroadcastChannel !== 'undefined') {
    const bc = new BroadcastChannel(CHANNEL_NAME)
    bc.postMessage(eventPayload)
    bc.close()
  }
}

async function appendDemoAuditLog(
  db,
  { courseId, attendanceDate, studentName, action, recordSource, manualReason, operatorName, recordedAtIso }
) {
  const existingLogs = db.attendance_audit_logs
    .filter((l) => l.course_id === courseId)
    .sort((a, b) => a.seq_no - b.seq_no)
  const lastLog = existingLogs[existingLogs.length - 1]
  const seqNo = lastLog ? lastLog.seq_no + 1 : 1
  const prevHash = lastLog ? lastLog.audit_hash : 'GENESIS'

  const payload = buildAuditPayload({
    prevHash,
    courseId,
    seqNo,
    attendanceDate,
    studentName,
    action,
    recordSource,
    manualReason,
    recordedAtIso
  })
  const auditHash = await computeSha256Hex(payload)

  db.attendance_audit_logs.push({
    id: createUuid(),
    course_id: courseId,
    seq_no: seqNo,
    attendance_date: attendanceDate,
    student_name: studentName.trim(),
    action,
    record_source: recordSource,
    manual_reason: (manualReason || '').trim(),
    operator_name: operatorName || '',
    recorded_at: recordedAtIso,
    prev_hash: prevHash,
    audit_hash: auditHash
  })
  return auditHash
}

// 確保範例課程有一筆已簽章的範例出勤資料
async function ensureDemoSeedAttendance() {
  const db = loadDemoDb()
  if (db.attendances.length === 0 && db.courses.length > 0 && db.attendance_audit_logs.length === 0) {
    const c = db.courses[0]
    const today = getTaiwanDateString()
    const recordedAt = new Date(Date.now() - 3600 * 1000).toISOString()
    const hash = await appendDemoAuditLog(db, {
      courseId: c.id,
      attendanceDate: today,
      studentName: '陳小明（範例學員）',
      action: '簽到',
      recordSource: 'qr_scan',
      manualReason: '',
      operatorName: '學員本人掃碼',
      recordedAtIso: recordedAt
    })
    db.attendances.push({
      id: createUuid(),
      course_id: c.id,
      session_id: null,
      attendance_date: today,
      student_name: '陳小明（範例學員）',
      company_name: '未來科技股份有限公司',
      job_title: '專案經理',
      custom_data: {
        field_company: '未來科技股份有限公司',
        field_title: '專案經理'
      },
      checked_in_at: recordedAt,
      checked_out_at: null,
      checkin_source: 'qr_scan',
      checkout_source: 'qr_scan',
      manual_reason: '',
      manual_by: '',
      checkin_hash: hash,
      checkout_hash: '',
      created_at: recordedAt
    })
    saveDemoDb(db)
  }
}

export function getDemoUser() {
  try {
    const raw = localStorage.getItem(DEMO_USER_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function loginAsDemoUser(userKey = 'organizerA') {
  const user = DEMO_USERS[userKey] || DEMO_USERS.organizerA
  localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user))
  loadDemoDb()
  return user
}

export async function getCurrentOrganizer() {
  const demoUser = getDemoUser()
  if (demoUser) {
    await ensureDemoSeedAttendance()
    return demoUser
  }

  if (!isSupabaseConfigured || !supabase) return null
  const { data } = await supabase.auth.getSession()
  const u = data?.session?.user
  if (!u) return null
  return {
    id: u.id,
    email: u.email,
    name: u.user_metadata?.full_name || u.email?.split('@')[0] || '主辦方',
    avatar: u.user_metadata?.avatar_url || '',
    isDemo: false
  }
}

export async function signInWithGoogle() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('尚未設定 Supabase 環境變數，請先使用「本機體驗模式」或完成雲端連線設定。')
  }
  localStorage.removeItem(DEMO_USER_KEY)
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/dashboard`
    }
  })
  if (error) throw error
}

export async function signInWithEmail(email, password) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('尚未設定 Supabase 雲端連線')
  }
  localStorage.removeItem(DEMO_USER_KEY)
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password
  })
  if (error) throw error
  return data
}

export async function signUpWithEmail(email, password) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('尚未設定 Supabase 雲端連線')
  }
  localStorage.removeItem(DEMO_USER_KEY)
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/dashboard`
    }
  })
  if (error) throw error
  return data
}

export async function signOutOrganizer() {
  localStorage.removeItem(DEMO_USER_KEY)
  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signOut()
  }
}

function isUsingDemoForOrganizer(user) {
  return Boolean(user?.isDemo || !isSupabaseConfigured || !supabase)
}

// ==========================================
// 主辦方後台資料操作
// ==========================================

export async function fetchOrganizerCourses(user) {
  const nowMs = Date.now()
  if (isUsingDemoForOrganizer(user)) {
    await ensureDemoSeedAttendance()
    const db = loadDemoDb()
    const courses = db.courses
      .filter((c) => c.owner_id === user.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

    return courses.map((c) => {
      const activeSessions = db.attendance_sessions
        .filter(
          (s) =>
            s.course_id === c.id &&
            s.is_active &&
            new Date(s.expires_at).getTime() > nowMs
        )
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      return {
        ...c,
        checkin_fields: normalizeCheckinFields(c.checkin_fields),
        leave_fields: normalizeLeaveFields(c.leave_fields),
        roster_list: normalizeRosterList(c.roster_list),
        activeSessions,
        activeSession: activeSessions[0] || null,
        attendanceCount: db.attendances.filter((a) => a.course_id === c.id).length,
        leaveCount: db.leave_requests.filter((l) => l.course_id === c.id).length,
        feedbackCount: db.daily_feedbacks.filter((f) => f.course_id === c.id).length
      }
    })
  }

  const { data: courses, error } = await supabase
    .from('courses')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error

  const courseIds = courses.map((c) => c.id)
  if (courseIds.length === 0) return []

  const nowIso = new Date(nowMs).toISOString()
  const [attRes, leaveRes, fbRes, sessionRes] = await Promise.all([
    supabase.from('attendances').select('id, course_id').in('course_id', courseIds),
    supabase.from('leave_requests').select('id, course_id').in('course_id', courseIds),
    supabase.from('daily_feedbacks').select('id, course_id').in('course_id', courseIds),
    supabase
      .from('attendance_sessions')
      .select('*')
      .in('course_id', courseIds)
      .eq('is_active', true)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false })
  ])

  const attList = attRes.data || []
  const leaveList = leaveRes.data || []
  const fbList = fbRes.data || []
  const activeSessionList = sessionRes.data || []

  return courses.map((c) => {
    const activeSessions = activeSessionList.filter((s) => s.course_id === c.id)
    return {
      ...c,
      checkin_fields: normalizeCheckinFields(c.checkin_fields),
      leave_fields: normalizeLeaveFields(c.leave_fields),
      roster_list: normalizeRosterList(c.roster_list),
      activeSessions,
      activeSession: activeSessions[0] || null,
      attendanceCount: attList.filter((a) => a.course_id === c.id).length,
      leaveCount: leaveList.filter((l) => l.course_id === c.id).length,
      feedbackCount: fbList.filter((f) => f.course_id === c.id).length
    }
  })
}

export async function createCourse(
  user,
  {
    name,
    leaveHourLimit = 6,
    checkinFields,
    leaveFields,
    signatureMode = 'off',
    rosterMode = 'open',
    rosterAllowWalkin = true,
    rosterList = []
  }
) {
  const leaveCode = generateShortCode(6)
  const verifyCode = `VF${generateShortCode(6).toUpperCase()}`
  const safeCheckinFields = normalizeCheckinFields(checkinFields)
  const safeLeaveFields = normalizeLeaveFields(leaveFields)
  const safeRosterList = normalizeRosterList(rosterList)

  if (isUsingDemoForOrganizer(user)) {
    const db = loadDemoDb()
    const newCourse = {
      id: createUuid(),
      owner_id: user.id,
      name: name.trim(),
      leave_code: leaveCode,
      verify_code: verifyCode,
      allow_leave: true,
      leave_hour_limit: Number(leaveHourLimit) || 6,
      checkin_fields: safeCheckinFields,
      leave_fields: safeLeaveFields,
      signature_mode: signatureMode || 'off',
      roster_mode: rosterMode || 'open',
      roster_allow_walkin: Boolean(rosterAllowWalkin),
      roster_list: safeRosterList,
      created_at: new Date().toISOString()
    }
    db.courses.unshift(newCourse)
    saveDemoDb(db)
    return newCourse
  }

  const { data, error } = await supabase
    .from('courses')
    .insert({
      owner_id: user.id,
      name: name.trim(),
      leave_code: leaveCode,
      verify_code: verifyCode,
      allow_leave: true,
      leave_hour_limit: Number(leaveHourLimit) || 6,
      checkin_fields: safeCheckinFields,
      leave_fields: safeLeaveFields,
      signature_mode: signatureMode || 'off',
      roster_mode: rosterMode || 'open',
      roster_allow_walkin: Boolean(rosterAllowWalkin),
      roster_list: safeRosterList
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updateCourseConfig(
  user,
  courseId,
  {
    name,
    leaveHourLimit,
    checkinFields,
    leaveFields,
    signatureMode,
    rosterMode,
    rosterAllowWalkin,
    rosterList
  }
) {
  const safeCheckinFields = normalizeCheckinFields(checkinFields)
  const safeLeaveFields = normalizeLeaveFields(leaveFields)
  const safeRosterList = rosterList !== undefined ? normalizeRosterList(rosterList) : undefined
  if (isUsingDemoForOrganizer(user)) {
    const db = loadDemoDb()
    const target = db.courses.find((c) => c.id === courseId && c.owner_id === user.id)
    if (!target) throw new Error('找不到此課程')
    if (name?.trim()) target.name = name.trim()
    if (leaveHourLimit !== undefined) target.leave_hour_limit = Number(leaveHourLimit) || 6
    target.checkin_fields = safeCheckinFields
    target.leave_fields = safeLeaveFields
    if (signatureMode !== undefined) target.signature_mode = signatureMode
    if (rosterMode !== undefined) target.roster_mode = rosterMode
    if (rosterAllowWalkin !== undefined) target.roster_allow_walkin = Boolean(rosterAllowWalkin)
    if (safeRosterList !== undefined) target.roster_list = safeRosterList
    saveDemoDb(db)
    return target
  }

  const updates = {
    checkin_fields: safeCheckinFields,
    leave_fields: safeLeaveFields
  }
  if (name?.trim()) updates.name = name.trim()
  if (leaveHourLimit !== undefined) updates.leave_hour_limit = Number(leaveHourLimit) || 6
  if (signatureMode !== undefined) updates.signature_mode = signatureMode
  if (rosterMode !== undefined) updates.roster_mode = rosterMode
  if (rosterAllowWalkin !== undefined) updates.roster_allow_walkin = Boolean(rosterAllowWalkin)
  if (safeRosterList !== undefined) updates.roster_list = safeRosterList

  const { data, error } = await supabase
    .from('courses')
    .update(updates)
    .eq('id', courseId)
    .select()
    .single()
  if (error) throw error
  return data
}

export async function toggleCourseLeave(user, courseId, allowLeave) {
  if (isUsingDemoForOrganizer(user)) {
    const db = loadDemoDb()
    const target = db.courses.find((c) => c.id === courseId && c.owner_id === user.id)
    if (target) {
      target.allow_leave = allowLeave
      saveDemoDb(db)
    }
    return target
  }

  const { data, error } = await supabase
    .from('courses')
    .update({ allow_leave: allowLeave })
    .eq('id', courseId)
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteCourse(user, courseId) {
  if (isUsingDemoForOrganizer(user)) {
    const db = loadDemoDb()
    db.courses = db.courses.filter((c) => !(c.id === courseId && c.owner_id === user.id))
    db.attendance_sessions = db.attendance_sessions.filter((s) => s.course_id !== courseId)
    db.attendances = db.attendances.filter((a) => a.course_id !== courseId)
    db.attendance_audit_logs = db.attendance_audit_logs.filter((l) => l.course_id !== courseId)
    db.daily_feedbacks = db.daily_feedbacks.filter((f) => f.course_id !== courseId)
    db.leave_requests = db.leave_requests.filter((l) => l.course_id !== courseId)
    saveDemoDb(db)
    return true
  }

  const { error } = await supabase.from('courses').delete().eq('id', courseId)
  if (error) throw error
  return true
}

export async function createAttendanceSession(
  user,
  {
    courseId,
    actionType,
    durationMinutes,
    gpsMode = 'off',
    gpsLat = null,
    gpsLng = null,
    gpsRadiusMeters = 200,
    signatureMode = 'off',
    rosterMode = 'open',
    rosterAllowWalkin = true
  }
) {
  const shortCode = generateShortCode(6)
  const expiresAt = new Date(Date.now() + Number(durationMinutes) * 60 * 1000).toISOString()
  const safeGpsMode = gpsMode && gpsMode !== 'off' && gpsLat !== null && gpsLng !== null ? gpsMode : 'off'
  const safeLat = safeGpsMode !== 'off' ? Number(gpsLat) : null
  const safeLng = safeGpsMode !== 'off' ? Number(gpsLng) : null
  const safeRadius = Number(gpsRadiusMeters) || 200
  const safeSigMode = signatureMode || 'off'
  const safeRosterMode = rosterMode || 'open'
  const safeAllowWalkin = Boolean(rosterAllowWalkin)

  if (isUsingDemoForOrganizer(user)) {
    const db = loadDemoDb()
    const targetCourse = db.courses.find((c) => c.id === courseId && c.owner_id === user.id)
    if (targetCourse) {
      targetCourse.gps_mode = safeGpsMode
      if (safeLat !== null && safeLng !== null) {
        targetCourse.gps_lat = safeLat
        targetCourse.gps_lng = safeLng
      }
      targetCourse.gps_radius_meters = safeRadius
      targetCourse.signature_mode = safeSigMode
      targetCourse.roster_mode = safeRosterMode
      targetCourse.roster_allow_walkin = safeAllowWalkin
    }
    const session = {
      id: createUuid(),
      course_id: courseId,
      owner_id: user.id,
      short_code: shortCode,
      action_type: actionType,
      expires_at: expiresAt,
      is_active: true,
      gps_mode: safeGpsMode,
      gps_lat: safeLat,
      gps_lng: safeLng,
      gps_radius_meters: safeRadius,
      signature_mode: safeSigMode,
      roster_mode: safeRosterMode,
      roster_allow_walkin: safeAllowWalkin,
      created_at: new Date().toISOString()
    }
    db.attendance_sessions.unshift(session)
    saveDemoDb(db)
    return session
  }

  // 同步記憶教室座標、簽名與白名單設定回課程主表，方便下次開課直接沿用
  const coursePatch = {
    gps_mode: safeGpsMode,
    gps_radius_meters: safeRadius,
    signature_mode: safeSigMode,
    roster_mode: safeRosterMode,
    roster_allow_walkin: safeAllowWalkin
  }
  if (safeLat !== null && safeLng !== null) {
    coursePatch.gps_lat = safeLat
    coursePatch.gps_lng = safeLng
  }
  await supabase.from('courses').update(coursePatch).eq('id', courseId)

  const { data, error } = await supabase
    .from('attendance_sessions')
    .insert({
      course_id: courseId,
      owner_id: user.id,
      short_code: shortCode,
      action_type: actionType,
      expires_at: expiresAt,
      is_active: true,
      gps_mode: safeGpsMode,
      gps_lat: safeLat,
      gps_lng: safeLng,
      gps_radius_meters: safeRadius,
      signature_mode: safeSigMode,
      roster_mode: safeRosterMode,
      roster_allow_walkin: safeAllowWalkin
    })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function extendAttendanceSession(user, sessionId, currentExpiresAt, extraMinutes = 5) {
  const baseTime = Math.max(Date.now(), new Date(currentExpiresAt).getTime())
  const nextExpiresAt = new Date(baseTime + extraMinutes * 60 * 1000).toISOString()

  if (isUsingDemoForOrganizer(user)) {
    const db = loadDemoDb()
    const s = db.attendance_sessions.find((item) => item.id === sessionId && item.owner_id === user.id)
    if (s) {
      s.expires_at = nextExpiresAt
      s.is_active = true
      saveDemoDb(db, { type: 'session_updated', sessionId })
    }
    return nextExpiresAt
  }

  const { error } = await supabase
    .from('attendance_sessions')
    .update({ expires_at: nextExpiresAt, is_active: true })
    .eq('id', sessionId)
  if (error) throw error
  return nextExpiresAt
}

export async function closeAttendanceSession(user, sessionId) {
  if (isUsingDemoForOrganizer(user)) {
    const db = loadDemoDb()
    const s = db.attendance_sessions.find((item) => item.id === sessionId && item.owner_id === user.id)
    if (s) {
      s.is_active = false
      saveDemoDb(db, { type: 'session_updated', sessionId })
    }
    return true
  }

  const { error } = await supabase
    .from('attendance_sessions')
    .update({ is_active: false })
    .eq('id', sessionId)
  if (error) throw error
  return true
}

// 助教／主辦方「人工異常補登」（方案 2：強制填寫原因、禁止覆蓋既有時間、獨立標註來源並寫入 SHA-256 雜湊鏈）
export async function submitManualAttendance(
  user,
  { courseId, attendanceDate, studentName, companyName = '', jobTitle = '', action, manualReason, customData = {} }
) {
  const cleanName = (studentName || '').trim()
  const cleanReason = (manualReason || '').trim()
  if (!cleanName) throw new Error('請填寫學員識別欄位')
  if (cleanReason.length < 2) throw new Error('政府稽核規範：人工補登必須填寫明確補登原因！')

  if (isUsingDemoForOrganizer(user)) {
    const db = loadDemoDb()
    const course = db.courses.find((c) => c.id === courseId && c.owner_id === user.id)
    if (!course) throw new Error('無權限操作此課程')

    const existing = db.attendances.find(
      (a) => a.course_id === courseId && a.attendance_date === attendanceDate && a.student_name === cleanName
    )
    const nowIso = new Date().toISOString()
    const operatorName = user.email || user.name || '主辦方'

    if (action === '簽到') {
      if (existing && existing.checked_in_at) {
        return { success: false, message: '該學員當日已有簽到紀錄，系統防竄改機制禁止覆蓋原始時間！' }
      }
      const hash = await appendDemoAuditLog(db, {
        courseId,
        attendanceDate,
        studentName: cleanName,
        action: '簽到',
        recordSource: 'manual',
        manualReason: cleanReason,
        operatorName,
        recordedAtIso: nowIso
      })

      if (existing) {
        existing.checked_in_at = nowIso
        existing.checkin_source = 'manual'
        existing.checkin_hash = hash
        existing.manual_reason = existing.manual_reason
          ? `${existing.manual_reason}；${cleanReason}`
          : cleanReason
        existing.manual_by = operatorName
        if (companyName) existing.company_name = companyName.trim()
        if (jobTitle) existing.job_title = jobTitle.trim()
        existing.custom_data = { ...(existing.custom_data || {}), ...(customData || {}) }
      } else {
        db.attendances.push({
          id: createUuid(),
          course_id: courseId,
          session_id: null,
          attendance_date: attendanceDate,
          student_name: cleanName,
          company_name: (companyName || '').trim(),
          job_title: (jobTitle || '').trim(),
          custom_data: { ...(customData || {}) },
          checked_in_at: nowIso,
          checked_out_at: null,
          checkin_source: 'manual',
          checkout_source: 'qr_scan',
          manual_reason: cleanReason,
          manual_by: operatorName,
          checkin_hash: hash,
          checkout_hash: '',
          created_at: nowIso
        })
      }
      saveDemoDb(db, { type: 'attendance_submitted', courseId })
      return { success: true, auditHash: hash }
    }

    if (action === '簽退') {
      if (existing && existing.checked_out_at) {
        return { success: false, message: '該學員當日已有簽退紀錄，系統防竄改機制禁止覆蓋原始時間！' }
      }
      const hash = await appendDemoAuditLog(db, {
        courseId,
        attendanceDate,
        studentName: cleanName,
        action: '簽退',
        recordSource: 'manual',
        manualReason: cleanReason,
        operatorName,
        recordedAtIso: nowIso
      })

      if (existing) {
        existing.checked_out_at = nowIso
        existing.checkout_source = 'manual'
        existing.checkout_hash = hash
        existing.manual_reason = existing.manual_reason
          ? `${existing.manual_reason}；${cleanReason}`
          : cleanReason
        existing.manual_by = operatorName
        if (companyName) existing.company_name = companyName.trim()
        if (jobTitle) existing.job_title = jobTitle.trim()
        existing.custom_data = { ...(existing.custom_data || {}), ...(customData || {}) }
      } else {
        db.attendances.push({
          id: createUuid(),
          course_id: courseId,
          session_id: null,
          attendance_date: attendanceDate,
          student_name: cleanName,
          company_name: (companyName || '').trim(),
          job_title: (jobTitle || '').trim(),
          custom_data: { ...(customData || {}) },
          checked_in_at: null,
          checked_out_at: nowIso,
          checkin_source: 'qr_scan',
          checkout_source: 'manual',
          manual_reason: cleanReason,
          manual_by: operatorName,
          checkin_hash: '',
          checkout_hash: hash,
          created_at: nowIso
        })
      }
      saveDemoDb(db, { type: 'attendance_submitted', courseId })
      return { success: true, auditHash: hash }
    }

    return { success: false, message: '不支援的操作類型' }
  }

  const { data, error } = await supabase.rpc('submit_manual_attendance', {
    p_course_id: courseId,
    p_attendance_date: attendanceDate,
    p_student_name: cleanName,
    p_company_name: companyName || '',
    p_job_title: jobTitle || '',
    p_action: action,
    p_manual_reason: cleanReason,
    p_custom_data: customData || {}
  })
  if (error) throw error
  return data
}

export async function fetchCourseAllRecords(user, courseId) {
  if (isUsingDemoForOrganizer(user)) {
    await ensureDemoSeedAttendance()
    const db = loadDemoDb()
    const course = db.courses.find((c) => c.id === courseId && c.owner_id === user.id)
    if (!course) throw new Error('無權限讀取此課程資料')
    return {
      attendances: db.attendances
        .filter((a) => a.course_id === courseId)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at)),
      auditLogs: db.attendance_audit_logs
        .filter((l) => l.course_id === courseId)
        .sort((a, b) => a.seq_no - b.seq_no),
      leaveRequests: db.leave_requests
        .filter((l) => l.course_id === courseId)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at)),
      dailyFeedbacks: db.daily_feedbacks
        .filter((f) => f.course_id === courseId)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    }
  }

  const [attRes, auditRes, leaveRes, fbRes] = await Promise.all([
    supabase.from('attendances').select('*').eq('course_id', courseId).order('created_at', { ascending: true }),
    supabase.from('attendance_audit_logs').select('*').eq('course_id', courseId).order('seq_no', { ascending: true }),
    supabase.from('leave_requests').select('*').eq('course_id', courseId).order('created_at', { ascending: true }),
    supabase.from('daily_feedbacks').select('*').eq('course_id', courseId).order('created_at', { ascending: true })
  ])

  if (attRes.error) throw attRes.error
  if (leaveRes.error) throw leaveRes.error
  if (fbRes.error) throw fbRes.error

  return {
    attendances: attRes.data || [],
    auditLogs: auditRes.data || [],
    leaveRequests: leaveRes.data || [],
    dailyFeedbacks: fbRes.data || []
  }
}

export function subscribeCourseAttendances(user, courseId, sessionId, onUpdate) {
  const refreshCount = async () => {
    if (isUsingDemoForOrganizer(user)) {
      const db = loadDemoDb()
      const today = getTaiwanDateString()
      const list = db.attendances.filter(
        (a) => a.course_id === courseId && (a.session_id === sessionId || a.attendance_date === today)
      )
      onUpdate(list)
      return
    }
    // 投影即時統計僅讀取輕量欄位（不載入向量簽名 SVG），節省流量與保持秒開
    const { data } = await supabase
      .from('attendances')
      .select(
        'id, course_id, session_id, attendance_date, student_name, checked_in_at, checked_out_at, is_walkin, created_at'
      )
      .eq('course_id', courseId)
      .order('created_at', { ascending: false })
    const today = getTaiwanDateString()
    const filtered = (data || []).filter(
      (a) => a.session_id === sessionId || a.attendance_date === today
    )
    onUpdate(filtered)
  }

  refreshCount()

  if (isUsingDemoForOrganizer(user)) {
    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null
    if (bc) {
      bc.onmessage = () => refreshCount()
    }
    const onStorage = (e) => {
      if (e.key === DEMO_DB_KEY) refreshCount()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      if (bc) bc.close()
      window.removeEventListener('storage', onStorage)
    }
  }

  const channel = supabase
    .channel(`attendances-${courseId}-${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'attendances',
        filter: `course_id=eq.${courseId}`
      },
      () => {
        refreshCount()
      }
    )
    .subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}

// ==========================================
// 公開安全 RPC 介面（學員簽到、請假與政府查核員驗證頁）
// ==========================================

function findDemoSession(shortCode) {
  const db = loadDemoDb()
  return db.attendance_sessions.find((s) => s.short_code === shortCode)
}

function findDemoCourseByLeaveCode(leaveCode) {
  const db = loadDemoDb()
  return db.courses.find((c) => c.leave_code === leaveCode)
}

function findDemoCourseByVerifyCode(verifyCode) {
  const db = loadDemoDb()
  return db.courses.find((c) => c.verify_code === verifyCode)
}

export async function rpcGetSessionInfo(shortCode) {
  const demoSession = findDemoSession(shortCode)
  if (!isSupabaseConfigured || !supabase || demoSession) {
    const db = loadDemoDb()
    const s = db.attendance_sessions.find((item) => item.short_code === shortCode)
    if (!s) {
      return { valid: false, message: '無效的簽到網址' }
    }
    const c = db.courses.find((item) => item.id === s.course_id)
    if (!c) {
      return { valid: false, message: '找不到對應課程' }
    }
    if (!s.is_active || Date.now() > new Date(s.expires_at).getTime()) {
      return {
        valid: false,
        expired: true,
        courseName: c.name,
        leaveCode: c.leave_code,
        allowLeave: c.allow_leave,
        message: '本場次簽到已截止'
      }
    }
    const sRosterMode = s.roster_mode || 'open'
    const today = getTaiwanDateString()
    const todayAtts =
      sRosterMode === 'dropdown'
        ? db.attendances.filter((a) => a.course_id === c.id && a.attendance_date === today)
        : []
    return {
      valid: true,
      courseName: c.name,
      actionType: s.action_type,
      expiresAt: s.expires_at,
      leaveCode: c.leave_code,
      allowLeave: c.allow_leave,
      checkinFields: normalizeCheckinFields(c.checkin_fields),
      gpsMode: s.gps_mode || 'off',
      gpsRadiusMeters: Number(s.gps_radius_meters) || 200,
      signatureMode: s.signature_mode || 'off',
      rosterMode: sRosterMode,
      rosterAllowWalkin: s.roster_allow_walkin !== false,
      rosterList: sRosterMode === 'dropdown' ? normalizeRosterList(c.roster_list) : [],
      checkedInNames: todayAtts.filter((a) => a.checked_in_at).map((a) => a.student_name),
      checkedOutNames: todayAtts.filter((a) => a.checked_out_at).map((a) => a.student_name)
    }
  }

  const { data, error } = await supabase.rpc('get_session_info', { p_short_code: shortCode })
  if (error) throw error
  if (data?.valid) {
    data.checkinFields = normalizeCheckinFields(data.checkinFields)
    data.rosterList = normalizeRosterList(data.rosterList)
  }
  return data
}

export async function rpcSubmitAttendance({
  shortCode,
  studentName,
  companyName = '',
  jobTitle = '',
  customData = {},
  action,
  lat = null,
  lng = null,
  signatureSvg = ''
}) {
  const demoSession = findDemoSession(shortCode)
  if (!isSupabaseConfigured || !supabase || demoSession) {
    const db = loadDemoDb()
    const s = db.attendance_sessions.find((item) => item.short_code === shortCode)
    if (!s || !s.is_active || Date.now() > new Date(s.expires_at).getTime()) {
      return { success: false, message: '此簽到網址已過期或關閉！' }
    }
    if (action === '簽到' && s.action_type === 'checkout') {
      return { success: false, message: '本場次僅開放【簽退】！' }
    }
    if (action === '簽退' && s.action_type === 'checkin') {
      return { success: false, message: '本場次僅開放【簽到】！' }
    }

    const course = db.courses.find((c) => c.id === s.course_id)
    const rosterMode = s.roster_mode || 'open'
    const rosterList = normalizeRosterList(course?.roster_list)
    const cleanName = studentName.trim()
    let isWalkin = false

    if ((rosterMode === 'dropdown' || rosterMode === 'verify_only') && rosterList.length > 0) {
      const inRoster = rosterList.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())
      if (!inRoster) {
        if (s.roster_allow_walkin === false) {
          return {
            success: false,
            message: '查無您的姓名於本課程名單中！請確認姓名是否與報名表一致，或洽現場助教將您加入名單。'
          }
        }
        isWalkin = true
      }
    }

    const cleanSig = String(signatureSvg || '').trim()
    if (cleanSig.length > 30000) {
      return { success: false, message: '電子簽名筆跡資料過長，請清除後重新簡潔書寫！' }
    }
    const sigMode = s.signature_mode || 'off'
    const requireSig = sigMode === 'both' || (sigMode === 'checkin_only' && action === '簽到')
    if (requireSig && !isValidSignaturePath(cleanSig)) {
      return { success: false, message: '本場次需完成手寫電子簽名才能送出喔！' }
    }
    const sigHash = isValidSignaturePath(cleanSig)
      ? (await computeSha256Hex(cleanSig)).slice(0, 8)
      : ''

    let dist = null
    let gpsStatus = 'off'
    let gpsNote = ''
    const sMode = s.gps_mode || 'off'
    const sRadius = Number(s.gps_radius_meters) || 200

    if (sMode !== 'off' && s.gps_lat !== null && s.gps_lng !== null) {
      if (lat === null || lng === null) {
        if (sMode === 'enforce') {
          return {
            success: false,
            message:
              '本場次強制要求現場 GPS 定位！請在瀏覽器允許「位置資訊」權限後重試，或洽現場助教協助人工補登。'
          }
        }
        gpsStatus = 'no_permission'
        gpsNote = 'GPS未授權定位'
      } else {
        dist = calculateHaversineMeters(s.gps_lat, s.gps_lng, lat, lng)
        if (dist <= sRadius) {
          gpsStatus = 'ok'
          gpsNote = `GPS現場(${dist}m)`
        } else if (sMode === 'enforce') {
          return {
            success: false,
            message: `您目前位置距離教室約 ${dist} 公尺，超出允許範圍（${sRadius} 公尺），無法遠端簽到！若您確實在教室內但受室內訊號遮蔽影響，請洽現場助教人工補登。`
          }
        } else {
          gpsStatus = 'out_of_range'
          gpsNote = `GPS超距警示(${dist}m>${sRadius}m)`
        }
      }
    }

    const auditNote = [
      gpsNote,
      isWalkin ? '臨時插班' : '',
      sigHash ? `電子簽名#${sigHash}` : ''
    ]
      .filter(Boolean)
      .join('・')

    const today = getTaiwanDateString()
    const cleanCompany = (companyName || '').trim()
    const cleanTitle = (jobTitle || '').trim()

    const existing = db.attendances.find(
      (a) => a.course_id === s.course_id && a.attendance_date === today && a.student_name === cleanName
    )

    const nowIso = new Date().toISOString()

    if (action === '簽到') {
      if (existing && existing.checked_in_at) {
        return { success: false, message: '您今天已經簽到過了喔！' }
      }
      const hash = await appendDemoAuditLog(db, {
        courseId: s.course_id,
        attendanceDate: today,
        studentName: cleanName,
        action: '簽到',
        recordSource: 'qr_scan',
        manualReason: auditNote,
        operatorName: '學員本人掃碼',
        recordedAtIso: nowIso
      })

      if (existing) {
        existing.checked_in_at = nowIso
        existing.checkin_source = 'qr_scan'
        existing.checkin_hash = hash
        existing.checkin_distance_m = dist
        existing.checkin_gps_status = gpsStatus
        existing.checkin_signature_svg = cleanSig
        existing.is_walkin = Boolean(existing.is_walkin || isWalkin)
        existing.session_id = s.id
        if (cleanCompany) existing.company_name = cleanCompany
        if (cleanTitle) existing.job_title = cleanTitle
        existing.custom_data = { ...(existing.custom_data || {}), ...(customData || {}) }
      } else {
        db.attendances.push({
          id: createUuid(),
          course_id: s.course_id,
          session_id: s.id,
          attendance_date: today,
          student_name: cleanName,
          company_name: cleanCompany,
          job_title: cleanTitle,
          custom_data: { ...(customData || {}) },
          checked_in_at: nowIso,
          checked_out_at: null,
          checkin_source: 'qr_scan',
          checkout_source: 'qr_scan',
          checkin_distance_m: dist,
          checkin_gps_status: gpsStatus,
          checkout_distance_m: null,
          checkout_gps_status: 'off',
          checkin_signature_svg: cleanSig,
          checkout_signature_svg: '',
          is_walkin: isWalkin,
          manual_reason: '',
          manual_by: '',
          checkin_hash: hash,
          checkout_hash: '',
          created_at: nowIso
        })
      }
      saveDemoDb(db, { type: 'attendance_submitted', courseId: s.course_id })
      return {
        success: true,
        message: `${cleanName} 簽到成功！`,
        auditHash: hash,
        distanceMeters: dist,
        gpsStatus,
        isWalkin,
        hasSignature: isValidSignaturePath(cleanSig)
      }
    }

    if (action === '簽退') {
      if (existing && existing.checked_out_at) {
        return { success: false, message: '您今天已經簽退過了喔！' }
      }
      const hash = await appendDemoAuditLog(db, {
        courseId: s.course_id,
        attendanceDate: today,
        studentName: cleanName,
        action: '簽退',
        recordSource: 'qr_scan',
        manualReason: auditNote,
        operatorName: '學員本人掃碼',
        recordedAtIso: nowIso
      })

      if (existing) {
        existing.checked_out_at = nowIso
        existing.checkout_source = 'qr_scan'
        existing.checkout_hash = hash
        existing.checkout_distance_m = dist
        existing.checkout_gps_status = gpsStatus
        existing.checkout_signature_svg = cleanSig
        existing.is_walkin = Boolean(existing.is_walkin || isWalkin)
        existing.session_id = s.id
        if (cleanCompany) existing.company_name = cleanCompany
        if (cleanTitle) existing.job_title = cleanTitle
        existing.custom_data = { ...(existing.custom_data || {}), ...(customData || {}) }
      } else {
        db.attendances.push({
          id: createUuid(),
          course_id: s.course_id,
          session_id: s.id,
          attendance_date: today,
          student_name: cleanName,
          company_name: cleanCompany,
          job_title: cleanTitle,
          custom_data: { ...(customData || {}) },
          checked_in_at: null,
          checked_out_at: nowIso,
          checkin_source: 'qr_scan',
          checkout_source: 'qr_scan',
          checkin_distance_m: null,
          checkin_gps_status: 'off',
          checkout_distance_m: dist,
          checkout_gps_status: gpsStatus,
          checkin_signature_svg: '',
          checkout_signature_svg: cleanSig,
          is_walkin: isWalkin,
          manual_reason: '',
          manual_by: '',
          checkin_hash: '',
          checkout_hash: hash,
          created_at: nowIso
        })
      }
      saveDemoDb(db, { type: 'attendance_submitted', courseId: s.course_id })
      return {
        success: true,
        message: `${cleanName} 簽退成功！`,
        auditHash: hash,
        distanceMeters: dist,
        gpsStatus,
        isWalkin,
        hasSignature: isValidSignaturePath(cleanSig)
      }
    }

    return { success: false, message: '不支援的操作類型' }
  }

  const { data, error } = await supabase.rpc('submit_attendance_full', {
    p_short_code: shortCode,
    p_student_name: studentName,
    p_company_name: companyName || '',
    p_job_title: jobTitle || '',
    p_action: action,
    p_custom_data: customData || {},
    p_lat: lat !== null && lat !== undefined ? Number(lat) : null,
    p_lng: lng !== null && lng !== undefined ? Number(lng) : null,
    p_signature_svg: String(signatureSvg || '').trim()
  })
  if (error) throw error
  return data
}

export async function rpcSubmitDailyFeedback({ shortCode, studentName, feedback }) {
  const demoSession = findDemoSession(shortCode)
  if (!isSupabaseConfigured || !supabase || demoSession) {
    const db = loadDemoDb()
    const s = db.attendance_sessions.find((item) => item.short_code === shortCode)
    const graceMs = 15 * 60 * 1000
    if (!s || Date.now() > new Date(s.expires_at).getTime() + graceMs) {
      return { success: false, message: '回饋提交已逾時（超過 15 分鐘寬限期）' }
    }
    const cleanText = (feedback || '').trim() || '無'
    db.daily_feedbacks.push({
      id: createUuid(),
      course_id: s.course_id,
      session_id: s.id,
      student_name: studentName.trim(),
      feedback: cleanText,
      created_at: new Date().toISOString()
    })
    saveDemoDb(db, { type: 'feedback_submitted', courseId: s.course_id })
    return { success: true }
  }

  const { data, error } = await supabase.rpc('submit_daily_feedback', {
    p_short_code: shortCode,
    p_student_name: studentName,
    p_feedback: feedback
  })
  if (error) throw error
  return data
}

export async function rpcGetCourseForLeave(leaveCode) {
  const demoCourse = findDemoCourseByLeaveCode(leaveCode)
  if (!isSupabaseConfigured || !supabase || demoCourse) {
    if (!demoCourse || !demoCourse.allow_leave) {
      return { valid: false, message: '此課程目前未開放線上請假' }
    }
    return {
      valid: true,
      courseName: demoCourse.name,
      leaveHourLimit: Number(demoCourse.leave_hour_limit) || 6,
      leaveFields: normalizeLeaveFields(demoCourse.leave_fields)
    }
  }

  const { data, error } = await supabase.rpc('get_course_for_leave', { p_leave_code: leaveCode })
  if (error) throw error
  if (data?.valid) {
    data.leaveFields = normalizeLeaveFields(data.leaveFields)
  }
  return data
}

export async function rpcSubmitLeaveRequest({
  leaveCode,
  company = '',
  name,
  title = '',
  phone = '',
  email = '',
  leaveDate,
  timeStart,
  timeEnd,
  reason = '',
  customData = {}
}) {
  const demoCourse = findDemoCourseByLeaveCode(leaveCode)
  if (!isSupabaseConfigured || !supabase || demoCourse) {
    const db = loadDemoDb()
    const c = db.courses.find((item) => item.leave_code === leaveCode && item.allow_leave)
    if (!c) {
      return { success: false, message: '找不到開放中的課程請假單' }
    }

    const [sh, sm] = timeStart.split(':').map(Number)
    const [eh, em] = timeEnd.split(':').map(Number)
    const diffHours = Math.round((((eh * 60 + em) - (sh * 60 + sm)) / 60) * 100) / 100
    if (diffHours <= 0) {
      return { success: false, message: '請假時段設定錯誤（結束時間必須晚於開始時間）。' }
    }

    const cleanName = name.trim()
    const pastHours = db.leave_requests
      .filter((r) => r.course_id === c.id && r.student_name === cleanName)
      .reduce((sum, r) => sum + Number(r.request_hours || 0), 0)

    const totalHours = Math.round((pastHours + diffHours) * 100) / 100

    db.leave_requests.push({
      id: createUuid(),
      course_id: c.id,
      company_name: (company || '').trim(),
      student_name: cleanName,
      job_title: (title || '').trim(),
      phone: (phone || '').trim(),
      email: (email || '').trim(),
      leave_date: leaveDate,
      time_start: timeStart,
      time_end: timeEnd,
      reason: (reason || '').trim(),
      custom_data: { ...(customData || {}) },
      request_hours: diffHours,
      cumulative_hours: totalHours,
      created_at: new Date().toISOString()
    })

    saveDemoDb(db, { type: 'leave_submitted', courseId: c.id })
    return { success: true, usedHours: totalHours }
  }

  const { data, error } = await supabase.rpc('submit_leave_request', {
    p_leave_code: leaveCode,
    p_company: company || '',
    p_name: name,
    p_title: title || '',
    p_phone: phone || '',
    p_email: email || '',
    p_leave_date: leaveDate,
    p_time_start: timeStart,
    p_time_end: timeEnd,
    p_reason: reason || '',
    p_custom_data: customData || {}
  })
  if (error) throw error
  return data
}

// 政府承辦人／查核委員公開唯讀驗證介面
export async function rpcGetCourseAuditVerification(verifyCode) {
  await ensureDemoSeedAttendance()
  const demoCourse = findDemoCourseByVerifyCode(verifyCode)
  if (!isSupabaseConfigured || !supabase || demoCourse) {
    if (!demoCourse) {
      return { valid: false, message: '查無此核銷驗證碼對應之課程紀錄' }
    }
    const db = loadDemoDb()
    const attendances = db.attendances
      .filter((a) => a.course_id === demoCourse.id)
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    const auditLogs = db.attendance_audit_logs
      .filter((l) => l.course_id === demoCourse.id)
      .sort((a, b) => a.seq_no - b.seq_no)
    const leaveSummaries = db.leave_requests
      .filter((lv) => lv.course_id === demoCourse.id)
      .map((lv) => ({
        student_name: lv.student_name,
        leave_date: lv.leave_date,
        time_start: lv.time_start,
        time_end: lv.time_end,
        request_hours: lv.request_hours,
        cumulative_hours: lv.cumulative_hours,
        created_at: lv.created_at
      }))

    return {
      valid: true,
      courseId: demoCourse.id,
      courseName: demoCourse.name,
      verifyCode: demoCourse.verify_code,
      checkinFields: normalizeCheckinFields(demoCourse.checkin_fields),
      serverVerifiedAt: new Date().toISOString(),
      attendances,
      auditLogs,
      leaveSummaries
    }
  }

  const { data, error } = await supabase.rpc('get_course_audit_verification', {
    p_verify_code: verifyCode
  })
  if (error) throw error
  if (data?.valid) {
    data.checkinFields = normalizeCheckinFields(data.checkinFields)
  }
  return data
}
