import { get } from '../data/apiClient';
import type { Attachment } from './AttachmentRow';

type CommentFile = Attachment & { parentId: string };
type Batch = { ids: Set<string>; files: Promise<CommentFile[]> };
const pending = new Map<string, Batch>();

// Combine comments mounted together. Never cache file metadata between renders.
export async function loadCommentFiles(path: string): Promise<Attachment[]> {
  const slash = path.lastIndexOf('/');
  const endpoint = path.slice(0, slash);
  const id = decodeURIComponent(path.slice(slash + 1));
  let batch = pending.get(endpoint);
  if (!batch) {
    const ids = new Set<string>();
    const files = Promise.resolve().then(() => {
      if (pending.get(endpoint)?.ids === ids) pending.delete(endpoint);
      const params = new URLSearchParams();
      for (const value of ids) params.append('ids[]', value);
      return get<CommentFile[]>(`${endpoint}?${params}`);
    });
    batch = { ids, files };
    pending.set(endpoint, batch);
  }
  batch.ids.add(id);
  if (batch.ids.size === 40) pending.delete(endpoint);
  return (await batch.files).filter((file) => file.parentId === id);
}
