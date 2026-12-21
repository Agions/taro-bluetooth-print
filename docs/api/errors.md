# 错误处理（Errors）

所有 SDK 内部错误统一抛出 `BluetoothPrintError`（及其子类），携带可枚举的 `ErrorCode` 以及面向最终用户/开发者的可操作排查建议 `recoveryHint`，便于小程序与 PC 双端统一提示和排障。

## 导入

```typescript
import {
  BluetoothPrintError,
  ErrorCode,
  getRecoveryHint,
  ConnectionError,
  PrintJobError,
  CommandBuildError,
} from 'taro-bluetooth-print';
```

## `ErrorCode` 枚举

```typescript
export enum ErrorCode {
  // 连接错误
  CONNECTION_FAILED = 'CONNECTION_FAILED',
  CONNECTION_TIMEOUT = 'CONNECTION_TIMEOUT',
  DEVICE_NOT_FOUND = 'DEVICE_NOT_FOUND',
  DEVICE_DISCONNECTED = 'DEVICE_DISCONNECTED',

  // 服务与特征值发现错误
  SERVICE_NOT_FOUND = 'SERVICE_NOT_FOUND',
  CHARACTERISTIC_NOT_FOUND = 'CHARACTERISTIC_NOT_FOUND',
  SERVICE_DISCOVERY_FAILED = 'SERVICE_DISCOVERY_FAILED',

  // 写入错误
  WRITE_FAILED = 'WRITE_FAILED',
  WRITE_TIMEOUT = 'WRITE_TIMEOUT',

  // 打印任务错误
  PRINT_JOB_IN_PROGRESS = 'PRINT_JOB_IN_PROGRESS',
  PRINT_JOB_CANCELLED = 'PRINT_JOB_CANCELLED',
  PRINT_JOB_FAILED = 'PRINT_JOB_FAILED',

  // 配置与编码错误
  INVALID_CONFIGURATION = 'INVALID_CONFIGURATION',
  INVALID_PARAMETER = 'INVALID_PARAMETER',
  ENCODING_NOT_SUPPORTED = 'ENCODING_NOT_SUPPORTED',

  // 数据错误
  INVALID_IMAGE_DATA = 'INVALID_IMAGE_DATA',
  INVALID_QR_DATA = 'INVALID_QR_DATA',

  // 平台能力错误
  PLATFORM_NOT_SUPPORTED = 'PLATFORM_NOT_SUPPORTED',

  // 队列错误
  QUEUE_FULL = 'QUEUE_FULL',
  QUEUE_JOB_NOT_FOUND = 'QUEUE_JOB_NOT_FOUND',

  // 预览错误
  PREVIEW_FAILED = 'PREVIEW_FAILED',
}
```

## `BluetoothPrintError`

```typescript
export class BluetoothPrintError extends Error {
  public readonly code: ErrorCode;
  public readonly originalError?: Error;
  public readonly recoveryHint: string;

  constructor(
    code: ErrorCode,
    message: string,
    originalError?: Error,
    recoveryHint?: string
  );

  toString(): string; // 包含 name、code、message、Hint、originalError 与 stack
  toJSON(): object;   // 便于日志采集与上报
}
```

- 未传入 `recoveryHint` 时，自动通过 `getRecoveryHint(code)` 填充双端通用的中文排查建议。
- 传入自定义 `recoveryHint` 时，会覆盖默认建议，适合业务层补充更精准的引导文案。
- 在 Vite 生产构建中已开启 `keep_classnames: true`，确保错误类名在 PC DevTools 与 Node.js 日志中保持可读。

## `getRecoveryHint(code)`

```typescript
import { ErrorCode, getRecoveryHint } from 'taro-bluetooth-print';

const hint = getRecoveryHint(ErrorCode.PLATFORM_NOT_SUPPORTED);
// => "当前运行环境不支持该打印通道，可调用 detectCapabilities() 查看可用通道或切换至 LocalAgentAdapter"
```

## 子类

```typescript
class ConnectionError extends BluetoothPrintError { /* 连接阶段错误 */ }
class PrintJobError extends BluetoothPrintError { /* 打印任务错误 */ }
class CommandBuildError extends BluetoothPrintError { /* 指令构建错误 */ }
```

## 推荐处理模式

### 展示友好提示（UI 层）

```typescript
try {
  await printer.connect(deviceId);
  await printer.print();
} catch (err) {
  if (err instanceof BluetoothPrintError) {
    showToast(`${err.message}（建议：${err.recoveryHint}）`);
    logger.warn('print_error', err.toJSON());
  } else {
    throw err;
  }
}
```

### 按 `ErrorCode` 自动重试

```typescript
import { BluetoothPrintError, ErrorCode } from 'taro-bluetooth-print';

async function printWithRetry(printer: BluetoothPrinter, deviceId: string, attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    try {
      await printer.print();
      return;
    } catch (err) {
      if (!(err instanceof BluetoothPrintError)) throw err;

      if (err.code === ErrorCode.DEVICE_DISCONNECTED) {
        await printer.connect(deviceId);
        continue;
      }
      if (err.code === ErrorCode.WRITE_FAILED && i < attempts - 1) {
        await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
        continue;
      }
      throw err;
    }
  }
}
```

### 监听 `error` 事件

```typescript
printer.on('error', (err: BluetoothPrintError) => {
  console.error(`[${err.code}] ${err.message}\nHint: ${err.recoveryHint}`);
});
```

## 相关文档

- [平台适配器 API](./adapters.md) — 双端适配器与 `detectCapabilities()`
- [PC 端多通道适配指南](../guide/pc-adaptation.md) — 常见浏览器权限与连接问题排查
