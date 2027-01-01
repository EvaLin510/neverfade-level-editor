# 給 AI 協作者

- 先讀 `README.md`。遊戲規則在遊戲 repo `wilderness-survival-2d` 的 `docs/spec.md`，現況在它的 `docs/ai-session-handoff.md`。
- 使用者說「記下來」，是指寫進 repo 讓下一個 AI 照著做，不是存進你自己的記憶。
- 只有 `main`，推送就更新線上編輯器。推送前先 fetch，遠端有新提交就接在後面。
- 不得替使用者發布地圖，也不要直接改 `published/`，除非使用者明確要求。
- 改 `src/` 的檔案時，同步更新 `index.html` 裡 import 網址的 `?v=`，否則瀏覽器會載到舊檔。
- 推送前跑 `node --test tests/*.test.mjs tests/published/*.test.mjs`；改畫面要實際看桌機與約 390px 手機寬度。
