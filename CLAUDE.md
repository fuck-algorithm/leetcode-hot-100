# CLAUDE.md — leetcode-hot-100 项目约定

## 强制约定：龙的 3D 模型改完必须部署 GitHub Pages

线上站点：<https://fuck-algorithm.github.io/leetcode-hot-100/>
总览页（龙）：<https://fuck-algorithm.github.io/leetcode-hot-100/#/path>

凡是改动总览页的 3D 龙模型，交付前必须完成「验证 → 构建 → 推送部署 → 确认线上」这一整条链，
不能只改完代码就收工。涉及文件（任一）即触发本约定：

- `src/components/ProblemList/PathView/trail/chineseDragonModel.ts`（头、眼、角、鬃毛、龙须）
- `src/components/ProblemList/PathView/trail/wholeDragonModel.ts`（尾-身-颈一体、鳞片、腹甲、背鳍、四肢挂载）
- `src/components/ProblemList/PathView/trail/dragonClawModel.ts`（四肢与爪）
- `src/components/ProblemList/PathView/trail/dragonPalette.ts`、`dragonLighting.ts`
- `src/components/ProblemList/PathView/trail/WholeDragon3D.tsx`
- 上述文件的测试或审阅脚本

### 部署流程

```bash
# 1. 龙模型相关测试（与 CI 工作流保持一致）
CI=true npx react-scripts test --watchAll=false --runInBand \
  --testPathPattern='dragonMotion|wholeDragonModel|chineseDragonModel|dragonSculpt|DragonBodyLayer|trail/geometry'

# 2. 生产构建
npm run build

# 3. 视觉验收：渲染 WebGL 像素并截图到 artifacts/dragon-head/
node scripts/verify-dragon-head.cjs

# 4. 定向提交（只 add 改动的具体文件，禁止 git add -A / git add .）
git add <具体文件...>
git commit -- <具体文件...>

# 5. 推送 main —— 触发 .github/workflows/deploy.yml 自动构建并 deploy-pages
git push origin main

# 6. 若要改动还没提交就想先上线（或 CI 漏触发），用手动兜底：
gh workflow run deploy.yml
# 或到 GitHub Actions 页面点 workflow_dispatch
```

推送后必须打开 <https://fuck-algorithm.github.io/leetcode-hot-100/#/path> 确认线上已是新模型
（浏览器缓存可用无痕窗口或加 `?v=时间戳` 绕过）。

### 发布链注意事项

- **线上发布走 GitHub Actions（`.github/workflows/deploy.yml` → `actions/deploy-pages`），
  不要用 `npm run deploy`（`gh-pages -d build`）当常规发布手段。** 它推的是 `gh-pages`
  分支，而站点已由 Actions 发布，推了也不会更新线上，还容易造成两条发布链冲突。
  `deploy-manual` 是历史遗留，同样不要用。
- 部署前检查 `src/data/animation-list.json`：`prestart`/`prebuild` 会重写该文件的时间戳，
  若只是时间戳变化，用 `git checkout -- src/data/animation-list.json` 还原，不要提交无意义 churn。
- 全量测试存在与龙无关的历史失败（`DuolingoPath.property.test.tsx`、
  `experience-system` 的 `ConfigurationManager.test.ts`，以及 `__tests__/arbitraries.ts`、
  `__tests__/setup.ts` 被 Jest 当作测试文件）。以部署工作流里的龙相关
  `testPathPattern` 结果为准，不要为此阻塞部署。
- **CI 模式（`CI=true`）下 CRA 把 eslint 警告当错误**：本机 `npm run build` 能过、
  CI 却失败时，先跑 `CI=true npm run build` 复现，常见原因是删代码后留下的
  `@typescript-eslint/no-unused-vars`（例如改走顶点色后不再使用的材质变量）。
- **代理**：`git push` 走 git config 的 `http.proxy=127.0.0.1:11081`，但 `gh` 和
  puppeteer 不读 git config，需要显式
  `HTTPS_PROXY=http://127.0.0.1:11081 HTTP_PROXY=http://127.0.0.1:11081`，
  否则 `gh run list` 报 EOF、线上验收报 `ERR_CONNECTION_CLOSED`。
  7890（Clash mixed-port）的节点常年不可用时，11081 通常仍可用。

## 龙模型文件与审阅工具

- `chineseDragonModel.ts`：SDF 雕塑龙头（颅骨、眼窝、下颌、牙齿），龙须、鬃毛、龙角、鳞片。
- `wholeDragonModel.ts`：沿总览路径扫掠的尾-身-颈一体几何（非正圆截面），鳞片/腹甲/背鳍，
  并把四条腿按曲线径向嵌入身体。
- `dragonClawModel.ts`：四肢融合雕塑 + 四趾关节 + 弯钩爪（青铜根→象牙梢顶点色渐变）。
- `dragonPalette.ts`：整套配色；`completed = true` 是通关后的青色系。
- 离线审阅（不依赖页面即可出图，产物在 `artifacts/dragon-head/`）：
  - `node scripts/review-dragon-head.cjs` — 头部多角度转台
  - `node scripts/review-dragon-legs.cjs` — 四肢/爪子转台
  - `node scripts/review-dragon-body.cjs` — 生产正交相机下的整条龙身
  - `node scripts/review-dragon-views.cjs` — dev server（3000 端口）页面滚动截图（`/tmp/new-*.png`）
  - `node scripts/review-dragon-mouth.cjs` — 嘴/下颌近景（口缝、下唇、獠牙）
  - `node scripts/review-scene-3d.cjs` — 场景 3D 化样张（3D 节点 + 可选地形层）
- 改完先看离线转台图，再跑 `scripts/verify-dragon-head.cjs` 做像素级验收（鳞片数、饱和色占比、
  暖色/红色/玉色阈值，桌面与移动端）。
- **场景 3D 化的结论（2026-12-20 已用样张验证）**：龙本体、地面/氛围适合 3D；
  路径节点与文字应保留 DOM——节点带 `role="button"`、aria-label、hover/focus 详情、
  点击路由与键盘可达性，且实心 3D 平台会压在脊线上遮住龙身。地形层由
  `createWholeDragonModel(..., { terrain: true })` 打开，**默认关闭**，
  开启属于产品决定，不要静默上线。
- 本轮完整记录见 `docs/dragon-model-report.html`（单文件、图片内嵌，可离线打开）。

## 测试方式

- 跑单个测试必须走 CRA 的 babel：`CI=true npm test -- --watchAll=false <path>`。
  直接 `npx jest` 会因 TS 语法解析失败（"Unexpected token"），不要用。
