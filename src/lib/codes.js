// 系統版本資訊、預留署名設定與更新歷程（顯示於登入頁版號標示與更新紀錄彈窗）
export const APP_VERSION = 'v1.4.1'
export const APP_STAGE = 'Beta 測試版'
// 預留版權署名：目前先留空（''），日後填寫個人姓名、品牌名或單位名稱即自動套用於頁尾與聲明彈窗
export const APP_OWNER_NAME = ''
export const APP_RELEASE_NOTES = [
  {
    version: 'v1.4.1',
    tag: '最新',
    title: '手機全螢幕橫向放大電子簽名白板',
    items: [
      '簽名區新增「放大橫向簽名」按鈕，手機直拿時自動強制旋轉 90° 鋪滿整支螢幕（無視系統直向鎖定），書寫寬度提升 2.5 倍以上，中文姓名簽寫更流暢。',
      '橫拿手機、平板與電腦端自動展開寬版全螢幕大白板，支援復原、清除重簽與高解析即時同步回填（維持輕量向量 SVG，零額外資料庫負擔）。'
    ]
  },
  {
    version: 'v1.4.0',
    tag: '',
    title: '電子簽名、學員白名單與進行中 QR 重開控制',
    items: [
      '新增輕量級 SVG 向量手寫電子簽名板（開關式控制），親筆筆跡納入 SHA-256 防竄改鏈並直接印於核銷 PDF。',
      '新增三模式學員白名單（自由填寫／小班下拉點選／政府班隱私比對），支援 Excel 貼上匯入、臨時插班與自動缺席統計。',
      '修正進行中 QR 投影視窗縮小或重整後可從後台卡片一鍵重開、延長 +5 分鐘與提前截止。',
      '於登入頁加入 Beta 測試版版號標示、更新歷程與主辦方／學員實務使用限制提醒。'
    ]
  },
  {
    version: 'v1.3.0',
    tag: '',
    title: '主辦方開關式 GPS 雙模式定位防代簽',
    items: [
      '新增 GPS 三段式開關（關閉／軟性記錄警示／硬性距離阻擋）與教室座標一鍵抓取。',
      '採用瀏覽器原生定位＋資料庫 Haversine 球面公式免接付費地圖 API，距離紀錄同步寫入核銷清冊與 Excel。'
    ]
  },
  {
    version: 'v1.2.0',
    tag: '',
    title: '政府核銷防竄改 SHA-256 雜湊鏈與查核平台',
    items: [
      '新增不可竄改資料庫觸發器、SHA-256 區塊鏈雜湊稽核鏈、政府核銷防偽 PDF 清冊與唯讀線上查核頁。',
      '新增助教人工異常補登（強制填寫原因並獨立標註來源留痕）。'
    ]
  },
  {
    version: 'v1.1.0',
    tag: '',
    title: '每門課程獨立自訂「簽到與請假」表單欄位',
    items: [
      '支援自由增減、改名、排序文字框與下拉選單欄位，Excel 匯出自動對應最新自訂欄位。'
    ]
  },
  {
    version: 'v1.0.0',
    tag: '',
    title: 'PWA 限時動態點名與線上請假系統上線',
    items: [
      '建立免安裝 App 限時動態短網址簽到退、Realtime 即時簽到看板、線上請假累計時數與課後回饋。'
    ]
  }
]

// 產生完整應用程式網址（相容正式網域、localhost 與本機 file:// 直接預覽）
export function buildAppUrl(routePath) {
  const cleanRoute = routePath.startsWith('/') ? routePath : `/${routePath}`
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    const base = window.location.href.split('#')[0]
    return `${base}#${cleanRoute}`
  }
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origin}${cleanRoute}`
}

// 學員本機基本資料快取 Key
export const PROFILE_CACHE_KEY = 'checkin_pwa_student_profile_v2'

// 預設課程簽到欄位設定（主辦方可針對每堂課自由改名、增減、改下拉選單）
export const DEFAULT_CHECKIN_FIELDS = [
  {
    id: 'primary_name',
    label: '學員姓名',
    placeholder: '請輸入真實姓名（同日簽到退請一致）',
    type: 'text',
    options: [],
    required: true,
    isPrimary: true
  },
  {
    id: 'field_company',
    label: '公司／單位名稱',
    placeholder: '請輸入任職公司或機構名稱',
    type: 'text',
    options: [],
    required: true,
    isPrimary: false
  },
  {
    id: 'field_title',
    label: '職稱',
    placeholder: '例如：專員、工程師、課長',
    type: 'text',
    options: [],
    required: true,
    isPrimary: false
  }
]

export function normalizeCheckinFields(fields) {
  if (!Array.isArray(fields) || fields.length === 0) {
    return DEFAULT_CHECKIN_FIELDS.map((f) => ({ ...f }))
  }
  const hasPrimary = fields.some((f) => f.isPrimary)
  if (!hasPrimary) {
    return [
      { ...DEFAULT_CHECKIN_FIELDS[0] },
      ...fields.map((f, i) => ({
        id: f.id || `field_${i}`,
        label: f.label || `自訂欄位 ${i + 1}`,
        placeholder: f.placeholder || '',
        type: f.type === 'select' ? 'select' : 'text',
        options: Array.isArray(f.options) ? f.options : [],
        required: Boolean(f.required),
        isPrimary: false
      }))
    ]
  }
  return fields.map((f, i) => ({
    id: f.id || (f.isPrimary ? 'primary_name' : `field_${i}`),
    label: (f.label || '').trim() || (f.isPrimary ? '學員姓名' : `欄位 ${i + 1}`),
    placeholder: f.placeholder || '',
    type: f.isPrimary ? 'text' : f.type === 'select' ? 'select' : 'text',
    options: Array.isArray(f.options) ? f.options : [],
    required: f.isPrimary ? true : Boolean(f.required),
    isPrimary: Boolean(f.isPrimary)
  }))
}

// 預設線上請假單欄位設定（請假日期與起迄時間為系統核心時數計算區塊，其餘欄位皆可自由增減修改）
export const DEFAULT_LEAVE_FIELDS = [
  {
    id: 'primary_name',
    label: '學員姓名',
    placeholder: '請填寫真實姓名（須與簽到一致以累計時數）',
    type: 'text',
    options: [],
    required: true,
    isPrimary: true
  },
  {
    id: 'leave_company',
    label: '公司／單位名稱',
    placeholder: '請填寫任職單位',
    type: 'text',
    options: [],
    required: true,
    isPrimary: false
  },
  {
    id: 'leave_title',
    label: '職稱',
    placeholder: '例如：專員、經理',
    type: 'text',
    options: [],
    required: true,
    isPrimary: false
  },
  {
    id: 'leave_phone',
    label: '聯絡手機',
    placeholder: '例如：0912-345-678',
    type: 'text',
    options: [],
    required: true,
    isPrimary: false
  },
  {
    id: 'leave_email',
    label: '電子信箱 (Email)',
    placeholder: 'name@example.com',
    type: 'text',
    options: [],
    required: true,
    isPrimary: false
  },
  {
    id: 'leave_reason',
    label: '請假事由',
    placeholder: '請簡述請假原因（如：公務出差、身體不適等）',
    type: 'text',
    options: [],
    required: true,
    isPrimary: false
  }
]

export function normalizeLeaveFields(fields) {
  if (!Array.isArray(fields) || fields.length === 0) {
    return DEFAULT_LEAVE_FIELDS.map((f) => ({ ...f }))
  }
  const hasPrimary = fields.some((f) => f.isPrimary)
  const baseList = hasPrimary ? fields : [{ ...DEFAULT_LEAVE_FIELDS[0] }, ...fields]
  return baseList.map((f, i) => ({
    id: f.id || (f.isPrimary ? 'primary_name' : `leave_field_${i}`),
    label: (f.label || '').trim() || (f.isPrimary ? '學員姓名' : `請假欄位 ${i + 1}`),
    placeholder: f.placeholder || '',
    type: f.isPrimary ? 'text' : f.type === 'select' ? 'select' : 'text',
    options: Array.isArray(f.options) ? f.options : [],
    required: f.isPrimary ? true : Boolean(f.required),
    isPrimary: Boolean(f.isPrimary)
  }))
}

// 避開易混淆字元 0, O, 1, I, l 的 6 碼隨機短碼產生器
const SAFE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

export function generateShortCode(length = 6) {
  const randomValues = new Uint32Array(length)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(randomValues)
  } else {
    for (let i = 0; i < length; i++) {
      randomValues[i] = Math.floor(Math.random() * SAFE_CHARS.length)
    }
  }
  let result = ''
  for (let i = 0; i < length; i++) {
    result += SAFE_CHARS[randomValues[i] % SAFE_CHARS.length]
  }
  return result
}

// 取得台灣時區今日 YYYY-MM-DD
export function getTaiwanDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date)
  const y = parts.find((p) => p.type === 'year')?.value
  const m = parts.find((p) => p.type === 'month')?.value
  const d = parts.find((p) => p.type === 'day')?.value
  return `${y}-${m}-${d}`
}

// 轉換 ISO 時間為台灣時區易讀字串 YYYY/MM/DD HH:mm:ss
export function formatTaiwanDateTime(isoString) {
  if (!isoString) return '-'
  const d = new Date(isoString)
  if (Number.isNaN(d.getTime())) return '-'
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(d)
}

// 偵測是否為 LINE 內建瀏覽器
export function isLineInAppBrowser() {
  if (typeof navigator === 'undefined') return false
  return /\bLine\//i.test(navigator.userAgent)
}

// 格式化倒數秒數 MM:SS
export function formatCountdown(secondsLeft) {
  const safe = Math.max(0, Math.floor(secondsLeft))
  const mins = String(Math.floor(safe / 60)).padStart(2, '0')
  const secs = String(safe % 60).padStart(2, '0')
  return `${mins}:${secs}`
}

// 計算標準化 SHA-256 雜湊值（與後端 PostgreSQL pgcrypto 公式完全一致，供前端即時獨立驗算）
export async function computeSha256Hex(message) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const msgBuffer = new TextEncoder().encode(message)
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  // 極舊非 HTTPS 環境備援簡易雜湊
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < message.length; i++) {
    const ch = message.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')
}

// 組合單筆稽核事件的標準雜湊輸入字串（使用整數秒 Epoch 確保跨資料庫與瀏覽器 100% 一致）
export function buildAuditPayload({
  prevHash,
  courseId,
  seqNo,
  attendanceDate,
  studentName,
  action,
  recordSource,
  manualReason,
  recordedAtIso
}) {
  const epochSec = Math.floor(new Date(recordedAtIso).getTime() / 1000)
  return [
    prevHash || 'GENESIS',
    courseId,
    String(seqNo),
    attendanceDate,
    (studentName || '').trim(),
    action,
    recordSource,
    (manualReason || '').trim(),
    String(epochSec)
  ].join('|')
}

// 計算兩組經緯度之間的球面距離（公尺，Haversine 公式，免接外部付費地圖 API）
export function calculateHaversineMeters(lat1, lng1, lat2, lng2) {
  if (
    lat1 === null ||
    lat1 === undefined ||
    lng1 === null ||
    lng1 === undefined ||
    lat2 === null ||
    lat2 === undefined ||
    lng2 === null ||
    lng2 === undefined
  ) {
    return null
  }
  const toRad = (deg) => (Number(deg) * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(Number(lat2) - Number(lat1))
  const dLng = toRad(Number(lng2) - Number(lng1))
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.asin(Math.min(1, Math.sqrt(a)))
  return Math.round(R * c)
}

// 格式化距離顯示（例如 45m 或 2.4km）
export function formatDistanceText(meters) {
  if (meters === null || meters === undefined || Number.isNaN(Number(meters))) return ''
  const m = Number(meters)
  if (m >= 1000) return `${(m / 1000).toFixed(1)}km`
  return `${m}m`
}

// 產生 GPS 狀態文字摘要（供 Excel、核銷 PDF 與名單表格使用）
export function formatGpsSummary(gpsStatus, distanceMeters) {
  if (!gpsStatus || gpsStatus === 'off') return ''
  const distStr = formatDistanceText(distanceMeters)
  if (gpsStatus === 'ok') return `現場定位(${distStr})`
  if (gpsStatus === 'out_of_range') return `超距警示(${distStr})`
  if (gpsStatus === 'no_permission') return '未授權定位'
  return ''
}

// 輕量級 SVG 向量簽名畫布標準座標系（360x140）
export const SIGNATURE_VIEWBOX = '0 0 360 140'

export function isValidSignaturePath(pathData) {
  if (typeof pathData !== 'string') return false
  const trimmed = pathData.trim()
  return trimmed.startsWith('M') && trimmed.length >= 8
}

export function formatSignatureSummary(pathData) {
  return isValidSignaturePath(pathData) ? '已親簽(詳見核銷PDF)' : '-'
}

// 標準化學員白名單陣列（最多支援 500 人，自動去重）
export function normalizeRosterList(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const item of list) {
    if (!item) continue
    const rawName = typeof item === 'string' ? item : item.name
    const name = String(rawName || '').trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      name,
      company: typeof item === 'object' ? String(item.company || '').trim() : '',
      title: typeof item === 'object' ? String(item.title || '').trim() : ''
    })
    if (out.length >= 500) break
  }
  return out
}

// 解析從 Excel 或文字檔批次貼上的學員名單（支援 Tab、逗號、全形逗號分隔：姓名[, 公司[, 職稱]]）
export function parseRosterBulkText(text) {
  if (!text || typeof text !== 'string') return []
  const lines = text.split(/\r?\n/)
  const parsed = []
  for (const line of lines) {
    const clean = line.trim()
    if (!clean) continue
    const parts = clean.includes('\t')
      ? clean.split('\t').map((s) => s.trim())
      : clean.split(/[,，]/).map((s) => s.trim())
    const name = parts[0] || ''
    if (!name) continue
    // 自動跳過常見表頭文字
    if (['姓名', '學員姓名', '名字', 'name'].includes(name.toLowerCase()) && parsed.length === 0) {
      continue
    }
    parsed.push({
      name,
      company: parts[1] || '',
      title: parts[2] || ''
    })
  }
  return normalizeRosterList(parsed)
}

export function formatRosterToText(list) {
  return normalizeRosterList(list)
    .map((p) => {
      if (p.company && p.title) return `${p.name}, ${p.company}, ${p.title}`
      if (p.company) return `${p.name}, ${p.company}`
      return p.name
    })
    .join('\n')
}
