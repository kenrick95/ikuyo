<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="referrer" content="no-referrer">
    <title>Connect Ikuyo to {{ $client->name }}</title>
    <style>
        :root { color-scheme: light dark; }
        body { font: 1rem/1.55 system-ui, sans-serif; margin: 0; }
        main { max-inline-size: 27rem; margin: 12vh auto 0; padding: 1.25rem; }
        h1 { font-size: 1.65rem; line-height: 1.2; }
        .actions { display: flex; flex-wrap: wrap; gap: .75rem; margin-block-start: 1.5rem; }
        button { font: inherit; min-block-size: 3rem; padding-inline: 1rem; cursor: pointer; border-radius: .5rem; }
        .approve { background: #135f4a; color: white; border: 1px solid #135f4a; }
    </style>
</head>
<body>
<main>
    <h1>Connect Ikuyo to {{ $client->name }}</h1>
    <p>Allow {{ $client->name }} to read the handle for your Ikuyo account, <strong>{{ $user->handle }}</strong>.</p>
    @if (collect($scopes)->contains('id', \App\Mcp\OAuth::TOOLS_SCOPE))
        <p>This connection can read and change trips you can access, including sharing settings, expenses, comments, and tasks. It can also change your account preferences.</p>
    @endif
    <div class="actions">
        <form action="{{ route('passport.authorizations.approve', absolute: false) }}" method="post">
            @csrf
            <input type="hidden" name="auth_token" value="{{ $authToken }}">
            <button class="approve" type="submit">Allow access</button>
        </form>
        <form action="{{ route('passport.authorizations.deny', absolute: false) }}" method="post">
            @csrf
            @method('DELETE')
            <input type="hidden" name="auth_token" value="{{ $authToken }}">
            <button type="submit">Deny access</button>
        </form>
    </div>
</main>
</body>
</html>
