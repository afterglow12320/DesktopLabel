# 桌面标签 · DesktopLabel

> 把文字贴在桌面上的任意角落 —— 可拖动、可锁定、可穿透，像桌面歌词一样安静地陪着你。

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-0078D4.svg)](#)
[![Electron](https://img.shields.io/badge/Electron-45-47848F.svg)](https://www.electronjs.org/)

**桌面标签**是一款 Windows 桌面小工具：在桌面上放置任意多个文本框，自由选择系统字体、字号、颜色、背景图片和透明度。**锁定后鼠标可以完全穿透**，就像网易云音乐的桌面歌词一样，不影响你使用电脑上的其它任何东西。

![控制面板](docs/screenshots/control.png)

## 🖼 效果展示

真实桌面效果：

![真实桌面效果](docs/screenshots/real-desktop.png)

| 宫本武藏 · 天下无双 | 以静心为境 |
| :---: | :---: |
| <img src="docs/screenshots/label-miyamoto.png" width="287" alt="宫本武藏 天下无双"> | <img src="docs/screenshots/label-serenity.png" width="283" alt="以静心为境"> |

## ✨ 功能

- **多个独立文本框**：想放几个放几个，拖动移动、右下角拖拽缩放，自动保存位置
- **全部系统字体**：自动读取电脑上安装的所有字体（中英文均可搜索），带字体预览
- **任意颜色**：文字颜色、文字透明度、背景颜色、背景透明度，全部实时调节
- **文字排版**：字号、行高、字间距、粗体 / 斜体 / 下划线、水平与垂直对齐、可调强度的文字阴影
- **背景图片**：支持 PNG / JPG / GIF / WebP，可调不透明度、缩放与取景位置，以及裁切填满 / 完整显示 / 拉伸 / 平铺四种模式
- **文本框形状**：圆角矩形 / 椭圆 / 胶囊，配合背景图可以做成圆形照片卡片
- **锁定穿透**：锁定后鼠标点击直接穿过文本框，不会挡住任何操作
- **桌面层显示**：默认不置顶，安安静静待在桌面上，不会遮挡你的工作窗口；每个文本框可单独开启「始终置顶」
- **空闲自动隐藏**：闲置 3 秒后自动隐藏边框和工具栏，鼠标靠近即恢复（可关闭）
- **托盘常驻**：关闭控制面板只是收进托盘，桌面上的文字一直显示
- **开机自启**：一键开启，自启时静默运行，不弹控制面板
- **全局快捷键**：`Ctrl+Alt+L` 一键锁定 / 解锁全部，`Ctrl+Alt+N` 新建文本框

## 📥 下载安装

前往 [Releases](https://github.com/afterglow12320/DesktopLabel/releases) 下载最新版本：

| 文件 | 说明 |
| --- | --- |
| `DesktopLabel-Setup-x.y.z.exe` | 安装版（推荐，支持开机自启） |
| `DesktopLabel-Portable-x.y.z.exe` | 免安装绿色版 |

系统要求：Windows 10 / 11（x64）。

> 应用没有购买代码签名证书，首次运行时 Windows SmartScreen 可能提示「未知发布者」。
> 点击「更多信息」→「仍要运行」即可。

## 🚀 快速上手

1. 打开「桌面标签」，点击 **新建文本框**
2. 桌面上出现文本框后，**直接拖动**即可移动位置，拖动右下角调整大小
3. 点击文本框右上角的 **✎ 铅笔按钮** 编辑文字，**⚙ 齿轮按钮** 打开设置面板
4. 在设置面板里调字体、字号、颜色、背景图片……所有修改实时生效
5. 调整好后点击 **🔒 锁**，文本框就会锁定并鼠标穿透

**如何解锁？** 三种方式任选：
- 按 `Ctrl+Alt+L` 解锁全部
- 右键任务栏托盘图标 → 全部解锁
- 打开控制面板，在左侧列表里点锁图标

## ⌨️ 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl+Alt+L` | 锁定 / 解锁全部文本框 |
| `Ctrl+Alt+N` | 新建文本框 |
| `Esc` | 结束文字编辑 |
| `Ctrl+Enter` | 结束文字编辑 |
| `Ctrl+N` | 在控制面板中新建文本框 |

## 💾 数据存储

所有配置自动保存在：

```
%APPDATA%\DesktopLabel\config.json
%APPDATA%\DesktopLabel\backgrounds\   （导入的背景图片副本）
```

也可以点击控制面板左下角的「数据目录」直接打开。

## 🛠 从源码运行

需要 Node.js 18+：

```bash
git clone https://github.com/afterglow12320/DesktopLabel.git
cd DesktopLabel
npm install
npm start
```

打包 Windows 安装包 / 绿色版：

```bash
npm run dist
```

产物在 `dist/` 目录。

## 📁 项目结构

```
desktop-label/
├─ src/
│  ├─ main/            # 主进程：窗口管理、托盘、快捷键、配置读写
│  ├─ preload/         # 安全桥接（contextBridge）
│  └─ renderer/
│     ├─ box/          # 桌面上的文本框窗口
│     └─ control/      # 控制面板
├─ resources/          # 应用图标
├─ scripts/            # 工具脚本（生成图标）
└─ build/              # 打包资源
```

## 🗺 Roadmap

- [ ] 配置导入 / 导出（含背景图片）
- [ ] 文本框复制、分组、多套配置切换
- [ ] 文字描边、渐变字等更多样式
- [ ] 多语言界面（English / 日本語）
- [ ] 自动更新

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！如果这个项目对你有帮助，点一个 ⭐ 就是最大的支持。

## 📄 License

[MIT](LICENSE) © 2026 DesktopLabel contributors
