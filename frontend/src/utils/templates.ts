export interface TemplateContext {
  title?: string;
  folder?: string;
  date?: string;
  time?: string;
  prompts?: Record<string, string>;
}

const PROMPT_RE = /\{\{\s*prompt:([^}]+?)\s*\}\}/gi;

export function formatLocalTime(now = new Date()): string {
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatLocalDate(now = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** Extract unique `{{prompt:Label}}` variable names in appearance order. */
export function extractPromptVariables(template: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const match of template.matchAll(PROMPT_RE)) {
    const name = match[1]?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(name);
    }
  }
  return result;
}

/** Render built-in and prompt variables inside a Markdown template string. */
export function renderTemplate(template: string, ctx: TemplateContext = {}): string {
  const now = new Date();
  const date = ctx.date ?? formatLocalDate(now);
  const time = ctx.time ?? formatLocalTime(now);
  const title = ctx.title ?? '';
  const folder = ctx.folder ?? '';
  const prompts = ctx.prompts ?? {};

  const promptLookup = new Map<string, string>();
  for (const [k, v] of Object.entries(prompts)) {
    promptLookup.set(k.trim().toLowerCase(), v);
  }

  return template
    .replace(/\{\{\s*date\s*\}\}/gi, date)
    .replace(/\{\{\s*time\s*\}\}/gi, time)
    .replace(/\{\{\s*title\s*\}\}/gi, title)
    .replace(/\{\{\s*folder\s*\}\}/gi, folder)
    .replace(PROMPT_RE, (_full, rawName: string) => {
      const key = rawName.trim().toLowerCase();
      return promptLookup.get(key) ?? '';
    });
}
