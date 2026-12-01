# 全龙统一三维重建

## 当前页面实现

`PathOverview` 使用 `WholeDragon3D`，不是 SVG 身体加独立头部画布。

- **一个 Three.js 场景、一个正交相机、一个 WebGL 上下文**，同时渲染头、颈、躯干、尾部、腹甲、背鳍及四肢。
- `wholeDragonModel.ts` 将学习路径采样为连续空间中心线，以真正的圆截面扫掠尾→身→颈。法线使用一致的平面坐标系，避免长曲线 Frenet 翻转。
- 尾尖渐细，配实体弯曲尾鳍；背部为有厚度的连续起伏鳍膜，不是 SVG 或贴图。
- 全身有数千片实例化曲面鳞甲，腹面另有分节实体腹甲。无下载模型、脸部图片或广告牌。
- **四条真实三维腿爪**：肩部肌肉、上臂、肘、前臂、腕掌、四根分节脚趾、弯钩深色爪尖、臂甲和趾甲。挂点避开学习按钮/标签。
- 颅骨和下颌沿用完整三维距离场雕塑：融合额骨/颊肌/鼻梁、凹眼窝和鼻孔、双侧眼球/角膜/虹膜/竖瞳/眼睑、双侧牙列、舌面、深口腔、分叉角和立体毛发。
- **统一颜色**见 `dragonPalette.ts`：金黄皮肤与鳞甲、浅金腹甲、赤红鬃毛/背鳍、粉红舌牙床、象牙色角齿、深色爪；完成态切为碧玉绿色。
- 颈部和躯干是同一个连续网格，龙头与颈根共享世界坐标；横向拖拽转头时围绕颈根旋转，测试检查连接点不漂移。

`AnimatedChineseDragonHead` 和旧 `DragonBody3D` 不再用于总览页。SVG 仅在 WebGL 不可用或上下文丢失时作为降级显示，3D 就绪时整个 SVG 回退层隐藏。

## 长页面性能与动画

画布只覆盖**当前视口 + 160px 预留区**，随滚动调整相机窗口；绝不分配整页 6000–8000px 高的渲染目标，不使用每段一个 WebGL 上下文，也不把 3D 导出为图片。

- 身体静态区域只在滚动/尺寸变化时绘制，空闲不持续重绘。
- 龙头进入视口后运行上限 30fps 的龙须、颌下须、眨眼、呼吸、轻微转头和鬃束动画；离开后停止循环。
- 隐藏标签页停止绘制；减少动态效果保持静态。
- 像素比上限 1.75；学习按钮位于画布上方，仍可点击。手机竖向滑动可滚页。
- 上下文丢失自动回退 SVG、恢复后重绘整个模型；卸载释放几何、材质、实例数据、监听器和上下文。

## 验证

```sh
CI=true npm test -- --watchAll=false --runInBand --testPathPattern='wholeDragonModel|chineseDragonModel|dragonSculpt|DragonBodyLayer|trail/geometry'
CI=true npm run build
# 开发服务启动后：
node scripts/verify-dragon-head.cjs
# 正式站点：
DRAGON_OUTPUT=/tmp/whole-dragon-live \
DRAGON_URL=https://fuck-algorithm.github.io/leetcode-hot-100/#/path \
node scripts/verify-dragon-head.cjs
```

模型测试检查圆截面体积/法线、渐细尾部、连续颈根、拖拽后连接点不分离、四肢与钩爪纵深、饱和色彩、闭合颅骨曲面和资源释放；回退 SVG 测试检查曲线命令完整坐标对。

浏览器验收使用真实 WebGL，检查单个视口画布、3D 就绪时 SVG 隐藏、四肢位置、全身鳞片数量、学习节点 hit-testing、桌面/手机无横溢、动画/静态区域暂停、减少动态效果、上下文丢失/恢复和无 WebGL 降级。
截图输出：`desktop.png`、`mobile.png`、`side.png`、`body.png`、`tail.png`、`claw-1.png` 至 `claw-4.png`、`mobile-claws.png`。

视觉测试不等于审美自动达标；应同时审查整页、头颈衔接和四肢截图。全量 `tsc --noEmit` 仍存在仓库既有 fast-check/TypeScript 兼容问题，未宣称全量测试通过。

## 发布

推送 `main` 触发 `.github/workflows/deploy.yml`：相关测试 → 生产构建 → Pages 上传与部署。交付时须等待 build/deploy 均成功，并对正式网址执行上述验收，不能以本地构建替代线上生效。
