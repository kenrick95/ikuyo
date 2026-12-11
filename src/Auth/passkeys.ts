import { mutate, postMutation } from '../data/apiClient';

export const passkeysEndpoint = '/api/auth/passkeys';

export function supportsPasskeys() {
  return (
    window.isSecureContext &&
    typeof window.PublicKeyCredential === 'function' &&
    typeof navigator.credentials?.get === 'function' &&
    typeof navigator.credentials?.create === 'function'
  );
}

async function loadWebAuthnJson() {
  if (
    !PublicKeyCredential.parseRequestOptionsFromJSON ||
    !PublicKeyCredential.parseCreationOptionsFromJSON ||
    !PublicKeyCredential.prototype.toJSON
  ) {
    await import('webauthn-polyfills');
  }
}

export async function signInWithPasskey(email: string, signal: AbortSignal) {
  await loadWebAuthnJson();
  const options = await mutate<PublicKeyCredentialRequestOptionsJSON>(
    `${passkeysEndpoint}/login/options`,
    { method: 'POST', body: JSON.stringify({ email }), signal },
  );
  const credential = await navigator.credentials.get({
    publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options),
    signal,
  });
  if (!(credential instanceof PublicKeyCredential)) {
    throw new DOMException('No passkey was selected.', 'NotAllowedError');
  }
  await mutate(`${passkeysEndpoint}/login`, {
    method: 'POST',
    body: JSON.stringify({
      challenge: options.challenge,
      credential: JSON.stringify(credential.toJSON()),
    }),
    signal,
  });
}

type Passkey = {
  id: number;
  credentialId: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export type PasskeyList = {
  rpId: string;
  userId: string;
  data: Passkey[];
};

export async function addPasskey() {
  await loadWebAuthnJson();
  const options = await postMutation<PublicKeyCredentialCreationOptionsJSON>(
    `${passkeysEndpoint}/registration/options`,
    {},
  );
  const credential = await navigator.credentials.create({
    publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(options),
  });
  if (!(credential instanceof PublicKeyCredential)) {
    throw new DOMException('No passkey was created.', 'NotAllowedError');
  }
  return postMutation<PasskeyList>(`${passkeysEndpoint}/registration`, {
    challenge: options.challenge,
    credential: JSON.stringify(credential.toJSON()),
  });
}

export function syncPasskeys({ rpId, userId, data }: PasskeyList) {
  void window.PublicKeyCredential?.signalAllAcceptedCredentials?.({
    rpId,
    userId,
    allAcceptedCredentialIds: data.map(({ credentialId }) => credentialId),
  }).catch(() => {});
}
