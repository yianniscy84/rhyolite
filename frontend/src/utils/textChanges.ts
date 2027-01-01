export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

function commonPrefixLength(a: string, b: string): number {
  const limit = Math.min(a.length, b.length);
  let i = 0;
  while (i < limit && a[i] === b[i]) i += 1;
  return i;
}

function commonSuffixLength(a: string, b: string, prefix: number): number {
  const limit = Math.min(a.length, b.length) - prefix;
  let i = 0;
  while (i < limit && a[a.length - 1 - i] === b[b.length - 1 - i]) i += 1;
  return i;
}

function fallbackLineChange(a: string, b: string): TextChange[] {
  const prefix = commonPrefixLength(a, b);
  const suffix = commonSuffixLength(a, b, prefix);
  return [
    {
      from: prefix,
      to: a.length - suffix,
      insert: b.slice(prefix, b.length - suffix),
    },
  ];
}

function diffLineChars(a: string, b: string): TextChange[] {
  if (a === b) return [];
  const n = a.length;
  const m = b.length;
  if (n * m > 1_000_000) return fallbackLineChange(a, b);

  // dp[i][j] is the longest common subsequence length of a[i:] and b[j:].
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] =
        a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const ops: Array<{ type: 'eq' | 'del' | 'ins'; ch: string }> = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      ops.push({ type: 'eq', ch: a[i] });
      i += 1;
      j += 1;
    } else if (i < n && (j === m || dp[i + 1][j] >= dp[i][j + 1])) {
      ops.push({ type: 'del', ch: a[i] });
      i += 1;
    } else {
      ops.push({ type: 'ins', ch: b[j] });
      j += 1;
    }
  }

  const changes: TextChange[] = [];
  let oldPos = 0;
  let k = 0;
  while (k < ops.length) {
    if (ops[k].type === 'eq') {
      oldPos += 1;
      k += 1;
      continue;
    }
    const from = oldPos;
    let insert = '';
    while (k < ops.length && ops[k].type !== 'eq') {
      if (ops[k].type === 'del') {
        oldPos += 1;
      } else {
        insert += ops[k].ch;
      }
      k += 1;
    }
    changes.push({ from, to: oldPos, insert });
  }
  return changes;
}

/**
 * Build minimal CodeMirror-style changes from `before` to `after`.
 * When the line count is unchanged (for example, table auto-formatting),
 * each changed line is diffed by character so cursor mapping stays precise.
 */
export function computeTextChanges(before: string, after: string): TextChange[] {
  if (before === after) return [];
  const beforeLines = before.split('\n');
  const afterLines = after.split('\n');
  if (beforeLines.length !== afterLines.length) {
    const prefix = commonPrefixLength(before, after);
    const suffix = commonSuffixLength(before, after, prefix);
    return [
      {
        from: prefix,
        to: before.length - suffix,
        insert: after.slice(prefix, after.length - suffix),
      },
    ];
  }

  const changes: TextChange[] = [];
  let lineStart = 0;
  for (let lineIndex = 0; lineIndex < beforeLines.length; lineIndex += 1) {
    const oldLine = beforeLines[lineIndex];
    const newLine = afterLines[lineIndex];
    if (oldLine !== newLine) {
      for (const change of diffLineChars(oldLine, newLine)) {
        changes.push({
          from: lineStart + change.from,
          to: lineStart + change.to,
          insert: change.insert,
        });
      }
    }
    lineStart += oldLine.length + 1;
  }
  return changes;
}
