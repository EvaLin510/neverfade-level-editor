# 給 AI 協作者

- 先讀 `README.md`。遊戲規則在遊戲 repo `wilderness-survival-2d` 的 `docs/spec.md`，現況在它的 `docs/ai-session-handoff.md`。
- 使用者說「記下來」，是指寫進 repo 讓下一個 AI 照著做，不是存進你自己的記憶。
- 只有 `main`，推送就更新線上編輯器。推送前先 fetch，遠端有新提交就接在後面。
- 不得替使用者發布地圖，也不要直接改 `published/`，除非使用者明確要求。
- 多人同時編輯和發布各自的關卡。任何載入、發布、還原的改動都要經過 `src/online-sync.mjs` 的合併，不可拿整份草稿蓋線上；規則見 README「Drafts, publishing and several people at once」和「One source for shared settings」。
- 共用設定只認 `published/shared.json`；不要直接改各關檔案裡的那一份，也不要拿掉發布時的 `layout.sharedRevision`。
- 改 `src/` 的檔案時，同步更新所有 import 網址的 `?v=`（`index.html` 和 `src/` 之間都要同一個值），否則瀏覽器會載到舊檔。
- 推送前跑 `node --test tests/*.test.mjs tests/published/*.test.mjs`；改畫面要實際看桌機與約 390px 手機寬度。
