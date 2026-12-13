import { parse } from '@babel/parser';
import path from 'node:path';

const EXTENSION_PLUGINS = {
  '.js': ['jsx'],
  '.jsx': ['jsx'],
  '.ts': ['typescript'],
  '.tsx': ['typescript', 'jsx'],
};

/**
 * Selects Babel parser plugins based on file extension.
 * Notably keeps JSX disabled on .ts files so <Type> assertions parse cleanly.
 */
export const getBabelPluginsForFile = (filePath = '') => {
  const ext = path.posix.extname(filePath.toLowerCase());
  return EXTENSION_PLUGINS[ext] || ['jsx'];
};

/**
 * Extracts a static string specifier from a StringLiteral or expression-free TemplateLiteral.
 */
const extractStaticSpecifier = (node) => {
  if (!node) return null;
  if (node.type === 'StringLiteral') {
    return node.value;
  }
  if (
    node.type === 'TemplateLiteral' &&
    node.expressions.length === 0 &&
    node.quasis.length === 1
  ) {
    return node.quasis[0].value.cooked ?? node.quasis[0].value.raw;
  }
  return null;
};

/**
 * Extracts exported symbol names from an ExportNamedDeclaration node.
 */
const extractNamedExportNames = (node) => {
  const names = [];

  if (Array.isArray(node.specifiers)) {
    for (const spec of node.specifiers) {
      const exportedName = spec.exported?.name || spec.exported?.value;
      if (exportedName) names.push(exportedName);
    }
  }

  const decl = node.declaration;
  if (!decl) return names;

  if (decl.id?.name) {
    names.push(decl.id.name);
  } else if (decl.type === 'VariableDeclaration' && Array.isArray(decl.declarations)) {
    for (const declarator of decl.declarations) {
      if (declarator.id?.type === 'Identifier') {
        names.push(declarator.id.name);
      } else if (declarator.id?.type === 'ObjectPattern') {
        for (const prop of declarator.id.properties || []) {
          if (prop.value?.type === 'Identifier') {
            names.push(prop.value.name);
          } else if (prop.key?.type === 'Identifier') {
            names.push(prop.key.name);
          }
        }
      } else if (declarator.id?.type === 'ArrayPattern') {
        for (const elem of declarator.id.elements || []) {
          if (elem?.type === 'Identifier') {
            names.push(elem.name);
          }
        }
      }
    }
  }

  return names;
};

const SKIP_AST_KEYS = new Set([
  'loc',
  'start',
  'end',
  'extra',
  'comments',
  'leadingComments',
  'trailingComments',
  'innerComments',
  'errors',
]);

/**
 * Recursively walks a Babel AST node without external traversal packages,
 * collecting static import/re-export/require/dynamic-import dependencies and exports.
 */
const walkAst = (node, visit) => {
  if (!node || typeof node !== 'object') {
    return;
  }

  visit(node);

  for (const key of Object.keys(node)) {
    if (SKIP_AST_KEYS.has(key)) continue;
    const child = node[key];

    if (Array.isArray(child)) {
      for (const item of child) {
        if (item && typeof item.type === 'string') {
          walkAst(item, visit);
        }
      }
    } else if (child && typeof child.type === 'string') {
      walkAst(child, visit);
    }
  }
};

/**
 * Formats Babel syntax errors consistently whether thrown or attached via errorRecovery.
 */
const formatParseError = (err) => ({
  message: err?.message || 'Syntax error while parsing file.',
  line: err?.loc?.line ?? null,
  column: err?.loc?.column ?? null,
});

/**
 * Parses a single JS/JSX/TS/TSX source file using @babel/parser and extracts:
 * - imports: static ES imports, re-exports, CommonJS require(), and static dynamic import()
 * - uniqueSpecifiers: deduplicated dependency specifiers for Phase 3.2 path resolution
 * - exports: default, named, and re-export declarations
 * - parseSuccess / parseErrors: safe diagnostics if the file has syntax issues
 */
export const extractFileDependencies = (sourceCode, filePath = 'unknown.js') => {
  const extension = path.posix.extname(filePath.toLowerCase()) || '.js';
  const plugins = getBabelPluginsForFile(filePath);

  if (typeof sourceCode !== 'string') {
    return {
      filePath,
      extension,
      imports: [],
      uniqueSpecifiers: [],
      exports: [],
      skippedDynamicCount: 0,
      parseSuccess: false,
      parseErrors: [{ message: 'Source code must be a string.', line: null, column: null }],
    };
  }

  let ast;
  try {
    ast = parse(sourceCode, {
      sourceType: 'unambiguous',
      errorRecovery: true,
      plugins,
    });
  } catch (err) {
    return {
      filePath,
      extension,
      imports: [],
      uniqueSpecifiers: [],
      exports: [],
      skippedDynamicCount: 0,
      parseSuccess: false,
      parseErrors: [formatParseError(err)],
    };
  }

  const imports = [];
  const exports = [];
  let skippedDynamicCount = 0;

  walkAst(ast.program, (node) => {
    const line = node.loc?.start?.line ?? null;

    switch (node.type) {
      case 'ImportDeclaration': {
        if (node.source?.value !== undefined) {
          imports.push({
            specifier: node.source.value,
            kind: 'esm-import',
            importKind: node.importKind || 'value',
            line,
          });
        }
        break;
      }

      case 'ExportNamedDeclaration': {
        const names = extractNamedExportNames(node);
        if (node.source?.value !== undefined) {
          imports.push({
            specifier: node.source.value,
            kind: 're-export',
            importKind: node.exportKind || 'value',
            line,
          });
        }
        if (names.length > 0 || node.source) {
          exports.push({
            kind: node.source ? 're-export' : 'named',
            names,
            ...(node.source ? { source: node.source.value } : {}),
            line,
          });
        }
        break;
      }

      case 'ExportAllDeclaration': {
        if (node.source?.value !== undefined) {
          imports.push({
            specifier: node.source.value,
            kind: 're-export',
            importKind: node.exportKind || 'value',
            line,
          });
          exports.push({
            kind: 'all',
            names: node.exported ? [node.exported.name] : ['*'],
            source: node.source.value,
            line,
          });
        }
        break;
      }

      case 'ExportDefaultDeclaration': {
        exports.push({
          kind: 'default',
          names: [node.declaration?.id?.name || 'default'],
          line,
        });
        break;
      }

      case 'TSImportEqualsDeclaration': {
        if (
          node.moduleReference?.type === 'TSExternalModuleReference' &&
          node.moduleReference.expression?.value !== undefined
        ) {
          imports.push({
            specifier: node.moduleReference.expression.value,
            kind: 'ts-import-equals',
            importKind: node.importKind || 'value',
            line,
          });
        }
        break;
      }

      case 'ImportExpression': {
        const specifier = extractStaticSpecifier(node.source);
        if (specifier !== null) {
          imports.push({
            specifier,
            kind: 'dynamic-import',
            importKind: 'value',
            line,
          });
        } else {
          skippedDynamicCount += 1;
        }
        break;
      }

      case 'CallExpression': {
        if (
          node.callee?.type === 'Identifier' &&
          node.callee.name === 'require' &&
          node.arguments.length > 0
        ) {
          const specifier = extractStaticSpecifier(node.arguments[0]);
          if (specifier !== null) {
            imports.push({
              specifier,
              kind: 'commonjs-require',
              importKind: 'value',
              line,
            });
          } else {
            skippedDynamicCount += 1;
          }
        } else if (node.callee?.type === 'Import' && node.arguments.length > 0) {
          const specifier = extractStaticSpecifier(node.arguments[0]);
          if (specifier !== null) {
            imports.push({
              specifier,
              kind: 'dynamic-import',
              importKind: 'value',
              line,
            });
          } else {
            skippedDynamicCount += 1;
          }
        }
        break;
      }

      default:
        break;
    }
  });

  const parseErrors = Array.isArray(ast.errors)
    ? ast.errors.map(formatParseError)
    : [];

  const uniqueSpecifiers = [...new Set(imports.map((item) => item.specifier))];

  return {
    filePath,
    extension,
    imports,
    uniqueSpecifiers,
    exports,
    skippedDynamicCount,
    parseSuccess: parseErrors.length === 0,
    parseErrors,
  };
};
