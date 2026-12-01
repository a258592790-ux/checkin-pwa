import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Swal from 'sweetalert2'
import { isLineInAppBrowser } from '../lib/codes'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import {
  getCurrentOrganizer,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail
} from '../lib/dataService'
import InstallPwaButton from '../components/InstallPwaButton'

export default function LoginPage() {
  const navigate = useNavigate()
  const [inLineBrowser, setInLineBrowser] = useState(false)
  const [loading, setLoading] = useState(false)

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
                主辦方管理後台請點擊右下角「<strong>…</strong>」選擇「<strong>以預設瀏覽器開啟（Chrome / Safari）</strong>」後再進行 Google 登入。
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

          {/* 右側：純淨正式版主辦方登入操作區 */}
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
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleLogin}
              className="w-full py-3.5 px-4 rounded-2xl font-bold text-sm flex items-center justify-center gap-3 shadow-sm bg-white hover:bg-slate-50 text-slate-800 border-2 border-slate-200 hover:border-indigo-400 transition cursor-pointer"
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

            <p className="text-[11px] text-slate-400 text-center mt-2">
              建議使用 Chrome 或 Safari 瀏覽器開啟，避免 LINE 內建瀏覽器阻擋登入
            </p>

            <div className="relative my-5 flex items-center justify-center">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-2.5 text-[11px] text-slate-400 shrink-0">
                或使用 Email 登入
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
                  免費註冊
                </button>
              </div>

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
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-400 py-2">
        © {new Date().getFullYear()} 課程限時簽到／簽退系統（PWA 正式版）
      </footer>
    </div>
  )
}
