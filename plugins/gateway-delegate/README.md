# gateway-delegate

An MCP tool, `delegate`, that hands a self-contained task to a separate headless
Claude Code agent running through an Anthropic-compatible LLM gateway you configure,
and returns its answer. The delegated agent is read-only: it can read, list and search
files under one folder, and nothing else. Useful for code reading, summarising and
review that you want served by the gateway instead of the session's own login.

## Requirements

- The Claude Code CLI (`claude`) on `PATH`.
- Node 24 or newer (the scripts are TypeScript run as `node file.ts`).
- A gateway address and key (see Configuration).

## Enable

```sh
./setup.sh --include=gateway-delegate
```

The plugin is opt-in: a bare `./setup.sh` or `./upgrade.sh` does not install it, and
the choice is remembered once made. The plugin manifest declares the MCP server, so
there is no separate registration step. Start a new session and the tool appears as
`delegate` from the server `plugin:gateway-delegate:gateway-delegate`.
`./teardown.sh --plugins` removes the link and `gateway-delegate/` in the config folder
being torn down (`CLAUDE_DIR`, else `CLAUDE_CONFIG_DIR`, else `~/.claude`).

## Use

`delegate` takes `prompt` (required), `cwd`, `model` and `session_id`. The agent knows
nothing of the calling conversation, so the prompt must carry everything. The result is
the agent's answer plus a line such as
`[delegate: model claude-sonnet-5-6, session_id 1234-abcd]`; pass that `session_id` back
to continue the same delegated conversation. Failures come back as an error result
starting `delegate failed: `.

## Configuration

All are environment variables of the session that starts the server.

| Variable | Default | Meaning |
|---|---|---|
| `GATEWAY_KEY_FILE` | `~/.claude/settings.json` | Settings file to read; must be an absolute path. The key is `env.ANTHROPIC_AUTH_TOKEN` in it. |
| `GATEWAY_URL` | `env.ANTHROPIC_BASE_URL` in the settings file | Gateway address, for example `https://gateway.example.com`. Plain `http` is accepted only for this machine (`localhost`, `127.x`, `::1`). |
| `DELEGATE_MODEL` | newest Sonnet the gateway lists | Model used when a call names none. |
| `DELEGATE_TIMEOUT_MS` | `600000` | The agent is killed after this long. |
| `DELEGATE_STATE_DIR` | `gateway-delegate` in `CLAUDE_CONFIG_DIR`, else in `~/.claude` | Run-time state (the agent's config folder and an empty working folder), created mode 0700. Teardown removes only the default location. |
| `DELEGATE_PROTECTED_DIRS` | none | Extra folders never allowed as `cwd`, separated like `PATH`. |
| `DELEGATE_CLAUDE_BIN` | `claude` | Executable to run; the tests point it at a stub. |
| `SEARCH_MAX_FILES` | `20000` | Most files one listing or search looks at. |

With no address or no key the tool refuses to run. Models come from the gateway's
`/v1/models` list (cached five minutes): an exact id is used as given, a family name
(`sonnet`, `haiku`) or an id with a version the gateway lacks gets the newest listed
version of that family, and a name matching no family is refused with the list.

## Safety properties

- The agent runs with `--bare`, so it never uses the session's claude.ai login: with
  no working gateway credential the run fails instead of falling back.
- It gets the `Read` tool and the two search tools, under `--restricted`, with its
  working folder as the limit. It cannot edit files or run commands.
- `cwd` is refused when it is the home folder or above it, or is in or contains
  `~/.claude`, the folder named by `CLAUDE_CONFIG_DIR`, the state folder, a folder in
  `DELEGATE_PROTECTED_DIRS` or the `GATEWAY_KEY_FILE` file. It is also refused inside
  this plugin's folder, `/proc`, `/sys` and `/dev`. Paths are compared by file
  identity, so letter case and symlinks do not get past this, and the agent starts in
  the resolved folder that was checked.
- Those protected folders, `/proc`, `/sys` and `/dev` are also denied to the agent's
  `Read` by rule, in case the working folder is swapped for one after the check.
- Listing and search resolve every path and refuse anything outside the working
  folder, never follow symlinks, and never list or search the settings file. Files a
  search could not look in are named in a `[SKIPPED` line.
- The key is passed in the agent's environment, never on a command line, and is
  removed from any answer or error text. The prompt goes in on stdin.
- The host session's `CLAUDE_CODE_*`, `ANTHROPIC_*` and related variables are removed
  from the agent's environment, and it gets its own empty config folder.

## Known limits

- The key is present in the agent's environment (and so in the search server's).
- The rule that denies the agent `Read` on the settings file has not been tested
  against a real key file.
- Search assumes nothing else is writing under `cwd`: a process that swaps a folder
  for a link while it is being walked could lead it outside.
- Search does not read `.gitignore`: ignored files under `cwd` are listed and searched.
- File contents the agent reads under `cwd` are sent to the gateway.
- A model id the gateway no longer lists is replaced by the newest of its family
  without asking; the result line names the model that ran.
- Tool descriptions are fixed when a conversation starts; a changed description shows
  up in the next one.

## Checks

`pnpm test` covers everything without a gateway or a model: a local fake gateway
lists models and a stub stands in for `claude`. To try your real gateway by hand
(one small paid call; prints no secret):

```sh
node plugins/gateway-delegate/scripts/ts/gateway-check.ts [model]
```
