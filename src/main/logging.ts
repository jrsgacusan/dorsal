import log from "electron-log/main";

export const LOG_MAX_BYTES = 1048576;

export type LoggerLike = {
  transports: { file: { maxSize: number } };
  functions: Record<string, (...args: unknown[]) => void>;
  initialize?: () => void;
};

export function setupLogging(logger: LoggerLike = log as unknown as LoggerLike): LoggerLike {
  logger.transports.file.maxSize = LOG_MAX_BYTES;
  Object.assign(console, logger.functions);
  return logger;
}
