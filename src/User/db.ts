import { patchMutation, putMutation } from '../data/apiClient';

export type DbUser = {
  id: string;
  role?: 'user' | 'admin';
  handle: string;
  email: string | undefined;
  emailAddressVerified?: boolean;
  createdAt: number;
  lastUpdatedAt: number;
  activated: boolean;
  lastLoginAt: number | undefined;
  preferredRegion?: string;
  preferredCurrency?: string;
  preferredTimeZone?: string;
  experimentalFeatures?: boolean;
  reminderEmailsEnabled?: boolean;
};

export async function dbUpdateUserPreferences({
  region,
  currency,
  timeZone,
  experimentalFeatures,
  reminderEmailsEnabled,
}: {
  id?: string;
  region?: string;
  currency?: string;
  timeZone?: string;
  experimentalFeatures?: boolean;
  reminderEmailsEnabled?: boolean;
}) {
  return putMutation(`/api/users/me/preferences`, {
    region,
    currency,
    timeZone,
    experimentalFeatures,
    reminderEmailsEnabled,
  });
}

export async function dbUpdateUser({
  id: _userId,
  email,
  handle,
}: {
  id?: string;
  email?: string | undefined;
  handle?: string;
  activated?: boolean;
  defaultUserNamespaceId?: string;
  lastLoginAt?: number | undefined;
}) {
  return patchMutation<{ id: string }>(`/api/users/me`, { email, handle });
}
