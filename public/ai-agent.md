# Connect Ikuyo to your AI agent

Use Ikuyo to view and update trip plans and track shared expenses from an AI agent. The agent needs to support remote MCP over Streamable HTTP and OAuth.

- Server name: Ikuyo
- MCP server URL: https://ikuyo.kenrick95.org/api/mcp
- Authentication: OAuth authorization code with PKCE S256
- Scopes: `mcp:use` for your account handle. Include `mcp:itinerary` for trip and account tools.

If you are helping someone set up Ikuyo, follow the steps for their client. If you cannot change their connector settings, guide them through the steps. Have them complete sign-in and approve access on Ikuyo's website. Keep passwords, verification codes, and OAuth secrets out of chat.

## ChatGPT

Open the [Ikuyo plugin in ChatGPT](https://chatgpt.com/plugins/plugin_asdk_app_6b18001c951c8191b0cd2abe1bc72d8d) and connect it. If you are adding Ikuyo as a custom MCP server, enter the server URL and choose OAuth.

## Claude web or desktop

Open **Customize → Connectors** and add a custom connector named **Ikuyo**. Enter the server URL, choose **OAuth**, and select **Automatic registration (DCR)**. Add the connector and sign in to Ikuyo.

## Claude Code

```sh
claude mcp add --transport http --scope user ikuyo https://ikuyo.kenrick95.org/api/mcp
claude mcp login ikuyo
```

You can also sign in from `/mcp` inside Claude Code.

## Gemini web

In Gemini's web app, go to **Settings → Connected Apps → Custom apps** and enter the server URL. Google currently makes custom apps available to [eligible personal accounts in the US](https://support.google.com/gemini/answer/17209137). In [Gemini Apps Developer Mode](https://developers.google.com/connected-apps/mcp/dev-mode/usage), choose **Dynamic Client Registration**.

## Gemini CLI

```sh
gemini mcp add --transport http --scope user ikuyo https://ikuyo.kenrick95.org/api/mcp
```

Inside Gemini CLI, run `/mcp auth ikuyo`. If you set scopes explicitly, include both `mcp:use` and `mcp:itinerary` for trip tools.

## Meta Muse

Ask Muse to create a custom connector named **Ikuyo** using the MCP server URL and OAuth. If Muse asks for preconfigured OAuth credentials, obtain them for the callback URL shown in Muse and enter them in its Secure Credentials Store. See the hosted client registration instructions below.

## Other MCP clients

Add a remote MCP server using the URL above and select **Streamable HTTP** and **OAuth**. Use Dynamic Client Registration when available. Desktop and CLI clients can register a loopback callback. If a hosted client's callback is rejected, ask the Ikuyo administrator to add the exact HTTPS callback to the registration allowlist.

### Hosted client registration

If the client needs preconfigured credentials, send a JSON POST to the registration endpoint advertised in the [OAuth server metadata](https://ikuyo.kenrick95.org/.well-known/oauth-authorization-server). Supply `client_name`, the exact `redirect_uris` shown in the client, and its `token_endpoint_auth_method` (`none`, `client_secret_post`, or `client_secret_basic`). Enter the returned client ID and any client secret in the client's OAuth settings.

## Verify the connection

Ask the agent to run Ikuyo's `who_am_i` tool. It should return your Ikuyo account handle. To disconnect later, open **Account → Connected apps** in Ikuyo and choose **Revoke access** next to the app.
