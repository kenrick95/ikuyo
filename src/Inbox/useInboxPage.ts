import { useCallback, useEffect, useRef, useState } from 'react';
import { useBoundStore } from '../data/store';
import {
  getInbox,
  type InboxPage,
  type InboxView,
  type TaskReminderEntry,
} from './api';

const inboxUpdates = new EventTarget();

export function refreshInboxPages() {
  inboxUpdates.dispatchEvent(new Event('refresh'));
}

export function inboxEntryKey(item: TaskReminderEntry) {
  return item.dismissalId === null ? item.taskId : String(item.dismissalId);
}

export function useInboxPage(view: InboxView, limit: number) {
  const publishToast = useBoundStore((state) => state.publishToast);
  const [page, setPage] = useState<InboxPage>();
  const [loading, setLoading] = useState(true);
  const request = useRef<{
    controller: AbortController;
    removedKeys: Set<string>;
  } | null>(null);
  const loadedPages = useRef(1);

  const load = useCallback(
    async (cursor: string | null = null) => {
      request.current?.controller.abort();
      const controller = new AbortController();
      const removedKeys = new Set<string>();
      request.current = { controller, removedKeys };
      setLoading(true);
      try {
        // A refresh rebuilds the loaded range using fresh cursors.
        const pageCount = cursor === null ? loadedPages.current : 1;
        const entries = new Map<string, TaskReminderEntry>();
        let nextCursor = cursor;
        for (let index = 0; index < pageCount; index += 1) {
          const result = await getInbox(
            view,
            limit,
            nextCursor,
            controller.signal,
          );
          if (controller.signal.aborted) return;
          for (const item of result.items)
            entries.set(inboxEntryKey(item), item);
          nextCursor = result.nextCursor;
          if (!nextCursor) break;
        }
        if (cursor !== null) loadedPages.current += 1;
        for (const key of removedKeys) entries.delete(key);
        setPage((previous) => {
          if (!previous || cursor === null)
            return { items: [...entries.values()], nextCursor };
          const merged = new Map(
            previous.items.map((item) => [inboxEntryKey(item), item]),
          );
          for (const [key, item] of entries) merged.set(key, item);
          return { items: [...merged.values()], nextCursor };
        });
      } catch {
        if (!controller.signal.aborted) {
          publishToast({
            root: {},
            title: { children: 'Could not load Inbox reminders' },
            close: {},
          });
        }
      } finally {
        if (!controller.signal.aborted) {
          request.current = null;
          setLoading(false);
        }
      }
    },
    [view, limit, publishToast],
  );

  useEffect(() => {
    const refresh = () => void load();
    refresh();
    inboxUpdates.addEventListener('refresh', refresh);
    return () => {
      inboxUpdates.removeEventListener('refresh', refresh);
      request.current?.controller.abort();
    };
  }, [load]);

  const remove = useCallback((item: TaskReminderEntry) => {
    const key = inboxEntryKey(item);
    request.current?.removedKeys.add(key);
    setPage(
      (previous) =>
        previous && {
          ...previous,
          items: previous.items.filter((entry) => inboxEntryKey(entry) !== key),
        },
    );
  }, []);

  return {
    page,
    loading,
    load,
    remove,
  };
}
