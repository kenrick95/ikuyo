import {
  Button,
  Flex,
  Heading,
  Popover,
  Spinner,
  Text,
} from '@radix-ui/themes';
import {
  type ChangeEvent,
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import { uploadFile } from '../data/apiClient';
import { canWrite } from '../data/backendConfig';
import { useApiResource } from '../data/useApiResource';
import type { TripSliceTrip } from '../Trip/store/types';
import type { DbUser } from '../User/db';
import { TripUserRole } from '../User/TripUserRole';
import { type Attachment, AttachmentRow } from './AttachmentRow';
import { loadCommentFiles } from './commentFiles';

export function Attachments({
  user,
  trip,
  kind,
  id,
  authorId,
}: {
  user?: DbUser;
  trip?: TripSliceTrip;
  kind: 'activities' | 'accommodations' | 'macroplans' | 'tasks' | 'comments';
  id?: string;
  authorId?: string;
}) {
  if (
    !user?.emailAddressVerified ||
    !trip?.isCurrentUserTripMember ||
    trip.currentUserRole === TripUserRole.Viewer ||
    !id
  )
    return null;
  const base = `/api/trips/${encodeURIComponent(trip.id)}/attachments`;
  const path = `${base}/${kind}/${encodeURIComponent(id)}`;
  const comment = kind === 'comments';
  const writable =
    canWrite && trip.archivedAt == null && (!comment || authorId === user.id);

  return (
    <FileList
      key={`${path}:${user.id}:${trip.currentUserRole}`}
      base={base}
      path={path}
      writable={writable}
      comment={comment}
    />
  );
}

function Paperclip() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m20.5 11.5-9 9a6 6 0 0 1-8.5-8.5l9.5-9.5a4 4 0 0 1 5.7 5.7L8.7 17.7a2 2 0 0 1-2.8-2.8l9-9" />
    </svg>
  );
}

const FileList = memo(function FileList({
  base,
  path,
  writable,
  comment,
}: {
  base: string;
  path: string;
  writable: boolean;
  comment: boolean;
}) {
  const {
    data: files,
    error,
    setError,
    reload,
    loading,
  } = useApiResource<Attachment[]>(
    path,
    comment ? loadCommentFiles : undefined,
  );
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const chooseFile = useCallback(() => input.current?.click(), []);
  const upload = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        setError('Choose a file up to 5 MiB.');
        return;
      }
      setBusy(true);
      setError(undefined);
      try {
        await uploadFile(path, file);
        reload();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Upload failed.');
      } finally {
        setBusy(false);
      }
    },
    [path, reload, setError],
  );
  const rows = useMemo(
    () =>
      files?.map((file) => (
        <AttachmentRow
          key={file.id}
          file={file}
          base={base}
          onDeleted={reload}
          compact={comment}
        />
      )),
    [files, base, reload, comment],
  );

  const hasFiles = Boolean(files?.length);
  const canAdd = writable && files && files.length < 3;
  if (!hasFiles && !canAdd && !error) return null;
  const heading = hasFiles && !comment;

  return (
    <Flex direction="column" gap="2" width="100%">
      {(heading || canAdd) && (
        <Flex align="center" justify="between">
          {heading && (
            <Heading as="h2" size="4">
              <Flex align="center" gap="2" asChild>
                <span>
                  <Paperclip />
                  Attachments
                </span>
              </Flex>
            </Heading>
          )}
          {canAdd && (
            <>
              <input
                type="file"
                hidden
                ref={input}
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={upload}
              />
              <Popover.Root>
                <Popover.Trigger>
                  <Button
                    type="button"
                    color="gray"
                    size="1"
                    variant={heading ? 'outline' : 'ghost'}
                    disabled={busy || loading}
                    aria-label={
                      comment
                        ? 'Attach file to comment'
                        : heading
                          ? 'Add attachment'
                          : undefined
                    }
                  >
                    {busy ? <Spinner /> : !heading && <Paperclip />}
                    {heading ? 'Add' : !comment && 'Attach file'}
                  </Button>
                </Popover.Trigger>
                <Popover.Content
                  size="2"
                  maxWidth="270px"
                  align={heading ? 'end' : 'start'}
                >
                  <Flex direction="column" gap="3" align="start">
                    <Text size="2">
                      Visible to verified owners and editors. Admins can review
                      files.
                    </Text>
                    <Popover.Close>
                      <Button
                        type="button"
                        color="gray"
                        variant="soft"
                        size="2"
                        onClick={chooseFile}
                      >
                        Choose PDF, JPEG or PNG
                      </Button>
                    </Popover.Close>
                  </Flex>
                </Popover.Content>
              </Popover.Root>
            </>
          )}
        </Flex>
      )}
      {rows}
      {error && (
        <Flex gap="2" align="center">
          <Text size="2" color="red" role="alert">
            {error}
          </Text>
          {!files && (
            <Button
              type="button"
              variant="ghost"
              color="gray"
              size="1"
              onClick={reload}
            >
              Retry
            </Button>
          )}
        </Flex>
      )}
    </Flex>
  );
});
