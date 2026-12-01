import React, { useEffect, useState } from 'react'
import Swal from 'sweetalert2'

export default function InstallPwaButton({ className = '' }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [isInstalled, setIsInstalled] = useState(false)

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true) {
      setIsInstalled(true)
    }

    const handler = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    window.addEventListener('beforeinstallprompt', handler)
    window.addEventListener('appinstalled', () => {
      setIsInstalled(true)
      setDeferredPrompt(null)
    })
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  if (isInstalled) return null

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt()
      await deferredPrompt.userChoice
      setDeferredPrompt(null)
      return
    }

    // iOS Safari 或尚未觸發安裝提示時的友善引導
    Swal.fire({
      title: '安裝為手機／電腦 App',
      html: `
        <div class="text-left text-sm text-slate-600 space-y-3 leading-relaxed">
          <p><strong>📱 iPhone / iPad（Safari）：</strong><br/>點擊畫面底部的「<strong>分享</strong>」圖示 <span class="px-1.5 py-0.5 bg-slate-100 rounded text-xs">↑</span>，向下滑動選擇「<strong>加入主畫面</strong>」。</p>
          <p><strong>🤖 Android（Chrome）：</strong><br/>點擊右上角選單「<strong>⋮</strong>」，選擇「<strong>安裝應用程式</strong>」或「<strong>加到主畫面</strong>」。</p>
          <p><strong>💻 電腦（Chrome / Edge）：</strong><br/>點擊網址列右側的「<strong>安裝圖示</strong>」即可變為獨立桌面視窗。</p>
        </div>
      `,
      icon: 'info',
      confirmButtonText: '我知道了',
      confirmButtonColor: '#4f46e5'
    })
  }

  return (
    <button
      type="button"
      onClick={handleInstallClick}
      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/80 transition ${className}`}
    >
      <span className="material-symbols-rounded text-[18px]">install_mobile</span>
      <span>安裝 App 到主畫面</span>
    </button>
  )
}
