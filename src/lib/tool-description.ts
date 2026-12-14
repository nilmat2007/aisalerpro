/**
 * Pure helpers for parsing and summarizing tool descriptions across
 * SSR metadata (`generateMetadata`), OG images, and `ToolGuideClient`.
 */

export interface StructuredToolDescription {
  lead: string;
  bullets: string[];
}

/**
 * Extracts ONLY the first non-empty line of a tool description for `<meta name="description">`
 * and `og:description`, stripping leading bullet markers (`- `, `• `, `✓ `, `* `) and newlines,
 * and truncating cleanly to `maxLength` characters (default ~155).
 */
export function summarizeToolMetaDescription(
  raw?: string | null,
  fallbackName?: string,
  maxLength = 155
): string {
  const text = String(raw || '').trim();
  if (!text) {
    const fallback = `${fallbackName || 'เครื่องมือ AI'} — ใช้งานบน Google Flow พร้อมคู่มือทีละขั้นตอนและอัปเดตฟรีตลอดชีพจาก PUP PAP AI`;
    return fallback.length > maxLength
      ? `${fallback.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`
      : fallback;
  }

  const firstNonEmptyLine =
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) || '';

  const singleLine = firstNonEmptyLine
    .replace(/^[-•✓✔*]+\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!singleLine) {
    return summarizeToolMetaDescription('', fallbackName, maxLength);
  }

  if (singleLine.length <= maxLength) {
    return singleLine;
  }

  return `${singleLine.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

/**
 * Parses a tool description into a 1-line lead sentence plus 0..5 bullet items.
 * - Multi-line descriptions (`lead\n- bullet 1\n- bullet 2`) -> lead + bullets
 * - Legacy single-paragraph descriptions joined by ` + ` / ` • ` / ` | ` -> lead + bullets
 * - Plain single-paragraph descriptions -> `{ lead, bullets: [] }` (clean single `<p>` fallback)
 */
export function parseStructuredDescription(
  rawDescription?: string | null
): StructuredToolDescription {
  const text = String(rawDescription || '').trim();
  if (!text) return { lead: '', bullets: [] };

  // Case 1: Multi-line structured description (with optional `- `, `• `, `✓ `, `* ` bullets)
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length > 1) {
    const leadLines: string[] = [];
    const bullets: string[] = [];
    for (const line of lines) {
      if (/^[-•✓✔*]\s*/.test(line)) {
        const cleaned = line.replace(/^[-•✓✔*]\s*/, '').trim();
        if (cleaned) bullets.push(cleaned);
      } else if (bullets.length === 0 && leadLines.length === 0) {
        leadLines.push(line);
      } else {
        bullets.push(line);
      }
    }
    return {
      lead: leadLines.join(' ').trim() || bullets.shift() || '',
      bullets: bullets.slice(0, 5),
    };
  }

  // Case 2: Legacy single-paragraph description joined by " + " or " • " or " | "
  const parts = text
    .split(/\s+[+•|]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    return {
      lead: parts[0],
      bullets: parts.slice(1, 6),
    };
  }

  // Case 3: Plain single-paragraph fallback (no bullets)
  return { lead: text, bullets: [] };
}
