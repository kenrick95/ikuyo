import { useState } from 'react';
import { ApiError, type CursorPage, get } from '../data/apiClient';
import { useApiResource as useAdminResource } from '../data/useApiResource';

export { useAdminResource };

export type AdminUser = {
  id: string;
  handle: string;
  email: string | null;
  role: 'user' | 'admin';
  deletedAt: string | null;
};
export type AdminTrip = {
  id: string;
  title: string;
  archivedAt: number | null;
  deletedAt: string | null;
};
export type AdminContent = {
  entity: string;
  id: string;
  label: string;
  deletedAt: string | null;
};
export type AdminAuditEvent = {
  id: number;
  actorHandle: string;
  tripId: string | null;
  targetType: string;
  targetId: string | null;
  action: string;
  details: { fields: string[]; submittedFields?: string[] };
  createdAt: number;
};

export function useAdminPage<T>(path: string) {
  const resource = useAdminResource<CursorPage<T>>(path);
  const [loadingMore, setLoadingMore] = useState(false);
  async function loadMore() {
    if (!resource.data?.nextCursor || resource.loading || loadingMore) return;
    const request = resource.generation.current;
    setLoadingMore(true);
    resource.setError(undefined);
    try {
      const separator = path.includes('?') ? '&' : '?';
      const page = await get<CursorPage<T>>(
        `${path}${separator}cursor=${encodeURIComponent(resource.data.nextCursor)}`,
      );
      if (request === resource.generation.current) {
        resource.setData((previous) => ({
          ...page,
          data: [...(previous?.data ?? []), ...page.data],
        }));
      }
    } catch (reason) {
      if (request === resource.generation.current) {
        if (
          reason instanceof ApiError &&
          [401, 403, 404].includes(reason.status)
        ) {
          resource.setData(undefined);
        }
        resource.setError(String(reason));
      }
    } finally {
      setLoadingMore(false);
    }
  }
  return { ...resource, loadingMore, loadMore };
}
