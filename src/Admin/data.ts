import { useCallback, useMemo, useState } from 'react';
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
  const { data, loading, generation, setData, setError } = resource;
  const cursor = data?.nextCursor;
  const loadMore = useCallback(async () => {
    if (!cursor || loading || loadingMore) return;
    const request = generation.current;
    setLoadingMore(true);
    setError(undefined);
    try {
      const separator = path.includes('?') ? '&' : '?';
      const page = await get<CursorPage<T>>(
        `${path}${separator}cursor=${encodeURIComponent(cursor)}`,
      );
      if (request === generation.current) {
        setData((previous) => ({
          ...page,
          data: [...(previous?.data ?? []), ...page.data],
        }));
      }
    } catch (reason) {
      if (request === generation.current) {
        if (
          reason instanceof ApiError &&
          [401, 403, 404].includes(reason.status)
        ) {
          setData(undefined);
        }
        setError(String(reason));
      }
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loading, loadingMore, generation, path, setData, setError]);
  return useMemo(
    () => ({ ...resource, loadingMore, loadMore }),
    [resource, loadingMore, loadMore],
  );
}
