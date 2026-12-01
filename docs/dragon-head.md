# 程序化中国龙首

## 三维雕塑（非图片、非侧面挤出浮雕）

- `trail/dragonSculpt.ts`：三维距离场、肌肉平滑融合、挖除眼窝/鼻孔、共享顶点的四面体等值面提取；测试检查闭合流形及法线方向。
- `trail/chineseDragonModel.ts`：双侧颅骨和独立下颌均为全体积雕塑。包含融合额骨、颧颊、鼻梁、上吻；两侧眼球、虹膜纤维、竖瞳、透明角膜和眼睑；完整双侧牙床、牙齿、舌面和深色口腔；三维分叉骨角、耳廓、颊角和额冠。
- 头部鳞片按三维曲面法线排列，使用实例化曲面几何；颈部另有 720 片实例化鳞片。无需图片贴图、下载模型或纹理请求。
- 鬃毛采用不规则弯曲毛束及圆柱发丝，不是透明贴片；细发丝按材质合批，降低 draw calls。
- `trail/AnimatedChineseDragonHead.tsx`：透视相机、默认四分之三视角、PBR 材质、主光软阴影/冷色补光/轮廓光。鼠标或触摸横向拖拽可检查正面到侧面的真实体积；手机竖向滑动仍可滚页。
- 桌面 420×420、紧凑模式 300×300；完成状态切换绿色材质。龙身仍为原 SVG，头部不是图片。

## 动画与资源

- 龙须/颌下须按固定拓扑顶点变形，根部权重为零、末端摆幅递增，不在动画中重建网格。
- 呼吸下颌、缓慢抬头/转头、短暂眨眼、鬃束轻微随风摆动。
- 上限 30fps、像素比上限 2。离屏或标签页隐藏时停止循环；减少动态效果保留固定相机和静态造型。
- WebGL 不可用或上下文丢失时显示原 SVG；恢复后自动切回 3D。卸载释放几何、材质、实例数据、阴影贴图、监听器和上下文。

## 验证

```sh
CI=true npm test -- --watchAll=false --runInBand --testPathPattern='chineseDragonModel|dragonSculpt|DragonBodyLayer|trail/geometry'
CI=true npm run build
# 先启动 npm start，再执行：
node scripts/verify-dragon-head.cjs
# 或检查按项目目录部署的生产版本：
DRAGON_URL=http://localhost:3002/leetcode-hot-100/#/path node scripts/verify-dragon-head.cjs
```

本轮 47 项模型/闭合曲面/龙身龙爪/路径几何测试通过。测试明确检查颅骨没有 ExtrudeGeometry/脸部图片贴图，具备三维纵深、双侧眼睛、大于 700 片头部曲面鳞片，颅骨每条网格边均属于两个三角面。
浏览器脚本检查桌面/手机、拖拽侧面、可见动画、离屏暂停、减少动态效果及实时切换、真实上下文丢失/恢复和无 WebGL 降级。截图输出：`desktop.png`、`mobile.png`、`side.png`。

模型几何/交互测试通过不代表审美或照片级真实感自动达标。应结合三个视角截图审查骨相、材质、穿插和毛发，而不能只以测试数量交付视觉效果。

本次模块通过独立 TypeScript、ESLint 检查。全量 `tsc --noEmit` 仍存在仓库既有 fast-check/TypeScript 兼容问题；未宣称全量类型检查或全量测试通过。

## 发布验收

GitHub Pages 使用 GitHub Actions 发布。推送 `main` 会触发 `.github/workflows/deploy.yml`，依次安装依赖、运行龙形相关测试、构建、上传产物并部署。须等待 build/deploy 均成功，并验证正式网址，不以本地构建替代发布。

```sh
DRAGON_OUTPUT=/tmp/dragon-live-verification \
DRAGON_URL=https://fuck-algorithm.github.io/leetcode-hot-100/#/path \
node scripts/verify-dragon-head.cjs
```
