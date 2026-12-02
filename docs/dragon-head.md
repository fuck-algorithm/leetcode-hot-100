# 全龙三维模型、鼠标注意力与生命动画

## 当前总览：化龙之路（`PathView/ascension/`）

`PathOverview` 渲染 `DragonRoadmap`：闯关养成，整条龙就是全部学习路径。

- **部位**：每条路径对应龙的一个部位（`dragonGrowth.ts` 的 `PATH_PARTS`），每做一题描金其中一件：哈希→尾鳍三叶、双指针→龙须、滑动窗口→身上五道鳞环、数组→腹甲、链表→背刺、二叉树→鹿角、图论→四团云岛、回溯→鬃毛、二分→肘毛、栈→后腿、堆→冠刺、贪心→擒珠之爪、动态规划→龙珠、技巧→另一只前爪。件数少于题数时，下一件按比例先描一层淡金，保证每题都有变化。
- **大关与形态**：14 条路径分四个大关（入门 / 结构 / 搜索 / 精通）。形态 = 1 + 已通过大关数（不要求顺序）：蛟（头大身圆、无爪）→ 三爪龙 → 四爪龙 → 五爪龙 → 五爪金龙（点睛，眼珠随鼠标）。体型以尾根为锚逐级变大、越来越接近龙门；后面大关的部位到该阶段才长出，若对应路径已有进度则提前长出。通过第一关后龙首点亮。
- **宝珠**：龙门额垫板上 14 个宝珠槽，每完成一条路径嵌一颗。
- **飞升目标**：目标公司（`AscensionNode/useAscensionGoal`）写在龙门匾额上：左侧象牙圆章放公司标识，右侧金字公司名（`goalPlaque.tsx` → `dragonGate3D.setPlaque`）。悬停匾额錾出目标、薪资与总进度，点击打开原有的目标编辑框；全部完成时匾额泛金光。原先场景下方的飞升目标卡片已移除。
- **补播**：`localStorage['dragon-roadmap-seen']` 记住上次看到的进度。回到总览时按 `growthEvents` 依次补播：描金（新亮的件闪光）→ 嵌珠 → 逐级跃龙门化形。第一次来不补播；取消勾选静默回退；点击画面可跳过。
- **跃龙门化形（飞升）**（`dragonScene.playEvolve` + `dragonFlight.ts`）：整条龙沿世界坐标路径蛇行游动（着色器按脊柱位置 t 查变形表 `uDeformTex`）。第一段接在静止身形之后：昂首起势 → 从门洞穿出 → 门前盘旋上升；临近圈顶全身蓄力泛金（`uCharge`），圈顶光团、光环与金星迸开，场景内换成新形态：粗细与身长从旧形态长到新形态（`uThick`、`bodyLength`），一道光带从头扫到尾（`uSweep`），新部件按爪 → 角 → 鬃与冠依次从脊柱点长出（`uGrow`）→ 冲出画面上方，门洞升起光柱、门楣宝珠闪烁。第二段新形态从天而降：脸朝观者、穿门落到身形下方，再昂首回旋上到原位，同时从龙首往尾沿直线盘回 S 形。路径标架与静止身形同一规则（背向取切向在画面内的垂直方向，迎面飞时平行移动，回正有限速），飞行中龙首朝前进方向、颈部末段随之弯过去；龙首自带的颈鳞与虹膜纤维在飞行中隐藏。龙首雕塑与头鳞摆放已缓存，换形态不卡顿。
- **交互**：悬停部位 → 整件描金，部位上錾出路径名与进度；鼠标点击进入；触屏先点选再点同一部位进入；新人首次进入时在起点部位錾一行提示。画布外有一组视觉隐藏按钮供键盘与读屏。无 WebGL 时退回路径列表。
- **着色**（`inkGoldShader.ts`）：每件带 `[槽位, 门槛, 跨度]`（实例/顶点属性 `aPart` 或材质常量），路径完成度写入 `uFill[16]`；槽位 14 为龙首、15 恒亮。
- **场景**（`dragonScene.ts`）：龙门在龙前方作画框，龙从门洞迎面飞出；云在三维里前后穿插。离开视口或标签页隐藏时停止渲染；减少动态效果时动画直接跳到结果。
- **样张**：`/#/dragon-sample?front=0.3&focus=grasp|hind|head|gate`，滑块与「做一题」走与总览相同的组件和补播流程（存储键独立）。效果图见 `artifacts/dragon-sample/growth-sheet.jpg`，补播录屏见 `artifacts/dragon-sample/dragon-growth.mp4`。
- 测试：`CI=true npm test -- --watchAll=false --testPathPattern='ascension/dragonGrowth'`。

以下为旧版整龙（`trail/WholeDragon3D`）的记录，代码待清理。

## 旧版页面实现（已不再用于总览）

`PathOverview` 曾使用 `WholeDragon3D`，不是 SVG 身体加独立头部画布。

- **一个 Three.js 场景、一个正交相机、一个 WebGL 上下文**，同时渲染头、颈、躯干、尾部、腹甲、背鳍及四肢。
- `wholeDragonModel.ts` 将学习路径采样为连续空间中心线，以真正的圆截面扫掠尾→身→颈。法线使用一致的平面坐标系，避免长曲线 Frenet 翻转。
- 尾尖渐细，配实体弯曲尾鳍；背部为有厚度的连续起伏鳍膜，不是 SVG 或贴图。
- 全身有数千片实例化曲面鳞甲，腹面另有分节实体腹甲。无下载模型、脸部图片或广告牌。
- **四条独立雕塑的三维腿爪**：肩部/肘/腕/掌采用融合距离场雕塑，不是互相穿插的球与管；三根前伸趾及一根对握趾分别拥有趾节、褶皱、皮肤颗粒、趾垫、腱线、贴合曲面的角质甲和渐细钩爪。趾节有细微抓握动画；挂点避开学习按钮/标签。
- 颅骨和下颌沿用完整三维距离场雕塑：融合额骨/颊肌/鼻梁、凹眼窝和鼻孔、双侧眼球/角膜/虹膜/竖瞳/眼睑、双侧牙列、舌面、深口腔、分叉角和立体毛发。
- **统一颜色**见 `dragonPalette.ts`：金黄皮肤与鳞甲、浅金腹甲、赤红鬃毛/背鳍、粉红舌牙床、象牙色角齿、深色爪；完成态切为碧玉绿色。
- 颈部和躯干是同一个连续网格，龙头与颈根共享世界坐标；转头、抬头和游动时围绕实时颈根旋转，测试检查连接点不漂移。

`AnimatedChineseDragonHead` 和旧 `DragonBody3D` 不再用于总览页。SVG 仅在 WebGL 不可用或上下文丢失时作为降级显示，3D 就绪时整个 SVG 回退层隐藏。

## 长页面性能与动画

画布只覆盖**当前视口 + 160px 预留区**，随滚动调整相机窗口；绝不分配整页 6000–8000px 高的渲染目标，不使用每段一个 WebGL 上下文，也不把 3D 导出为图片。

- 任一龙体区域可见时上限 30fps；`dragonMotion.ts` 在顶点着色器统一变形身体、实例鳞片、腹甲、背鳍、尾鳍和四肢，法线也随弯曲调整。游动横摆约 4.5px、纵深约 2.8px，学习节点附近平滑归零，不重建几何或每帧上传实例矩阵。
- CPU 使用同一位移函数定位实时颈根，龙头保持连接。隐藏标签页/整条龙离屏/减少动态效果时停止循环；龙头离屏时不再更新其须、眼睑等 CPU 动画。
- 全窗口鼠标追踪，不需点击或拖拽。`attentionTarget` 限制偏航/俯仰；眼球先快跟随，头部随后平滑转向。鼠标离开页面或失焦后回到自然姿态；触屏不会追随残留鼠标位置，仍支持横拖观察。减少动态效果关闭追视和所有生命动画。
- 隐藏标签页停止绘制；减少动态效果保持静态。
- 像素比上限 1.75；学习按钮位于画布上方，仍可点击。手机竖向滑动可滚页。
- 上下文丢失自动回退 SVG、恢复后重绘整个模型；卸载释放几何、材质、实例数据、监听器和上下文。

## 验证

```sh
CI=true npm test -- --watchAll=false --runInBand --testPathPattern='dragonMotion|wholeDragonModel|chineseDragonModel|dragonSculpt|DragonBodyLayer|trail/geometry'
CI=true npm run build
# 开发服务启动后：
node scripts/verify-dragon-head.cjs
# 正式站点：
DRAGON_OUTPUT=/tmp/whole-dragon-live \
DRAGON_URL=https://fuck-algorithm.github.io/leetcode-hot-100/#/path \
node scripts/verify-dragon-head.cjs
```

模型测试还检查鼠标左右/上下方向、眼球偏移范围、节点固定、着色器统一变形、动态颈根对接、趾节动画无累积漂移。模型测试检查圆截面体积/法线、渐细尾部、连续颈根、拖拽后连接点不分离、四肢与钩爪纵深、饱和色彩、闭合颅骨曲面和资源释放；回退 SVG 测试检查曲线命令完整坐标对。

浏览器验收使用真实 WebGL，检查单个视口画布、3D 就绪时 SVG 隐藏、四肢位置、全身鳞片数量、学习节点 hit-testing、桌面/手机无横溢、无需拖拽的鼠标/眼球追随、身体 WebGL 像素变化、隐藏标签页暂停、减少动态效果、上下文丢失/恢复和无 WebGL 降级。
截图输出：`desktop.png`、`mobile.png`、`side.png`、`body.png`、`tail.png`、`claw-1.png` 至 `claw-4.png`、`mobile-claws.png`、`tracking-left.png`、`tracking-right.png`。

独立龙爪三视图审查：`node scripts/review-dragon-claw.cjs`，输出 `claw-study-dorsal.png`、`claw-study-side.png`、`claw-study-pads.png`。该脚本序列化实际顶点缓冲，不能用 TubeGeometry 的构造参数代替修改后的渐细爪尖。

视觉测试不等于审美自动达标；应同时审查整页、头颈衔接和四肢截图。全量 `tsc --noEmit` 仍存在仓库既有 fast-check/TypeScript 兼容问题，未宣称全量测试通过。

## 发布

推送 `main` 触发 `.github/workflows/deploy.yml`：相关测试 → 生产构建 → Pages 上传与部署。交付时须等待 build/deploy 均成功，并对正式网址执行上述验收，不能以本地构建替代线上生效。
