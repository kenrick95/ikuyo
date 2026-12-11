<?php

namespace App\Services;

use App\Models\User;
use Symfony\Component\Serializer\SerializerInterface;
use Throwable;
use Webauthn\AttestationStatement\AttestationStatementSupportManager;
use Webauthn\AttestationStatement\NoneAttestationStatementSupport;
use Webauthn\AuthenticatorAssertionResponse;
use Webauthn\AuthenticatorAssertionResponseValidator;
use Webauthn\AuthenticatorAttestationResponse;
use Webauthn\AuthenticatorAttestationResponseValidator;
use Webauthn\AuthenticatorSelectionCriteria;
use Webauthn\CeremonyStep\CeremonyStepManagerFactory;
use Webauthn\CredentialRecord;
use Webauthn\Denormalizer\WebauthnSerializerFactory;
use Webauthn\PublicKeyCredential;
use Webauthn\PublicKeyCredentialCreationOptions;
use Webauthn\PublicKeyCredentialDescriptor;
use Webauthn\PublicKeyCredentialParameters;
use Webauthn\PublicKeyCredentialRequestOptions;
use Webauthn\PublicKeyCredentialRpEntity;
use Webauthn\PublicKeyCredentialUserEntity;

class PasskeyWebAuthn
{
    public const FAILURE = 'Passkey sign-in failed. Try again or use another sign-in method.';

    public readonly string $rpId;

    private readonly SerializerInterface $serializer;

    private readonly CeremonyStepManagerFactory $ceremonies;

    public function __construct()
    {
        // APP_URL is the frontend URL, even when Laravel is behind a proxy.
        $url = parse_url((string) config('app.url'));
        abort_unless(isset($url['host'], $url['scheme'])
            && ($url['scheme'] === 'https' || ($url['scheme'] === 'http' && $url['host'] === 'localhost')),
            503, 'Passkeys require HTTPS.');
        $this->rpId = strtolower($url['host']);
        $origin = $url['scheme'] . '://' . $this->rpId . (isset($url['port']) ? ':' . $url['port'] : '');
        $this->ceremonies = new CeremonyStepManagerFactory;
        $this->ceremonies->setAllowedOrigins([$origin]);
        $this->serializer = (new WebauthnSerializerFactory(
            new AttestationStatementSupportManager([new NoneAttestationStatementSupport]),
        ))->create();
    }

    /** @param list<PublicKeyCredentialDescriptor> $excluded */
    public function registrationOptions(User $user, array $excluded): string
    {
        return $this->serializer->serialize(PublicKeyCredentialCreationOptions::create(
            rp: PublicKeyCredentialRpEntity::create((string) config('app.name'), $this->rpId),
            user: PublicKeyCredentialUserEntity::create((string) $user->email, $user->id, (string) $user->email),
            challenge: random_bytes(32),
            pubKeyCredParams: [PublicKeyCredentialParameters::createPk(-7), PublicKeyCredentialParameters::createPk(-257)],
            authenticatorSelection: AuthenticatorSelectionCriteria::create(
                userVerification: AuthenticatorSelectionCriteria::USER_VERIFICATION_REQUIREMENT_REQUIRED,
                residentKey: AuthenticatorSelectionCriteria::RESIDENT_KEY_REQUIREMENT_REQUIRED,
            ),
            attestation: PublicKeyCredentialCreationOptions::ATTESTATION_CONVEYANCE_PREFERENCE_NONE,
            excludeCredentials: $excluded,
            timeout: 120_000,
        ), 'json');
    }

    public function loginOptions(): string
    {
        return $this->serializer->serialize(PublicKeyCredentialRequestOptions::create(
            challenge: random_bytes(32),
            rpId: $this->rpId,
            userVerification: PublicKeyCredentialRequestOptions::USER_VERIFICATION_REQUIREMENT_REQUIRED,
            timeout: 120_000,
        ), 'json');
    }

    public function decodeCredential(string $json, string $failure): PublicKeyCredential
    {
        try {
            $credential = $this->serializer->deserialize($json, PublicKeyCredential::class, 'json');
        } catch (Throwable) {
            // Malformed client data can fail in the serializer, Base64 or CBOR parser.
            abort(422, $failure);
        }
        abort_if($credential->response->clientDataJSON->crossOrigin, 422, $failure);

        return $credential;
    }

    public function verifyRegistration(PublicKeyCredential $credential, string $options, string $failure): CredentialRecord
    {
        $options = $this->serializer->deserialize($options, PublicKeyCredentialCreationOptions::class, 'json');
        abort_unless($credential->response instanceof AuthenticatorAttestationResponse, 422, $failure);
        try {
            $record = AuthenticatorAttestationResponseValidator::create($this->ceremonies->creationCeremony())
                ->check($credential->response, $options, $this->rpId);
        } catch (Throwable) {
            abort(422, $failure);
        }
        abort_unless(hash_equals($record->publicKeyCredentialId, $credential->rawId), 422, $failure);

        return $record;
    }

    public function verifyLogin(PublicKeyCredential $credential, CredentialRecord $record, string $options): CredentialRecord
    {
        $options = $this->serializer->deserialize($options, PublicKeyCredentialRequestOptions::class, 'json');
        abort_unless($credential->response instanceof AuthenticatorAssertionResponse, 422, self::FAILURE);
        try {
            // The discoverable credential must return its user handle.
            return AuthenticatorAssertionResponseValidator::create($this->ceremonies->requestCeremony())
                ->check($record, $credential->response, $options, $this->rpId, null);
        } catch (Throwable) {
            abort(422, self::FAILURE);
        }
    }

    public function loadRecord(string $json): CredentialRecord
    {
        return $this->serializer->deserialize($json, CredentialRecord::class, 'json');
    }

    public function storeRecord(CredentialRecord $record): string
    {
        return $this->serializer->serialize($record, 'json');
    }
}
