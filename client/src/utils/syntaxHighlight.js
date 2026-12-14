const JS_TS_KEYWORDS = new Set([
  'as',
  'async',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'from',
  'function',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'let',
  'new',
  'null',
  'of',
  'private',
  'protected',
  'public',
  'readonly',
  'return',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'type',
  'typeof',
  'undefined',
  'var',
  'void',
  'while',
  'yield',
]);

/**
 * Tokenizes a single line of JS/JSX/TS/TSX code into safe plain-text spans
 * for syntax highlighting without dangerouslySetInnerHTML or external packages.
 */
export const tokenizeCodeLine = (line) => {
  if (!line) {
    return [{ type: 'plain', text: ' ' }];
  }

  const tokens = [];
  let i = 0;

  const pushToken = (type, text) => {
    if (!text) return;
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === type) {
      prev.text += text;
    } else {
      tokens.push({ type, text });
    }
  };

  while (i < line.length) {
    const ch = line[i];
    const next = line[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      pushToken('comment', line.slice(i));
      break;
    }

    // Inline block comment on same line
    if (ch === '/' && next === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end !== -1) {
        pushToken('comment', line.slice(i, end + 2));
        i = end + 2;
      } else {
        pushToken('comment', line.slice(i));
        break;
      }
      continue;
    }

    // String or template literal
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === ch) {
          j += 1;
          break;
        }
        j += 1;
      }
      pushToken('string', line.slice(i, j));
      i = j;
      continue;
    }

    // Numeric literal
    if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z_$]/.test(line[i - 1]))) {
      let j = i + 1;
      while (j < line.length && /[0-9a-fA-FxXoObB._]/.test(line[j])) {
        j += 1;
      }
      pushToken('number', line.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers & keywords
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) {
        j += 1;
      }
      const word = line.slice(i, j);
      if (JS_TS_KEYWORDS.has(word)) {
        pushToken('keyword', word);
      } else if (/^[A-Z]/.test(word)) {
        pushToken('type', word);
      } else {
        pushToken('plain', word);
      }
      i = j;
      continue;
    }

    pushToken('plain', ch);
    i += 1;
  }

  return tokens;
};
