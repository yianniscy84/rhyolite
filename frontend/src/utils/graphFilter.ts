import type { GraphNode } from '../types';

export interface GraphFilterTerm {
  negated: boolean;
  kind: 'path' | 'tag' | 'text';
  value: string;
}

/**
 * Parse Obsidian-style graph filter query:
 *   -path:"99 - Meta"  path:Projects  tag:#project  -tag:archive  plain text
 */
export function parseGraphFilterQuery(query: string): GraphFilterTerm[] {
  const terms: GraphFilterTerm[] = [];
  const re = /(-)?(?:(path|tag):)?(?:"([^"]*)"|(\S+))/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(query)) !== null) {
    const negated = Boolean(match[1]);
    const rawKind = (match[2] ?? 'text').toLowerCase() as 'path' | 'tag' | 'text';
    const rawVal = (match[3] ?? match[4] ?? '').trim();
    if (!rawVal) continue;
    const value =
      rawKind === 'tag' ? rawVal.replace(/^#/, '').toLowerCase() : rawVal.toLowerCase();
    if (!value) continue;
    terms.push({ negated, kind: rawKind, value });
  }
  return terms;
}

export function nodeMatchesGraphFilter(node: GraphNode, terms: GraphFilterTerm[]): boolean {
  if (terms.length === 0) return true;
  const pathLower = node.id.toLowerCase();
  const titleLower = node.title.toLowerCase();
  const tagsLower = node.tags.map((t) => t.replace(/^#/, '').toLowerCase());

  for (const term of terms) {
    let matched = false;
    if (term.kind === 'path') {
      matched = pathLower.includes(term.value);
    } else if (term.kind === 'tag') {
      matched = tagsLower.some((t) => t === term.value || t.startsWith(`${term.value}/`));
    } else {
      matched = titleLower.includes(term.value) || pathLower.includes(term.value);
    }
    if (term.negated ? matched : !matched) return false;
  }
  return true;
}
