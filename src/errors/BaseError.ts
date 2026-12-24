/**
 * Custom error codes for Bluetooth printing operations
 */
export enum ErrorCode {
  // Connection errors
  CONNECTION_FAILED = 'CONNECTION_FAILED',
  CONNECTION_TIMEOUT = 'CONNECTION_TIMEOUT',
  DEVICE_NOT_FOUND = 'DEVICE_NOT_FOUND',
  DEVICE_DISCONNECTED = 'DEVICE_DISCONNECTED',

  // Service discovery errors
  SERVICE_NOT_FOUND = 'SERVICE_NOT_FOUND',
  CHARACTERISTIC_NOT_FOUND = 'CHARACTERISTIC_NOT_FOUND',
  SERVICE_DISCOVERY_FAILED = 'SERVICE_DISCOVERY_FAILED',

  // Write errors
  WRITE_FAILED = 'WRITE_FAILED',
  WRITE_TIMEOUT = 'WRITE_TIMEOUT',

  // Print job errors
  PRINT_JOB_IN_PROGRESS = 'PRINT_JOB_IN_PROGRESS',
  PRINT_JOB_CANCELLED = 'PRINT_JOB_CANCELLED',
  PRINT_JOB_FAILED = 'PRINT_JOB_FAILED',

  // Configuration errors
  INVALID_CONFIGURATION = 'INVALID_CONFIGURATION',
  INVALID_PARAMETER = 'INVALID_PARAMETER',
  ENCODING_NOT_SUPPORTED = 'ENCODING_NOT_SUPPORTED',

  // Data errors
  INVALID_IMAGE_DATA = 'INVALID_IMAGE_DATA',
  INVALID_QR_DATA = 'INVALID_QR_DATA',

  // Platform errors
  PLATFORM_NOT_SUPPORTED = 'PLATFORM_NOT_SUPPORTED',

  // Queue errors
  QUEUE_FULL = 'QUEUE_FULL',
  QUEUE_JOB_NOT_FOUND = 'QUEUE_JOB_NOT_FOUND',

  // Preview errors
  PREVIEW_FAILED = 'PREVIEW_FAILED',
}

/**
 * True when `code` matches a base `ErrorCode` enum value.
 * Used by `ConnectionError` / `PrintJobError` / `CommandBuildError` to
 * safely cast their typed enum values to `ErrorCode`.
 */
export function isBaseCode(code: string): code is ErrorCode {
  return (Object.values(ErrorCode) as string[]).includes(code);
}

/**
 * Default actionable recovery hints for each error code (Mini Program + PC).
 */
const DEFAULT_RECOVERY_HINTS: Record<ErrorCode, string> = {
  [ErrorCode.CONNECTION_FAILED]:
    '请确认打印机已开机、处于可连接状态；PC 浏览器请在 HTTPS/localhost 环境下通过点击事件重新选择设备',
  [ErrorCode.CONNECTION_TIMEOUT]:
    '连接超时，请检查设备距离、网络连通性（TCP 9100）或本地打印代理服务是否已启动',
  [ErrorCode.DEVICE_NOT_FOUND]:
    '未找到指定设备，请先扫描（小程序）或调用 requestDevice/requestPort（PC 浏览器）选择打印机',
  [ErrorCode.DEVICE_DISCONNECTED]: '打印机连接已断开，请重新连接后再试',
  [ErrorCode.SERVICE_NOT_FOUND]:
    '未在设备上找到可用的打印服务 UUID，请确认设备是否为支持的热敏打印机',
  [ErrorCode.CHARACTERISTIC_NOT_FOUND]:
    '未找到可写入特征值或 USB OUT 端点，请检查打印机固件或切换其他通道',
  [ErrorCode.SERVICE_DISCOVERY_FAILED]: '服务发现失败，请断开重连或重启打印机后重试',
  [ErrorCode.WRITE_FAILED]: '数据发送失败，可尝试减小 chunkSize 或增大 delay 后重试',
  [ErrorCode.WRITE_TIMEOUT]: '数据写入超时，请检查打印机是否缺纸/卡纸，或降低单次发送分片大小',
  [ErrorCode.PRINT_JOB_IN_PROGRESS]: '当前有打印任务正在进行，请等待完成或取消后再提交新任务',
  [ErrorCode.PRINT_JOB_CANCELLED]: '打印任务已取消',
  [ErrorCode.PRINT_JOB_FAILED]: '打印任务执行失败，请检查连接状态与打印指令格式',
  [ErrorCode.INVALID_CONFIGURATION]: '配置参数无效，请核对分片大小、超时与协议参数',
  [ErrorCode.INVALID_PARAMETER]: '传入参数不合法，请检查设备 ID 或打印数据是否为空',
  [ErrorCode.ENCODING_NOT_SUPPORTED]: '不支持该字符编码，建议使用 GBK 或 UTF-8',
  [ErrorCode.INVALID_IMAGE_DATA]: '图像数据格式无效，请传入有效的 RGBA 像素数据与宽高',
  [ErrorCode.INVALID_QR_DATA]: '二维码内容无效，请检查内容是否为空或超出最大长度',
  [ErrorCode.PLATFORM_NOT_SUPPORTED]:
    '当前运行环境不支持该打印通道，可调用 detectCapabilities() 查看可用通道或切换至 LocalAgentAdapter',
  [ErrorCode.QUEUE_FULL]: '打印队列已满，请等待历史任务完成后再添加',
  [ErrorCode.QUEUE_JOB_NOT_FOUND]: '队列中未找到指定的打印任务',
  [ErrorCode.PREVIEW_FAILED]: '生成打印预览失败，请检查模板或画布环境是否可用',
};

/**
 * Get a human-readable, actionable recovery hint for an error code.
 */
export function getRecoveryHint(code: ErrorCode): string {
  return DEFAULT_RECOVERY_HINTS[code];
}

/**
 * Custom error class for Bluetooth printing operations
 *
 * @example
 * ```typescript
 * throw new BluetoothPrintError(
 *   ErrorCode.CONNECTION_FAILED,
 *   'Failed to connect to device',
 *   originalError
 * );
 * ```
 */
export class BluetoothPrintError extends Error {
  /** Actionable, user-friendly suggestion for recovering from this error. */
  public readonly recoveryHint: string;

  /**
   * Creates a new BluetoothPrintError
   *
   * @param code - Error code from ErrorCode enum
   * @param message - Human-readable error message
   * @param originalError - Original error that caused this error (optional)
   * @param recoveryHint - Custom recovery suggestion (optional; defaults to built-in hint for `code`)
   */
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly originalError?: Error,
    recoveryHint?: string
  ) {
    super(message);
    this.name = 'BluetoothPrintError';
    this.recoveryHint = recoveryHint ?? getRecoveryHint(code);

    // Maintains proper stack trace for where error was thrown (only available on V8)
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, BluetoothPrintError);
    }
  }

  /**
   * Returns a detailed error message including the error code, hint, and stack trace
   */
  toString(): string {
    let result = `${this.name} [${this.code}]: ${this.message}`;
    if (this.recoveryHint) {
      result += `\nHint: ${this.recoveryHint}`;
    }
    if (this.originalError) {
      result += `\nCaused by: ${this.originalError.message}`;
      if (this.originalError.stack) {
        result += `\n${this.originalError.stack}`;
      }
    }
    if (this.stack) {
      result += `\n${this.stack}`;
    }
    return result;
  }

  /**
   * Converts the error to a JSON object
   * Useful for logging and debugging
   */
  toJSON(): object {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      recoveryHint: this.recoveryHint,
      stack: this.stack,
      originalError: this.originalError
        ? {
            name: this.originalError.name,
            message: this.originalError.message,
            stack: this.originalError.stack,
          }
        : undefined,
    };
  }
}
