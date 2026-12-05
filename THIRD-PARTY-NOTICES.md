# 第三方组件与许可

DesktopLabel 本体以 MIT 许可发布。发行包中还包含以下第三方组件：

## sharp

- 版本：0.35.6
- 用途：把 GIF / APNG 动图无损转换为动画 WebP
- 许可：Apache License 2.0
- 项目主页：https://github.com/lovell/sharp
- 许可证全文：`resources/licenses/sharp-LICENSE.txt`

## @img/sharp-win32-x64

- 用途：sharp 的 Windows x64 预编译二进制
- 许可：Apache License 2.0
- 该包内含 libvips、libwebp、libheif、cairo、pango 等第三方库，各自许可见：
  `resources/licenses/sharp-win32-x64-README.md`
- libvips 及相关 LGPL 组件的源码：
  - https://github.com/libvips/libvips
  - https://github.com/lovell/sharp-libvips
- 这些库由 sharp 的预编译包动态链接，DesktopLabel 未修改其源码。

## upng-js

- 版本：2.1.0
- 用途：解析 APNG 的帧与帧延时
- 许可：MIT License
- 项目主页：https://github.com/photopea/UPNG.js
- 许可证全文：`resources/licenses/upng-js-LICENSE.txt`

## 字体

- AaBanSong：Apache License 2.0
- KenPixel：CC BY-SA 3.0
- 详见：`resources/fonts/licenses/FONT-LICENSES.md`

## 说明

以上许可是随当前依赖版本整理的。升级 sharp、UPNG.js 或字体时，请同步检查并更新本文件和对应的许可证文本。
