import {
  DotsHorizontalIcon,
  DownloadIcon,
  FileTextIcon,
} from '@radix-ui/react-icons';
import { DropdownMenu, Flex, IconButton, Text } from '@radix-ui/themes';
import { memo, useCallback, useEffect, useState } from 'react';
import { Link } from 'wouter';
import { deleteMutation, downloadFile } from '../data/apiClient';
import { canWrite } from '../data/backendConfig';
import styles from './AttachmentRow.module.css';

export type Attachment = {
  id: string;
  name: string;
  createdAt: number;
  canDelete?: boolean;
};

export const AttachmentRow = memo(function AttachmentRow({
  file,
  base,
  onDeleted,
  adminTrip,
  uploader,
  compact = false,
}: {
  file: Attachment;
  base: string;
  onDeleted: () => void;
  adminTrip?: string;
  uploader?: string;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = `${base}/${file.id}`;
  const act = useCallback(
    async (remove: boolean) => {
      if (
        remove &&
        !window.confirm(`Permanently delete “${file.name}” for everyone?`)
      )
        return;
      setBusy(true);
      setError('');
      try {
        if (remove) {
          await deleteMutation(path);
          onDeleted();
        } else {
          const blob = await downloadFile(`${path}/download`);
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = file.name;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        }
      } catch (reason) {
        setError(
          reason instanceof Error ? reason.message : 'File unavailable.',
        );
      } finally {
        setBusy(false);
      }
    },
    [file.name, path, onDeleted],
  );
  const download = useCallback(() => void act(false), [act]);
  const remove = useCallback(() => void act(true), [act]);

  const [copied, setCopied] = useState(false);
  const copyId = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(file.id);
      setCopied(true);
      setError('');
    } catch {
      setError('Could not copy the file ID.');
    }
  }, [file.id]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const date = new Date(Number(file.createdAt));
  const format = file.name.split('.').pop()?.toUpperCase();

  return (
    <div>
      <Flex align="center" gap="3">
        <button
          type="button"
          className={styles.download}
          disabled={busy}
          onClick={download}
          aria-label={`Download ${file.name}`}
        >
          {compact ? (
            <FileTextIcon />
          ) : (
            <span className={styles.format}>{format}</span>
          )}
          <span>
            <Text as="span" size="2" weight="medium" className={styles.name}>
              {file.name}
            </Text>
            {!compact && (
              <Text
                as="span"
                style={{ display: 'block' }}
                size="1"
                color="gray"
                title={date.toLocaleString()}
              >
                {uploader ? `${uploader} · ` : 'Added '}
                {date.toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </Text>
            )}
          </span>
          {!compact && <DownloadIcon />}
        </button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <IconButton
              type="button"
              variant="ghost"
              size="2"
              color="gray"
              disabled={busy}
              aria-label={`Actions for ${file.name}`}
            >
              <DotsHorizontalIcon />
            </IconButton>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content color="gray">
            {adminTrip && (
              <DropdownMenu.Item asChild>
                <Link to={adminTrip}>View trip</Link>
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Item onSelect={copyId}>
              Copy file ID
            </DropdownMenu.Item>
            {(adminTrip || file.canDelete) && canWrite && (
              <DropdownMenu.Item color="red" onSelect={remove}>
                Delete file
              </DropdownMenu.Item>
            )}
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Flex>
      {copied && (
        <Text size="1" color="gray" role="status">
          File ID copied
        </Text>
      )}
      {error && (
        <Text size="2" color="red" role="alert">
          {error}
        </Text>
      )}
    </div>
  );
});
