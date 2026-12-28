import { FileIcon, PlusIcon } from '@radix-ui/react-icons';
import { Button, Flex, Heading, Text } from '@radix-ui/themes';
import { useRef, useState } from 'react';
import { uploadFile } from '../data/apiClient';
import { canWrite } from '../data/backendConfig';
import { useApiResource } from '../data/useApiResource';
import type { TripSliceTrip } from '../Trip/store/types';
import type { DbUser } from '../User/db';
import { TripUserRole } from '../User/TripUserRole';
import { type Attachment, AttachmentRow } from './AttachmentRow';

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
  const [open, setOpen] = useState(false);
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
    <Flex direction="column" gap="2" align="start">
      {comment ? (
        <Button
          type="button"
          color="gray"
          size="1"
          variant="ghost"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <FileIcon />
          Files
        </Button>
      ) : (
        <Heading as="h2" size="4">
          Attachments
        </Heading>
      )}
      {(!comment || open) && (
        <FileList
          key={`${path}:${user.id}:${trip.currentUserRole}`}
          base={base}
          path={path}
          writable={writable}
        />
      )}
    </Flex>
  );
}

function FileList({
  base,
  path,
  writable,
}: {
  base: string;
  path: string;
  writable: boolean;
}) {
  const {
    data: files,
    error,
    setError,
    reload,
    loading,
  } = useApiResource<Attachment[]>(path);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function upload(file: File) {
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
  }
  return (
    <Flex direction="column" gap="2" width="100%">
      {files?.map((file) => (
        <AttachmentRow
          key={file.id}
          file={file}
          base={base}
          onDeleted={reload}
        />
      ))}
      {error && (
        <Text size="2" color="red" role="alert">
          {error}
        </Text>
      )}
      {!files ? (
        error ? (
          <Button type="button" variant="soft" size="1" onClick={reload}>
            Retry
          </Button>
        ) : (
          <Text size="1" color="gray" role="status">
            Loading files…
          </Text>
        )
      ) : writable && files.length < 3 ? (
        <Flex align="start" direction="column" gap="1">
          <input
            type="file"
            hidden
            ref={input}
            accept=".pdf,.jpg,.jpeg,.png"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />
          <Button
            type="button"
            variant="soft"
            size="1"
            disabled={busy || loading}
            onClick={() => input.current?.click()}
          >
            <PlusIcon />
            {busy ? 'Uploading…' : 'Attach file'}
          </Button>
          <Text size="1" color="gray">
            PDF, JPEG or PNG · 5 MiB each · 25 MiB per trip
          </Text>
          <Text size="1" color="gray">
            Shared with verified trip owners and editors. Admins can review
            files.
          </Text>
        </Flex>
      ) : (
        files.length === 0 && (
          <Text size="1" color="gray">
            No attachments
          </Text>
        )
      )}
    </Flex>
  );
}
