import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Swal from 'sweetalert2'
import {
  isLineInAppBrowser,
  APP_VERSION,
  APP_STAGE,
  APP_OWNER_NAME,
  APP_RELEASE_NOTES
} from '../lib/codes'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import {
  getCurrentOrganizer,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail
} from '../lib/dataService'
import InstallPwaButton from '../components/InstallPwaButton'

const LOGIN_USAGE_NOTICES = [
  {
    icon: 'passkey',
    color: 'text-indigo-600 bg-indigo-50 border-indigo-200',
    title: '主辦方請優先用 Google 帳號登入',
    desc: '免費雲端測試版 Email 驗證信受限「每小時最多 2 封」，建議主辦方優先使用 Google 一鍵登入（無人數與寄信限制、免等驗證信）。'
  },
  {
    icon: 'my_location',
    color: 'text-sky-600 bg-sky-50 border-sky-200',
    title: '開啟 GPS 場次：請用手機＋精準定位',
    desc: '若有啟用 GPS 檢核，請提醒學員使用手機掃碼並在權限視窗開啟「精準位置」；切勿用無 GPS 之桌機／有線網路電腦（誤差可達數公里）。高樓或地下室建議選「軟性警示」並設 200~500m。'
  },
  {
    icon: 'public',
    color: 'text-amber-600 bg-amber-50 border-amber-200',
    title: '請用 Chrome / Safari（避開 LINE 內建瀏覽器）',
    desc: 'Google 安全政策會阻擋 LINE／FB 內建瀏覽器登入；學員若遇定位權限或手寫簽名異常，亦請點選右上角「以預設瀏覽器開啟」。'
  },
  {
    icon: 'groups',
    color: 'text-emerald-600 bg-emerald-50 border-emerald-200',
    title: '白名單隱私保護與臨時插班處理',
    desc: '政府公開班建議選「白名單隱私比對模式」（不公開全班名單、防個資外洩）；遇公司臨時改派代理出席時，可開啟「允許臨時插班」或由助教後台人工補登。'
  },
  {
    icon: 'draw',
    color: 'text-violet-600 bg-violet-50 border-violet-200',
    title: '電子簽名留存與防竄改時間鎖定',
    desc: '所有簽到退皆以台灣標準伺服器時間寫入並鎖定禁止事後修改；學員手寫簽名會清晰印於「防偽核銷 PDF」與查核頁（Excel 因格式限制僅標註已親簽）。'
  },
  {
    icon: 'cloud_sync',
    color: 'text-rose-600 bg-rose-50 border-rose-200',
    title: '免費雲端 7 天休眠與課後備份習慣',
    desc: '測試版採用免費雲端資料庫，若超過 7 天完全無人開啟系統將自動休眠（喚醒約需 1~2 分鐘）。重要核銷課程結束後，務必立即匯出 PDF 與 Excel 留存備份。'
  }
]

export default function LoginPage() {
  const navigate = useNavigate()
  const [inLineBrowser, setInLineBrowser] = useState(false)
  const [loading, setLoading] = useState(false)
  const [showChangelog, setShowChangelog] = useState(false)
  const [showLegalModal, setShowLegalModal] = useState(false)

  const [authMode, setAuthMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  useEffect(() => {
    // 清除舊有本機測試沙盒殘留狀態，確保一律連線正式雲端環境
    try {
      localStorage.removeItem('checkin_pwa_demo_user')
    } catch {
      // ignore
    }

    setInLineBrowser(isLineInAppBrowser())
    getCurrentOrganizer().then((user) => {
      if (user && !user.isDemo) {
        navigate('/dashboard', { replace: true })
      }
    })

    if (!isSupabaseConfigured || !supabase) return
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        navigate('/dashboard', { replace: true })
      }
    })
    return () => listener?.subscription?.unsubscribe()
  }, [navigate])

  const handleGoogleLogin = async () => {
    if (inLineBrowser) {
      Swal.fire({
        icon: 'warning',
        title: '偵測到 LINE 內建瀏覽器',
        text: 'Google 安全政策會阻擋 LINE 內建瀏覽器登入，請點擊右下角「…」選擇「以預設瀏覽器開啟」（Chrome 或 Safari）後再登入。',
        confirmButtonColor: '#4f46e5'
      })
      return
    }
    setLoading(true)
    try {
      await signInWithGoogle()
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: '無法啟動 Google 登入',
        text: err.message || '請確認網路連線正常後再試一次',
        confirmButtonColor: '#4f46e5'
      })
      setLoading(false)
    }
  }

  const handleEmailAuth = async (e) => {
    e.preventDefault()
    if (!email.trim() || !password) return
    if (password.length < 6) {
      Swal.fire({ icon: 'warning', title: '密碼長度請至少輸入 6 碼' })
      return
    }
    setLoading(true)
    try {
      if (authMode === 'signup') {
        const res = await signUpWithEmail(email, password)
        if (res?.session) {
          navigate('/dashboard', { replace: true })
        } else {
          await Swal.fire({
            icon: 'success',
            title: '註冊驗證信已寄出！',
            text: `請前往 ${email.trim()} 信箱點擊驗證連結，完成後即可直接登入管理後台。`,
            confirmButtonColor: '#4f46e5'
          })
          setAuthMode('signin')
        }
      } else {
        await signInWithEmail(email, password)
        navigate('/dashboard', { replace: true })
      }
    } catch (err) {
      Swal.fire({
        icon: 'error',
        title: authMode === 'signup' ? '註冊失敗' : '登入失敗',
        text: err.message || '請確認信箱與密碼是否正確',
        confirmButtonColor: '#4f46e5'
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50/60 to-violet-100/70 flex flex-col justify-between p-4 sm:p-6">
      {/* 頂部導覽列：品牌與測試版版號徽章 */}
      <header className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-2 py-2">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-sky-500 text-white flex items-center justify-center shadow-md shadow-indigo-200">
            <span className="material-symbols-rounded text-[24px]">qr_code_scanner</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold text-slate-800 tracking-tight text-base sm:text-lg">
              課程限時簽到系統
            </span>
            <button
              type="button"
              onClick={() => setShowChangelog(true)}
              title="點擊查看完整版本更新紀錄"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-extrabold rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 transition cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              <span>
                {APP_STAGE} {APP_VERSION}
              </span>
              <span className="material-symbols-rounded text-[13px]">history</span>
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowChangelog(true)}
            className="px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white border border-slate-200 text-slate-600 text-xs font-bold flex items-center gap-1 shadow-sm transition"
          >
            <span className="material-symbols-rounded text-[16px] text-indigo-600">new_releases</span>
            <span>更新紀錄</span>
          </button>
          <InstallPwaButton />
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto my-4 space-y-5">
        {inLineBrowser && (
          <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-900 flex items-start gap-3 shadow-sm">
            <span className="material-symbols-rounded text-amber-600 text-[26px] shrink-0 mt-0.5">
              warning
            </span>
            <div className="text-sm leading-relaxed">
              <p className="font-bold text-base">您目前位於 LINE 內建瀏覽器中！</p>
              <p className="mt-1">
                主辦方管理後台請點擊右下角「<strong>…</strong>」選擇「
                <strong>以預設瀏覽器開啟（Chrome / Safari）</strong>」後再進行 Google 登入。
              </p>
            </div>
          </div>
        )}

        {/* 主卡片：左側功能亮點 ＋ 右側主辦方登入 */}
        <div className="bg-white/95 backdrop-blur rounded-3xl shadow-xl shadow-indigo-100/80 border border-white overflow-hidden grid md:grid-cols-12">
          {/* 左側：系統核心功能介紹 */}
          <div className="md:col-span-7 p-7 sm:p-9 bg-gradient-to-br from-indigo-600 via-indigo-700 to-sky-700 text-white flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-sky-100 text-xs font-semibold">
                  <span className="material-symbols-rounded text-[16px]">verified</span>
                  免下載 App・政府核銷防竄改驗證
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-extrabold font-mono">
                  {APP_VERSION}・共歷經 {APP_RELEASE_NOTES.length} 版迭代
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold leading-snug tracking-tight">
                告別紙本與事後竄改疑慮，
                <br />
                一鍵開啟限時動態點名
              </h1>
              <p className="mt-3 text-indigo-100 text-sm leading-relaxed">
                專為政府委訓、企業內訓與帶狀課程設計。動態產生限時短網址與投影幕 QR Code，並整合 GPS 定位、手寫電子簽名、學員白名單與 SHA-256 防偽核銷清冊。
              </p>

              <div className="mt-6 space-y-3.5">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <span className="material-symbols-rounded text-[20px]">tune</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">自訂「簽到＋請假」欄位與三模式白名單</h3>
                    <p className="text-xs text-indigo-100/90 mt-0.5">
                      支援自由增減欄位、小班名單點選（零錯字）、政府班隱私比對與自動缺席名單統計。
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <span className="material-symbols-rounded text-[20px]">draw</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">選配開關式「GPS 定位 ＋ 手寫電子簽名」</h3>
                    <p className="text-xs text-indigo-100/90 mt-0.5">
                      主辦方依課堂需求自由開關；向量親筆簽名與教室距離檢核同步納入防偽清冊與稽核鏈。
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <span className="material-symbols-rounded text-[20px]">policy</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">SHA-256 防竄改鎖鏈 ＋ 政府查核驗證頁</h3>
                    <p className="text-xs text-indigo-100/90 mt-0.5">
                      匯出防偽核銷 PDF 清冊，承辦人掃碼即可連回雲端比對原始時間、筆跡與人工補登紀錄。
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <span className="material-symbols-rounded text-[20px]">table_view</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">保留 Excel（.xlsx）五分頁報表一鍵匯出</h3>
                    <p className="text-xs text-indigo-100/90 mt-0.5">
                      一次匯出簽到退、請假、每日回饋、稽核軌跡與白名單缺席統計，兼顧行政彙整效率。
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-7 pt-4 border-t border-white/15 text-xs text-indigo-200 flex flex-wrap items-center justify-between gap-2">
              <span>支援 iOS / Android / 電腦安裝為獨立視窗</span>
              <span>台灣時區 Asia/Taipei</span>
            </div>
          </div>

          {/* 右側：主辦方管理登入區 */}
          <div className="md:col-span-5 p-7 sm:p-9 flex flex-col justify-center">
            <div className="text-center mb-5">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-2.5">
                <span className="material-symbols-rounded text-[28px]">admin_panel_settings</span>
              </div>
              <h2 className="text-xl font-extrabold text-slate-800">主辦方管理登入</h2>
              <p className="text-xs text-slate-500 mt-1">
                學員請直接掃描課堂 QR Code，無須在此登入
              </p>
            </div>

            {/* 推薦首選：Google OAuth 一鍵登入 */}
            <div className="relative">
              <span className="absolute -top-2.5 right-3 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold shadow-sm">
                推薦・無寄信限制
              </span>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full py-3.5 px-4 rounded-2xl font-bold text-sm flex items-center justify-center gap-3 shadow-sm bg-white hover:bg-indigo-50/40 text-slate-800 border-2 border-indigo-200 hover:border-indigo-500 transition cursor-pointer"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>使用 Google 帳號一鍵登入</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-500 text-center mt-2">
              請使用 Chrome / Safari 開啟，避免 LINE 內建瀏覽器阻擋登入
            </p>

            <div className="relative my-5 flex items-center justify-center">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-2.5 text-[11px] text-slate-400 shrink-0">
                或使用 Email 登入（備用）
              </span>
              <div className="border-t border-slate-200 w-full" />
            </div>

            {/* 備用：Email 帳號登入／註冊 */}
            <form onSubmit={handleEmailAuth} className="space-y-2.5">
              <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setAuthMode('signin')}
                  className={`py-1.5 rounded-lg transition ${
                    authMode === 'signin' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Email 登入
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('signup')}
                  className={`py-1.5 rounded-lg transition ${
                    authMode === 'signup' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Email 註冊
                </button>
              </div>

              {authMode === 'signup' && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
                  💡 測試版免費 Email 驗證信每小時上限 <strong>2 封</strong>；若多人註冊或未收到信，請優先改點上方「<strong>Google 帳號一鍵登入</strong>」。
                </div>
              )}

              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="主辦方 Email 信箱"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 outline-none text-sm"
              />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={authMode === 'signup' ? '設定密碼（至少 6 碼）' : '請輸入密碼'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 outline-none text-sm"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs shadow-sm transition"
              >
                {loading
                  ? '處理中...'
                  : authMode === 'signup'
                    ? '註冊 Email 帳號'
                    : '使用 Email 登入'}
              </button>
            </form>
          </div>
        </div>

        {/* 測試版使用須知與重要限制提醒區塊 */}
        <section className="bg-white/90 backdrop-blur rounded-3xl shadow-md shadow-indigo-100/60 border border-slate-200/80 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <span className="material-symbols-rounded text-[20px]">info</span>
              </span>
              <div>
                <h2 className="font-extrabold text-slate-800 text-sm sm:text-base">
                  測試版使用須知與實務限制提醒（{APP_STAGE} {APP_VERSION}）
                </h2>
                <p className="text-[11px] text-slate-500">
                  開課前請主辦方與助教先了解以下免費雲端環境與手機硬體限制，避免現場簽到卡關
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowChangelog(true)}
              className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-extrabold flex items-center gap-1 transition"
            >
              <span className="material-symbols-rounded text-[15px]">history</span>
              <span>查看全部 {APP_RELEASE_NOTES.length} 版更新內容</span>
            </button>
          </div>

          <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {LOGIN_USAGE_NOTICES.map((item, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-1.5"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${item.color}`}
                  >
                    <span className="material-symbols-rounded text-[17px]">{item.icon}</span>
                  </span>
                  <h3 className="font-extrabold text-slate-800 text-xs leading-snug">
                    {item.title}
                  </h3>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-500 py-4 mt-2 border-t border-slate-200/70 space-y-1.5">
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1">
          <span>
            © {new Date().getFullYear()}{' '}
            {APP_OWNER_NAME ? `${APP_OWNER_NAME}｜` : ''}
            課程限時簽到／簽退系統（{APP_STAGE} {APP_VERSION}）
          </span>
          <span className="text-slate-300 hidden sm:inline">｜</span>
          <button
            type="button"
            onClick={() => setShowChangelog(true)}
            className="text-indigo-600 hover:text-indigo-800 font-semibold underline cursor-pointer"
          >
            版本更新紀錄
          </button>
          <span className="text-slate-300">｜</span>
          <button
            type="button"
            onClick={() => setShowLegalModal(true)}
            className="text-slate-600 hover:text-indigo-700 font-semibold underline cursor-pointer"
          >
            版權、隱私與免責聲明
          </button>
        </div>
        <p className="text-[11px] text-slate-400">
          {APP_OWNER_NAME ? `由 ${APP_OWNER_NAME} 企劃建置（AI 輔助開發）` : '由本系統建置方企劃（AI 輔助開發）'}
          ・版本紀錄與聲明條文均由 AI 初步撰寫，測試階段請主辦方於課後自行匯出備份
        </p>
      </footer>

      {/* 版本更新歷程彈窗 */}
      {showChangelog && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowChangelog(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-xl w-full max-h-[84vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <span className="text-xs font-extrabold text-amber-600">
                  {APP_STAGE}・目前版本 {APP_VERSION}
                </span>
                <h3 className="text-lg font-extrabold text-slate-800 mt-0.5">
                  系統版本更新歷程（共 {APP_RELEASE_NOTES.length} 版）
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowChangelog(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <span className="material-symbols-rounded">close</span>
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2 leading-relaxed">
                <span className="material-symbols-rounded text-[18px] text-amber-600 shrink-0 mt-0.5">
                  smart_toy
                </span>
                <span>
                  <strong>AI 初步撰寫註記：</strong>本版本更新紀錄係由 AI 依開發與迭代歷程初步撰寫整理，實際功能細節以系統當下運作介面為準。
                </span>
              </div>

              {APP_RELEASE_NOTES.map((rel) => (
                <div
                  key={rel.version}
                  className={`p-4 rounded-2xl border ${
                    rel.tag
                      ? 'bg-indigo-50/60 border-indigo-200'
                      : 'bg-slate-50/70 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white font-mono font-extrabold text-[11px]">
                      {rel.version}
                    </span>
                    {rel.tag && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-bold text-[10px]">
                        {rel.tag}
                      </span>
                    )}
                    <span className="font-extrabold text-slate-800 text-sm">{rel.title}</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-1 text-slate-600 leading-relaxed">
                    {rel.items.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setShowChangelog(false)}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold"
              >
                我知道了
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 方案 B：版權、隱私與免責聲明彈窗 */}
      {showLegalModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowLegalModal(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-xl w-full max-h-[84vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <span className="text-xs font-extrabold text-indigo-600">
                  {APP_STAGE} {APP_VERSION}・使用條款與權責告知
                </span>
                <h3 className="text-lg font-extrabold text-slate-800 mt-0.5">
                  版權、隱私與免責聲明
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <span className="material-symbols-rounded">close</span>
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs text-slate-700 leading-relaxed">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
                <span className="material-symbols-rounded text-[18px] text-amber-600 shrink-0 mt-0.5">
                  smart_toy
                </span>
                <span>
                  <strong>AI 初步撰寫註記：</strong>本「版權、隱私與免責聲明」內容係由 AI 依實務規範初步撰寫整理（非正式律師法律意見），供測試版試用階段權責告知使用；正式對外營運或商業簽約前，建議依實際需求修訂或諮詢專業法律意見。
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                  <span className="material-symbols-rounded text-[18px] text-indigo-600">
                    copyright
                  </span>
                  一、智慧財產與 AI 輔助開發說明
                </h4>
                <p>
                  本系統之整體功能企劃、業務流程設計、介面排版與原創說明文案由{' '}
                  <strong>{APP_OWNER_NAME || '本系統建置方（署名預留）'}</strong>{' '}
                  主導規劃，並運用人工智慧（AI）工具輔助程式撰寫與版本迭代。
                </p>
                <p className="text-slate-500">
                  系統底層使用 React、Vite、Tailwind CSS、SweetAlert2、SheetJS 與 Supabase 等開源套件（MIT／Apache 授權）；未經建置方同意，請勿冒名架設或直接整站轉售。
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                  <span className="material-symbols-rounded text-[18px] text-amber-600">
                    gpp_maybe
                  </span>
                  二、Beta 測試版服務免責聲明
                </h4>
                <p>
                  本網站目前處於 <strong>{APP_STAGE}</strong> 階段，運行於免費雲端基礎設施（Vercel、Supabase 免費方案），不保證服務 100% 不中斷或零延遲（例如連續 7 天無活動將觸發免費資料庫休眠）。
                </p>
                <p>
                  各開課主辦方與助教<strong>務必於結訓當日自行匯出「防偽核銷 PDF 清冊」與「Excel（.xlsx）總表」離線保存備份</strong>；因第三方雲端中斷、網路異常、裝置 GPS 室內誤差或未依規備份所致之資料遺失或核銷延誤，本系統建置方不負損害賠償責任。
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                  <span className="material-symbols-rounded text-[18px] text-emerald-600">
                    shield_person
                  </span>
                  三、個人資料保護與權責界定
                </h4>
                <p>
                  本系統僅作為課程出勤登記與核銷輔助工具，並透過資料庫 RLS（資料列層級安全）確保不同主辦方帳號間資料嚴格隔離。
                </p>
                <p>
                  各課程所蒐集之學員姓名、單位、職稱、請假資料、GPS 距離與手寫電子簽名，其蒐集目的、告知義務與保存管理權責皆歸屬該課程之<strong>開課主辦方</strong>，主辦方應遵守我國《個人資料保護法》及相關補助計畫規範（政府公開班建議優先啟用「白名單隱私比對模式」保護學員個資）。
                </p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold"
              >
                我已了解並關閉
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
