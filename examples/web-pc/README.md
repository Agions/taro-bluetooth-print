# PC 端多通道打印示例（Web PC）

该示例展示如何在 **PC 浏览器 / Electron 渲染进程** 中使用 `taro-bluetooth-print`，并在不破坏原有 Taro 小程序支持的前提下完成：

- 使用 `detectCapabilities()` 实时探测浏览器能力并给出可操作提示
- 在 **Web Bluetooth**、**Web Serial**、**WebUSB** 与 **Local Agent（WebSocket 代理）** 四种通道之间自由切换
- 统一通过 `new BluetoothPrinter(adapter)` 复用现有 ESC/POS 打印流水线

## 运行方式

1. 构建库产物：
   ```bash
   npm run build
   ```
2. 使用任意本地静态服务器打开仓库根目录（浏览器要求 `localhost` 或 `https` 安全上下文）：
   ```bash
   npx serve .
   ```
3. 访问 `/examples/web-pc/`。

## 浏览器兼容性提示

- **Chrome / Edge / Opera**：支持 Web Bluetooth、Web Serial、WebUSB 与 Local Agent。
- **Safari / Firefox**：不支持 Web Bluetooth / Serial / USB，建议切换至 **Local Agent（WebSocket 代理）** 通道。
- **Electron / Tauri 直连局域网 9100 打印机**：请使用 `DesktopTcpAdapter` 并注入 `socketFactory` 或 `globalThis.__PRINTER_TCP_BRIDGE__`。
