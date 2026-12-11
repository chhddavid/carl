---
"@carl/core": minor
"@carl/config": minor
"@carl/slack": minor
"@carl/agent": minor
---

Add HubSpot, Asana, Gmail, Google Calendar and Google Drive presets. They sign in with an OAuth app the operator registers with each vendor, set through `MCP_<VENDOR>_CLIENT_ID` and `MCP_<VENDOR>_CLIENT_SECRET`, and use one shared redirect URL, `/mcp/callback`. Without the variables, Slack and App Home say the preset isn't set up. Google presets are private to the member who connects them.
