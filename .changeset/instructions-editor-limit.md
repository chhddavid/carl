---
"@carl/core": patch
"@carl/slack": patch
"@carl/agent": patch
---

Fix the App Home editor for workspace instructions, which never opened: Slack refuses a text input longer than 3,000 characters, so the limit is now 3,000 in App Home and in `@Carl instructions set`.
