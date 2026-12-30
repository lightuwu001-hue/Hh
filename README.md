# 侠 · WUXIA — 开放世界武侠

纯 HTML5 / WebGL2 的 3D 开放世界武侠游戏，**单文件 `index.html` 即可直接游玩**。
山川、河流、屋宇、人物、草木、云雾、粒子、音效与界面图标全部由代码即时生成 —— 没有任何外部图片、音频、字体或模型文件，也没有使用 emoji 作为图标。

## 运行
直接用浏览器打开 `index.html`（建议 Chrome / Edge / Firefox 最新版，需要 WebGL2），
或用任意静态服务器托管该文件。点击「踏入江湖」开始。

## 操作
| 按键 | 动作 |
| --- | --- |
| W A S D | 行走 |
| 鼠标移动 | 环视视角（点击画面锁定指针） |
| 左键 / F | 三段连击 |
| 右键 / R | 重击 |
| 空格 | 轻跃 |
| Shift | 疾行 |
| Ctrl / Alt | 闪身 |
| E | 交谈、开宝箱 |
| 1 2 3 4 | 剑气 / 踏风 / 推山掌 / 吐纳 |
| Tab / K / J / M / O | 行囊 / 武学 / 任务 / 山河图 / 商行 |
| Esc | 暂停 / 关闭面板 |
| H | 隐藏界面 |

## 内容
- 700 半径的程序化地形：山脊、雪峰、镜湖、瀑布、竹海、道路、桥梁、村落、山寨、寺庙
- 2600 棵树、1000 块岩石、5200 丛草、1500 株花、108 盏灯笼，全部实例化渲染
- 骨骼角色与程序化动作：行走、疾行、轻跃、闪身、打坐、受击、倒地、五套攻击动作
- 12 名敌人（含首领）、9 位 NPC、6 条任务链、宝箱、掉落、商店、武器与武学
- 昼夜循环、晴/雨/雪天气、花瓣/萤火/篝火/剑气等 14 类粒子
- 阴影贴图、HDR、辉光、ACES 色调映射、水墨雾化、程序化天空与云
- 合成音效与古筝五声音阶配乐；中/英/泰三语界面；存档 / 读档（localStorage）

## 开发
```
npm install
node tools/build.mjs          # 合并 src/js/*.js + style.css + shell.html → index.html
node tools/check-shaders.mjs  # 校验 9 个 GLSL 程序
node tools/headless.mjs       # JSDOM + 模拟 WebGL2 的完整冒烟测试
node tools/preview.mjs map    # ASCII 地图
node tools/preview.mjs view 0 46 0 0.1 62
```
