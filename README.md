# CodexTracker

**Your AI usage, in one small window.**

Monitor subscription quotas, plan your daily allowance, and follow API balances with a portable Windows app. Choose the modules you use: ChatGPT / Codex, Antigravity, Claude, Cursor, Grok, MiniMax, z.ai, Kimi and more.

<p>
  <img src="https://img.shields.io/badge/version-2.6.0-10a37f" alt="Version 2.6.0">
  <img src="https://img.shields.io/badge/platform-Windows%20x64-64748b" alt="Windows x64">
  <img src="https://img.shields.io/badge/install-portable-64748b" alt="Portable application">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-64748b" alt="MIT license"></a>
</p>

[**Download 2.6.0 for Windows x64**](https://github.com/mariojacob/codextracker/releases/download/v2.6.0/CodexTracker-2.6.0.exe) · [SHA-256](https://github.com/mariojacob/codextracker/releases/download/v2.6.0/CodexTracker-2.6.0.exe.sha256) · [Release notes](https://github.com/mariojacob/codextracker/releases/tag/v2.6.0) · [Provider setup](docs/providers.md)

**New in 2.6.0** — Track [Venice AI](docs/providers.md#venice-ai) and [OpenRouter](docs/providers.md#openrouter) balances, arrange dashboard cards in independent columns, and change each card’s border color directly in the searchable provider settings.

![CodexTracker 2.6.0 with colored borders around its dashboard modules, quota bars, reset markers, and API balances](docs/images/v2.6.0-layout.png)

*The two-column dashboard in Medium view with sample data and a custom purple border for DeepSeek.*

## Features

| Plan your usage | Understand your history | Choose your stack |
| --- | --- | --- |
| Used **and** remaining quota, reset times, seven budget-day segments and an even-pace marker. | Current/previous day and 7-/30-day views, with observed consumption and visible data gaps. | Enable or disable each module in Settings, including ChatGPT / Codex. |
| Banked resets sorted by expiry, with 72-hour and 24-hour highlights and expiry markers on the weekly bar. | Separate provider, region, model quota and currency selectors. | Choose a vertical list, a horizontal row or a grid, with full, medium and compact views. |
| Unused daily allowance carries forward within the weekly window. | Balance decreases, increases and vendor-reported cost trends retain their meaning. | English/German UI, local history and Windows Credential Manager storage. |

CodexTracker does not estimate token counts or API costs. It displays balances and expenses only when the provider reports them.

## Providers & modules

| Subscriptions & Coding Plans | API balances & spend |
| --- | --- |
| ChatGPT / Codex, Antigravity, Claude, Cursor, Grok / SuperGrok, MiniMax Coding / Token Plan, z.ai / GLM, Kimi Code | DeepSeek, Moonshot / Kimi API, xAI / Grok API, Anthropic / Claude API, [Venice AI](docs/providers.md#venice-ai), [OpenRouter](docs/providers.md#openrouter) |

Open **Settings → Providers** and search for a service. Active providers appear first. Codex is enabled by default and other providers start off. Disabling a module stops polling while preserving its saved login and history. See the [setup guide and compatibility notes](docs/providers.md).

Use the header buttons or **Settings → Display** to choose a vertical list, a scrollable horizontal row or a grid with two to four columns. Expanding one card moves only the cards below it in that column.

Drag a card by its title or grip. You can also click the grip, then click an empty slot to move there or another card to swap places. To move with the keyboard, focus the grip, press Enter, select a slot with the arrow keys and press Enter again. Escape cancels the move. Empty slots keep their positions until you fill them or select **Close gaps** to pack the visible cards from left to right.

**Compact** shows the main quota and the five-hour quota when available, while **Medium** adds reset times, budget and account totals. Use **Details** to open the full view of a card. Your layout and detail level are saved automatically.

Open **Settings → Providers**, select a service and click the **Border color** swatch to change its card border. Select **Default** to restore the original color. Use **Fit window to modules** next to Refresh to size the window to the current layout within the available screen space. CodexTracker restores its last size, position and maximized state when reopened.

Use **Set reset** inside a module to save a manual reset date and time in your local timezone. Enter a one-time deadline; the main quota is selected automatically. Then choose **Display → Manual reset** to align its pace marker and daily budget with that deadline. The purple marker identifies the manual reset; in automatic mode it appears on the provider's time scale when the deadline falls within that window. You can edit or remove the deadline at any time. Saved dates and display choices survive a restart. Expired deadlines return to the automatic display until updated.

Manual reset dates are planning aids and do not redeem a reset credit or change provider usage. Plans retain the reported cycle start when available; otherwise they distribute the remaining allowance from the time the plan was created. Editing an upcoming deadline preserves that starting point. Statistics continue to use the provider's reported reset windows.

> **Community project:** Not affiliated with or endorsed by the supported providers. Several integrations, including Codex's ChatGPT `/backend-api/wham/*` endpoints, use private interfaces that may change or become unavailable.

## Statistics that keep the context

Select a module and an individual quota to compare observed consumption. Weekly budget days follow the reset time; other quota windows and API trends use local calendar days. Missing measurements are shown as gaps rather than zero consumption. New modules start collecting their own history when enabled.

![Per-module quota statistics with 7-day and 30-day views and visible missing coverage](docs/images/v2.6.0-statistics.png)

<details>
<summary><strong>More screenshots</strong></summary>

### Full dashboard

The full view shows detailed budgets, banked resets and module actions. The panels below show two separate configurations.

![Full dashboard with colored module borders, the next banked reset budget, Antigravity quotas and DeepSeek balances](docs/images/v2.6.0-dashboard.png)

### API balances & reported spend

Balances, observed changes and reported costs remain separate. A balance decrease is not treated as a verified expense, and rolling cost reports are never added together.

![DeepSeek API balance history, observed decreases and increases, and a daily balance chart](docs/images/v2.6.0-api-history.png)

### Enable only what you use

Select a provider to see its connection status, setup instructions and saved login controls. In narrow windows, **All providers** or Escape takes you back to the list. Choose **Alerts** for Codex notification rules and **General** for the language and refresh interval. Press Enter or click the confirmation button to apply a number you edited.

![Settings with a searchable provider list and separate connection controls](docs/images/v2.6.0-settings.png)

</details>

## Requirements

- Windows 10 or Windows 11, x64
- For the Codex module: Codex CLI installed and signed in with OAuth
- For the Antigravity module, sign in with your Google account in [Antigravity CLI](https://antigravity.google/docs/cli/commands/usage/) **1.5.22 or later**. The module shows the CLI account's quotas. Signing in to the desktop app alone is insufficient.
- For other modules: the provider-specific app or credentials described in the [setup guide](docs/providers.md)

## Portable installation

1. Download `CodexTracker-2.6.0.exe` and its matching `.exe.sha256` file from [GitHub Releases](https://github.com/mariojacob/codextracker/releases/tag/v2.6.0) and [verify the checksum](#verify-sha-256).
2. If you're upgrading, quit the previous copy from the system tray. Run the new executable from any folder. Your settings and history carry over.
3. Open Settings and choose the modules you want to monitor. For Codex, import your existing CLI sign-in; other modules can run independently.

The executable is currently unsigned because the project does not have a trusted code-signing certificate. Windows SmartScreen may therefore display an “unrecognized app” warning. Verify the checksum before running the file and download release assets only from the project's GitHub Releases page. A self-signed certificate is intentionally not used because it would not establish public trust or meaningfully improve SmartScreen reputation.

### Verify SHA-256

Run PowerShell in the download folder:

```powershell
$exe = Get-Item -LiteralPath .\CodexTracker-2.6.0.exe -ErrorAction Stop
$expected = (Get-Content "$($exe.FullName).sha256").Split(' ')[0].Trim()
$actual = (Get-FileHash $exe.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actual -ne $expected.ToLowerInvariant()) { throw 'Checksum mismatch' }
'Checksum verified'
```

## Privacy and local data

CodexTracker reads `%USERPROFILE%\.codex\auth.json` only when you explicitly select **Import from Codex CLI**. The imported refresh token is stored as service `CodexTracker`, account `codex-oauth-refresh-token`, in Windows Credential Manager. Access tokens and their expiration time exist only in application memory. The OpenID `id_token` is neither needed nor stored.

Non-secret account metadata is stored in `%USERPROFILE%\.codex-tracker\config.json`. Settings and local history are stored in `settings.json` and `history.jsonl` in the same directory. History contains quota percentages (or null for missing windows), reset times, window durations, the polling interval, credit balances, reset-credit counts, a data version, and timestamps; it does not contain OAuth tokens.

The saved window size, position and maximized state are stored in `%APPDATA%\codex-tracker\window-state.json`.

The application connects to:

- `auth.openai.com` to refresh the OAuth access token;
- `chatgpt.com` to request Codex quota and reset-credit data through private, unofficial endpoints.

When you enable additional providers, it also connects to their documented [provider-specific hosts](docs/providers.md#network-sources-and-compatibility). Additional credentials are stored separately by provider and region in Windows Credential Manager. Numeric usage history is stored locally under `.codex-tracker/provider-history`, excluding credentials and raw responses. Statistics cover the most recent 30 days and select each module, region and quota/currency separately; see [history semantics](docs/providers.md#credentials-and-refresh). Signing out of Codex does not sign out of other providers. Disable them and remove their credentials in Settings separately.

Budget days are seven equal 24-hour periods anchored to the weekly reset instant, rather than midnight. The current day's allowance includes unused allowance from earlier days of the same week. The time marker shows an even consumption pace; it is a planning aid, not an additional service limit. Around daylight-saving changes, the displayed local hour can shift because the periods are elapsed 24-hour intervals.

Statistics sum observed decreases in remaining weekly quota within the same reset window, expressed as percentage points. Resets, absent measurements, and gaps longer than the larger of five minutes or twice the polling interval are not interpreted as consumption. Short intervals crossing a budget-day boundary are split proportionally and marked approximate. Hatched chart areas and incomplete totals show missing coverage. Older history remains on disk but is not used to reconstruct daily consumption because it lacks reliable reset information. Credit decreases and increases are observed balance changes, not billing estimates. Totals over multiple reset windows may exceed 100 percentage points.

Available banked resets are sorted by expiry, highlighted yellow within 72 hours and red within 24 hours. Unknown expiry dates are labeled explicitly. Highlighting does not redeem a reset or create an extra notification.

In the ChatGPT / Codex module, choose **Next banked reset** under **Display** to plan the weekly allowance until the earliest known expiry of an available reset. The deadline follows the next available reset when one expires or is redeemed. Without a known upcoming expiry, the automatic weekly budget is shown. This preference is saved across restarts, and no reset is redeemed automatically.

Windows taskbar icons are retained under `.codex-tracker/shell` so their paths remain valid across portable app restarts and updates.

Signing out removes the Credential Manager entry and non-secret authentication metadata. It intentionally keeps settings and history. To remove all local application data, close CodexTracker, delete `%USERPROFILE%\.codex-tracker`, and remove the `CodexTracker` / `codex-oauth-refresh-token` entry from Windows Credential Manager if it still exists.

Credentials belong to the current Windows user. Moving the portable executable to another computer or Windows account requires importing the Codex CLI sign-in again.

## Development

Node.js 22.12 or newer and npm are required.

```powershell
npm ci
npm run type-check
npm test
npm run test:dashboard
npm run package:portable
```

`npm run package:portable` produces only these files in `release/`:

- `CodexTracker-<version>.exe`
- `CodexTracker-<version>.exe.sha256`

The project supports only Windows x64 packaging. The native Windows Credential Manager module must be present in the packaged `app.asar.unpacked` directory during build verification.

### Reproduce the README screenshots

After `npm run build`, run `npm run screenshots` to capture the five README images into `docs/images/`. The layout preview shows the Medium grid, the full dashboard includes the next-banked-reset display, and the settings image shows the provider directory.

For an interactive preview, run `node scripts/screenshots/preview.cjs` and open `http://127.0.0.1:5181/showcase/layout`. The other scenes are `/showcase/dashboard`, `/showcase/statistics`, `/showcase/api` and `/showcase/settings`. Open the gear menu in the settings scene. The preview binds to loopback and uses in-memory sample data. Screenshot scripts are excluded from the portable executable.

## Publishing releases

The `release/` directory is intentionally ignored by Git. Commit only source code. Create a GitHub release for the version declared in `package.json`, then upload the portable executable and its SHA-256 file as separate release assets. Do not commit unpacked application folders, builder diagnostics, installers, or executable binaries.

## Security

Please read [SECURITY.md](SECURITY.md) before reporting a vulnerability. Never attach Codex CLI auth files, CodexTracker configuration files, access tokens, refresh tokens, or raw debug responses to a public issue.

## License

MIT License. See [LICENSE](LICENSE).
