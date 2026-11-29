# Venture Vision

**Venture Vision is a voice-first startup companion built with Indian founders in mind.** Speak an idea in the language you think in, talk it through with an AI advisor, and hear the council’s recommendations in that same language. As your venture grows, talk through what changed and turn those updates into a plan you can review and save.

You can speak or type in **Tamil, Kannada, Malayalam, Telugu, Marathi, Bengali, Hindi, Gujarati, or English**. Replies in Indian languages aim for the everyday, respectful tone of a conversation with a colleague. Familiar startup terms can stay in English when they’re clearer that way. The interface is in English.

The five-person council and one-on-one advisors help you choose what to do next based on your venture stage and what you have to work with. That might mean a campus founder using support from an entrepreneurship cell, a founder building alongside a job, or someone starting full-time with their own savings.

## What you can do by voice

| Workflow | How it works |
| --- | --- |
| **Pitch your idea** | Click the mic in the idea box and describe what you’re building. Review the transcript, then convene the council. The results show the exact idea under review, and you can listen to individual advisors or the council directive. |
| **Talk to a live advisor** | In **Talk to an Advisor**, select **Start live mode** and use the mic. With supported browser dictation, the words appear as you speak. Replies can play aloud in the advisor’s assigned voice. Click the mic during playback to interrupt and ask a follow-up. |
| **Check in on your venture** | Open **Voice Check-in** and talk through progress, blockers, and next steps. Review the draft and any suggested changes to the priority, bottleneck, or milestone. **Confirm and save** applies the changes you approve and adds a venture log entry. |
| **Hear the council briefing** | In **AI Council**, choose **Prepare briefing**, then **Listen to briefing**. Hear the next step and where the advisors agree or differ. Choose **Why this next step?** when the council session provides enough context for an explanation. |

## Try the demo

The saved workspace works without a real account or a Gemini key. For optional cloud responses, transcription, and playback, add a personal Gemini key in **Configuration**.

### Try a conversation in your language

1. On the welcome page, choose **Explore the startup workspace demo**. This opens a sample CleanCity AI venture with a roadmap, council discussion, and advisor chat.
2. Open **Talk to an Advisor**, choose **Conversation language**, and select a language such as Tamil. Choose **Start live mode**, click the mic, and ask what to test before the next pilot. You can also type your question.
3. Read the reply or use **Listen** to hear it. Try **Voice Check-in** next to turn a spoken update into a draft for the venture log. For a Wispr Flow demo, focus the check-in text box and use your Flow dictation shortcut.

To try your own idea from the sample workspace, choose **Convene AI Council**. Enter your idea in the editor and submit it. The council results show the exact **Idea under review**.

### Walk through the founder flow

1. On the welcome page, choose **Enter Founder Chamber**.
2. Choose **Instant 1-Click Founder Demo Access**, or enter sample credentials in the demo sign-in form.
3. Enter a founder name, venture name, and role. Add your founder journey: career path, support or funding, and time available. These details can be changed later in the workspace.
4. Continue through the council introduction, then describe a venture idea on the vision screen. You can type your own idea or choose one of the example ideas. If voice input is available in your browser, you can use it too.
5. Choose **Convene the Council** to get perspectives from the five advisors. When cloud AI is unavailable or not configured, the app can use local Gemma when the browser supports WebGPU, then its built-in Stark fallback.
6. Fill in the Startup Evaluation Sheet with your current stage, priority, bottleneck, milestone, and runway. Choose **Continue to Workspace**, **Save Snapshot & Open Workspace** to record this evaluation first, or **Review idea and reconvene** to revise your idea and run another council session.
7. In the workspace, use **Overview** to see current standing, **Roadmap** to track stages, **AI Council** to convene again or choose an advisor, and **Talk to an Advisor** for a one-on-one conversation. Return as the venture changes and update the evaluation to keep the advice current.

## What is in the workspace?

- **Overview:** current venture stage, founder energy, runway, priorities, bottleneck, milestone, founder circumstances, and recent activity.
- **Roadmap:** a visual path from idea validation through MVP, closed beta, and traction or scaling.
- **AI Council:** bring all five advisor perspectives back to the current venture.
- **One-on-one advisor:** talk with a selected council member at any point.
- **Evaluation and history:** save a snapshot of the venture's current state and look back at earlier council cycles.

## How language and playback work

- **Choose or detect a language.** The picker controls the language of new replies. **Auto detect** identifies the language from typed text or from the audio itself after recording. English is the default for an empty input.
- **Dictate into the app.** With **Auto detect**, click the mic to record and click again to transcribe. The browser downloads multilingual Whisper weights on first use and processes the recording on your device. Select a language for live browser dictation where supported, or enable **Transcribe on this device** to use Whisper with that language fixed. The optional **Use Gemini transcription** setting sends the recording to Gemini after you stop. If that request fails, the browser tries the local model.
- **Listen to a reply.** The app reads advisor text and blocks playback while dictation is open. Cloud playback uses fixed voices for all nine languages. Without Gemini, the browser uses an exposed system voice that matches the language and advisor voice profile. Device voice availability varies, and the written reply is always available.
- **Try the workflow without a key.** Browse the saved demo, use **Review without AI** to draft and save a check-in manually, or open a briefing to read the saved directive in its original language.

## Run locally

### Docker Compose

With Docker running and the Compose plugin installed, run this from the repository root:

```bash
docker compose up
```

Open [http://localhost:3000](http://localhost:3000) and select **Explore the startup workspace demo**. The first run builds the app and serves its main screen from the local container. The app starts without a `.env` file or a Gemini key. To try live Gemini responses or cloud speech, enter your own key in the app's **Configuration** panel.

If port 3000 is busy, set `VENTURE_VISION_PORT` to another port before running Compose. See [`.env.example`](.env.example) for optional settings. After pulling new code, use `docker compose up --build` to rebuild the app. Stop and remove the container with `docker compose down`.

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
- **Gemma in the browser:** local text inference runs on the visitor's GPU, including on Render. It may need to download model weights the first time. The app explains when WebGPU, model loading, or reply validation causes it to use Stark. Speech recognition runs separately from Gemma.
- **Stark fallback:** a built-in contextual advisor is available if live model calls cannot run.

## How the advisors give venture guidance

Each council member has a distinct voice, reasoning style, and role. Before responding, Gemini and Gemma receive a small set of relevant notes from the Venture Vision playbook in `src/venturePlaybook.ts`. It covers customer discovery, testing an MVP, markets and sales, pricing, cash and runway, funding, metrics, teams, legal and IP risks, AI and deep-tech products, founder sustainability, and decision-making. Notes are selected for the founder's question, venture stage, and advisor role. The same playbook also informs the Stark fallback.

This is prompt-time guidance: the app retrieves relevant knowledge for each response. It does not update the underlying model weights. Advisors are instructed to distinguish general practices from assumptions about a particular company, avoid inventing facts or statistics, and flag high-stakes legal, tax, investment, or regulated-industry decisions for qualified review.

## Deploy to Render

This repository includes a `render.yaml` Blueprint for the static web app.

1. Push the repository to GitHub.
2. In Render, choose **New +** → **Blueprint** and connect the repository.
3. Render reads `render.yaml`, builds with `npm install && npm run build`, and publishes `dist` with single-page app routing.
4. The app starts without a cloud key. For Gemini responses and fixed cloud voices, enter a personal key in the app’s **Configuration** panel. A private key placed in a `VITE_` build variable would be shipped in the public browser bundle. For a shared hosted key, use a backend that keeps the key server-side.

## Tech stack

- React 18, TypeScript, and Vite
- Tailwind CSS and Lucide React
- Gemini API for optional cloud inference
- WebLLM for in-browser Gemma inference
- Built-in Stark contextual fallback
