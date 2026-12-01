# 課程限時簽到／簽退系統（PWA 正式版）

由舊版 GAS 課程簽到系統全面升級之跨平台 PWA 正式公開工具。支援**多主辦方 Google 一鍵登入與資料隔離（RLS）**、**現場動態 10～30 分鐘限時短網址 QR Code**、**學員免登入掃碼秒開**、**固定請假連結與累計時數計算**，以及**一鍵匯出 3 分頁 `.xlsx` 報表**。

---

## 🚀 方式一：免安裝任何套件，現在立即在本機體驗 App

本專案已內建 Python 輕量預覽伺服器與「本機免設定體驗模式（Demo Mode）」：

1. 直接雙擊執行專案資料夾內的 **[`點我啟動本機App預覽.bat`](./點我啟動本機App預覽.bat)**（或執行 `python local_server.py`）。
2. 瀏覽器將自動開啟 `http://localhost:5173`。
3. 點擊「**體驗主辦方 A**」即可立即測試：
   - 新增／刪除課程、開關線上請假
   - 開啟限時簽到／簽退投影幕大尺寸 QR Code（含倒數計時、延長 5 分鐘、提前結束）
   - 點擊投影視窗內「模擬學員掃碼」於新分頁測試簽到／簽退，並觀察投影幕**即時人數自動跳動**！
   - 測試簽退後的「每日回饋」視窗與請假單的「AI 累計時數小提醒」
   - 點擊「**匯出 .xlsx**」下載含「簽到退紀錄、請假紀錄、每日回饋」三張工作表的 Excel 報表！

---

## ☁️ 方式二：免費正式部署上線（Supabase + GitHub + Vercel）

### 1. 建立免費後端（Supabase）
1. 前往 [Supabase](https://supabase.com/) 免費註冊並建立新專案（Region 建議選 **Northeast Asia (Tokyo)** 或 **Southeast Asia (Singapore)**）。
2. 打開左側 **SQL Editor** → 點擊 **New Query** → 將 [`supabase/schema.sql`](./supabase/schema.sql) 整份複製貼上並點擊 **Run**（已自動包含 5 張資料表、RLS 隔離政策、`attendances` Realtime 推播與 5 個安全 RPC 函式）。
3. 於左側 **Project Settings → API** 複製 `Project URL` 與 `anon public` Key。

### 2. 設定免費 Google 一鍵登入（Google Cloud Console）
1. 前往 [Google Cloud Console](https://console.cloud.google.com/) 建立免費專案。
2. 設定「OAuth 同意畫面（External 外部）」，接著於「憑證（Credentials）」建立 **OAuth 2.0 用戶端 ID（Web 應用程式）**。
3. 將 Supabase（`Authentication → Providers → Google`）顯示的 **Callback URL** 貼入 Google OAuth 的「已授權的重新導向 URI」。
4. 將產生的 `Client ID` 與 `Client Secret` 填回 Supabase Google Provider 並儲存啟用。

### 3. 免費部署前端網站與自動短網址（GitHub + Vercel）
1. 將本資料夾上傳至您的免費 [GitHub](https://github.com/) 儲存庫（注意：`.gitignore` 已自動排除暫存檔）。
2. 前往 [Vercel](https://vercel.com/) 使用 GitHub 登入，點擊 **Add New Project** 匯入該儲存庫。
3. 在 **Environment Variables** 新增兩筆變數：
   - `VITE_SUPABASE_URL` = 您的 Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = 您的 Supabase anon public key
4. 點擊 **Deploy**，約 30 秒即可獲得免費 HTTPS 正式網址（例如 `https://your-checkin.vercel.app`）。
5. 最後將此 Vercel 正式網址填回 **Supabase → Authentication → URL Configuration** 的 `Site URL` 與 `Redirect URLs`（加上 `https://your-checkin.vercel.app/**`）即大功告成！
