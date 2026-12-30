# Set up an instance

Each Claude instance (each `CLAUDE_CONFIG_DIR`) has its own Gemini account choice, saved in
`<config dir>/agent-config.gemini.json`. The user runs setup in their own terminal, from the
agent-config checkout:

```bash
node plugins/gemini/scripts/ts/gemini.ts setup
```

For an instance with its own config directory, name it:

```bash
CLAUDE_CONFIG_DIR=<config-dir> node plugins/gemini/scripts/ts/gemini.ts setup
```

Setup asks for a route, signs in, sends a test question and saves only if it answers. `agy`
receives only basic shell variables and proxy and certificate settings.

| Route | Needs first |
|---|---|
| Google sign-in | [`agy`](https://antigravity.google/docs/install/) |
| Your own API key | `agy`. The key goes in the macOS keychain ([docs](https://antigravity.google/docs/pay-as-you-go/)) |
| Google Cloud project | `agy`, `gcloud`, and `aiplatform.googleapis.com` enabled ([docs](https://antigravity.google/docs/business/authentication/)) |

`agy` keeps one Google sign-in per machine, so instances on the Google route share it. The
Cloud route likewise uses the machine's one `gcloud` application-default login.

Antigravity's [terms](https://antigravity.google/terms) bar using its sign-in from
third-party tools, so call `agy` itself and leave its tokens where they are.
