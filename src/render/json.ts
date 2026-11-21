import { CONFIG } from "../config/load.js";

/** Pretty-printed JSON, indented as set in `render.jsonIndent`. */
export function renderJson(value: unknown, indent: number = CONFIG.render.jsonIndent): string {
  return JSON.stringify(value, null, indent);
}
