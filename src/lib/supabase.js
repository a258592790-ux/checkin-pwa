import { createClient } from '@supabase/supabase-js'

const RUNTIME_URL_KEY = 'checkin_pwa_supabase_url'
const RUNTIME_ANON_KEY = 'checkin_pwa_supabase_anon_key'

// 已自動綁定您的東京機房 Supabase 雲端專案公開連線端點（Publishable Key 專供前端安全公開使用）
const DEFAULT_CLOUD_URL = 'https://emzxyajuykeloahqgims.supabase.co'
const DEFAULT_CLOUD_PUBLISHABLE_KEY = 'sb_publishable_XBzAGzKpjuu3ojEmGQetaA_E-BFms_Z'

export function getSupabaseConfig() {
  const envUrl = import.meta.env?.VITE_SUPABASE_URL || ''
  const envKey = import.meta.env?.VITE_SUPABASE_ANON_KEY || ''
  if (envUrl && envKey) {
    return { url: envUrl.trim(), anonKey: envKey.trim(), source: 'env' }
  }
  if (typeof localStorage !== 'undefined') {
    const savedUrl = localStorage.getItem(RUNTIME_URL_KEY) || ''
    const savedKey = localStorage.getItem(RUNTIME_ANON_KEY) || ''
    if (savedUrl && savedKey) {
      return { url: savedUrl.trim(), anonKey: savedKey.trim(), source: 'local' }
    }
  }
  if (DEFAULT_CLOUD_URL && DEFAULT_CLOUD_PUBLISHABLE_KEY) {
    return {
      url: DEFAULT_CLOUD_URL,
      anonKey: DEFAULT_CLOUD_PUBLISHABLE_KEY,
      source: 'env'
    }
  }
  return { url: '', anonKey: '', source: 'demo' }
}

export function saveRuntimeSupabaseConfig(url, anonKey) {
  if (!url || !anonKey) {
    localStorage.removeItem(RUNTIME_URL_KEY)
    localStorage.removeItem(RUNTIME_ANON_KEY)
  } else {
    localStorage.setItem(RUNTIME_URL_KEY, url.trim())
    localStorage.setItem(RUNTIME_ANON_KEY, anonKey.trim())
  }
  window.location.reload()
}

const config = getSupabaseConfig()

export const isSupabaseConfigured = Boolean(config.url && config.anonKey)

export const supabase = isSupabaseConfigured
  ? createClient(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null
