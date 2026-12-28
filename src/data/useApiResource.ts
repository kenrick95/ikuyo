import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { get } from './apiClient';

// Key the caller by URL so a new resource starts without the previous data.
export function useApiResource<T>(
  path: string,
  load: (path: string) => Promise<T> = get,
) {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const generation = useRef(0);
  const mounted = useRef(false);
  const reload = useCallback(() => {
    if (!mounted.current) return;
    const request = ++generation.current;
    setLoading(true);
    setError(undefined);
    void load(path)
      .then((result) => {
        if (generation.current === request) setData(result);
      })
      .catch((reason: unknown) => {
        if (generation.current === request) {
          setData(undefined);
          setError(String(reason));
        }
      })
      .finally(() => {
        if (generation.current === request) setLoading(false);
      });
  }, [path, load]);
  useEffect(() => {
    mounted.current = true;
    reload();
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, [reload]);
  return useMemo(
    () => ({
      data,
      setData,
      loading,
      error,
      setError,
      generation,
      reload,
    }),
    [data, loading, error, reload],
  );
}
