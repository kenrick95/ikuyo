<?php

namespace Tests\Support;

use CBOR\ByteStringObject;
use CBOR\MapObject;
use CBOR\NegativeIntegerObject;
use CBOR\TextStringObject;
use CBOR\UnsignedIntegerObject;
use OpenSSLAsymmetricKey;
use ParagonIE\ConstantTime\Base64UrlSafe;
use RuntimeException;

/** An ES256 test authenticator that signs the challenge issued by the API. */
final class PasskeyAuthenticator
{
    private const RP_ID = 'ikuyo.example.com';

    private const ORIGIN = 'https://' . self::RP_ID;

    private readonly OpenSSLAsymmetricKey $key;

    private readonly string $id;

    public function __construct(private readonly string $userId)
    {
        $this->key = openssl_pkey_new([
            'private_key_type' => OPENSSL_KEYTYPE_EC,
            'curve_name' => 'prime256v1',
        ]) ?: throw new RuntimeException('Could not generate the test passkey.');
        $this->id = random_bytes(32);
    }

    public function register(string $challenge): string
    {
        $details = openssl_pkey_get_details($this->key);
        $ec = $details['ec'] ?? throw new RuntimeException('Could not read the test passkey.');
        // COSE EC2 key with ES256 on P-256.
        $publicKey = MapObject::create()
            ->add(UnsignedIntegerObject::create(1), UnsignedIntegerObject::create(2))
            ->add(UnsignedIntegerObject::create(3), NegativeIntegerObject::create(-7))
            ->add(NegativeIntegerObject::create(-1), UnsignedIntegerObject::create(1))
            ->add(NegativeIntegerObject::create(-2), ByteStringObject::create($ec['x']))
            ->add(NegativeIntegerObject::create(-3), ByteStringObject::create($ec['y']));

        // User present, user verified, and attested credential data included.
        $authenticatorData = $this->authenticatorData(0x45, 0)
            . str_repeat("\0", 16) . pack('n', strlen($this->id)) . $this->id . $publicKey;

        $attestation = MapObject::create()
            ->add(TextStringObject::create('fmt'), TextStringObject::create('none'))
            ->add(TextStringObject::create('attStmt'), MapObject::create())
            ->add(TextStringObject::create('authData'), ByteStringObject::create($authenticatorData));

        return $this->credential([
            'clientDataJSON' => self::clientData('webauthn.create', $challenge, self::ORIGIN),
            'attestationObject' => (string) $attestation,
        ]);
    }

    public function assert(
        string $challenge,
        string $origin = self::ORIGIN,
        ?self $signer = null,
    ): string {
        $clientData = self::clientData('webauthn.get', $challenge, $origin);
        $authenticatorData = $this->authenticatorData(0x05, 1);
        if (! openssl_sign($authenticatorData . hash('sha256', $clientData, true), $signature, ($signer ?? $this)->key, OPENSSL_ALGO_SHA256)) {
            throw new RuntimeException('Could not sign the test assertion.');
        }

        return $this->credential([
            'clientDataJSON' => $clientData,
            'authenticatorData' => $authenticatorData,
            'signature' => $signature,
            'userHandle' => $this->userId,
        ]);
    }

    private function authenticatorData(int $flags, int $counter): string
    {
        return hash('sha256', self::RP_ID, true) . pack('CN', $flags, $counter);
    }

    private static function clientData(string $type, string $challenge, string $origin): string
    {
        return json_encode(compact('type', 'challenge', 'origin'), JSON_THROW_ON_ERROR);
    }

    /** @param array<string, string> $response */
    private function credential(array $response): string
    {
        $id = Base64UrlSafe::encodeUnpadded($this->id);

        return json_encode([
            'id' => $id,
            'rawId' => $id,
            'type' => 'public-key',
            'response' => array_map(Base64UrlSafe::encodeUnpadded(...), $response),
            'clientExtensionResults' => (object) [],
        ], JSON_THROW_ON_ERROR);
    }
}
