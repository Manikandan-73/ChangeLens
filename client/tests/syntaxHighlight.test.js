import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { tokenizeCodeLine } from '../src/utils/syntaxHighlight.js';

describe('tokenizeCodeLine', () => {
  it('tokenizes keywords, strings, comments, numbers, and PascalCase identifiers', () => {
    const line = "import React from 'react'; const count = 42; // init";
    const tokens = tokenizeCodeLine(line);

    assert.equal(
      tokens.map((t) => t.text).join(''),
      line
    );
    assert.ok(tokens.some((t) => t.type === 'keyword' && t.text === 'import'));
    assert.ok(tokens.some((t) => t.type === 'type' && t.text === 'React'));
    assert.ok(tokens.some((t) => t.type === 'string' && t.text === "'react'"));
    assert.ok(tokens.some((t) => t.type === 'number' && t.text === '42'));
    assert.ok(tokens.some((t) => t.type === 'comment' && t.text === '// init'));
  });

  it('handles empty lines and escaped quotes safely', () => {
    assert.deepEqual(tokenizeCodeLine(''), [{ type: 'plain', text: ' ' }]);
    const escaped = 'const msg = "hello \\"world\\"";';
    const tokens = tokenizeCodeLine(escaped);
    assert.ok(
      tokens.some((t) => t.type === 'string' && t.text === '"hello \\"world\\""')
    );
  });
});
