import { config } from "./config";

export type Level = "info" | "warn" | "error";
type Fields = Record<string, unknown>;

const plain = (value: unknown) =>
  typeof value === "bigint" ? value.toString() : typeof value === "string" ? value : JSON.stringify(value, jsonSafe);
const jsonSafe = (_: string, value: unknown) => (typeof value === "bigint" ? value.toString() : value);

/** One line per event: `time level event key=value ...`, or one JSON object with LOG_FORMAT=json. */
export function log(level: Level, event: string, fields: Fields = {}) {
  const time = new Date().toISOString();
  const line =
    config.logFormat === "json"
      ? JSON.stringify({ time, level, event, ...fields }, jsonSafe)
      : [time, level.toUpperCase().padEnd(5), event, ...Object.entries(fields).map(([k, v]) => `${k}=${plain(v)}`)].join(" ");
  (level === "error" ? console.error : console.log)(line);
}

/** The first line of an error, for logs. */
export const reason = (e: unknown) => String(e instanceof Error ? e.message : e).split("\n")[0];
