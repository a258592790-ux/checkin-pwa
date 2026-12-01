import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Swal from 'sweetalert2'
import { isLineInAppBrowser } from '../lib/codes'
import {
  supabase,
  isSupabaseConfigured,
  getSupabaseConfig,
  saveRuntimeSupabaseConfig
} from '../lib/supabase'
import {
  getCurrentOrganizer,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  loginAsDemoUser
} from '../lib/dataService'
import InstallPwaButton from '../components/InstallPwaButton'

export default function LoginPage() {
  const navigate = useNavigate()
  const [inLineBrowser, setInLineBrowser] = useState(false)
  const [loading, setLoading] = useState(false)

  // Email 登入／註冊模式（免額外設定 Google Cloud 即可直接啟用正式雲端多租戶帳號）
  const [authMode, setAuthMode] = useState('signin') // 'signin' | 'signup'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  useEffect(() => {
    setInLineBrowser(isLineInAppBrowser())
    getCurrentOrganizer().then((user) => {
      if (user) navigate('/dashboard', { replace: true })
    })

    if (!isSupabaseConfigured || !supabase) return
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        navigate('/dashboard', { replace: true })
      }
    })
    return () => listener?.subscription?.unsubscribe()
  }, [navigate])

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
        text: err.message || '若尚未設定 Google OAuth 憑證，請直接使用上方 Email 帳號註冊登入！',
        confirmButtonColor: '#4f46e5'
      })
      setLoading(false)
    }
  }

  const handleDemoLogin = (roleKey = 'organizerA') => {
    loginAsDemoUser(roleKey)
    navigate('/dashboard')
  }

  const handleOpenCloudSettings = async () => {
    const current = getSupabaseConfig()
    const { value: formValues } = await Swal.fire({
      title: 'Supabase 雲端連線資訊',
      html: `
        <div class="text-left space-y-3 text-sm">
          <p class="text-slate-500 text-xs leading-relaxed">
            目前連線來源：<strong>${current.source === 'env' ? '正式環境變數 (已連線雲端)' : current.source === 'local' ? '本機自訂金鑰' : '本機體驗模式'}</strong>
          </p>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Project URL</label>
            <input id="swal-sb-url" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="https://xxxx.supabase.co" value="${current.url || ''}" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Publishable / Anon Key</label>
            <input id="swal-sb-key" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="sb_publishable_..." value="${current.anonKey || ''}" />
          </div>
        </div>
      `,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: '儲存設定',
      cancelButtonText: '關閉',
      confirmButtonColor: '#4f46e5',
      preConfirm: () => {
        const url = document.getElementById('swal-sb-url').value.trim()
        const key = document.getElementById('swal-sb-key').value.trim()
        if (!url || !key) {
          Swal.showValidationMessage('請同時填寫 Project URL 與 Key')
          return false
        }
        return { url, key }
      }
    })

    if (formValues) {
      saveRuntimeSupabaseConfig(formValues.url, formValues.key)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-indigo-50/60 to-violet-100/70 flex flex-col justify-between p-4 sm:p-6">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between py-2">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-sky-500 text-white flex items-center justify-center shadow-md shadow-indigo-200">
            <span className="material-symbols-rounded text-[24px]">qr_code_scanner</span>
          </div>
          <div>
            <span className="font-extrabold text-slate-800 tracking-tight text-base sm:text-lg">
              課程限時簽到系統
            </span>
            <span className="ml-2 px-2 py-0.5 text-[11px] font-bold rounded-full bg-indigo-100 text-indigo-700">
              PWA 正式版
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <InstallPwaButton />
          <button
            type="button"
            onClick={handleOpenCloudSettings}
            title="檢視雲端連線"
            className="p-2 rounded-xl text-slate-500 hover:text-indigo-600 hover:bg-white/80 transition"
          >
            <span className="material-symbols-rounded text-[20px]">settings</span>
          </button>
        </div>
      </header>

      <main className="max-w-4xl w-full mx-auto my-4">
        {inLineBrowser && (
          <div className="mb-5 p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-900 flex items-start gap-3 shadow-sm">
            <span className="material-symbols-rounded text-amber-600 text-[26px] shrink-0 mt-0.5">
              warning
            </span>
            <div className="text-sm leading-relaxed">
              <p className="font-bold text-base">您目前位於 LINE 內建瀏覽器中！</p>
              <p className="mt-1">
                主辦方管理後台若要使用 Google 登入，請點擊右下角「<strong>…</strong>」選擇「<strong>以預設瀏覽器開啟（Chrome / Safari）</strong>」。
              </p>
            </div>
          </div>
        )}

        <div className="bg-white/95 backdrop-blur rounded-3xl shadow-xl shadow-indigo-100/80 border border-white overflow-hidden grid md:grid-cols-12">
          {/* 左側：功能亮點介紹 */}
          <div className="md:col-span-7 p-7 sm:p-10 bg-gradient-to-br from-indigo-600 via-indigo-700 to-sky-700 text-white flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-sky-100 text-xs font-semibold mb-4">
                <span className="material-symbols-rounded text-[16px]">verified</span>
                免下載 App・政府核銷防竄改驗證
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold leading-snug tracking-tight">
                告別紙本與事後竄改疑慮，
                <br />
                一鍵開啟限時動態點名
              </h1>
              <p className="mt-3 text-indigo-100 text-sm leading-relaxed">
                專為政府委訓、企業內訓與帶狀課程設計。動態產生限時短網址與投影幕 QR Code，並具備 SHA-256 區塊鏈雜湊防偽清冊與線上查核平台。
              </p>

              <div className="mt-7 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <span className="material-symbols-rounded text-[20px]">tune</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">每堂課獨立自訂「簽到＋請假」欄位</h3>
                    <p className="text-xs text-indigo-100/90 mt-0.5">
                      支援自由增減文字與下拉選單欄位，靈活適應企業、學校與各類活動。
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
                      匯出防偽核銷 PDF 清冊，承辦人掃碼即可連回雲端比對原始時間與人工補登紀錄。
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <span className="material-symbols-rounded text-[20px]">table_view</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm">保留 Excel（.xlsx）多工作表一鍵匯出</h3>
                    <p className="text-xs text-indigo-100/90 mt-0.5">
                      同時支援簽到退、請假、每日回饋與稽核軌跡四分頁 Excel 報表下載。
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-4 border-t border-white/15 text-xs text-indigo-200 flex items-center justify-between">
              <span>支援 iOS / Android / 電腦安裝為獨立視窗</span>
              <span>台灣時區 Asia/Taipei</span>
            </div>
          </div>

          {/* 右側：主辦方登入操作區 */}
          <div className="md:col-span-5 p-7 sm:p-9 flex flex-col justify-center">
            <div className="text-center mb-4">
              <h2 className="text-xl font-extrabold text-slate-800">主辦方管理後台</h2>
              <p className="text-xs text-slate-500 mt-1">
                學員請直接掃描課堂 QR Code，無須在此登入
              </p>
            </div>

            {/* Email 帳號登入／註冊（免設定外部 OAuth 立即可用！） */}
            {isSupabaseConfigured && (
              <form onSubmit={handleEmailAuth} className="space-y-3 mb-4">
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
                    免費註冊帳號
                  </button>
                </div>

                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="請輸入主辦方 Email 信箱"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 outline-none text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={authMode === 'signup' ? '設定登入密碼（至少 6 碼）' : '請輸入密碼'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 outline-none text-sm"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm shadow-indigo-200 transition"
                >
                  {loading
                    ? '處理中...'
                    : authMode === 'signup'
                      ? '立即註冊主辦方帳號'
                      : '登入雲端管理後台'}
                </button>
              </form>
            )}

            <div className="relative my-2 flex items-center justify-center">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-2.5 text-[11px] text-slate-400 shrink-0">或</span>
              <div className="border-t border-slate-200 w-full" />
            </div>

            {/* Google OAuth 一鍵登入按鈕 */}
            <button
              type="button"
              disabled={loading || !isSupabaseConfigured}
              onClick={handleGoogleLogin}
              className={`mt-2 w-full py-3 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2.5 shadow-sm border transition ${
                isSupabaseConfigured
                  ? 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300 cursor-pointer'
                  : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
              }`}
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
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
              <span>使用 Google 帳號登入（請用 Chrome / Safari 開啟）</span>
            </button>

            {/* 展示沙盒（保留快速測試入口） */}
            <div className="mt-4 pt-3.5 border-t border-slate-100">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleDemoLogin('organizerA')}
                  className="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold transition"
                >
                  沙盒體驗帳號 A
                </button>
                <button
                  type="button"
                  onClick={() => handleDemoLogin('organizerB')}
                  className="py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold transition"
                >
                  沙盒體驗帳號 B
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-400 py-2">
        © {new Date().getFullYear()} 課程限時簽到／簽退系統（PWA 正式版）
      </footer>
    </div>
  )
}
