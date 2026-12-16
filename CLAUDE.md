# CLAUDE.md — Claude Code 專案執行與部署指引

本專案為**臺北馬拉松半程馬拉松 3D 賽事回顧（Taipei Half Marathon 3D Recap）**純前端離線網頁應用。詳細架構與規範同步記載於 `@AGENTS.md`，請優先遵守以下要點：

## 關鍵限制（請勿違反）

- **零依賴專案 — 請勿執行 `npm install`**：本專案沒有任何第三方 npm 套件依賴，僅使用 Node.js 18+ 內建標準函式庫。
- **純本機隱私設計 — 請勿部署至公開雲端**：當使用者要求「幫我部署並開啟」時，代表**在本機執行建置並開啟本機網頁**。除非使用者明確指定雲端服務名稱，否則切勿推送或部署至任何外部伺服器，亦不可上傳任何 `.tcx` / `.gpx` 軌跡檔。

## 一鍵本機建置與開啟步驟

1. **執行打包**（產出單檔離線網頁 `dist/index.html`）：
   ```bash
   node scripts/build.mjs
   ```
2. **啟動本機伺服器**（預設 `http://localhost:4173`；若連接埠衝突可設 `PORT=4174`）：
   ```bash
   node scripts/serve.mjs
   ```
3. **開啟瀏覽器**（推薦桌面版 Chrome 或 Edge 以獲得 WebCodecs 極速 H.264 MP4 匯出支援）：
   - macOS：`open -a "Google Chrome" http://localhost:4173 || open http://localhost:4173`
   - Windows：`start http://localhost:4173`
   - Linux：`xdg-open http://localhost:4173`
   - 若當前環境無法長駐背景伺服器或無法綁定連接埠，可直接開啟單檔產物：`open -a "Google Chrome" dist/index.html || open dist/index.html`。

## 測試與開發注意事項

- **執行測試**：請跑 `npm test`（即 `node scripts/build.mjs && node --test tests/*.test.mjs`）。直接跑 `node --test tests/*.test.mjs` 前必須確保 `dist/index.html` 已建置完成。
- **程式碼修改位置**：請只修改 `src/**` 與 `scripts/story-preview.js`，**切勿直接編輯 `dist/index.html`**；修改後務必重新執行 `node scripts/build.mjs` 更新 `dist/index.html` 並確認測試全數通過。
