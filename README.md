# Venture Vision

Venture Vision is a companion for the long journey of building a venture. It helps founders navigate entrepreneurship, choose their next steps, track progress, and find support as their goals and circumstances change.

The app brings together a five-person AI council, one-on-one advisor conversations, a venture roadmap, and a living evaluation sheet. Guidance can take the founder's career path, available time, support and funding, venture stage, runway, priorities, and energy into account.

## Try the demo

There are two ways to explore the app. No real account is needed; the sign-in is a demo flow and accepts any email and password.

### Open the saved workspace snapshot

1. Open the app's welcome page.
2. Choose **Explore the startup workspace demo**.
3. Venture Vision opens a sample CleanCity AI startup with a populated overview, roadmap, council discussion, activity history, and advisor conversation.
4. Use the workspace tabs to browse the snapshot. You can update the sample founder journey and venture evaluation too.

This is the quickest option for a short review. It opens saved sample content, so you can see the main workspace without first running an AI evaluation.

To try your own idea from the sample workspace, choose **Convene AI Council**. Enter your idea in the editor and submit it. The council results show the exact **Idea under review**.

### Walk through the founder flow

1. On the welcome page, choose **Enter Founder Chamber**.
2. Sign in with any email and password, or choose **Instant 1-Click Founder Demo Access**.
3. Enter a founder name, venture name, and role. Add your founder journey: career path, support or funding, and time available. These details can be changed later in the workspace.
4. Continue through the council introduction, then describe a venture idea on the vision screen. You can type your own idea or choose one of the example ideas. If voice input is available in your browser, you can use it too.
5. Choose **Convene the Council** to get perspectives from the five advisors. When cloud AI is unavailable or not configured, the app can use local Gemma when the browser supports WebGPU, then its built-in Stark fallback.
6. Fill in the Startup Evaluation Sheet: choose the current stage and update your priority, bottleneck, milestone, and runway. Choose **Continue to Workspace** to move on, **Save Snapshot & Open Workspace** to record this evaluation first, or **Iterate: Re-convene Council** to run another council cycle.
7. In the workspace, use **Overview** to see current standing, **Roadmap** to track stages, **AI Council** to convene again or choose an advisor, and **Talk to an Advisor** for a one-on-one conversation. Return as the venture changes and update the evaluation to keep the advice current.

## What is in the workspace?

- **Overview:** current venture stage, founder energy, runway, priorities, bottleneck, milestone, founder circumstances, and recent activity.
- **Roadmap:** a visual path from idea validation through MVP, closed beta, and traction or scaling.
- **AI Council:** bring all five advisor perspectives back to the current venture.
- **One-on-one advisor:** talk with a selected council member at any point.
- **Evaluation and history:** save a snapshot of the venture's current state and look back at earlier council cycles.

### Try the voice workflows

- **Voice Check-in:** Open the tab and dictate or type a progress update. Select **Prepare check-in**, review the draft, and use **Confirm and save** to add it to the venture log and apply any changes you approve. Gemini can suggest field updates and ask one follow-up. Without a key, you can still save and edit the draft yourself. You can also dictate into the focused text box with Wispr Flow.
- **Live Advisor Mode:** In **Talk to an Advisor**, select **Start live mode**. Click the mic and speak. With live browser dictation, pause or click again to send. With Gemini transcription, click again to end your turn and send. Replies play aloud in the assigned advisor's voice when playback is available. Click the mic during playback to interrupt and take another turn.
- **Spoken Council Briefing:** In **AI Council** or after a council session, select **Prepare briefing**. Listen to the next step and where advisors agree or differ. Use **Why this next step?** when the session records enough context to explain it. Without Gemini, the app can read the saved directive in its original language.

## Run locally

### Docker Compose

With Docker running and the Compose plugin installed, run this from the repository root:

```bash
docker compose up
```

Open [http://localhost:8080](http://localhost:8080) and select **Explore the startup workspace demo**. The first run builds the app and serves it from a local container. The demo works without a Gemini key. To try live Gemini responses or cloud speech, enter your own key in the app's **Configuration** panel.

If port 8080 is busy, set `VENTURE_VISION_PORT` to another port before running Compose. After pulling new code, use `docker compose up --build` to rebuild the app. Stop and remove the container with `docker compose down`.

### Node.js

Requirements: Node.js 20 or later.

```bash
npm install
npm run dev
```

Vite prints a local URL, usually `http://localhost:5173`. To create a production build:

```bash
npm run build
```

## AI options

- **Use your own Gemini key:** open the app's **🔑 Configuration** settings, choose a Gemini cloud model (including the flagship option when available), paste your Google AI API key into **Gemini API Key**, then choose **Save Configuration**. The key is saved in that browser's local storage and used for Gemini cloud responses. The app currently supports Gemini keys; other providers' API keys are not interchangeable.
- **Gemma in the browser:** local inference uses WebGPU and may need to download model weights the first time. Device and browser support vary.
- **Stark fallback:** a built-in contextual advisor is available if live model calls cannot run.

## How the advisors give venture guidance

Each council member has a distinct voice, reasoning style, and role. Before responding, Gemini and Gemma receive a small set of relevant notes from the Venture Vision playbook in `src/venturePlaybook.ts`. It covers customer discovery, testing an MVP, markets and sales, pricing, cash and runway, funding, metrics, teams, legal and IP risks, AI and deep-tech products, founder sustainability, and decision-making. Notes are selected for the founder's question, venture stage, and advisor role. The same playbook also informs the Stark fallback.

This is prompt-time guidance: the app retrieves relevant knowledge for each response. It does not update the underlying model weights. Advisors are instructed to distinguish general practices from assumptions about a particular company, avoid inventing facts or statistics, and flag high-stakes legal, tax, investment, or regulated-industry decisions for qualified review.

## Voice-first conversations and Indian language support

The interface stays in English. In the venture vision or advisor chat, leave **Conversation language** on **Auto detect**, or choose English, Marathi, Hindi, Tamil, Kannada, Malayalam, Telugu, Bengali, or Gujarati. The choice applies to dictation and new replies. With automatic detection, the council and advisor follow the language of your input, with English as the default.

Click the mic inside the venture idea or advisor message box to start live dictation, and click again to stop. Words appear in the box as you speak when browser dictation is supported. Choose a conversation language for dictation in that language. If your browser blocks live dictation, try Chrome or Edge or enable **Use Gemini transcription** with a configured API key. That option sends the recording to Gemini after you stop and can detect the language from the audio. Review or edit the transcript before sending it.

Use **Listen** on a council or one-on-one advisor reply, or **Listen to directive**. With a configured Gemini key, cloud playback covers all nine languages in the picker. Gemini 3.8 Flash TTS and its Flash-Lite backup use the same assigned voices. Jarvis, D.U.M.-E, and Ultron use male voices. Friday and Edith use female voices. If cloud playback is unavailable, the app uses a device voice only when it matches the language and, for an advisor, is labeled with the matching gender. The written reply stays visible when no matching voice is available.

Live council and advisor replies in Indian languages use everyday, respectful phrasing. Familiar startup terms can stay in English when that makes the reply easier to understand.

The demo workspace snapshot does not need an API key. Live Gemini responses require your configured Gemini key; local Gemma can run without a key when the browser supports WebGPU. If neither is available, the built-in fallback is used.

## Deploy to Render

This repository includes a `render.yaml` Blueprint for the static web app.

1. Push the repository to GitHub.
2. In Render, choose **New +** → **Blueprint** and connect the repository.
3. Render reads `render.yaml`, builds with `npm install && npm run build`, and publishes `dist` with single-page app routing.
4. Add any required Gemini API key through the Render environment settings if you want cloud AI responses in the deployed app.

## Tech stack

- React 18, TypeScript, and Vite
- Tailwind CSS and Lucide React
- Gemini API for optional cloud inference
- WebLLM for in-browser Gemma inference
- Built-in Stark contextual fallback
