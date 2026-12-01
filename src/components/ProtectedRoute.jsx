import React, { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { getCurrentOrganizer, getDemoUser } from '../lib/dataService'

export default function ProtectedRoute({ children }) {
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)

  useEffect(() => {
    let mounted = true

    getCurrentOrganizer()
      .then((user) => {
        if (!mounted) return
        setAuthorized(Boolean(user))
      })
      .finally(() => {
        if (mounted) setChecking(false)
      })

    if (!isSupabaseConfigured || !supabase) {
      return () => {
        mounted = false
      }
    }

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return
      const demo = getDemoUser()
      setAuthorized(Boolean(session?.user || demo))
      setChecking(false)
    })

    return () => {
      mounted = false
      listener?.subscription?.unsubscribe()
    }
  }, [])

  if (checking) {
    return (
      <div className="min-h-screen bg-sky-50 flex flex-col items-center justify-center text-slate-500 text-sm gap-2">
        <span className="material-symbols-rounded text-3xl animate-spin text-indigo-600">
          progress_activity
        </span>
        <span>正在驗證主辦方登入權限...</span>
      </div>
    )
  }

  if (!authorized) {
    return <Navigate to="/" replace />
  }

  return children
}
