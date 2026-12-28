import { DotsHorizontalIcon, DownloadIcon } from '@radix-ui/react-icons';
import { Button, DropdownMenu, Flex, IconButton, Text } from '@radix-ui/themes';
import { memo, useCallback, useState } from 'react';
import { deleteMutation, downloadFile } from '../data/apiClient';
import { canWrite } from '../data/backendConfig';

export type Attachment = {
  id: string;
  name: string;
  size: number;
  canDelete?: boolean;
};

export const AttachmentRow = memo(function AttachmentRow({
  file,
  base,
  onDeleted,
  admin = false,
}: {
  file: Attachment;
  base: string;
  onDeleted: () => void;
  admin?: boolean;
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

  return (
    <div>
      <Flex align="center" gap="2">
        <Button
          type="button"
          variant="ghost"
          size="2"
          disabled={busy}
          onClick={download}
          aria-label={`Download ${file.name}`}
          style={{ minWidth: 0, height: 'auto', textAlign: 'left' }}
        >
          <DownloadIcon style={{ flexShrink: 0 }} />
          <span style={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
            {file.name}
          </span>
        </Button>
        <Text size="1" color="gray" style={{ whiteSpace: 'nowrap' }}>
          {file.size >= 1048576
            ? `${(file.size / 1048576).toFixed(1)} MiB`
            : `${Math.ceil(file.size / 1024)} KiB`}
        </Text>
        <Flex ml="auto">
          {admin ? (
            <Button
              size="1"
              variant="soft"
              color="red"
              disabled={busy || !canWrite}
              onClick={remove}
            >
              Delete file
            </Button>
          ) : (
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                <IconButton
                  type="button"
                  variant="ghost"
                  color="gray"
                  disabled={busy}
                  aria-label={`Actions for ${file.name}`}
                >
                  <DotsHorizontalIcon />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content>
                <DropdownMenu.Item asChild>
                  <a
                    href={`mailto:contact@kenrick95.org?subject=Ikuyo%20attachment%20report%20${file.id}`}
                  >
                    Report by email
                  </a>
                </DropdownMenu.Item>
                {file.canDelete && canWrite && (
                  <DropdownMenu.Item color="red" onSelect={remove}>
                    Delete file
                  </DropdownMenu.Item>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          )}
        </Flex>
      </Flex>
      {error && (
        <Text size="2" color="red" role="alert">
          {error}
        </Text>
      )}
    </div>
  );
});
