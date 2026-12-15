import type { Item } from '../types';
import { FileIndex } from '../indexer/file-index';

export function fileItems(index: FileIndex, query: string, limit: number): Item[] {
  return index.search(query, limit).map(({ entry, score }) => ({
    id: `file:${entry.path}`,
    category: 'file' as const,
    title: entry.name,
    subtitle: entry.path,
    action: { type: 'openPath' as const, path: entry.path },
    path: entry.path,
    isDir: entry.isDir,
    score,
  }));
}
