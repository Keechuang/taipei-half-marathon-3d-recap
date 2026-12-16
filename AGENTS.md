# AGENTS.md — AI 代理本機部署與開發指引

本文件供 AI 程式助手（Antigravity、Codex、Claude Code、Cursor 等）讀取。當使用者下載本專案並要求「部署」、「啟動」、「執行」或「打開網站」時，請嚴格遵循以下規範。

## 核心守則（必讀）

1. **禁止執行 `npm install` / `pnpm install` / `yarn`**：
   - 本專案為 **100% 零第三方依賴（Zero npm dependencies）**，僅使用 Node.js 18+ 內建標準模組（`node:fs`、`node:path`、`node:http`、`node:child_process`、`node:test`）。執行套件安裝完全多餘。
2. **禁止部署至任何公開雲端平台**：
   - 除非使用者明確點名要發布至外部主機（如 GitHub Pages、Vercel、Netlify、Cloudflare），否則使用者口中的「一鍵部署並開啟」一律指**在本機打包並於本機瀏覽器開啟**。
   - 本工具專為處理跑者個人 GPS 軌跡（`.tcx` / `.gpx`）設計，必須維持 100% 本機執行以保障隱私，切勿將使用者的 `.tcx` / `.gpx` 檔案上傳至外部服務。
3. **環境需求**：僅需 **Node.js >= 18** 與桌面版瀏覽器（推薦 **Google Chrome** 或 **Microsoft Edge**，以支援 WebCodecs 極速 H.264 MP4 匯出）。

## 標準一鍵啟動流程（當使用者要求部署／開啟時）

請依序執行以下步驟：

1. **打包單檔網頁**：
   ```bash
   node scripts/build.mjs
   ```
   （等同 `npm run build`，會在數十毫秒內將 `src/` 與內嵌資源打包為獨立離線單檔 `dist/index.html`。）

2. **啟動本機預覽伺服器**：
   ```bash
   node scripts/serve.mjs
   ```
   （等同 `npm start`，預設於背景或常駐程序監聽 `http://localhost:4173`；若 `4173` 已被占用，可改用環境變數 `PORT=4174 node scripts/serve.mjs`。）

3. **為使用者開啟瀏覽器**：
   - **macOS**：優先使用 Chrome 開啟 `open -a "Google Chrome" http://localhost:4173`（若未安裝 Chrome 則執行 `open http://localhost:4173`）。
   - **Windows**：`start http://localhost:4173`
   - **Linux**：`xdg-open http://localhost:4173`
   - **沙盒無法綁定連接埠時的備援方案**：由於 `dist/index.html` 是 100% 自包含的單檔離線網頁，若執行環境禁止啟動本機 HTTP 連接埠，請直接幫使用者開啟 `dist/index.html`（例如 `open -a "Google Chrome" dist/index.html` 或 `open dist/index.html`）。

## 常用指令速查

| 任務 | 指令 | 說明 |
| :--- | :--- | :--- |
| 建置單檔 HTML | `node scripts/build.mjs`（或 `npm run build`） | 輸出 `dist/index.html`（亦支援 `--out <path>` 指定輸出路徑） |
| 本機預覽伺服器 | `node scripts/serve.mjs`（或 `npm start`） | 靜態服務 `dist/` 於 `http://localhost:4173`（若缺 `dist/index.html` 會自動建置） |
| 執行完整測試 | `npm test` | 先執行 `node scripts/build.mjs`，再執行 `node --test tests/*.test.mjs` |
| 單獨跑測試檔 | `node --test tests/*.test.mjs` | **注意**：部分整合測試會讀取 `dist/index.html`，直接執行前請先跑過 `node scripts/build.mjs` |

## 修改程式碼規範（給協助改碼的 Agent）

- **請勿直接編輯 `dist/index.html`**：`dist/` 為建置產物（已被 `.gitignore` 忽略），任何修改都會在下一次建置時被覆寫。
- 所有原始碼位於：
  - `src/index.html`：HTML 結構與介面控制項模板（保留 `<!--INLINE_*-->` 注入標記）。
  - `src/styles.css`：樣式表。
  - `src/app.js`：主應用邏輯、時間軸、2D/3D 鏡頭調度與影片錄製流程。
  - `src/modules/*.js`：解析器（`track-parser.js`）、地圖匹配（`map-matching.js`）、MP4 封裝（`video-exporter.js`）、地標與 3D 場景（`course-landmarks.js`、`landmark-scenes.js`）、轉播圖卡（`broadcast-graphics.js`）、個人回顧分鏡（`personal-film-plan.js`、`personal-route-film.js`）與黃金獵犬配速員（`golden-pacer.js`）。
  - `scripts/story-preview.js`：14 秒 IG 限動直式短片渲染器（由 `scripts/build.mjs` 一併內嵌）。
- 每次修改 `src/` 或 `scripts/story-preview.js` 後，務必重新執行 `npm test`（或 `node scripts/build.mjs && node --test tests/*.test.mjs`）確認 `dist/index.html` 已更新且所有測試 100% 通過。
