import { useEffect, useMemo, useState } from 'react';
import { FileCodeIcon, FolderIcon } from './Icons.jsx';

const AUTO_EXPAND_LIMIT = 150;

/**
 * Formats byte size into a readable string for the file explorer.
 */
const formatFileSize = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};

/**
 * Converts a sorted flat list of file entries into a nested folder/file tree structure
 * in O(N log N) time using Map-based folder lookups.
 */
const buildFileTree = (files) => {
  const root = {
    name: '',
    path: '',
    type: 'folder',
    children: [],
    folderMap: new Map(),
  };

  for (const file of files) {
    const parts = file.path.split('/');
    let current = root;

    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const currentPath = parts.slice(0, i + 1).join('/');

      if (isLast) {
        current.children.push({
          type: 'file',
          name: part,
          path: file.path,
          file,
        });
      } else {
        let folder = current.folderMap.get(part);
        if (!folder) {
          folder = {
            type: 'folder',
            name: part,
            path: currentPath,
            children: [],
            folderMap: new Map(),
          };
          current.folderMap.set(part, folder);
          current.children.push(folder);
        }
        current = folder;
      }
    }
  }

  const sortNodes = (nodes) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === 'folder' ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.type === 'folder') {
        delete node.folderMap;
        sortNodes(node.children);
      }
    }
  };

  sortNodes(root.children);
  return root.children;
};

function TreeNode({
  node,
  depth,
  selectedPath,
  expandedFolders,
  forceExpand,
  onToggleFolder,
  onSelectFile,
}) {
  if (node.type === 'folder') {
    const isExpanded = forceExpand || expandedFolders.has(node.path);

    return (
      <li className="tree-item">
        <button
          type="button"
          className="tree-folder-btn"
          style={{ paddingLeft: `${0.6 + depth * 0.85}rem` }}
          onClick={() => onToggleFolder(node.path)}
          aria-expanded={isExpanded}
        >
          <span className="tree-chevron" aria-hidden="true">
            {isExpanded ? '▾' : '▸'}
          </span>
          <FolderIcon open={isExpanded} className="icon-svg icon-folder" />
          <span className="tree-folder-name">{node.name}</span>
        </button>

        {isExpanded ? (
          <ul className="tree-list">
            {node.children.map((child) => (
              <TreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                selectedPath={selectedPath}
                expandedFolders={expandedFolders}
                forceExpand={forceExpand}
                onToggleFolder={onToggleFolder}
                onSelectFile={onSelectFile}
              />
            ))}
          </ul>
        ) : null}
      </li>
    );
  }

  const isSelected = selectedPath === node.path;
  const extLabel = node.file.extension.replace('.', '').toUpperCase();

  return (
    <li className="tree-item">
      <button
        type="button"
        className={`tree-file-btn ${isSelected ? 'is-selected' : ''}`}
        style={{ paddingLeft: `${0.8 + depth * 0.85}rem` }}
        onClick={() => onSelectFile(node.file)}
        title={node.path}
      >
        <FileCodeIcon className="icon-svg icon-file" />
        <span className="tree-file-name">{node.name}</span>
        <span className={`ext-badge ext-${extLabel.toLowerCase()}`}>
          {extLabel}
        </span>
        <span className="tree-file-size">
          {node.file.isTooLarge ? '>500 KB' : formatFileSize(node.file.size)}
        </span>
      </button>
    </li>
  );
}

/**
 * Interactive collapsible IDE file explorer for supported JS/TS repository files.
 */
function FileExplorer({ files, selectedPath, onSelectFile }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedFolders, setExpandedFolders] = useState(() => new Set());

  const filteredFiles = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return files;
    return files.filter((file) => file.path.toLowerCase().includes(query));
  }, [files, searchQuery]);

  const treeNodes = useMemo(() => buildFileTree(filteredFiles), [filteredFiles]);
  const hasSearch = Boolean(searchQuery.trim());
  const shouldAutoExpand = hasSearch && filteredFiles.length <= AUTO_EXPAND_LIMIT;

  useEffect(() => {
    const topFolders = new Set();
    for (const file of files) {
      const firstSlash = file.path.indexOf('/');
      if (firstSlash !== -1) {
        topFolders.add(file.path.slice(0, firstSlash));
      }
    }
    setExpandedFolders(topFolders);
    setSearchQuery('');
  }, [files]);

  const toggleFolder = (folderPath) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  };

  return (
    <aside className="ide-panel explorer-panel" aria-labelledby="explorer-heading">
      <div className="panel-header-bar">
        <h3 id="explorer-heading">Explorer</h3>
        <span className="tag">{filteredFiles.length}</span>
      </div>

      {files.length > 0 ? (
        <div className="explorer-search-wrap">
          <label htmlFor="file-filter-input" className="sr-only">
            Filter source files
          </label>
          <input
            id="file-filter-input"
            type="search"
            className="explorer-search"
            placeholder="Filter files by path..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
          {hasSearch && !shouldAutoExpand ? (
            <p className="explorer-hint">
              Over {AUTO_EXPAND_LIMIT} matches — refine filter to auto-expand folders.
            </p>
          ) : null}
        </div>
      ) : null}

      {files.length === 0 ? (
        <div className="empty-box">
          No supported <code>.js</code>, <code>.jsx</code>, <code>.ts</code>, or{' '}
          <code>.tsx</code> files were found in this repository.
        </div>
      ) : filteredFiles.length === 0 ? (
        <div className="empty-box">
          No files match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="tree-scroll">
          <ul className="tree-list">
            {treeNodes.map((node) => (
              <TreeNode
                key={node.path}
                node={node}
                depth={0}
                selectedPath={selectedPath}
                expandedFolders={expandedFolders}
                forceExpand={shouldAutoExpand}
                onToggleFolder={toggleFolder}
                onSelectFile={onSelectFile}
              />
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}

export default FileExplorer;
