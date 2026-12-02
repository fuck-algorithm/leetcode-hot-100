# 全龙三维模型、鼠标注意力与生命动画

## 当前总览：点睛化龙（`PathView/ascension/`）

`PathOverview` 现在渲染 `DragonRoadmap`：整条龙就是全部学习路径。

- **分段**：路径按学习顺序从尾（t=0）排到头（t=1），段长 ∝ √题数，且不短于平均段长的 70%（`dragonProgress.ts`）。
- **点亮**：每段按本路径完成比例从段首点亮为金色，其余为宣纸墨线；可乱序完成。第一条未完成的路径呼吸发光；全部完成（点睛）后眼珠跟随鼠标。着色在 `inkGoldShader.ts`（14 段 uniform 数组，路径不足 14 条时补零长段）。
- **交互**：悬停龙身某段 → 该段描金 + 底部卷轴（路径名/题数/进入）；鼠标点击直接进入；触屏先选中再点卷轴「进入」；画布外有一组视觉隐藏按钮供键盘与读屏。从详情页返回时滚到并选中该段。无 WebGL 时退回路径列表。
- **场景**（`dragonScene.ts`）：一个渲染器 + 透视相机，金龙在龙门（`dragonGate3D.ts`）后方、从门洞迎面飞出；云团在三维场景里，前后穿插。2D 层只有天光、水墨远山（`DragonBackdrop.tsx`，画布之后）和底部海浪（画布之前）。离开视口或标签页隐藏时停止渲染。
- **样张**：`/#/dragon-sample?front=0.46&focus=grasp|hind|head|gate`，用滑块按顺序模拟进度。
- 测试：`CI=true npm test -- --watchAll=false --testPathPattern='ascension/dragonProgress'`。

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
