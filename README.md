# Voice Notes to Pipedrive

Turns a sales rep's Telegram voice note into Pipedrive notes, deal changes and activities.

Built by Divine Iweajunwa with **Claude Code** and **n8n**.

## How it works

Sales reps send a voice note to the team bot after a visit or call. Only reps listed in **Settings** are accepted.
- the note is transcribed, with the rep's company and contact names as spelling hints
- Claude splits it into one update per deal: a CRM note, a new stage, a new value, won or lost with the reason, and the next call or task
- code checks every change: the deal must be one of the rep's open deals, the stage must exist, a value more than 5x the old one is asked about, and "tomorrow" or "the sixth of January" becomes a real date
- notes, deal changes and activities are saved in Pipedrive, then the rep gets a reply listing what changed and anything it needs them to clarify

## Flow

Pink steps start the workflow. Orange steps use AI.

```mermaid
flowchart TD
  n1(["Telegram: voice note"]):::trigger
  n2["Settings"]
  n3["Check sender"]
  n4{"Rep with a voice note?"}
  n5["Telegram: tell the sender"]
  n6["Pipedrive: open deals"]
  n7["Telegram: get voice file"]
  n8["Transcribe voice note"]
  n9["Prepare Claude request"]
  n10["Claude: read the note"]:::ai
  n11["Plan changes"]
  n12["Changes"]
  n13{"Which change?"}
  n14["Pipedrive: add note"]
  n15["Pipedrive: update deal"]
  n16["Pipedrive: add activity"]
  n17["All changes"]
  n18["Confirmation"]
  n19["Telegram: confirm to rep"]
  n1 --> n2
  n2 --> n3
  n3 --> n4
  n4 -->|yes| n6
  n4 -->|no| n5
  n6 --> n7
  n7 --> n8
  n8 --> n9
  n9 --> n10
  n10 --> n11
  n11 --> n12
  n12 --> n13
  n13 --> n14
  n13 --> n15
  n13 --> n16
  n13 --> n17
  n14 --> n17
  n15 --> n17
  n16 --> n17
  n17 --> n18
  n18 --> n19
  classDef trigger fill:#fde8e4,stroke:#ea4b71,color:#1f1f1f
  classDef ai fill:#f6e7d8,stroke:#d97757,color:#1f1f1f
```

## Connections it needs

| Credential | n8n type | Used by |
| --- | --- | --- |
| Telegram bot (sales voice notes) | Telegram API | Telegram: voice note, Telegram: tell the sender, Telegram: get voice file, Telegram: confirm to rep |
| Pipedrive API token (sales team) | Pipedrive API | Pipedrive: open deals, Pipedrive: add note, Pipedrive: update deal, Pipedrive: add activity |
| OpenAI API key (voice transcription) | OpenAI API | Transcribe voice note |
| Claude API key (x-api-key) | Header Auth | Claude: read the note |

## Setup

1. Download [`workflow.json`](workflow.json).
2. In n8n, create a new workflow, open the **⋯** menu and choose **Import from file**.
3. Open each step that is missing a credential and choose your own.
4. Open the **Settings** step and replace the sample company details, ids and limits.
5. The file includes pinned sample data for the trigger and the outside services (10 steps), so you can see what each step receives.
6. Check the results, then switch the workflow on.

**What to prepare:** Telegram bot token, Pipedrive API token, transcription key, Claude key. Rep Telegram ids and Pipedrive stage ids live in **Settings**.

The workflow was built on n8n 2.50. It comes switched off, with sample company details and no saved credentials.

## Code and tests

| File | What is in it |
| --- | --- |
| [`workflow.json`](workflow.json) | The importable workflow (19 steps) |
| [`logic.js`](logic.js) | The functions inside the Code steps |
| [`test.js`](test.js) | 6 tests on fictional sample data, with mocked API answers |
| [`samples.json`](samples.json) | The sample data |

```bash
npm test
```
