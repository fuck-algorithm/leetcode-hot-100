# 程序化中国龙首

## 实现

- `trail/chineseDragonModel.ts`：完全自建的 Three.js 网格，无外部模型、贴图或模型请求。包括挤出颅骨/下颌、分叉鹿角、角根环纹、盾形鳞片、鼻褶、眉骨、竖瞳、牙床、上下牙、舌头、分层鬃毛和长须。
- `trail/AnimatedChineseDragonHead.tsx`：透明正交画布、暖金主光/冷色补光/轮廓光。桌面 420×420、紧凑模式 300×300；完成状态使用绿色材质。
- 龙须使用固定拓扑顶点变形，根部权重为零，摆幅向末端递增。动画不重建网格，包括轻微下颌呼吸和周期眨眼。
- 渲染上限 30fps，像素比上限 1.75。离屏、隐藏标签页或系统减少动态效果时停止循环；减少动态效果保留静态造型。卸载释放几何体、材质、WebGL 上下文和监听器。
- WebGL 不可用或上下文丢失时显示原 SVG 龙头；上下文恢复后自动切回 3D。
- 龙身继续使用现有 SVG。移除了原来虽被 CSS 隐藏、却仍会分配整页 WebGL 画布的 `DragonBody3D` 实例。

## 验证

```sh
CI=true npm test -- --watchAll=false --runInBand --testPathPattern='chineseDragonModel|DragonBodyLayer|trail/geometry'
npm run build
# 先启动 npm start，再执行：
node scripts/verify-dragon-head.cjs
# 也可指向按 /leetcode-hot-100/ 前缀部署的生产页面：
DRAGON_URL=http://localhost:3002/leetcode-hot-100/#/path node scripts/verify-dragon-head.cjs
```

已运行：46 项龙头模型/龙身龙爪渲染/路径几何测试通过；生产构建成功；开发版及生产版浏览器验证均通过。
浏览器脚本验证桌面/手机显示、动画帧变化、离屏不绘制、减少动态效果及实时切换、真实 WebGL 上下文丢失/恢复、禁用 WebGL 时 SVG 降级，无未捕获页面错误。
截图输出：`artifacts/dragon-head/desktop.png`、`artifacts/dragon-head/mobile.png`。

本次新增模块通过独立 TypeScript 与 ESLint 检查。仓库全量 `tsc --noEmit` 仍受既有 TypeScript 4.9 与 fast-check 类型语法不兼容影响；未把全量类型检查或全量测试记为通过。

## 发布方式

GitHub Pages 使用 GitHub Actions 发布（不是直接推送 gh-pages 分支）。
将修改推送至 `main` 会触发 `.github/workflows/deploy.yml`，依次安装依赖、运行龙头/龙身/路径测试、构建、上传 Pages 产物并部署。
发布交付必须等待 build 与 deploy 均成功，再对正式地址执行浏览器验证，不能用本地构建成功代替线上生效。

```sh
DRAGON_URL=https://fuck-algorithm.github.io/leetcode-hot-100/#/path node scripts/verify-dragon-head.cjs
```
