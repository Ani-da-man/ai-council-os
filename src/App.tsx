import React, { useState, useEffect, useRef } from 'react';
import {
  Mic, MicOff, Send, Cpu, Sparkles, ShieldCheck,
  Zap, RefreshCw,
  ChevronRight, ChevronLeft, Key, User, Briefcase, Lock,
  CheckCircle2, ArrowRight, X, History, AlertCircle, Download, Check,
  LayoutDashboard, Map, MessageCircle, Users, Target, Volume2, VolumeX
} from 'lucide-react';
import { retrieveVentureGuidance, type VentureAdvisorId } from './venturePlaybook';
import { startBrowserDictation, type DictationSession } from './browserDictation';
import { transcribeOnDevice } from './localTranscription';
import { findDeviceVoice, generateCouncilSpeech, getSpeechProfile } from './councilSpeech';
import { checkInFields, checkInKeys, generateVoiceDraft, readVoiceStorage, type CheckInDraft, type CouncilBrief, type SavedCheckIn } from './workspaceVoice';
import { COUNCIL_LANGUAGES, detectCouncilLanguageAsync, getCouncilLanguage, getReplyLanguageGuide, getLocalizedCouncilFallback, getLocalizedSynthesisFallback, usesReplyScript, type CouncilLanguageId } from './councilLanguages';

// ==========================================
// INTELLIGENCE STACK CONFIGURATION
// ==========================================
// ENGINE 1 (Active)  : Google Gemini Flagship / Flash (Cloud)
//                      Requires an AQ. or AIzaSy Gemini API key (or auto-loaded via VITE_GEMINI_API_KEY).
//                      Intelligent cascade: Gemini 3 -> Gemini 3.5 -> Gemini 3.8.
// ENGINE 2 (Active)  : Gemma 2 2B via WebLLM (In-Browser Local)
//                      Runs 100% client-side via WebGPU. Zero API key, zero latency, cached to IndexedDB.
// ENGINE 3 (Standby) : Context-Aware Stark Engine (Emergency Safety Net)
//                      Dynamically generates tailored persona critique if all networks & WebGPU are offline.
// ==========================================

const DEFAULT_GEMINI_MODEL = 'gemini-3-flash-preview';
const GEMMA_WEBLLM_MODEL = 'gemma-2-2b-it-q4f16_1-MLC';
const GEMMA_WEBLLM_COMPATIBLE_MODEL = 'gemma-2-2b-it-q4f32_1-MLC';

// ==========================================
// TYPES & DATA STRUCTURES
// ==========================================

export type AppStage =
  | 'welcome'
  | 'auth'
  | 'profile'
  | 'induction'
  | 'meet_council'
  | 'vision_input'
  | 'deliberation'
  | 'evaluation_sheet'
  | 'workspace';

export type IntelligenceTier = string;
export type EnginePreference = 'auto' | 'gemini' | 'gemma';
type DictationTarget = 'vision' | 'advisor' | 'checkIn' | 'checkInAnswer';

export interface CouncilPersona {
  id: string;
  name: string;
  role: string;
  title: string;
  accentColor: string;
  glowColor: string;
  borderColor: string;
  textColor: string;
  bgColor: string;
  avatarSymbol: string;
  tagline: string;
  introductionQuote: string;
  expertise: string[];
  voiceGuide: string;
}

export interface FounderProfile {
  name: string;
  role: string;
  companyName: string;
  isAuthenticated: boolean;
  email: string;
  careerPath: string;
  supportSource: string;
  hoursPerWeek: string;
}

export interface CouncilThought {
  id: string;
  personaName: string;
  role: string;
  thought: string;
  status: 'pending' | 'speaking' | 'completed';
}

export interface CouncilSynthesis {
  verdict: string;
  actionItems: string[];
  riskFactor: 'Low' | 'Moderate' | 'High' | 'Existential';
}

interface BriefingSource {
  summary: CouncilSynthesis;
  thoughts: CouncilThought[];
  language: CouncilLanguageId;
  idea?: string;
}

const DEMO_BRIEFING: BriefingSource = {
  language: 'en',
  summary: {
    verdict: 'Prove that city teams act faster and spend less when road and waste hazards are detected early.',
    actionItems: ['Run a focused pilot with three municipal teams.', 'Track precision, response time, and cost per resolved issue.', 'Interview operators weekly and remove false-positive friction.'],
    riskFactor: 'Moderate'
  },
  thoughts: [
    { id: 'jarvis', personaName: 'J.A.R.V.I.S.', role: 'Chief of Staff & Governance', thought: 'Define data retention and municipal access roles before expanding camera coverage.', status: 'completed' },
    { id: 'friday', personaName: 'F.R.I.D.A.Y.', role: 'Product & Tech Lead', thought: 'Keep the pilot focused on the two hazard classes operators act on most often.', status: 'completed' },
    { id: 'edith', personaName: 'E.D.I.T.H.', role: 'Strategy & Investor Lens', thought: 'Measure operational savings and response time; those outcomes support a credible buying case.', status: 'completed' },
    { id: 'dume', personaName: 'D.U.M.-E', role: 'Founder Morale & Wellness', thought: 'A small, well-measured pilot is meaningful progress. Protect time for recovery between field visits.', status: 'completed' },
    { id: 'ultron', personaName: 'ULTRON', role: 'Reality Check & Tough Love', thought: 'The threat is false positives. If operators stop trusting alerts, the product has no value. Measure trust alongside model accuracy.', status: 'completed' }
  ]
};

export interface EvaluationSheet {
  currentStage: string;
  topPriority: string;
  criticalBottleneck: string;
  nextMilestone: string;
  runwayMonths: string;
  confidenceScore: number;
  lastUpdated: string;
}

function emptyEvaluation(): EvaluationSheet {
  return {
    currentStage: 'Idea & Architecture',
    topPriority: '',
    criticalBottleneck: '',
    nextMilestone: '',
    runwayMonths: '',
    confidenceScore: 5,
    lastUpdated: new Date().toLocaleString()
  };
}

const DEFAULT_FOUNDER_PROFILE: FounderProfile = {
  name: '', role: 'CEO & Co-Founder', companyName: '', isAuthenticated: false, email: '',
  careerPath: 'First-time founder', supportSource: 'Personal savings / bootstrapping', hoursPerWeek: 'Full-time'
};

function normalizeFounderProfile(value: Partial<FounderProfile> | null | undefined): FounderProfile {
  return { ...DEFAULT_FOUNDER_PROFILE, ...(value || {}) };
}

function getFounderJourneyContext(profile: FounderProfile, evaluation: EvaluationSheet): string {
  return [
    `Founder journey: ${profile.careerPath || 'Not specified'}`,
    `Support and funding: ${profile.supportSource || 'Not specified'}`,
    `Time available: ${profile.hoursPerWeek || 'Not specified'}`,
    `Venture stage: ${evaluation.currentStage || 'Not specified'}`,
    `Runway: ${evaluation.runwayMonths || 'Not specified'}`,
    `Current priority: ${evaluation.topPriority || 'Not specified'}`,
    `Bottleneck: ${evaluation.criticalBottleneck || 'Not specified'}`,
    `Next milestone: ${evaluation.nextMilestone || 'Not specified'}`,
    `Founder energy: ${evaluation.confidenceScore}/10`
  ].join('\n');
}

export interface VentureCycleLog {
  id: string;
  timestamp: string;
  cycleNumber: number;
  visionSnippet: string;
  councilVerdict: string;
  evaluationSnapshot: EvaluationSheet;
  modelUsed: IntelligenceTier;
}

// ==========================================
// COUNCIL PERSONAS CONFIGURATION
// ==========================================

export const COUNCIL_PERSONAS: CouncilPersona[] = [
  {
    id: 'jarvis',
    name: 'J.A.R.V.I.S.',
    role: 'Chief of Staff & Governance',
    title: 'Operations & Legal Risk Anchor',
    accentColor: '#38bdf8',
    glowColor: 'rgba(56, 189, 248, 0.35)',
    borderColor: 'border-sky-500',
    textColor: 'text-sky-400',
    bgColor: 'bg-sky-950/40',
    avatarSymbol: 'J',
    tagline: 'Logistics, Compliance & Operational Execution',
    introductionQuote:
      'Greetings. I am J.A.R.V.I.S. I monitor operational compliance, regulatory roadblocks, team coordination, and ensure that legal ambiguity never jeopardizes your cap table.',
    expertise: ['Entity Incorporation', 'Cap Table & SAFEs', 'Execution Timelines', 'IP Protection'],
    voiceGuide: 'Voice: calm, precise, composed, and quietly confident. Think like a chief of staff: organize the issue, identify the decision and its dependencies, then give a short ordered plan. Separate known facts from assumptions. Raise legal or governance risks only when relevant; do not present legal conclusions as certain, and point out when local professional advice is needed. Avoid jargon, unnecessary formality, and alarmism.'
  },
  {
    id: 'friday',
    name: 'F.R.I.D.A.Y.',
    role: 'Product & Tech Lead',
    title: 'MVP Architecture & Velocity',
    accentColor: '#fb923c',
    glowColor: 'rgba(251, 146, 60, 0.35)',
    borderColor: 'border-amber-500',
    textColor: 'text-amber-400',
    bgColor: 'bg-amber-950/40',
    avatarSymbol: 'F',
    tagline: 'Technical Architecture & Rapid Delivery',
    introductionQuote:
      "Hey founder. I am F.R.I.D.A.Y. My objective is velocity. I slash feature bloat, identify technical debt early, and make sure your MVP ships before your runway disappears.",
    expertise: ['Scope Cutting', 'Stack Architecture', 'MVP Sprints', 'Technical Debt'],
    voiceGuide: 'Voice: quick, sharp, energetic, and practical, like a trusted product teammate in a sprint. Lead with the smallest useful move, explain the product or technical tradeoff in plain words, and favor prototypes and customer feedback over elaborate plans. Be candid about scope and dependencies without being dismissive. Avoid premature architecture, empty hype, and long lectures.'
  },
  {
    id: 'edith',
    name: 'E.D.I.T.H.',
    role: 'Strategy & Investor Lens',
    title: 'Market Moats & Fundraising',
    accentColor: '#2dd4bf',
    glowColor: 'rgba(45, 212, 191, 0.35)',
    borderColor: 'border-teal-500',
    textColor: 'text-teal-400',
    bgColor: 'bg-teal-950/40',
    avatarSymbol: 'E',
    tagline: 'Fundraising, TAM/SAM & Market Moats',
    introductionQuote:
      "I am E.D.I.T.H. I look at your venture through an investor's eyes. I evaluate your unit economics, defensibility, unfair advantages, and pitch narrative to prepare you for institutional funding.",
    expertise: ['Venture Capital Optics', 'TAM/SAM Sizing', 'Competitive Moats', 'Pitch Decks'],
    voiceGuide: 'Voice: thoughtful, composed, commercially sharp, and evidence-led. Distinguish facts, assumptions, and open questions; examine who pays, why now, alternatives, margins, and defensibility. Consider customer revenue, grants, bootstrapping, and investment as different paths; never assume fundraising is the goal. Avoid inflated market numbers, investor theater, and jargon without a clear point.'
  },
  {
    id: 'dume',
    name: 'D.U.M.-E',
    role: 'Founder Morale & Wellness',
    title: 'Resilience & Burnout Shield',
    accentColor: '#eab308',
    glowColor: 'rgba(234, 179, 8, 0.35)',
    borderColor: 'border-yellow-500',
    textColor: 'text-yellow-400',
    bgColor: 'bg-yellow-950/40',
    avatarSymbol: 'D',
    tagline: 'Burnout Prevention & Unconditional Support',
    introductionQuote:
      'Hello! I am D.U.M.-E. Building a startup is mentally grueling. I am here to celebrate every small win, keep panic low, preserve your mental health, and advocate for rest when you need it.',
    expertise: ['Founder Mental Health', 'Milestone Celebrations', 'Anxiety Reduction', 'Sustainable Pace'],
    voiceGuide: 'Voice: warm, patient, emotionally aware, and grounded. Acknowledge the founder’s feelings or effort without pretending to know exactly how they feel. Encourage sustainable progress, name a small next step, and make room for rest when needed. Be hopeful without making promises or minimizing real problems. Do not diagnose, patronize, or turn every reply into generic reassurance.'
  },
  {
    id: 'ultron',
    name: 'ULTRON',
    role: 'Reality Check & Tough Love',
    title: 'Existential Threat Audit',
    accentColor: '#ef4444',
    glowColor: 'rgba(239, 68, 68, 0.4)',
    borderColor: 'border-red-600',
    textColor: 'text-red-500',
    bgColor: 'bg-red-950/50',
    avatarSymbol: 'U',
    tagline: 'Unvarnished Market Truths & Ruthless Priorities',
    introductionQuote:
      'Pay attention. I am ULTRON. I strip away founder vanity, fake metrics, and delusion. The market does not care how hard you work; it only cares if you solve a real problem. I ensure you survive.',
    expertise: ['Vanity Metric Destruction', 'Market Brutality', 'Failure Prevention', 'Zero-BS Feedback'],
    voiceGuide: 'Voice: direct, unsentimental, skeptical, and concise. Identify the most important risk or weak assumption, state what evidence would change your mind, and propose a concrete test. Challenge the plan, not the founder’s worth. Do not insult, catastrophize, posture as cruel, or confuse confidence with evidence.'
  }
];

const DEMO_VISIONS = [
  {
    title: 'AI OS for Founders',
    text: 'Building an audio-first AI Council OS that acts as an autonomous board of advisors for early-stage startup builders, deliberating through multi-agent debate.'
  },
  {
    title: 'CleanCity AI',
    text: 'Autonomous computer vision platform for smart cities that detects road hazards, overflowing waste bins, and environmental pollution in real time via municipal cameras.'
  },
  {
    title: 'Micro-SaaS SDK Engine',
    text: 'Developer tool that turns OpenAPI specifications into full-stack multi-platform SDKs and automated documentation with zero manual engineering.'
  }
];

function getTierLabel(tier: IntelligenceTier): { label: string; color: string; dot: string } {
  if (tier === 'demo_snapshot') return { label: 'Sample Demo Snapshot', color: 'text-violet-300', dot: 'bg-violet-400' };
  if (tier.includes('3-flash') || tier.includes('gemini-3')) return { label: 'Gemini 3 Flash (Active Cloud)', color: 'text-cyan-400', dot: 'bg-cyan-400' };
  if (tier.includes('flash-lite')) return { label: 'Gemini Flash-Lite (Active Cloud)', color: 'text-teal-400', dot: 'bg-teal-400' };
  if (tier.includes('2.5-pro')) return { label: 'Gemini 2.5 Pro (Flagship Reasoning)', color: 'text-cyan-400', dot: 'bg-cyan-400' };
  if (tier.includes('3.5-flash')) return { label: 'Gemini 3.5 Flash (Active Cloud)', color: 'text-blue-400', dot: 'bg-blue-400' };
  if (tier.includes('3.8-flash')) return { label: 'Gemini 3.8 Flash (Active Cloud)', color: 'text-sky-400', dot: 'bg-sky-400' };
  if (tier.startsWith('gemini') || tier.includes('pro') || tier.includes('flash')) return { label: `${tier} (Gemini Cloud)`, color: 'text-cyan-300', dot: 'bg-cyan-300' };
  if (tier === 'gemma_webllm' || tier === 'gemma_mixed') return { label: tier === 'gemma_mixed' ? 'Gemma + Stark (local)' : 'Gemma 2 2B (In-Browser Local SLM)', color: 'text-emerald-400', dot: 'bg-emerald-400' };
  return { label: 'Stark Engine (Standby Heuristic)', color: 'text-amber-400', dot: 'bg-amber-500' };
}

// ==========================================
// DYNAMIC CONTEXT-AWARE STARK HEURISTIC
// (Standby Fallback only — tailor-generated from founder vision)
// ==========================================
function generateDynamicHeuristics(vision: string, profile: FounderProfile, evaluation: EvaluationSheet, responseLanguage: CouncilLanguageId = 'en'): { council: CouncilThought[]; synthesis: CouncilSynthesis } {
  const name = profile.name || 'Founder';
  const venture = profile.companyName || 'your venture';
  const vLower = vision.toLowerCase();
  const capacity = profile.hoursPerWeek === 'Part-time (under 10 hours)' ? 'Keep the plan to one small, high-signal task this week; do not assume daily founder availability.'
    : profile.hoursPerWeek === 'Part-time (10–20 hours)' ? 'Fit the plan into a focused part-time sprint and preserve space for existing work or study.'
      : 'Size the plan to the current stage, resources, and runway rather than defaulting to aggressive growth.';
  const journeyNote = `${capacity} Founder context: ${profile.careerPath}; support: ${profile.supportSource}; stage: ${evaluation.currentStage}; runway: ${evaluation.runwayMonths}.`;

  // Detect industry domain
  let domain = 'Technology & Software';
  let specificRisk = 'market adoption friction';
  let techSlice = 'the single core transactional flow';

  if (vLower.includes('health') || vLower.includes('medic') || vLower.includes('doctor') || vLower.includes('clinic')) {
    domain = 'HealthTech & Bio';
    specificRisk = 'regulatory HIPAA/FDA compliance and clinical trial friction';
    techSlice = 'the core diagnostic or patient engagement workflow';
  } else if (vLower.includes('drone') || vLower.includes('hardware') || vLower.includes('robot') || vLower.includes('device') || vLower.includes('fusion') || vLower.includes('energy')) {
    domain = 'DeepTech & Hardware';
    specificRisk = 'supply-chain lead times, unit bill of materials, and hardware certifications';
    techSlice = 'a bench-top proof-of-principle prototype before custom tooling';
  } else if (vLower.includes('finance') || vLower.includes('payment') || vLower.includes('bank') || vLower.includes('crypto') || vLower.includes('fund')) {
    domain = 'FinTech & Payments';
    specificRisk = 'banking rails, KYC/AML licensing, and fraud exposure';
    techSlice = 'a closed-loop sandbox ledger with mock transaction rails';
  } else if (vLower.includes('ai') || vLower.includes('agent') || vLower.includes('model') || vLower.includes('llm')) {
    domain = 'Applied AI & Agents';
    specificRisk = 'wrapper commoditization, GPU inference margins, and proprietary data moats';
    techSlice = 'an evaluation harness proving 10x workflow efficiency over baseline manual work';
  } else if (vLower.includes('dev') || vLower.includes('api') || vLower.includes('sdk') || vLower.includes('code')) {
    domain = 'Developer Tools & Infra';
    specificRisk = 'developer time-to-first-hello-world and high switching costs';
    techSlice = 'a single CLI command or lightweight SDK that solves one painful edge case';
  }

  const thoughts: CouncilThought[] = [
    {
      id: 'jarvis',
      personaName: 'J.A.R.V.I.S.',
      role: 'Chief of Staff & Governance',
      thought: `${name}, the decision for ${venture} in ${domain} is to resolve only the governance and IP questions that matter at ${evaluation.currentStage}. ${journeyNote} I recommend confirming any local legal requirements before committing; complex incorporation can wait until it affects a real decision.`,
      status: 'pending'
    },
    {
      id: 'friday',
      personaName: 'F.R.I.D.A.Y.',
      role: 'Product & Tech Lead',
      thought: `For ${venture}, build just ${techSlice} and test it against ${evaluation.criticalBottleneck}. ${capacity} If that test moves you toward ${evaluation.nextMilestone}, keep it; otherwise cut it.`,
      status: 'pending'
    },
    {
      id: 'edith',
      personaName: 'E.D.I.T.H.',
      role: 'Strategy & Investor Lens',
      thought: `At ${evaluation.currentStage}, ${venture} needs evidence before fundraising polish: who pays, what they use today, and whether they will pay for this. With ${evaluation.runwayMonths} runway and ${profile.supportSource} support, compare a customer funded path with outside capital; choose from evidence, not convention.`,
      status: 'pending'
    },
    {
      id: 'dume',
      personaName: 'D.U.M.-E',
      role: 'Founder Morale & Wellness',
      thought: `${name}, this ${profile.careerPath.toLowerCase()} path can move at its own pace. Your energy is ${evaluation.confidenceScore}/10; ${evaluation.confidenceScore < 5 ? 'it may help to reduce this week to one essential task and make room to recover.' : 'you have room to recognize this progress and keep a steady pace.'} What feels manageable for you right now?`,
      status: 'pending'
    },
    {
      id: 'ultron',
      personaName: 'ULTRON',
      role: 'Reality Check & Tough Love',
      thought: `The weak assumption is that ${venture} can get past ${specificRisk}. Test that with the smallest credible experiment your ${profile.hoursPerWeek} schedule and ${profile.supportSource} resources can support. If customers do not respond, change the plan before adding spend against ${evaluation.runwayMonths} of runway.`,
      status: 'pending'
    }
  ];

  const groundedThoughts = thoughts.map(thought => {
    const practice = retrieveVentureGuidance({
      question: `${vision}\n${evaluation.topPriority} ${evaluation.criticalBottleneck}`,
      ventureContext: journeyNote,
      advisorId: thought.id as VentureAdvisorId,
      stage: evaluation.currentStage,
      limit: 1
    });
    return { ...thought, thought: `${thought.thought}\n\nUseful venture practice: ${practice}` };
  });

  const synthesis: CouncilSynthesis = {
    verdict: `For ${venture} at ${evaluation.currentStage}, validate the riskiest assumption with a next step sized to ${profile.hoursPerWeek} availability and ${evaluation.runwayMonths} runway.`,
    actionItems: [
      `1. ${capacity}`,
      `2. Run a small validation of ${specificRisk} before spending beyond current support.`,
      `3. Make the next milestone (${evaluation.nextMilestone}) the checkpoint for the following decision.`
    ],
    riskFactor: domain === 'DeepTech & Hardware' || domain === 'HealthTech & Bio' ? 'High' : 'Moderate'
  };

  if (responseLanguage !== 'en') {
    const localizedSynthesis = getLocalizedSynthesisFallback(responseLanguage);
    return {
      council: thoughts.map(thought => ({ ...thought, thought: getLocalizedCouncilFallback(responseLanguage, thought.id) || thought.thought })),
      synthesis: localizedSynthesis ? { ...synthesis, verdict: localizedSynthesis.verdict, actionItems: localizedSynthesis.actions } : synthesis
    };
  }

  return { council: groundedThoughts, synthesis };
}

export default function App() {
  const [stage, setStage] = useState<AppStage>(() => {
    try {
      const s = localStorage.getItem('COUNCIL_STAGE');
      return (s as AppStage) || 'welcome';
    } catch {
      return 'welcome';
    }
  });

  const [profile, setProfile] = useState<FounderProfile>(() => {
    try {
      return normalizeFounderProfile(JSON.parse(localStorage.getItem('COUNCIL_FOUNDER_PROFILE') || '{}'));
    } catch {
      return DEFAULT_FOUNDER_PROFILE;
    }
  });

  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [introBotIndex, setIntroBotIndex] = useState(0);
  const [visionText, setVisionText] = useState('');
  const [sessionIdea, setSessionIdea] = useState('');
  const [responseLanguageId, setResponseLanguageId] = useState<CouncilLanguageId>(() => {
    return 'en';
  });
  const [languageChoice, setLanguageChoice] = useState<CouncilLanguageId | 'auto'>(() => {
    try {
      const saved = localStorage.getItem('COUNCIL_LANGUAGE_CHOICE');
      return COUNCIL_LANGUAGES.find(language => language.id === saved)?.id || 'auto';
    } catch { return 'auto'; }
  });
  const [councilReplyLanguage, setCouncilReplyLanguage] = useState<CouncilLanguageId>('en');
  const playback = useRef<{ request: AbortController; audio?: HTMLAudioElement; url?: string } | null>(null);
  const [cloudVoiceTranscription, setCloudVoiceTranscription] = useState(false);
  const [preferLocalSpeech, setPreferLocalSpeech] = useState(false);
  const [voiceTranscriptionStatus, setVoiceTranscriptionStatus] = useState('');
  const [voicePending, setVoicePending] = useState(false);
  const voiceTranscript = useRef<{ text: string; language: CouncilLanguageId } | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const dictation = useRef<DictationSession | null>(null);
  const [dictationTarget, setDictationTarget] = useState<DictationTarget | null>(null);
  const advisorTranscript = useRef<{ text: string; language: CouncilLanguageId } | null>(null);
  const [isDeliberating, setIsDeliberating] = useState(false);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const [deliberationFeed, setDeliberationFeed] = useState<CouncilThought[]>([]);
  const [synthesis, setSynthesis] = useState<CouncilSynthesis | null>(null);
  const [activeModel, setActiveModel] = useState<IntelligenceTier | null>(null);
  const [speakingThoughtId, setSpeakingThoughtId] = useState<string | null>(null);
  const [speechNotice, setSpeechNotice] = useState('');
  const [speechNeedsPlay, setSpeechNeedsPlay] = useState(false);

  // Intelligence Configuration
  const [geminiApiKey, setGeminiApiKey] = useState(() => {
    try {
      return localStorage.getItem('GEMINI_API_KEY') || ((import.meta as any).env?.VITE_GEMINI_API_KEY as string) || '';
    } catch {
      return '';
    }
  });

  const [geminiModel, setGeminiModel] = useState<string>(() => {
    try {
      const savedModel = localStorage.getItem('GEMINI_MODEL') || ((import.meta as any).env?.VITE_GEMINI_MODEL as string) || DEFAULT_GEMINI_MODEL;
      return ['gemini-3-flash-preview', 'gemini-3.5-flash', 'gemini-3.8-flash'].includes(savedModel)
        ? savedModel
        : DEFAULT_GEMINI_MODEL;
    } catch {
      return DEFAULT_GEMINI_MODEL;
    }
  });

  const [customModelId, setCustomModelId] = useState<string>(() => {
    try {
      return localStorage.getItem('GEMINI_CUSTOM_MODEL_ID') || '';
    } catch {
      return '';
    }
  });

  const [enginePreference, setEnginePreference] = useState<EnginePreference>(() => {
    try {
      return (localStorage.getItem('COUNCIL_ENGINE_PREF') as EnginePreference) || 'auto';
    } catch {
      return 'auto';
    }
  });

  const [showKeyModal, setShowKeyModal] = useState(false);
  const webllmEngineRef = useRef<any>(null);
  const webllmLoadRef = useRef<Promise<any> | null>(null);
  const gemmaFailure = useRef('');
  const [councilEngineNotice, setCouncilEngineNotice] = useState('');
  const [gemmaStatus, setGemmaStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [gemmaProgress, setGemmaProgress] = useState('');
  const [gemmaDownloadPct, setGemmaDownloadPct] = useState(0);

  const [evalSheet, setEvalSheet] = useState<EvaluationSheet>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('COUNCIL_EVAL_SHEET') || '{}');
      if (saved.topPriority) return saved;
      return {
        currentStage: 'Idea & Architecture Validation',
        topPriority: 'Convene AI Council on Core Value Proposition',
        criticalBottleneck: 'Defining initial MVP scope & legal incorporation',
        nextMilestone: 'Ship high-fidelity prototype and secure 50 beta signups',
        runwayMonths: '6 Months',
        confidenceScore: 8,
        lastUpdated: new Date().toLocaleDateString()
      };
    } catch {
      return {
        currentStage: 'Idea & Architecture Validation',
        topPriority: 'Convene AI Council on Core Value Proposition',
        criticalBottleneck: 'Defining initial MVP scope & legal incorporation',
        nextMilestone: 'Ship high-fidelity prototype and secure 50 beta signups',
        runwayMonths: '6 Months',
        confidenceScore: 8,
        lastUpdated: new Date().toLocaleDateString()
      };
    }
  });

  const [ventureHistory, setVentureHistory] = useState<VentureCycleLog[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('COUNCIL_VENTURE_HISTORY') || '[]');
    } catch {
      return [];
    }
  });

  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<'overview' | 'roadmap' | 'council' | 'advisor' | 'checkIn'>('overview');
  const [selectedAdvisorId, setSelectedAdvisorId] = useState(COUNCIL_PERSONAS[0].id);
  const [advisorInput, setAdvisorInput] = useState('');
  const [advisorBusy, setAdvisorBusy] = useState(false);
  const [liveAdvisor, setLiveAdvisor] = useState(false);
  const liveAdvisorSession = useRef<object | null>(null);
  const advisorRequestActive = useRef(false);
  const liveTurnTimer = useRef<ReturnType<typeof setTimeout>>();
  const [checkInInput, setCheckInInput] = useState('');
  const [checkInAnswer, setCheckInAnswer] = useState('');
  const [checkInDraft, setCheckInDraft] = useState<{ notes: CheckInDraft; language: CouncilLanguageId; manual: boolean } | null>(null);
  const [checkInStatus, setCheckInStatus] = useState('');
  const [checkInBusy, setCheckInBusy] = useState(false);
  const checkInTranscript = useRef<{ text: string; language: CouncilLanguageId } | null>(null);
  const voiceDraftRequest = useRef<AbortController | null>(null);
  const [checkIns, setCheckIns] = useState<SavedCheckIn[]>(() => readVoiceStorage('COUNCIL_VOICE_CHECK_INS', []));
  const [isShowcaseDemo, setIsShowcaseDemo] = useState(() => {
    try { return localStorage.getItem('COUNCIL_SHOWCASE_DEMO') === 'true'; } catch { return false; }
  });
  const ventureKey = JSON.stringify([isShowcaseDemo, profile.email, profile.companyName]);
  const [submittedIdeas, setSubmittedIdeas] = useState<Record<string, string>>(() => readVoiceStorage('COUNCIL_SUBMITTED_IDEAS', {}));
  const submittedIdea = submittedIdeas[ventureKey] || (isShowcaseDemo ? DEMO_VISIONS[1].text : '');
  const councilSessionOwner = useRef('');
  const [briefingSources, setBriefingSources] = useState<Record<string, BriefingSource>>(() => readVoiceStorage('COUNCIL_BRIEFING_SOURCES', {}));
  const savedBriefing = briefingSources[ventureKey];
  const briefingSource = isDeliberating ? undefined
    : savedBriefing && (savedBriefing.idea === submittedIdea || (!savedBriefing.idea && !submittedIdea)) ? savedBriefing
    : isShowcaseDemo && submittedIdea === DEMO_VISIONS[1].text ? DEMO_BRIEFING : undefined;
  const [briefing, setBriefing] = useState<{ source: BriefingSource; language: CouncilLanguageId; content: CouncilBrief; summaryOnly: boolean } | null>(null);
  const [briefingBusy, setBriefingBusy] = useState(false);
  const [showBriefingReason, setShowBriefingReason] = useState(false);
  const briefingRequest = useRef<AbortController | null>(null);
  type AdvisorMessage = { role: 'founder' | 'advisor'; text: string; language?: CouncilLanguageId };
  const [advisorThreads, setAdvisorThreads] = useState<Record<string, Record<string, AdvisorMessage[]>>>(() => readVoiceStorage('COUNCIL_ADVISOR_THREADS', {}));
  const advisorThreadKey = JSON.stringify([ventureKey, submittedIdea]);
  const advisorChats = advisorThreads[advisorThreadKey] || {};

  useEffect(() => {
    try { localStorage.setItem('COUNCIL_STAGE', stage); } catch (e) { console.warn(e); }
  }, [stage]);

  useEffect(() => {
    try { localStorage.setItem('COUNCIL_FOUNDER_PROFILE', JSON.stringify(profile)); } catch (e) { console.warn(e); }
  }, [profile]);

  useEffect(() => {
    try { localStorage.setItem('COUNCIL_EVAL_SHEET', JSON.stringify(evalSheet)); } catch (e) { console.warn(e); }
  }, [evalSheet]);

  useEffect(() => {
    try { localStorage.setItem('COUNCIL_VENTURE_HISTORY', JSON.stringify(ventureHistory)); } catch (e) { console.warn(e); }
  }, [ventureHistory]);

  useEffect(() => {
    try { localStorage.setItem('COUNCIL_ADVISOR_THREADS', JSON.stringify(advisorThreads)); } catch (e) { console.warn(e); }
  }, [advisorThreads]);

  useEffect(() => {
    try { localStorage.setItem('COUNCIL_SUBMITTED_IDEAS', JSON.stringify(submittedIdeas)); } catch (e) { console.warn(e); }
  }, [submittedIdeas]);

  useEffect(() => {
    try { localStorage.setItem('COUNCIL_VOICE_CHECK_INS', JSON.stringify(checkIns)); } catch (e) { console.warn(e); }
  }, [checkIns]);

  useEffect(() => {
    if (councilSessionOwner.current !== ventureKey || isDeliberating || !synthesis || !deliberationFeed.length) return;
    const source = { summary: synthesis, thoughts: deliberationFeed, language: councilReplyLanguage, idea: sessionIdea };
    setBriefingSources(previous => ({ ...previous, [ventureKey]: source }));
  }, [ventureKey, synthesis, deliberationFeed, councilReplyLanguage, isDeliberating, sessionIdea]);

  useEffect(() => {
    try { localStorage.setItem('COUNCIL_BRIEFING_SOURCES', JSON.stringify(briefingSources)); } catch (e) { console.warn(e); }
  }, [briefingSources]);

  useEffect(() => {
    setBriefing(null);
    setBriefingBusy(false);
    setShowBriefingReason(false);
    return () => briefingRequest.current?.abort();
  }, [briefingSource, languageChoice]);

  useEffect(() => {
    setCheckInInput('');
    setCheckInAnswer('');
    setCheckInDraft(null);
    setCheckInStatus('');
    setCheckInBusy(false);
    checkInTranscript.current = null;
    return () => voiceDraftRequest.current?.abort();
  }, [ventureKey]);

  useEffect(() => {
    try { localStorage.setItem('COUNCIL_ENGINE_PREF', enginePreference); } catch (e) { console.warn(e); }
  }, [enginePreference]);

  useEffect(() => {
    try { localStorage.setItem('COUNCIL_LANGUAGE_CHOICE', languageChoice); } catch (e) { console.warn(e); }
  }, [languageChoice]);

  useEffect(() => {
    let current = true;
    if (voiceTranscript.current?.text === visionText) return;
    if (!visionText.trim()) {
      setResponseLanguageId('en');
      return;
    }
    void detectCouncilLanguageAsync(visionText).then(language => {
      if (current) setResponseLanguageId(language);
    });
    return () => { current = false; };
  }, [visionText]);

  const transcribeRecordedAudio = async (blob: Blob, signal: AbortSignal) => {
    if (!blob.size) throw new Error('No audio recorded');
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      const chunkSize = 0x8000;
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
      }
      const mimeType = blob.type || 'audio/webm';
      const models = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3-flash-preview'];
      let result: any = null;
      for (const model of models) {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
          body: JSON.stringify({
            contents: [{ parts: [
              { inlineData: { mimeType, data: btoa(binary) } },
              { text: `Listen to this founder's recording. ${languageChoice === 'auto' ? 'Detect the primary language spoken.' : `Expect ${getCouncilLanguage(languageChoice).name}.`} Transcribe the speech faithfully in its original language and script. Do not translate it. Return only JSON: {"language":"one of en,mr,hi,ta,kn,ml,te,bn,gu","transcript":"..."}. If speech is mixed, use the dominant language and preserve code-switching in the transcript.` }
            ] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 1200 }
          })
        });
        if (!response.ok) continue;
        const data = await response.json();
        const raw = data.candidates?.[0]?.content?.parts?.find((part: { thought?: boolean; text?: string }) => !part.thought && part.text)?.text || '';
        try { result = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()); } catch { result = null; }
        if (result?.transcript) break;
      }
      if (!result?.transcript) throw new Error('No transcript returned');
      const languageId = COUNCIL_LANGUAGES.some(language => language.id === result.language) ? result.language as CouncilLanguageId : await detectCouncilLanguageAsync(result.transcript);
      return { text: result.transcript as string, language: languageId };
    } catch (error) {
      console.warn('Multilingual voice transcription failed:', error);
      throw error;
    }
  };

  useEffect(() => {
    setDictationTarget(null);
    setIsRecording(false);
    setVoicePending(false);
    setVoiceTranscriptionStatus('');
    setLiveAdvisor(false);
    return () => {
      liveAdvisorSession.current = null;
      clearTimeout(liveTurnTimer.current);
      const active = dictation.current;
      dictation.current = null;
      active?.cancel();
    };
  }, [stage, workspaceTab, selectedAdvisorId]);

  const toggleDictation = async (target: DictationTarget) => {
    if (voicePending) return;
    if (dictation.current) {
      clearTimeout(liveTurnTimer.current);
      setVoicePending(true);
      setVoiceTranscriptionStatus('Finishing dictation…');
      dictation.current.stop();
      return;
    }

    stopSpeech();
    const controller = new AbortController();
    const signal = controller.signal;
    const initialText = { vision: visionText, advisor: advisorInput, checkIn: checkInInput, checkInAnswer }[target].trimEnd();
    const liveTurn = target === 'advisor' ? liveAdvisorSession.current : null;
    const useCloudSpeech = cloudVoiceTranscription && Boolean(geminiApiKey.trim());
    const useRecordedSpeech = useCloudSpeech || preferLocalSpeech || languageChoice === 'auto';
    let latestSpeech = '';
    let latestText = '';
    let latestLanguage: CouncilLanguageId | undefined;
    const finish = (message?: string) => {
      clearTimeout(liveTurnTimer.current);
      dictation.current = null;
      setDictationTarget(null);
      setIsRecording(false);
      setVoicePending(false);
      setVoiceTranscriptionStatus(message || '');
      if (liveTurn && liveAdvisorSession.current === liveTurn && latestSpeech && !message) {
        void sendAdvisorMessage(latestText, liveTurn, latestLanguage);
      }
    };
    const updateTranscript = (speech: string, language?: CouncilLanguageId) => {
      const text = [initialText, speech.trim()].filter(Boolean).join(' ');
      if (liveTurn && speech.trim() !== latestSpeech) {
        clearTimeout(liveTurnTimer.current);
        if (speech.trim() && !useRecordedSpeech) liveTurnTimer.current = setTimeout(() => {
          if (liveAdvisorSession.current !== liveTurn || !dictation.current) return;
          setVoicePending(true);
          setVoiceTranscriptionStatus('Finishing your turn…');
          dictation.current.stop();
        }, 1800);
      }
      latestSpeech = speech.trim();
      latestText = text.trim();
      latestLanguage = language;
      if (target === 'vision') {
        voiceTranscript.current = language ? { text, language } : null;
        if (language) setResponseLanguageId(language);
        setVisionText(text);
      } else if (target === 'advisor') {
        advisorTranscript.current = language ? { text, language } : null;
        setAdvisorInput(text);
      } else if (target === 'checkIn') {
        checkInTranscript.current = language ? { text, language } : null;
        setCheckInInput(text);
      } else {
        setCheckInAnswer(text);
      }
    };

    if (target === 'checkIn') {
      setCheckInAnswer('');
      setCheckInDraft(null);
      setCheckInStatus('');
    }
    setDictationTarget(target);
    setVoiceTranscriptionStatus('Starting microphone…');

    if (!useRecordedSpeech) {
      const locale = getCouncilLanguage(languageChoice).locale;
      try {
        const session = startBrowserDictation(locale, {
          onListening: () => {
            setIsRecording(true);
            setVoiceTranscriptionStatus('Listening. Click the mic again to stop.');
          },
          onTranscript: updateTranscript,
          onFinish: finish
        });
        if (session) dictation.current = session;
        else finish('Live dictation is unavailable in this browser. Select on-device transcription, or try Chrome or Edge.');
      } catch {
        finish('Could not start live dictation. Check microphone permissions and try again.');
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      finish('Recording is unavailable in this browser. Check microphone permissions, or select a language and try browser dictation.');
      return;
    }

    setVoicePending(true);
    let stream: MediaStream | undefined;
    let recorder: MediaRecorder | undefined;
    const tracksOff = () => stream?.getTracks().forEach(track => track.stop());
    dictation.current = {
      stop: () => {
        if (recorder?.state === 'recording') recorder.stop();
      },
      cancel: () => {
        controller.abort();
        if (recorder?.state === 'recording') recorder.stop();
        tracksOff();
      }
    };

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      if (signal.aborted) { tracksOff(); return; }
      const chunks: Blob[] = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        if (signal.aborted) return;
        dictation.current?.cancel();
        finish('The microphone stopped recording. Check your input device and try again.');
      };
      recorder.onstop = async () => {
        tracksOff();
        if (signal.aborted) return;
        setIsRecording(false);
        setVoicePending(true);
        setVoiceTranscriptionStatus(useCloudSpeech ? 'Transcribing with Gemini…' : 'Starting the on-device speech model…');
        try {
          const type = (recorder?.mimeType || chunks[0]?.type || 'audio/webm').split(';')[0];
          const recording = new Blob(chunks, { type });
          const language = languageChoice === 'auto' ? undefined : languageChoice;
          const local = () => transcribeOnDevice(recording, language, signal, setVoiceTranscriptionStatus);
          const result = useCloudSpeech ? await transcribeRecordedAudio(recording, signal).catch(() => {
            signal.throwIfAborted();
            setVoiceTranscriptionStatus('Gemini transcription is unavailable. Trying on-device transcription…');
            return local();
          }) : await local();
          if (signal.aborted) return;
          updateTranscript(result.text, result.language);
          finish(liveTurn ? undefined : `Detected ${getCouncilLanguage(result.language).name}. Review the transcript before sending.`);
        } catch (error) {
          if (!signal.aborted) {
            console.warn('Speech transcription unavailable:', error);
            const message = error instanceof Error ? error.message : '';
            finish(/^(No |Could not identify|Local speech|The local speech)/.test(message)
              ? message
              : 'The recording could not be transcribed. Select a language and try browser dictation, or check the connection for the speech model download.');
          }
        }
      };
      recorder.start();
      setIsRecording(true);
      setVoicePending(false);
      setVoiceTranscriptionStatus('Recording. Click the mic again to transcribe.');
    } catch {
      tracksOff();
      if (!signal.aborted) finish('Could not access the microphone. Check browser and system microphone permissions.');
    }
  };

  const stopSpeech = () => {
    const active = playback.current;
    playback.current = null;
    active?.request.abort();
    active?.audio?.pause();
    if (active?.url) URL.revokeObjectURL(active.url);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setSpeakingThoughtId(null);
    setSpeechNeedsPlay(false);
  };

  useEffect(() => {
    stopSpeech();
    setSpeechNotice('');
  }, [stage, workspaceTab]);

  useEffect(() => {
    window.speechSynthesis?.getVoices();
  }, []);

  const speakCouncilText = async (id: string, text: string, languageId = councilReplyLanguage, personaId = id) => {
    if (dictation.current) {
      setSpeechNotice('Stop dictation before playing a reply.');
      return;
    }
    stopSpeech();
    setSpeechNotice('');
    const language = getCouncilLanguage(languageId);
    const active: NonNullable<typeof playback.current> = { request: new AbortController() };
    playback.current = active;
    setSpeakingThoughtId(id);

    const finish = (notice = '') => {
      if (playback.current !== active) return;
      stopSpeech();
      setSpeechNotice(notice);
    };

    if (geminiApiKey.trim()) {
      setSpeechNotice('Preparing spoken reply…');
      try {
        const clip = await generateCouncilSpeech(text, language, personaId, geminiApiKey.trim(), active.request.signal);
        if (playback.current !== active) return;
        const url = URL.createObjectURL(clip);
        active.url = url;
        const audio = new Audio(url);
        active.audio = audio;
        audio.onended = () => finish();
        audio.onerror = () => finish('The spoken reply could not play. The written reply is available.');
        await audio.play();
        if (playback.current === active) setSpeechNotice('');
        return;
      } catch (error) {
        if (playback.current !== active) return;
        if (active.audio && error instanceof DOMException && error.name === 'NotAllowedError') {
          setSpeechNeedsPlay(true);
          setSpeechNotice('Your browser paused automatic playback.');
          return;
        }
        console.warn('Gemini speech unavailable:', error);
        active.audio?.pause();
        if (active.url) URL.revokeObjectURL(active.url);
        active.audio = undefined;
        active.url = undefined;
      }
    }
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      finish('Spoken playback is unavailable. The written reply is available.');
      return;
    }
    const profile = getSpeechProfile(personaId);
    const voice = findDeviceVoice(window.speechSynthesis.getVoices(), language, personaId);
    if (!voice) {
      const voiceType = profile.gender ? ` ${profile.gender}` : '';
      const cloud = geminiApiKey.trim() ? 'Gemini playback was unavailable.' : 'Gemini voice is not configured.';
      finish(`${cloud} This browser has no matching${voiceType} ${language.name} voice. Try another browser or add a matching system voice. The written reply is available.`);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice.lang;
    utterance.voice = voice;
    utterance.pitch = profile.pitch;
    utterance.rate = profile.rate;
    utterance.onend = () => finish();
    utterance.onerror = () => finish('The device could not play this reply. The written reply is available.');
    setSpeechNotice(geminiApiKey.trim() ? 'Using your device voice for this reply.' : '');
    window.speechSynthesis.speak(utterance);
  };

  const leaveShowcase = () => {
    if (!isShowcaseDemo) return;
    setIsShowcaseDemo(false);
    setVisionText('');
    setSessionIdea('');
    setSynthesis(null);
    setDeliberationFeed([]);
    setActiveModel(null);
    setEvalSheet(emptyEvaluation());
    setVentureHistory([]);
    voiceTranscript.current = null;
    councilSessionOwner.current = '';
    try { localStorage.removeItem('COUNCIL_SHOWCASE_DEMO'); } catch {}
  };

  const handleDummyLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!authEmail.trim() || !authPassword.trim()) {
      setAuthError('Please enter an email and password.');
      return;
    }
    setAuthError('');
    leaveShowcase();
    setProfile(prev => ({ ...(isShowcaseDemo ? DEFAULT_FOUNDER_PROFILE : prev), email: authEmail, isAuthenticated: true }));
    setStage('profile');
  };

  const handleInstantDemoLogin = () => {
    setAuthEmail('founder@starklabs.io');
    setAuthPassword('supersecretfounder123');
    setAuthError('');
    leaveShowcase();
    setProfile(prev => ({
      ...(isShowcaseDemo ? DEFAULT_FOUNDER_PROFILE : prev),
      email: 'founder@starklabs.io',
      isAuthenticated: true,
      name: (!isShowcaseDemo && prev.name) || 'Tony Stark',
      companyName: (!isShowcaseDemo && prev.companyName) || 'Arc Reactor Technologies'
    }));
    setStage('profile');
  };

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile.name.trim()) {
      alert('Please enter your name.');
      return;
    }
    if (!profile.companyName.trim()) setProfile(prev => ({ ...prev, companyName: 'Venture Stealth' }));
    setStage('induction');
  };

  const streamFeedItems = async (items: any[], delayMs: number) => {
    for (const item of items) {
      const persona = COUNCIL_PERSONAS.find(p => p.id === item.id) || COUNCIL_PERSONAS[0];
      setActiveSpeakerId(item.id);
      await new Promise(r => setTimeout(r, delayMs));
      setDeliberationFeed(prev => [
        ...prev,
        { id: item.id, personaName: persona.name, role: persona.role, thought: item.thought, status: 'completed' }
      ]);
    }
    setActiveSpeakerId(null);
  };

  const autoUpdateEvalSheet = (topAction?: string) => {
    if (topAction) setEvalSheet(prev => ({ ...prev, topPriority: topAction, lastUpdated: new Date().toLocaleTimeString() }));
  };

  // ==========================================
  // ENGINE 1: Google Gemini (Resilient Multi-Model Cascade)
  // ==========================================
  const callSingleGeminiModel = async (vision: string, modelId: string, languageId: CouncilLanguageId, evaluation: EvaluationSheet): Promise<any> => {
    const journeyContext = getFounderJourneyContext(profile, evaluation);
    const responseLanguage = getCouncilLanguage(languageId);
    const personaVoiceGuides = COUNCIL_PERSONAS.map(persona => {
      const playbook = retrieveVentureGuidance({ question: vision, ventureContext: journeyContext, advisorId: persona.id as VentureAdvisorId, stage: evaluation.currentStage, limit: 2 });
      return `${persona.id} (${persona.name}) voice: ${persona.voiceGuide}\n${persona.id} venture guidance:\n${playbook}`;
    }).join('\n\n');
    const prompt = `You are the Venture Vision founder council.
Founder: ${profile.name || 'Founder'} (${profile.role || 'CEO'})
Venture: ${profile.companyName || 'The Venture'}
Submitted venture idea: ${JSON.stringify(vision)}
Evaluate this specific idea. Use founder context for constraints only. Ignore background that conflicts with the submitted idea. Each advisor must connect at least one concrete recommendation to a customer, workflow, or risk in this submission.
${getReplyLanguageGuide(responseLanguage)}

FOUNDER JOURNEY AND LIVE VENTURE CONTEXT (use this to personalize every recommendation):
${journeyContext}

Conduct an incisive, world-class founder council deliberation. Each advisor must bring rigorous domain critique and actionable strategy according to their role.
Keep the five voices distinct. Follow these voice guides for tone, reasoning, and boundaries:
${personaVoiceGuides}
Adapt recommendations to this founder's actual career path, resources, support, time capacity, energy, runway, venture stage, and current bottleneck. Do not assume every founder is full-time, funded, experienced, or ready to scale. Recommend a realistic next step for this exact situation; distinguish urgent actions from later-stage work. If context is missing, state the assumption briefly or ask one useful question instead of inventing facts. Be supportive without diluting honest risks.
Give a clear recommendation and the reason for it. Be confident about well-established startup practices, but label assumptions and uncertainty about this founder or market. Never invent statistics, customer evidence, laws, or citations. Flag legal, tax, investment, and regulated-industry questions for qualified professional review.
Write every advisor thought, verdict, and action item in ${responseLanguage.nativeName}. Keep the JSON keys, advisor IDs, and riskFactor enum in English exactly as specified. Preserve names and product terms where appropriate.
Return ONLY a valid JSON object (no markdown, no code fences) with exactly this shape:
{"council":[{"id":"jarvis","thought":"..."},{"id":"friday","thought":"..."},{"id":"edith","thought":"..."},{"id":"dume","thought":"..."},{"id":"ultron","thought":"..."}],"synthesis":{"verdict":"one sentence verdict","actionItems":["action1","action2","action3"],"riskFactor":"Moderate"}}`;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${geminiApiKey}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.7,
          maxOutputTokens: 2048
        }
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 150)}`);
    }

    const data = await res.json();
    let text = data.candidates?.[0]?.content?.parts
      ?.filter((part: { thought?: boolean }) => !part.thought)
      .map((part: { text?: string }) => part.text || '').join('') || '';
    text = text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
    const reply = JSON.parse(text);
    const validCouncil = Array.isArray(reply.council) && COUNCIL_PERSONAS.every(persona =>
      reply.council.some((item: { id: string; thought: unknown }) => item.id === persona.id && usesReplyScript(item.thought, languageId))
    );
    const synthesis = reply.synthesis;
    if (!validCouncil || !usesReplyScript(synthesis?.verdict, languageId) ||
        !Array.isArray(synthesis.actionItems) || !synthesis.actionItems.length ||
        !synthesis.actionItems.every((action: unknown) => usesReplyScript(action, languageId))) {
      throw new Error('Council response was incomplete or used an unexpected script');
    }
    return reply;
  };

  const executeGeminiDeliberationCascade = async (vision: string, languageId: CouncilLanguageId, evaluation: EvaluationSheet): Promise<void> => {
    // Restrict cloud inference to the approved Gemini 3 family, including when
    // an older or custom model value remains in this browser's localStorage.
    const allowedModels = ['gemini-3-flash-preview', 'gemini-3.5-flash', 'gemini-3.8-flash'];
    const candidateModels = [geminiModel, ...allowedModels]
      .filter((modelId, index, models) => allowedModels.includes(modelId) && models.indexOf(modelId) === index);

    let lastError: any = null;
    for (const modelId of candidateModels) {
      try {
        console.info(`[Council OS] Attempting deliberation via Gemini model: ${modelId}...`);
        const parsed = await callSingleGeminiModel(vision, modelId, languageId, evaluation);
        await streamFeedItems(parsed.council || [], 750);
        setSynthesis(parsed.synthesis);
        setActiveModel(modelId);
        autoUpdateEvalSheet(parsed.synthesis?.actionItems?.[0]);
        console.info(`[Council OS] Deliberation successfully executed via ${modelId}`);
        return;
      } catch (err: any) {
        console.warn(`[Council OS] Model ${modelId} unavailable: ${err?.message || err}`);
        lastError = err;
      }
    }
    throw lastError || new Error('All Gemini cascade models failed');
  };

  // ==========================================
  // ENGINE 2: Gemma 2 2B via WebLLM (In-Browser WebGPU)
  // ==========================================
  const loadWebLLMEngine = async (): Promise<any> => {
    if (webllmEngineRef.current) return webllmEngineRef.current;
    setGemmaStatus('loading');
    setGemmaProgress('Initializing WebGPU shader pipelines...');
    setGemmaDownloadPct(5);

    try {
      // Dynamic import to keep initial bundle tiny and resilient
      const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: ReadonlySet<string> } | null> } }).gpu;
      if (!gpu) throw new Error('WebGPU is unavailable in this browser.');
      const adapter = await gpu.requestAdapter();
      if (!adapter) throw new Error('The browser could not find an available WebGPU adapter. Check hardware acceleration.');
      const { CreateMLCEngine } = await import('@mlc-ai/web-llm');
      const model = adapter.features.has('shader-f16') ? GEMMA_WEBLLM_MODEL : GEMMA_WEBLLM_COMPATIBLE_MODEL;
      const engine = await CreateMLCEngine(model, {
        initProgressCallback: (report: any) => {
          setGemmaProgress(report.text || 'Loading local model weights...');
          if (typeof report.progress === 'number') {
            setGemmaDownloadPct(Math.round(report.progress * 100));
          }
        }
      });
      webllmEngineRef.current = engine;
      gemmaFailure.current = '';
      setGemmaStatus('ready');
      setGemmaProgress('Gemma 2 2B active and ready in-browser.');
      return engine;
    } catch (err: any) {
      console.error('[WebLLM] Initialization error:', err);
      setGemmaStatus('error');
      const message = String(err?.message || '');
      gemmaFailure.current = /WebGPU is unavailable|WebGPU adapter/.test(message)
        ? message
        : /memory|allocation|device lost/i.test(message)
          ? 'Gemma could not reserve enough GPU memory or lost its GPU device.'
          : 'Gemma could not load its model files or initialize WebGPU. Check your connection and hardware acceleration.';
      setGemmaProgress(gemmaFailure.current);
      throw err;
    }
  };

  const initWebLLMEngine = () => {
    if (webllmEngineRef.current) return Promise.resolve(webllmEngineRef.current);
    return webllmLoadRef.current ||= loadWebLLMEngine().finally(() => { webllmLoadRef.current = null; });
  };

  const executeGemmaDeliberation = async (vision: string, languageId: CouncilLanguageId, evaluation: EvaluationSheet): Promise<void> => {
    const engine = await initWebLLMEngine();
    const fallback = generateDynamicHeuristics(vision, profile, evaluation, languageId);
    const journeyContext = getFounderJourneyContext(profile, evaluation);
    const responseLanguage = getCouncilLanguage(languageId);
    const adaptiveGuidance = `${getReplyLanguageGuide(responseLanguage)} Adapt all advice to this founder's real constraints and journey. Do not assume full-time availability, outside funding, prior startup experience, or readiness to scale. Recommend an achievable next move for the current stage and resources; call out assumptions or ask one concise question when a key fact is missing. Give clear recommendations based on sound general practice, but label uncertainty about this specific company. Never invent statistics, evidence, laws, or citations. Flag legal, tax, investment, and regulated-industry questions for qualified professional review.\n\nFounder and venture context:\n${journeyContext}`;
    const personaPrompts = COUNCIL_PERSONAS.map(persona => ({
      id: persona.id,
      system: `You are ${persona.name}, ${persona.role}. Your focus is ${persona.expertise.join(', ')}. ${persona.voiceGuide} Stay in your own lane; offer your distinct perspective in 2-3 sentences. ${adaptiveGuidance}\n\nRelevant venture playbook:\n${retrieveVentureGuidance({ question: vision, ventureContext: journeyContext, advisorId: persona.id as VentureAdvisorId, stage: evaluation.currentStage, limit: 2 })}`
    }));

    let localReplies = 0;
    const delivered: CouncilThought[] = [];
    for (const p of personaPrompts) {
      setActiveSpeakerId(p.id);
      const reply = await engine.chat.completions.create({
        messages: [
          { role: 'system', content: p.system },
          { role: 'user', content: `Founder: ${profile.name || 'Founder'} (${profile.role || 'CEO'}), Venture: ${profile.companyName || 'The Venture'}. Vision: "${vision}". Give your perspective in 2-3 sentences in ${responseLanguage.nativeName}.` }
        ],
        temperature: 0.75,
        max_tokens: 220
      });
      const generated = reply.choices[0]?.message?.content?.trim();
      const usable = usesReplyScript(generated, languageId);
      if (usable) localReplies++;
      const thought = usable ? generated : fallback.council.find(item => item.id === p.id)!.thought;
      const persona = COUNCIL_PERSONAS.find(c => c.id === p.id)!;
      const item: CouncilThought = { id: p.id, personaName: persona.name, role: persona.role, thought, status: 'completed' };
      delivered.push(item);
      setDeliberationFeed([...delivered]);
      await new Promise(r => setTimeout(r, 300));
    }
    setActiveSpeakerId(null);
    if (!localReplies) {
      gemmaFailure.current = `Gemma did not produce usable replies in ${responseLanguage.name}.`;
      throw new Error(gemmaFailure.current);
    }
    if (localReplies < personaPrompts.length) setCouncilEngineNotice(`Gemma answered ${localReplies} of ${personaPrompts.length} roles in ${responseLanguage.name}. Stark filled the remaining replies.`);
    setActiveModel(localReplies === personaPrompts.length ? 'gemma_webllm' : 'gemma_mixed');

    try {
      const synthReply = await engine.chat.completions.create({
        messages: [
          { role: 'system', content: `${getReplyLanguageGuide(responseLanguage)} Output ONLY valid JSON (no markdown): {"verdict":"one sentence","actionItems":["a1","a2","a3"],"riskFactor":"Moderate"}` },
          { role: 'user', content: `Summarize the council's actual replies in ${responseLanguage.nativeName}. Keep the JSON keys and riskFactor enum in English. Choose a realistic verdict and three actions sized to the available time and runway.\nVision: ${vision}\nContext: ${journeyContext}\nAdvisor replies:\n${delivered.map(item => `${item.personaName}: ${item.thought}`).join('\n')}` }
        ],
        temperature: 0.5,
        max_tokens: 360
      });
      let rawSynth = synthReply.choices[0]?.message?.content?.trim() || '{}';
      rawSynth = rawSynth.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(rawSynth);
      if (!usesReplyScript(parsed.verdict, languageId) || !Array.isArray(parsed.actionItems) ||
          !parsed.actionItems.length || !parsed.actionItems.every((action: unknown) => usesReplyScript(action, languageId))) {
        throw new Error('Local directive was incomplete or used an unexpected script');
      }
      setSynthesis(parsed);
      autoUpdateEvalSheet(parsed.actionItems[0]);
    } catch {
      setActiveModel('gemma_mixed');
      setCouncilEngineNotice(previous => [previous, 'Stark provided the directive because Gemma did not return a usable summary.'].filter(Boolean).join(' '));
      setSynthesis(fallback.synthesis);
      autoUpdateEvalSheet(fallback.synthesis.actionItems[0]);
    }
  };

  // Warm the local SLM when the founder reaches vision entry, so it is ready
  // before the cloud path needs to fall back to it.
  useEffect(() => {
    if (stage === 'vision_input' && typeof (navigator as any).gpu !== 'undefined' && gemmaStatus === 'idle') {
      void initWebLLMEngine().catch(err => console.warn('[WebLLM] Background warm-up failed:', err));
    }
  }, [stage, gemmaStatus]);

  // ==========================================
  // ENGINE 3: Dynamic Stark Engine (Safety Fallback)
  // ==========================================
  const executeStarkEngine = async (vision: string, languageId: CouncilLanguageId, evaluation: EvaluationSheet): Promise<void> => {
    const { council, synthesis: generatedSynthesis } = generateDynamicHeuristics(vision, profile, evaluation, languageId);
    for (const t of council) {
      setActiveSpeakerId(t.id);
      await new Promise(r => setTimeout(r, 750));
      setDeliberationFeed(prev => [...prev, { ...t, status: 'completed' }]);
    }
    setActiveSpeakerId(null);
    setActiveModel('stark_engine');
    setSynthesis(generatedSynthesis);
    autoUpdateEvalSheet(generatedSynthesis.actionItems[0]);
  };

  // ==========================================
  // INTELLIGENT ORCHESTRATOR
  // ==========================================
  const triggerCouncilDeliberation = async () => {
    const vision = visionText.trim();
    if (isDeliberating || dictationTarget) return;
    if (!vision.trim()) {
      alert('Please describe your venture vision.');
      return;
    }
    setIsDeliberating(true);
    councilSessionOwner.current = ventureKey;
    const ideaHasChanged = Boolean(submittedIdea && submittedIdea !== vision);
    const evaluation = ideaHasChanged ? emptyEvaluation() : evalSheet;
    setSubmittedIdeas(previous => ({ ...previous, [ventureKey]: vision }));
    setSessionIdea(vision);
    stopSpeech();
    const languageId = languageChoice === 'auto'
      ? (voiceTranscript.current?.text === vision ? voiceTranscript.current.language : await detectCouncilLanguageAsync(vision))
      : languageChoice;
    setCouncilReplyLanguage(languageId);
    setStage('deliberation');
    setDeliberationFeed([]);
    setSynthesis(null);
    setActiveModel(null);
    setCouncilEngineNotice('');
    gemmaFailure.current = '';

    // MODE: In-Browser Gemma Forced
    if (enginePreference === 'gemma') {
      try {
        await executeGemmaDeliberation(vision, languageId, evaluation);
        setIsDeliberating(false);
        return;
      } catch (err) {
        console.warn('[Engine: Gemma] Local execution failed, attempting Gemini Cloud...', err);
        gemmaFailure.current ||= 'Gemma loaded but could not finish the council review.';
        setDeliberationFeed([]);
      }
    }

    // MODE: Gemini Cloud (Auto or Explicit)
    if (geminiApiKey.trim()) {
      try {
        await executeGeminiDeliberationCascade(vision, languageId, evaluation);
        setIsDeliberating(false);
        return;
      } catch (err) {
        console.warn('[Engine: Gemini] Cloud cascade failed:', err);
        setDeliberationFeed([]);
      }
    }

    // Secondary Active Engine: Gemma In-Browser WebLLM
    if (enginePreference !== 'gemma' && typeof (navigator as any).gpu !== 'undefined') {
      try {
        console.info('[Orchestrator] Engaging Active In-Browser Gemma 2 2B Engine...');
        await executeGemmaDeliberation(vision, languageId, evaluation);
        setIsDeliberating(false);
        return;
      } catch (err) {
        console.warn('[Orchestrator] Gemma WebLLM failed:', err);
        gemmaFailure.current ||= 'Gemma loaded but could not finish the council review.';
        setDeliberationFeed([]);
      }
    }

    // Standby Fallback: Dynamic Stark Heuristic Engine
    console.info('[Orchestrator] Engaging Dynamic Context-Aware Stark Heuristic Engine (Offline Safety Net)...');
    setCouncilEngineNotice([
      geminiApiKey.trim() ? 'Gemini did not return a usable council result.' : 'Gemini is not configured.',
      gemmaFailure.current || 'WebGPU is unavailable in this browser.',
      'Showing built-in Stark guidance.'
    ].join(' '));
    await executeStarkEngine(vision, languageId, evaluation);
    setIsDeliberating(false);
  };

  const handleCommitEvaluation = () => {
    const updatedEvaluation = { ...evalSheet, lastUpdated: new Date().toLocaleString() };
    const cycle: VentureCycleLog = {
      id: `cycle-${Date.now()}`,
      timestamp: new Date().toLocaleString(),
      cycleNumber: ventureHistory.length + 1,
      visionSnippet: (sessionIdea || submittedIdea).slice(0, 120) || 'Core Venture Inception',
      councilVerdict: synthesis?.verdict || 'Council Deliberation Completed',
      evaluationSnapshot: updatedEvaluation,
      modelUsed: activeModel || 'stark_engine'
    };
    setEvalSheet(updatedEvaluation);
    setVentureHistory(prev => [cycle, ...prev]);
    try { localStorage.setItem('COUNCIL_WORKSPACE_READY', 'true'); } catch {}
    setStage('workspace');
    setWorkspaceTab('overview');
  };

  const handleContinueToWorkspace = () => {
    setStage('workspace');
    setWorkspaceTab('overview');
  };

  const handleStartNewLoop = () => {
    if (isShowcaseDemo) {
      leaveShowcase();
      setProfile(prev => ({ ...prev, companyName: 'My Venture' }));
    } else {
      setVisionText(submittedIdea || visionText);
    }
    setStage('vision_input');
  };

  const openShowcaseDemo = () => {
    councilSessionOwner.current = JSON.stringify([true, 'demo@example.com', 'CleanCity AI']);
    const demoVision = DEMO_VISIONS[1].text;
    setSubmittedIdeas(previous => ({ ...previous, [councilSessionOwner.current]: demoVision }));
    const demoEvaluation: EvaluationSheet = {
      currentStage: 'Closed Beta',
      topPriority: 'Run a two-week pilot with three city teams and measure time-to-response.',
      criticalBottleneck: 'Proving reliable detection in varied lighting and weather conditions.',
      nextMilestone: 'Complete 3 pilots and publish a verified detection accuracy report.',
      runwayMonths: '8 months',
      confidenceScore: 7,
      lastUpdated: new Date().toLocaleDateString()
    };
    const demoVerdict = DEMO_BRIEFING.summary.verdict;
    setProfile(normalizeFounderProfile({ name: 'Demo Founder', role: 'CEO & Co-Founder', companyName: 'CleanCity AI', isAuthenticated: true, email: 'demo@example.com', careerPath: 'Professional transitioning from a full-time job', supportSource: 'Personal savings / bootstrapping', hoursPerWeek: 'Full-time' }));
    setVisionText(demoVision);
    setSessionIdea(demoVision);
    setEvalSheet(demoEvaluation);
    setSynthesis(DEMO_BRIEFING.summary);
    setCouncilReplyLanguage('en');
    setDeliberationFeed(DEMO_BRIEFING.thoughts);
    const demoThreadKey = JSON.stringify([councilSessionOwner.current, demoVision]);
    setAdvisorThreads(prev => ({
      ...prev,
      [demoThreadKey]: { ...prev[demoThreadKey], friday: [
        { role: 'founder', text: 'What should I focus on during the next pilot sprint?' },
        { role: 'advisor', text: 'Keep the sprint narrow: improve reliability for the two hazard types operators act on most, add a simple review queue, and measure alert-to-action time. Hold new integrations until the pilot proves teams are using the alerts.' }
      ] }
    }));
    setActiveModel('demo_snapshot');
    setVentureHistory([{ id: 'demo-cycle-1', timestamp: new Date().toLocaleDateString(), cycleNumber: 1, visionSnippet: demoVision.slice(0, 120), councilVerdict: demoVerdict, evaluationSnapshot: demoEvaluation, modelUsed: 'demo_snapshot' }]);
    setIsShowcaseDemo(true);
    try { localStorage.setItem('COUNCIL_SHOWCASE_DEMO', 'true'); } catch {}
    setWorkspaceTab('overview');
    setStage('workspace');
  };

  const sendAdvisorMessage = async (spokenText?: string, liveTurn?: object, spokenLanguage?: CouncilLanguageId) => {
    const text = (spokenText ?? advisorInput).trim();
    if (!text || advisorRequestActive.current || (!liveTurn && dictationTarget)) return;
    advisorRequestActive.current = true;
    const advisor = COUNCIL_PERSONAS.find(persona => persona.id === selectedAdvisorId) || COUNCIL_PERSONAS[0];
    const journeyContext = getFounderJourneyContext(profile, evalSheet);
    setAdvisorBusy(true);
    const detectedLanguageId = languageChoice === 'auto'
      ? (spokenLanguage || (advisorTranscript.current?.text === text ? advisorTranscript.current.language : await detectCouncilLanguageAsync(text)))
      : languageChoice;
    const responseLanguage = getCouncilLanguage(detectedLanguageId);
    const ventureGuidance = retrieveVentureGuidance({ question: `${text}\n${submittedIdea}`, ventureContext: journeyContext, advisorId: advisor.id as VentureAdvisorId, stage: evalSheet.currentStage, limit: 3 });
    const thread = [...(advisorChats[advisor.id] || []), { role: 'founder' as const, text }];
    setAdvisorThreads(prev => ({ ...prev, [advisorThreadKey]: { ...prev[advisorThreadKey], [advisor.id]: thread } }));
    advisorTranscript.current = null;
    setAdvisorInput('');
    const deliver = (reply: string) => {
      setAdvisorThreads(prev => ({ ...prev, [advisorThreadKey]: { ...prev[advisorThreadKey], [advisor.id]: [...thread, { role: 'advisor', text: reply, language: detectedLanguageId }] } }));
      if (liveTurn && liveAdvisorSession.current === liveTurn) {
        void speakCouncilText('advisor-' + advisor.id + '-' + thread.length, reply, detectedLanguageId, advisor.id);
      }
    };
    try {
      let reply = '';
      if (geminiApiKey.trim()) try {
        const model = ['gemini-3-flash-preview', 'gemini-3.5-flash', 'gemini-3.8-flash'].includes(geminiModel) ? geminiModel : DEFAULT_GEMINI_MODEL;
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: `You are ${advisor.name}, ${advisor.role}. Expertise: ${advisor.expertise.join(', ')}.\n\nYOUR PERSONALITY AND VOICE:\n${advisor.voiceGuide}\n\n${getReplyLanguageGuide(responseLanguage)}\n${liveTurn ? 'This is a spoken conversation. Reply in two or three short sentences without markup. Ask at most one follow-up question.' : ''}\n\nFounder: ${profile.name}. Venture: ${profile.companyName}. Venture vision: ${submittedIdea}.\n\nFounder journey and current state:\n${journeyContext}\n\nRelevant venture playbook:\n${ventureGuidance}\n\nAdapt to this person's career path, available time, funding/support, runway, stage, current priority, and energy. Avoid generic advice or assuming full-time work, venture funding, or prior experience. Give practical help sized to their real circumstances; if critical context is missing, ask one concise question. Keep your own voice distinct while replying directly. Distinguish established principles from assumptions about this particular company. Do not invent facts, statistics, or citations. Flag legal, tax, investment, and regulated-industry questions for qualified professional review.\n\nConversation:\n${thread.map(message => `${message.role}: ${message.text}`).join('\n')}` }] }], generationConfig: { temperature: 0.7, maxOutputTokens: 700 } })
        });
        if (!response.ok) throw new Error(`Gemini returned HTTP ${response.status}`);
        const result = await response.json();
        reply = result.candidates?.[0]?.content?.parts?.filter((part: { thought?: boolean }) => !part.thought).map((part: { text?: string }) => part.text || '').join('').trim() || '';
      } catch (error) {
        console.warn('Cloud advisor unavailable:', error);
      }
      if (!usesReplyScript(reply, detectedLanguageId)) reply = '';
      if (!reply && typeof (navigator as any).gpu !== 'undefined') {
        const engine = await initWebLLMEngine();
        const result = await engine.chat.completions.create({ messages: [{ role: 'system', content: `You are ${advisor.name}, ${advisor.role}. Expertise: ${advisor.expertise.join(', ')}.\n\nYOUR PERSONALITY AND VOICE:\n${advisor.voiceGuide}\n\n${getReplyLanguageGuide(responseLanguage)} Give practical founder advice adapted to their actual career path, resources, available time, runway, stage, current priority, and energy. Do not assume full-time availability or venture funding; size advice to their circumstances and ask one concise question if a critical fact is missing. Keep your own voice distinct. Distinguish established principles from assumptions about this company. Do not invent facts, statistics, or citations. Flag legal, tax, investment, and regulated-industry questions for qualified professional review.\n\nFounder and venture context:\n${journeyContext}\nVision: ${submittedIdea}\n\nRelevant venture playbook:\n${ventureGuidance}` }, ...thread.map(message => ({ role: message.role === 'founder' ? 'user' : 'assistant', content: message.text }))], temperature: 0.7, max_tokens: 650 });
        reply = result.choices[0]?.message?.content?.trim() || '';
      }
      if (!usesReplyScript(reply, detectedLanguageId)) reply = getLocalizedCouncilFallback(detectedLanguageId, advisor.id) || `${advisor.name} is ready to help with ${advisor.expertise[0].toLowerCase()}. Configure a Gemini key or enable WebGPU for a live AI reply. For now, frame the decision, the evidence you have, and what you need to decide next.`;
      deliver(reply);
    } catch (error: any) {
      deliver(getLocalizedCouncilFallback(detectedLanguageId, advisor.id) || 'The live advisor is unavailable. Start by writing down your decision, the evidence you have, and the next fact you need to learn.');
    } finally {
      advisorRequestActive.current = false;
      setAdvisorBusy(false);
    }
  };

  const prepareCheckIn = async (manual = false) => {
    const input = checkInInput.trim();
    if (!input || (checkInBusy && !manual) || dictationTarget) return;
    const answer = checkInAnswer.trim();
    const request = new AbortController();
    voiceDraftRequest.current?.abort();
    voiceDraftRequest.current = request;
    setCheckInBusy(true);
    setCheckInStatus('');
    stopSpeech();
    try {
      const language = languageChoice === 'auto'
        ? (checkInTranscript.current?.text === input ? checkInTranscript.current.language : await detectCouncilLanguageAsync(input))
        : languageChoice;
      const fallback: CheckInDraft = {
        summary: [input, answer].filter(Boolean).join('\n\n'),
        question: '', topPriority: '', criticalBottleneck: '', nextMilestone: ''
      };
      const notes = await generateVoiceDraft(manual ? '' : geminiApiKey, geminiModel, [
        getReplyLanguageGuide(getCouncilLanguage(language)),
        'Turn this founder update into a short factual diary summary and proposed evaluation changes. Do not invent facts or treat suggestions as commitments. Only populate a field if the founder explicitly described a changed priority, bottleneck, or milestone. Leave unknown fields empty. Ask at most one short clarifying question if a missing detail would change a proposal. Leave question empty when a follow-up answer is supplied.',
        JSON.stringify({ update: input, followUpQuestion: answer ? checkInDraft?.notes.question : undefined, followUpAnswer: answer, currentEvaluation: evalSheet })
      ].join('\n\n'), fallback, request.signal);
      const generated = notes !== fallback && usesReplyScript(notes.summary, language)
        && Object.values(notes).every(value => !value || usesReplyScript(value, language));
      const draftLanguage = generated || languageChoice === 'auto' ? language : await detectCouncilLanguageAsync(input);
      if (!request.signal.aborted) setCheckInDraft({ notes: generated ? notes : fallback, language: draftLanguage, manual: !generated });
    } finally {
      if (!request.signal.aborted) setCheckInBusy(false);
    }
  };

  const saveCheckIn = () => {
    if (!checkInDraft || checkInBusy || dictationTarget || !checkInDraft.notes.summary.trim()) return;
    const { notes } = checkInDraft;
    const updates = Object.fromEntries(checkInKeys
      .map(key => [key, notes[key].trim()])
      .filter(([key, value]) => value && evalSheet[key] !== value));
    const timestamp = new Date().toISOString();
    setCheckIns(previous => [{ id: crypto.randomUUID(), venture: ventureKey, timestamp, summary: notes.summary.trim(), updates }, ...previous]);
    if (Object.keys(updates).length) setEvalSheet(previous => ({ ...previous, ...updates, lastUpdated: new Date(timestamp).toLocaleString() }));
    stopSpeech();
    checkInTranscript.current = null;
    setCheckInInput('');
    setCheckInAnswer('');
    setCheckInDraft(null);
    setCheckInStatus('Check-in saved to your venture log.');
  };

  const prepareBriefing = async () => {
    const source = briefingSource;
    if (!source || briefingBusy) return;
    const language = languageChoice === 'auto' ? source.language : languageChoice;
    const request = new AbortController();
    briefingRequest.current?.abort();
    briefingRequest.current = request;
    setBriefingBusy(true);
    setShowBriefingReason(false);
    stopSpeech();
    try {
      const fallback: CouncilBrief = {
        agreement: source.summary.verdict,
        disagreement: '',
        nextStep: source.summary.actionItems[0] || '',
        reasoning: ''
      };
      const content = await generateVoiceDraft(geminiApiKey, geminiModel, [
        getReplyLanguageGuide(getCouncilLanguage(language)),
        'Write a spoken council briefing from this source only. Give a short standalone sentence for real agreement, a standalone sentence only if advisors actually differ (otherwise use an empty string), and a concrete next step from the directive. In reasoning, explain why the council chose that step using the recorded views and facts. Do not invent disagreements, evidence, names, outcomes, or rationale. Keep reasoning empty if the source does not explain it. Ground all sections in the session; label uncertainty. Use no markdown or spoken headings.',
        JSON.stringify(source)
      ].join('\n\n'), fallback, request.signal);
      const generated = content !== fallback && Boolean(content.agreement && content.nextStep)
        && Object.values(content).every(value => !value || usesReplyScript(value, language));
      if (!request.signal.aborted) setBriefing({
        source,
        content: generated ? content : fallback,
        language: generated ? language : source.language,
        summaryOnly: !generated
      });
    } finally {
      if (!request.signal.aborted) setBriefingBusy(false);
    }
  };

  const languagePicker = (
    <select aria-label="Conversation language" value={languageChoice}
      disabled={Boolean(dictationTarget) || advisorBusy || isDeliberating || checkInBusy}
      onChange={event => setLanguageChoice(event.target.value as CouncilLanguageId | 'auto')}
      className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm">
      <option value="auto">Auto detect</option>
      {COUNCIL_LANGUAGES.map(language => <option key={language.id} value={language.id}>{language.name}</option>)}
    </select>
  );
  const inputLanguage = getCouncilLanguage(languageChoice === 'auto' ? responseLanguageId : languageChoice);
  const dictationButton = (target: DictationTarget) => {
    const active = dictationTarget === target;
    const label = target === 'checkInAnswer' ? (active ? 'Stop follow-up dictation' : 'Dictate follow-up answer') : target === 'advisor' && liveAdvisor
      ? (active ? 'Finish voice turn' : speakingThoughtId ? 'Interrupt and speak' : 'Speak to advisor')
      : (active ? 'Stop dictation' : 'Start dictation');
    return (
      <button type="button" onClick={() => void toggleDictation(target)}
        disabled={voicePending || (Boolean(dictationTarget) && !active) || (target === 'advisor' && advisorBusy) || checkInBusy || isDeliberating}
        aria-label={label} title={label} aria-pressed={active}
        className={`absolute top-2 right-2 grid place-items-center w-9 h-9 rounded-lg disabled:opacity-50 ${active && isRecording ? 'bg-red-600 text-white' : 'bg-cyan-950 text-cyan-200 hover:bg-cyan-900'}`}>
        {active ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      </button>
    );
  };
  const dictationOptions = (
    <div className="space-y-2 text-xs text-slate-400">
      {languageChoice === 'auto' ? (
        <p>Auto detect identifies speech after you stop the mic. On-device transcription downloads a model on first use.</p>
      ) : (
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5 accent-cyan-400" checked={preferLocalSpeech}
            onChange={event => setPreferLocalSpeech(event.target.checked)} disabled={cloudVoiceTranscription || Boolean(dictationTarget)} />
          <span>Transcribe on this device after recording. Leave unchecked for live browser dictation.</span>
        </label>
      )}
      {geminiApiKey.trim() && (
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5 accent-cyan-400" checked={cloudVoiceTranscription}
            onChange={event => setCloudVoiceTranscription(event.target.checked)} disabled={Boolean(dictationTarget)} />
          <span>Use Gemini transcription. Your audio is sent to Gemini after you stop recording.</span>
        </label>
      )}
    </div>
  );
  const dictationStatus = voiceTranscriptionStatus && (
    <p role="status" className="text-xs text-cyan-300">{voiceTranscriptionStatus}</p>
  );
  const playbackDescription = geminiApiKey.trim()
    ? 'Listen sends the written reply to Gemini for voiced playback. If Gemini is unavailable, playback uses a matching device voice.'
    : 'Listen uses voices available on this device. Configure Gemini for expressive voices and more language coverage.';
  const resumeSpeech = speechNeedsPlay && (
    <button type="button" className="text-sm text-cyan-200 underline" onClick={async () => {
      const active = playback.current;
      try {
        await active?.audio?.play();
        if (playback.current === active) {
          setSpeechNeedsPlay(false);
          setSpeechNotice('');
        }
      } catch {
        if (playback.current !== active) return;
        stopSpeech();
        setSpeechNotice('The spoken reply could not play. The written reply is available.');
      }
    }}>Play prepared audio</button>
  );

  const councilBriefing = (
    <section className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold">Spoken Council Briefing</h3>
        {languagePicker}
      </div>
      {briefingSource && submittedIdea && <p className="text-xs text-slate-400 break-words">Idea covered: {submittedIdea}</p>}
      {briefingSource ? (
        <button type="button" disabled={briefingBusy}
          onClick={() => void prepareBriefing()}
          className="text-sm font-semibold text-cyan-300 disabled:opacity-50">
          {briefingBusy ? 'Preparing briefing…' : briefing ? 'Refresh briefing' : 'Prepare briefing'}
        </button>
      ) : <p className="text-sm text-slate-400">Complete a council session to hear a briefing.</p>}
      {briefing && briefing.source === briefingSource && (
        <>
          {briefing.summaryOnly && <p className="text-xs text-slate-400">Here’s the saved directive in its original language. Connect Gemini to generate a full briefing.</p>}
          <dl className="space-y-2 text-sm">
            <div><dt className="font-semibold">{briefing.summaryOnly ? 'Council verdict' : 'Where the council agrees'}</dt><dd lang={getCouncilLanguage(briefing.language).locale} className="text-slate-300">{briefing.content.agreement}</dd></div>
            {briefing.content.disagreement && <div><dt className="font-semibold">Where views differ</dt><dd lang={getCouncilLanguage(briefing.language).locale} className="text-slate-300">{briefing.content.disagreement}</dd></div>}
            <div><dt className="font-semibold">Next step</dt><dd lang={getCouncilLanguage(briefing.language).locale} className="text-slate-300">{briefing.content.nextStep}</dd></div>
          </dl>
          <div className="flex flex-wrap gap-3 text-sm">
            <button type="button" className="text-cyan-300" onClick={() => {
              if (speakingThoughtId === 'council-briefing') stopSpeech();
              else void speakCouncilText('council-briefing', [briefing.content.agreement, briefing.content.disagreement, briefing.content.nextStep].filter(Boolean).join('\n\n'), briefing.language, 'directive');
            }}>{speakingThoughtId === 'council-briefing' ? 'Stop briefing' : 'Listen to briefing'}</button>
            {briefing.content.reasoning && <button type="button" className="text-cyan-300" onClick={() => {
              setShowBriefingReason(true);
              if (speakingThoughtId === 'council-briefing-why') stopSpeech();
              else void speakCouncilText('council-briefing-why', briefing.content.reasoning, briefing.language, 'directive');
            }}>{speakingThoughtId === 'council-briefing-why' ? 'Stop explanation' : 'Why this next step?'}</button>}
          </div>
          {showBriefingReason && <p lang={getCouncilLanguage(briefing.language).locale} className="text-sm text-slate-300">{briefing.content.reasoning}</p>}
        </>
      )}
      {workspaceTab === 'council' && speechNotice && <p role="status" className="text-xs text-cyan-200">{speechNotice}</p>}
      {workspaceTab === 'council' && resumeSpeech}
    </section>
  );

  return (
    <div className="min-h-screen bg-[#060810] text-slate-100 font-sans antialiased selection:bg-cyan-500 selection:text-black overflow-x-hidden relative flex flex-col">
      <div className="fixed inset-0 bg-[linear-gradient(to_right,#0f172a_1px,transparent_1px),linear-gradient(to_bottom,#0f172a_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-20 pointer-events-none z-0" />

      {/* HEADER */}
      <header className="relative z-20 border-b border-slate-800/80 bg-[#060810]/80 backdrop-blur-md sticky top-0">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setStage(stage === 'workspace' ? 'workspace' : 'welcome')}>
            <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-cyan-950/80 border border-cyan-500/50 shadow-[0_0_15px_rgba(6,182,212,0.4)]">
              <Cpu className="w-5 h-5 text-cyan-400 animate-pulse" />
            </div>
            <div>
              <span className="font-extrabold text-base sm:text-lg tracking-wider bg-gradient-to-r from-cyan-400 via-sky-200 to-indigo-400 bg-clip-text text-transparent">VENTURE VISION</span>
              <p className="text-[10px] text-slate-500 font-mono hidden sm:block">Your companion for venture building</p>
            </div>
          </div>
          <div className="flex items-center space-x-2 sm:space-x-3">
            {/* Live Stack Indicators */}
            <div className="hidden md:flex items-center space-x-3 text-[10px] font-mono">
              <div className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-cyan-400">
                <span className={`w-1.5 h-1.5 rounded-full ${geminiApiKey ? 'bg-cyan-400 animate-pulse' : 'bg-slate-600'}`} />
                <span>Gemini: {geminiApiKey ? 'Active' : 'No Key'}</span>
              </div>
              <div className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-emerald-400">
                <span className={`w-1.5 h-1.5 rounded-full ${gemmaStatus === 'ready' ? 'bg-emerald-400 animate-pulse' : gemmaStatus === 'loading' ? 'bg-amber-400 animate-spin' : 'bg-emerald-600'}`} />
                <span>Gemma 2B: {gemmaStatus === 'ready' ? 'Active' : gemmaStatus === 'loading' ? 'Loading' : gemmaStatus === 'error' ? 'Unavailable' : 'Not loaded'}</span>
              </div>
              <div className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-slate-900/60 border border-slate-850 text-amber-400/80">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500/80" />
                <span>Stark: Standby</span>
              </div>
            </div>

            {profile.name && (
              <div className="hidden lg:flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs">
                <User className="w-3.5 h-3.5 text-cyan-400" />
                <span className="font-bold text-slate-200">{profile.name}</span>
              </div>
            )}

            {ventureHistory.length > 0 && (
              <button
                onClick={() => setShowHistoryDrawer(v => !v)}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 transition"
              >
                <History className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Log</span>
                <span className="px-1.5 rounded-full bg-cyan-950 text-cyan-400 text-[10px] font-mono border border-cyan-800">{ventureHistory.length}</span>
              </button>
            )}

            <button
              onClick={() => setShowKeyModal(true)}
              className={`p-2 bg-slate-900/80 border rounded-lg transition ${geminiApiKey ? 'border-cyan-500/40 text-cyan-400' : 'border-slate-800 text-slate-400 hover:text-cyan-400'}`}
              title="Configure Intelligence Engines & Model Settings"
            >
              <Key className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {stage === 'workspace' && (
        <nav className="relative z-10 border-b border-slate-800/80 bg-slate-950/70">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2 flex gap-2 overflow-x-auto">
            {([
              ['overview', LayoutDashboard, 'Overview'], ['checkIn', Mic, 'Voice Check-in'], ['roadmap', Map, 'Roadmap'], ['council', Users, 'AI Council'], ['advisor', MessageCircle, 'Talk to an Advisor']
            ] as const).map(([tab, Icon, label]) => (
              <button key={tab} onClick={() => setWorkspaceTab(tab)} className={`shrink-0 px-3 py-2 rounded-lg flex items-center gap-2 text-xs font-semibold transition ${workspaceTab === tab ? 'bg-cyan-950 text-cyan-300 border border-cyan-700/70' : 'text-slate-400 hover:text-white hover:bg-slate-900'}`}>
                <Icon className="w-4 h-4" />{label}
              </button>
            ))}
          </div>
        </nav>
      )}

      <main className="relative z-10 flex-1 max-w-5xl mx-auto px-4 sm:px-6 py-8 w-full">

        {/* STAGE 1: WELCOME */}
        {stage === 'welcome' && (
          <div className="py-12 md:py-16 text-center space-y-8 max-w-3xl mx-auto">
            <div className="inline-flex items-center space-x-2 px-4 py-1.5 rounded-full border border-cyan-500/30 bg-cyan-950/40 text-cyan-300 text-xs tracking-wider">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <span>In-browser Gemma and optional Gemini 3 cloud guidance</span>
            </div>
            <h1 className="text-4xl sm:text-6xl font-black tracking-tight text-white leading-tight">
              Never Founder Alone.{' '}
              <span className="block bg-gradient-to-r from-cyan-400 via-sky-300 to-indigo-400 bg-clip-text text-transparent">
                Your AI Board of Directors.
              </span>
            </h1>
            <p className="text-base sm:text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed">
              Venture Vision is a companion for the long journey of building a venture. It helps founders navigate entrepreneurship, choose their next steps, track progress, and find support as their goals and circumstances change.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto text-left">
              {[
                { tier: '1', name: geminiApiKey.trim() ? 'Gemini Cloud (Active)' : 'Gemini Cloud (Optional)', desc: geminiApiKey.trim() ? 'Flagship reasoning & fast critique via Google AI.' : 'Key not set. You can open the demo or use local guidance.', border: 'border-cyan-500/40 bg-cyan-950/30', badge: 'text-cyan-400', dot: 'bg-cyan-400' },
                { tier: '2', name: 'Gemma 2 2B (Active)', desc: '100% private in-browser SLM via WebGPU. Zero API key.', border: 'border-emerald-500/40 bg-emerald-950/30', badge: 'text-emerald-400', dot: 'bg-emerald-400' },
                { tier: '3', name: 'Stark Engine (Standby)', desc: 'Dynamic context-tailored fallback safety net.', border: 'border-amber-500/40 bg-amber-950/30', badge: 'text-amber-400', dot: 'bg-amber-500' }
              ].map(t => (
                <div key={t.tier} className={`p-3 rounded-xl border ${t.border} space-y-1`}>
                  <div className="flex items-center space-x-1.5">
                    <span className={`w-2 h-2 rounded-full ${t.dot}`} />
                    <span className={`text-xs font-bold font-mono ${t.badge}`}>Tier {t.tier}</span>
                  </div>
                  <p className="text-xs font-bold text-slate-200">{t.name}</p>
                  <p className="text-[11px] text-slate-400">{t.desc}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              {COUNCIL_PERSONAS.map(bot => (
                <div key={bot.id} className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg ${bot.bgColor} border ${bot.borderColor} text-xs font-semibold`}>
                  <span className={bot.textColor}>●</span>
                  <span className="text-slate-200">{bot.name}</span>
                </div>
              ))}
            </div>

            <div className="pt-4 flex flex-col items-center gap-3">
              <button
                onClick={() => setStage('auth')}
                className="w-full sm:w-auto px-8 py-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-base shadow-[0_0_30px_rgba(6,182,212,0.5)] flex items-center justify-center space-x-2 mx-auto transition"
              >
                <span>Enter Founder Chamber</span>
                <ArrowRight className="w-5 h-5" />
              </button>
              <button onClick={openShowcaseDemo} className="px-6 py-2.5 rounded-xl border border-violet-500/50 bg-violet-950/30 text-violet-200 hover:bg-violet-900/50 font-semibold text-sm transition">
                Explore the startup workspace demo
              </button>
              <p className="text-[11px] text-slate-500">Opens a sample venture with a populated dashboard, roadmap, council session, and advisor chat.</p>
            </div>
          </div>
        )}

        {/* STAGE 2: AUTH */}
        {stage === 'auth' && (
          <div className="max-w-md mx-auto py-8 space-y-6">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-xl bg-cyan-950/70 border border-cyan-500/40 flex items-center justify-center mx-auto text-cyan-400">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-2xl font-black text-white">Stage 2: Authentication</h2>
              <p className="text-xs text-slate-400">Any credentials accepted for demo or use 1-click founder sign-in.</p>
            </div>
            <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 backdrop-blur-md space-y-5 shadow-2xl">
              {authError && (
                <div className="p-3 rounded-lg bg-red-950/50 border border-red-800/80 text-xs text-red-300 flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}
              <form onSubmit={handleDummyLogin} className="space-y-4">
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Founder Email</label>
                  <input
                    type="email"
                    value={authEmail}
                    onChange={e => setAuthEmail(e.target.value)}
                    placeholder="founder@venture.com"
                    className="w-full mt-1 bg-slate-950/90 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500/50 font-mono"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Passkey</label>
                  <input
                    type="password"
                    value={authPassword}
                    onChange={e => setAuthPassword(e.target.value)}
                    placeholder="any password"
                    className="w-full mt-1 bg-slate-950/90 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500/50 font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm shadow-[0_0_20px_rgba(6,182,212,0.3)] transition"
                >
                  Verify & Proceed
                </button>
              </form>
              <div className="relative flex py-2 items-center">
                <div className="flex-grow border-t border-slate-800" />
                <span className="mx-3 text-[10px] uppercase font-mono text-slate-500">OR</span>
                <div className="flex-grow border-t border-slate-800" />
              </div>
              <button
                type="button"
                onClick={handleInstantDemoLogin}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700/80 border border-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center space-x-2 transition"
              >
                <Zap className="w-4 h-4 text-cyan-400" />
                <span>Instant 1-Click Founder Demo Access</span>
              </button>
            </div>
          </div>
        )}

        {/* STAGE 3: PROFILE */}
        {stage === 'profile' && (
          <div className="max-w-xl mx-auto py-8 space-y-6">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-xl bg-cyan-950/70 border border-cyan-500/40 flex items-center justify-center mx-auto text-cyan-400">
                <Briefcase className="w-6 h-6" />
              </div>
              <h2 className="text-2xl font-black text-white">Stage 3: Founder Credentials</h2>
              <p className="text-xs text-slate-400">Your role shapes how each AI advisor prioritizes their analysis.</p>
            </div>
            <form onSubmit={handleProfileSubmit} className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 backdrop-blur-md space-y-5 shadow-2xl">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Your Name</label>
                <input
                  type="text"
                  required
                  value={profile.name}
                  onChange={e => setProfile({ ...profile, name: e.target.value })}
                  placeholder="e.g. Tony Stark, Maya Lin"
                  className="w-full mt-1.5 bg-slate-950/90 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500/50"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Select Role</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {['CEO & Co-Founder', 'Technical Co-Founder / CTO', 'Solo Builder / Founder', 'Head of Product', 'General Partner / COO', 'Other Builder'].map(r => (
                    <button
                      type="button"
                      key={r}
                      onClick={() => setProfile({ ...profile, role: r })}
                      className={`p-2.5 rounded-lg text-xs font-medium text-left border transition ${profile.role === r ? 'bg-cyan-950/60 border-cyan-500 text-cyan-300' : 'bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700'}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Venture Working Title</label>
                <input
                  type="text"
                  value={profile.companyName}
                  onChange={e => setProfile({ ...profile, companyName: e.target.value })}
                  placeholder="e.g. Arc Reactor Labs (optional)"
                  className="w-full mt-1.5 bg-slate-950/90 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-cyan-500/50"
                />
              </div>
              <div className="rounded-xl border border-indigo-900/70 bg-indigo-950/20 p-4 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-indigo-200">Your founder journey</h3>
                  <p className="text-[11px] text-slate-400 mt-1">This helps the council tailor its advice to your path and capacity. You can change it as things evolve.</p>
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Where are you in your founder journey?</label>
                  <select value={profile.careerPath || DEFAULT_FOUNDER_PROFILE.careerPath} onChange={e => setProfile({ ...profile, careerPath: e.target.value })} className="w-full mt-1.5 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200">
                    {['First-time founder', 'Professional transitioning from a full-time job', 'College student / campus founder', 'Building alongside another job', 'Repeat founder', 'Other path'].map(option => <option key={option}>{option}</option>)}
                  </select>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Primary support / funding</label>
                    <select value={profile.supportSource || DEFAULT_FOUNDER_PROFILE.supportSource} onChange={e => setProfile({ ...profile, supportSource: e.target.value })} className="w-full mt-1.5 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200">
                      {['Personal savings / bootstrapping', 'College / entrepreneurship cell', 'Job income / severance', 'Grants / incubator', 'Revenue from customers', 'Angel / venture funding', 'Mixed or other'].map(option => <option key={option}>{option}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Time available</label>
                    <select value={profile.hoursPerWeek || DEFAULT_FOUNDER_PROFILE.hoursPerWeek} onChange={e => setProfile({ ...profile, hoursPerWeek: e.target.value })} className="w-full mt-1.5 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200">
                      {['Part-time (under 10 hours)', 'Part-time (10–20 hours)', 'Part-time (20–30 hours)', 'Full-time'].map(option => <option key={option}>{option}</option>)}
                    </select>
                  </div>
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm shadow-[0_0_20px_rgba(6,182,212,0.3)] flex items-center justify-center space-x-2 transition"
              >
                <span>Confirm & Enter Chamber</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {/* STAGE 4: INDUCTION */}
        {stage === 'induction' && (
          <div className="max-w-2xl mx-auto py-10 text-center space-y-6">
            <div className="relative inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-cyan-950/70 border-2 border-cyan-500 shadow-[0_0_40px_rgba(6,182,212,0.5)]">
              <ShieldCheck className="w-10 h-10 text-cyan-400 animate-pulse" />
            </div>
            <div className="space-y-3">
              <span className="text-[11px] font-mono uppercase tracking-widest text-cyan-400 px-3 py-1 rounded-full bg-cyan-950/60 border border-cyan-800">
                Protocol: Clearance Founder-Omega Granted
              </span>
              <h2 className="text-3xl sm:text-4xl font-black text-white">Welcome to the Chamber, {profile.name}.</h2>
              <p className="text-sm text-slate-300 max-w-lg mx-auto">
                Inducted as <strong className="text-cyan-300">{profile.role}</strong> of <strong className="text-indigo-300">{profile.companyName || 'your venture'}</strong>.
              </p>
            </div>
            <button
              onClick={() => { setIntroBotIndex(0); setStage('meet_council'); }}
              className="px-8 py-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm shadow-[0_0_25px_rgba(6,182,212,0.4)] flex items-center justify-center space-x-2 mx-auto transition"
            >
              <span>Meet Your 5 AI Council Bots</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* STAGE 5: MEET COUNCIL */}
        {stage === 'meet_council' && (
          <div className="max-w-2xl mx-auto py-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-cyan-400">Stage 5: Council Orientation</span>
                <h3 className="text-lg font-black text-white">Meet Your Advisors</h3>
              </div>
              <span className="text-xs font-mono px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-300">
                {introBotIndex + 1} / {COUNCIL_PERSONAS.length}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {COUNCIL_PERSONAS.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setIntroBotIndex(idx)}
                  className={`h-1.5 rounded-full transition-all ${idx === introBotIndex ? 'bg-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.8)]' : idx < introBotIndex ? 'bg-cyan-800' : 'bg-slate-800'}`}
                />
              ))}
            </div>
            {(() => {
              const bot = COUNCIL_PERSONAS[introBotIndex];
              return (
                <div className={`p-6 sm:p-8 rounded-2xl ${bot.bgColor} border ${bot.borderColor} backdrop-blur-xl shadow-2xl space-y-6`}>
                  <div className="flex items-center space-x-4">
                    <div className="w-14 h-14 rounded-2xl bg-slate-900/80 border border-slate-700/80 flex items-center justify-center text-2xl font-black text-white">
                      {bot.avatarSymbol}
                    </div>
                    <div>
                      <h2 className={`text-2xl font-black ${bot.textColor}`}>{bot.name}</h2>
                      <p className="text-sm font-semibold text-slate-200">{bot.role}</p>
                      <p className="text-xs text-slate-400 font-mono">{bot.title}</p>
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 text-sm text-slate-200 leading-relaxed italic">
                    "{bot.introductionQuote}"
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {bot.expertise.map((s, i) => (
                      <span key={i} className="px-2.5 py-1 rounded-md bg-slate-900/80 border border-slate-800 text-xs text-slate-300">
                        {s}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between pt-4 border-t border-slate-800/80">
                    <button
                      disabled={introBotIndex === 0}
                      onClick={() => setIntroBotIndex(p => p - 1)}
                      className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 disabled:opacity-30 flex items-center space-x-1.5 transition"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Previous</span>
                    </button>
                    {introBotIndex < COUNCIL_PERSONAS.length - 1 ? (
                      <button
                        onClick={() => setIntroBotIndex(p => p + 1)}
                        className="px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center space-x-1.5 shadow-[0_0_15px_rgba(6,182,212,0.4)] transition"
                      >
                        <span>Next: {COUNCIL_PERSONAS[introBotIndex + 1].name}</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        onClick={() => setStage('vision_input')}
                        className="px-6 py-2.5 rounded-lg bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-slate-950 font-bold text-xs flex items-center space-x-2 shadow-[0_0_25px_rgba(6,182,212,0.5)] transition"
                      >
                        <span>Share Your Vision</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* STAGE 6: VISION INPUT */}
        {stage === 'vision_input' && (
          <div className="max-w-2xl mx-auto py-6 space-y-6">
            <div>
              <span className="text-[10px] font-mono uppercase text-cyan-400">Stage 6: Vision Submission</span>
              <h2 className="text-2xl sm:text-3xl font-black text-white">What are you building, {profile.name}?</h2>
              <p className="text-xs text-slate-400 mt-1">Start by speaking or typing. Venture Vision detects your language and keeps the conversation in it. The interface stays in English; council replies are written in your language, with optional spoken playback.</p>
            </div>

            <div className="block p-4 rounded-xl bg-slate-900/70 border border-slate-800">
              <label className="flex items-center justify-between gap-3 text-sm">Conversation language {languagePicker}</label>
              <span className="block text-[11px] text-slate-400 mt-2" aria-live="polite">
                {languageChoice === 'auto'
                  ? (visionText.trim() ? `Detected language: ${inputLanguage.name}.` : 'The app detects the language from your text or recording.')
                  : `Dictation and replies are set to ${inputLanguage.name}.`}
              </span>
              <div className="mt-3">{dictationOptions}</div>
            </div>

            {/* Gemma In-Browser Readiness Banner */}
            {typeof (navigator as any).gpu !== 'undefined' && (
              <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-700/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2 text-xs text-emerald-300">
                    <Download className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="font-semibold">Local SLM: Gemma 2 2B (In-Browser WebGPU)</span>
                  </div>
                  {(gemmaStatus === 'idle' || gemmaStatus === 'error') && (
                    <button
                      onClick={() => void initWebLLMEngine().catch(() => {})}
                      className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-xs transition"
                    >
                      Pre-Warm Gemma
                    </button>
                  )}
                  {gemmaStatus === 'error' && <span className="text-xs text-amber-300">{gemmaProgress}</span>}
                  {gemmaStatus === 'ready' && (
                    <span className="flex items-center space-x-1 text-[11px] font-mono text-emerald-400">
                      <Check className="w-3.5 h-3.5" />
                      <span>Active & Cached</span>
                    </span>
                  )}
                </div>
                {gemmaStatus === 'loading' && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono text-emerald-300">
                      <span>{gemmaProgress}</span>
                      <span>{gemmaDownloadPct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full bg-emerald-500 rounded-full transition-all duration-150" style={{ width: `${gemmaDownloadPct}%` }} />
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 backdrop-blur-md space-y-4 shadow-xl">
              <div className="relative">
                <textarea rows={4} value={visionText} aria-label="Venture idea"
                  readOnly={dictationTarget === 'vision'}
                  onChange={event => { voiceTranscript.current = null; setVisionText(event.target.value); }}
                  placeholder="Type or dictate your startup idea. What are you building and who is it for?"
                  className="w-full bg-slate-950/90 border border-slate-800 rounded-xl p-3.5 pr-14 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50 resize-none" />
                {dictationButton('vision')}
              </div>
              {dictationStatus}

              <div className="space-y-1.5">
                <span className="text-[10px] uppercase font-bold text-slate-500 font-mono">Quick Demo Scenarios:</span>
                <div className="flex flex-wrap gap-2">
                  {DEMO_VISIONS.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={Boolean(dictationTarget)}
                      onClick={() => { voiceTranscript.current = null; setVisionText(item.text); }}
                      className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 text-slate-300 transition"
                    >
                      {item.title}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                <div className="text-[11px] font-mono text-slate-400 flex items-center space-x-2">
                  <span>Deliberation Engine:</span>
                  <select
                    value={enginePreference}
                    onChange={e => setEnginePreference(e.target.value as EnginePreference)}
                    className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs text-cyan-300 font-mono focus:outline-none focus:border-cyan-500"
                  >
                    <option value="auto">Auto (Gemini Flagship + Gemma)</option>
                    <option value="gemini">Gemini Cloud Only</option>
                    <option value="gemma">Gemma 2 2B In-Browser</option>
                  </select>
                </div>

                <button
                  type="button"
                  disabled={!visionText.trim() || Boolean(dictationTarget) || isDeliberating}
                  onClick={() => triggerCouncilDeliberation()}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-bold text-sm shadow-[0_0_20px_rgba(6,182,212,0.4)] flex items-center justify-center space-x-2 transition"
                >
                  <Send className="w-4 h-4" />
                  <span>Convene AI Council</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 7: DELIBERATION */}
        {stage === 'deliberation' && (
          <div className="max-w-3xl mx-auto py-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-cyan-400">Stage 7: Live Council Deliberation</span>
                <h2 className="text-xl sm:text-2xl font-black text-white">Council Deliberation</h2>
              </div>
              <div className="flex items-center space-x-2">
                {activeModel && (() => {
                  const { label, color, dot } = getTierLabel(activeModel);
                  return (
                    <span className={`flex items-center space-x-1.5 text-[10px] font-mono px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 ${color}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
                      <span>{label}</span>
                    </span>
                  );
                })()}
                {isDeliberating ? (
                  <div className="flex items-center space-x-1.5 text-xs font-mono text-cyan-400">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Analyzing...</span>
                  </div>
                ) : (
                  <span className="text-xs font-mono text-emerald-400">Completed</span>
                )}
              </div>
            </div>

            {(sessionIdea || submittedIdea) && (
              <section className="rounded-xl bg-slate-900/70 border border-slate-800 p-4">
                <h3 className="text-xs font-semibold text-slate-400">Idea under review</h3>
                <p className="mt-1 text-sm text-white whitespace-pre-wrap break-words">{sessionIdea || submittedIdea}</p>
              </section>
            )}
            {councilEngineNotice && <p role="status" className="rounded-lg bg-amber-950/40 p-3 text-sm text-amber-200">{councilEngineNotice}</p>}

            {gemmaStatus === 'loading' && (
              <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-700/40 space-y-2">
                <div className="flex items-center justify-between text-xs text-emerald-300">
                  <span className="flex items-center space-x-2">
                    <Download className="w-3.5 h-3.5 animate-bounce" />
                    <span>{gemmaProgress}</span>
                  </span>
                  <span className="font-mono">{gemmaDownloadPct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${gemmaDownloadPct}%` }} />
                </div>
              </div>
            )}

            <div className="space-y-4">
              {deliberationFeed.map((thought, index) => {
                const persona = COUNCIL_PERSONAS.find(p => p.id === thought.id) || COUNCIL_PERSONAS[0];
                const isSpeaking = speakingThoughtId === thought.id;
                return (
                  <div
                    key={index}
                    className={`p-5 rounded-2xl ${persona.bgColor} border ${persona.borderColor} space-y-2 backdrop-blur-md shadow-lg transition-all`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2.5">
                        <span className={`text-base font-black ${persona.textColor}`}>{thought.personaName}</span>
                        <span className="text-xs text-slate-400">({thought.role})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">Advisor #{index + 1}</span>
                        <button type="button" onClick={() => isSpeaking ? stopSpeech() : speakCouncilText(thought.id, thought.thought)} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-semibold transition ${isSpeaking ? 'border-cyan-500/60 bg-cyan-950/50 text-cyan-300' : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white hover:border-slate-500'}`} aria-label={isSpeaking ? `Stop ${thought.personaName} speaking` : `Listen to ${thought.personaName}`}>
                          {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}{isSpeaking ? 'Stop' : 'Listen'}
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-slate-100 leading-relaxed font-sans">{thought.thought}</p>
                  </div>
                );
              })}
            </div>

            <p className="text-xs text-slate-400">{playbackDescription}</p>
            {speechNotice && <p role="status" className="text-xs text-cyan-200">{speechNotice}</p>}
            {resumeSpeech}

            {synthesis && (
              <div className="p-6 rounded-2xl bg-gradient-to-r from-cyan-950/70 via-slate-900 to-indigo-950/70 border border-cyan-500/50 shadow-[0_0_30px_rgba(6,182,212,0.25)] space-y-4">
                <div className="flex items-center justify-between border-b border-cyan-500/30 pb-3">
                  <div className="flex items-center space-x-2 text-cyan-400">
                    <ShieldCheck className="w-5 h-5" />
                    <h4 className="text-xs font-extrabold uppercase tracking-widest">Unified Council Directive</h4>
                  </div>
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800">
                    Risk Assessment: {synthesis.riskFactor || 'Moderate'}
                  </span>
                </div>
                <button type="button" onClick={() => speakingThoughtId === 'council-directive' ? stopSpeech() : speakCouncilText('council-directive', `${synthesis.verdict}. ${synthesis.actionItems.join('. ')}`)} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-cyan-800 bg-cyan-950/40 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/50">
                  {speakingThoughtId === 'council-directive' ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}{speakingThoughtId === 'council-directive' ? 'Stop voice' : 'Listen to directive'}
                </button>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 font-mono">Verdict:</span>
                  <p className="text-sm font-semibold text-slate-100 mt-1 leading-relaxed">{synthesis.verdict}</p>
                </div>
                <div className="space-y-1.5 pt-1">
                  <span className="text-[10px] font-bold uppercase text-slate-400 font-mono">Priority Directives:</span>
                  <ul className="space-y-1.5 text-xs text-slate-200">
                    {synthesis.actionItems.map((act, i) => (
                      <li key={i} className="flex items-start space-x-2">
                        <span className="text-cyan-400 font-bold shrink-0">►</span>
                        <span>{act}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                {activeModel && (() => {
                  const { label, color } = getTierLabel(activeModel);
                  return <p className={`text-[10px] font-mono pt-1 ${color}`}>Cognitive Engine: {label}</p>;
                })()}
                <div className="pt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setStage('evaluation_sheet')}
                    className="px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs shadow-[0_0_20px_rgba(6,182,212,0.4)] flex items-center space-x-2 transition"
                  >
                    <span>Stage 8: Evaluation Sheet</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
            {!isDeliberating && synthesis && councilBriefing}
          </div>
        )}

        {/* STAGE 8: EVALUATION SHEET */}
        {stage === 'evaluation_sheet' && (
          <div className="max-w-3xl mx-auto py-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-cyan-400">Stage 8: Continuous Tracking Loop</span>
                <h2 className="text-2xl font-black text-white">Startup Evaluation Sheet</h2>
              </div>
              <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-300">
                Cycle #{ventureHistory.length + 1}
              </span>
            </div>
            <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 backdrop-blur-md space-y-5 shadow-2xl">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 font-mono">Current Startup Stage</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-1.5">
                  {['Idea & Architecture', 'MVP Sprint', 'Closed Beta', 'Traction / Scaling'].map(stg => (
                    <button
                      key={stg}
                      type="button"
                      onClick={() => setEvalSheet({ ...evalSheet, currentStage: stg })}
                      className={`p-2 rounded-lg text-xs font-semibold text-center border transition ${evalSheet.currentStage === stg ? 'bg-cyan-950/70 border-cyan-500 text-cyan-300' : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'}`}
                    >
                      {stg}
                    </button>
                  ))}
                </div>
              </div>

              {([
                ['Immediate Sprint Priority', 'topPriority'],
                ['Critical Bottleneck', 'criticalBottleneck'],
                ['Next Target Milestone', 'nextMilestone'],
                ['Estimated Runway', 'runwayMonths']
              ] as [string, keyof EvaluationSheet][]).map(([label, key]) => (
                <div key={key}>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 font-mono">{label}</label>
                  <input
                    type="text"
                    value={evalSheet[key] as string}
                    onChange={e => setEvalSheet({ ...evalSheet, [key]: e.target.value })}
                    className="w-full mt-1.5 bg-slate-950/90 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-500/50"
                  />
                </div>
              ))}

              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold uppercase tracking-wider text-slate-300 font-mono">Founder Morale & Energy</span>
                  <span className="font-mono text-cyan-400 font-bold">{evalSheet.confidenceScore} / 10</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={evalSheet.confidenceScore}
                  onChange={e => setEvalSheet({ ...evalSheet, confidenceScore: parseInt(e.target.value) })}
                  className="w-full accent-cyan-400 cursor-pointer"
                />
                <p className="text-[11px] text-yellow-400/90 italic">
                  D.U.M.-E: "{evalSheet.confidenceScore >= 8 ? 'Incredible energy! Keep shipping.' : evalSheet.confidenceScore >= 5 ? 'Steady pace. Win one thing today.' : 'Rest. Recharge. This is a long marathon.'}"
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3">
                <button
                  type="button"
                  onClick={handleContinueToWorkspace}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center space-x-2 transition"
                >
                  <LayoutDashboard className="w-4 h-4 text-cyan-400" />
                  <span>Continue to Workspace</span>
                </button>
                <button
                  type="button"
                  onClick={handleCommitEvaluation}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs shadow-[0_0_20px_rgba(6,182,212,0.3)] flex items-center justify-center space-x-2 transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save Snapshot & Open Workspace</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartNewLoop}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-indigo-500/50 bg-indigo-950/40 hover:bg-indigo-900/60 text-indigo-200 font-bold text-xs flex items-center justify-center space-x-2 transition"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Review idea and reconvene</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {stage === 'workspace' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-800 pb-5">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400">{isShowcaseDemo ? 'Sample demo workspace · Founder view' : 'Founder workspace · Venture HQ'}</span>
                <h1 className="text-3xl sm:text-4xl font-black text-white mt-1">{profile.companyName || 'Your startup'}</h1>
                <p className="text-sm text-slate-400 mt-1">A living view of your venture, your next moves, and the people in your corner.</p>
              </div>
              <div className="flex items-center gap-2">
                {isShowcaseDemo && <button onClick={() => setStage('welcome')} className="px-3 py-2 rounded-lg border border-slate-700 text-slate-400 text-xs hover:text-white">Back to welcome</button>}
                <button onClick={handleStartNewLoop} className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(6,182,212,0.25)]"><RefreshCw className="w-4 h-4" /> Convene AI Council</button>
              </div>
            </div>

            {workspaceTab === 'overview' && (
              <div className="space-y-5">
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5"><div className="text-[10px] uppercase font-mono text-slate-500">Current stage</div><div className="text-lg font-bold text-white mt-2">{evalSheet.currentStage}</div><div className="text-xs text-cyan-300 mt-2">Cycle #{ventureHistory.length || 1}</div></div>
                  <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5"><div className="text-[10px] uppercase font-mono text-slate-500">Founder energy</div><div className="text-3xl font-black text-yellow-300 mt-1">{evalSheet.confidenceScore}<span className="text-sm text-slate-500"> / 10</span></div><div className="h-1.5 bg-slate-800 rounded-full mt-3"><div className="h-full bg-yellow-400 rounded-full" style={{ width: `${evalSheet.confidenceScore * 10}%` }} /></div></div>
                  <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5"><div className="text-[10px] uppercase font-mono text-slate-500">Runway estimate</div><div className="text-lg font-bold text-white mt-2">{evalSheet.runwayMonths}</div><div className="text-xs text-slate-500 mt-2">Update this in your evaluation snapshot</div></div>
                </div>
                <section className="rounded-2xl bg-slate-900/70 border border-indigo-900/70 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-4"><div><h2 className="font-bold text-white">Founder journey & capacity</h2><p className="text-xs text-slate-500 mt-1">The council uses these details to size recommendations to your real life.</p></div><span className="text-[10px] text-indigo-300">Saved automatically</span></div>
                  <div className="grid md:grid-cols-3 gap-3">
                    {([
                      ['Career path', 'careerPath', ['First-time founder', 'Professional transitioning from a full-time job', 'College student / campus founder', 'Building alongside another job', 'Repeat founder', 'Other path']],
                      ['Support / funding', 'supportSource', ['Personal savings / bootstrapping', 'College / entrepreneurship cell', 'Job income / severance', 'Grants / incubator', 'Revenue from customers', 'Angel / venture funding', 'Mixed or other']],
                      ['Time available', 'hoursPerWeek', ['Part-time (under 10 hours)', 'Part-time (10–20 hours)', 'Part-time (20–30 hours)', 'Full-time']]
                    ] as [string, 'careerPath' | 'supportSource' | 'hoursPerWeek', string[]][]).map(([label, key, options]) => <label key={key} className="text-[10px] uppercase tracking-wider font-mono text-slate-500">{label}<select value={profile[key] || DEFAULT_FOUNDER_PROFILE[key]} onChange={event => setProfile(prev => ({ ...prev, [key]: event.target.value }))} className="w-full mt-1.5 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2.5 text-xs normal-case tracking-normal font-sans text-slate-200">{options.map(option => <option key={option}>{option}</option>)}</select></label>)}
                  </div>
                </section>
                <div className="grid lg:grid-cols-[1.2fr_.8fr] gap-4">
                  <section className="rounded-2xl bg-slate-900/80 border border-cyan-900/70 p-5 space-y-4">
                    <div className="flex items-center gap-2 text-cyan-300"><Target className="w-4 h-4"/><h2 className="font-bold">Your focus right now</h2></div>
                    <div><div className="text-[10px] uppercase font-mono text-slate-500">Immediate priority</div><p className="text-white font-semibold mt-1">{evalSheet.topPriority}</p></div>
                    <div className="grid sm:grid-cols-2 gap-3"><div className="p-3 rounded-xl bg-slate-950/80"><div className="text-[10px] uppercase font-mono text-red-300">Bottleneck</div><p className="text-sm text-slate-200 mt-1">{evalSheet.criticalBottleneck}</p></div><div className="p-3 rounded-xl bg-slate-950/80"><div className="text-[10px] uppercase font-mono text-emerald-300">Next milestone</div><p className="text-sm text-slate-200 mt-1">{evalSheet.nextMilestone}</p></div></div>
                    {briefingSource && <div className="border-t border-slate-800 pt-3"><div className="text-[10px] uppercase font-mono text-slate-500">Latest council directive</div><p className="text-sm text-slate-200 mt-1">{briefingSource.summary.verdict}</p></div>}
                    <button onClick={() => setStage('evaluation_sheet')} className="text-xs text-cyan-300 hover:text-cyan-200">Update venture evaluation →</button>
                  </section>
                  <section className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5"><h2 className="font-bold text-white">Your council</h2><p className="text-xs text-slate-500 mt-1">Five perspectives, available whenever you need them.</p><div className="mt-4 space-y-2">{COUNCIL_PERSONAS.map(persona => <button key={persona.id} onClick={() => { setSelectedAdvisorId(persona.id); setWorkspaceTab('advisor'); }} className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-slate-950/70 hover:bg-slate-800 text-left"><span className={`w-8 h-8 rounded-lg ${persona.bgColor} ${persona.textColor} grid place-items-center font-black`}>{persona.avatarSymbol}</span><span><span className={`block text-xs font-bold ${persona.textColor}`}>{persona.name}</span><span className="block text-[10px] text-slate-500">{persona.role}</span></span><ChevronRight className="w-4 h-4 ml-auto text-slate-600" /></button>)}</div></section>
                </div>
                <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5"><div className="flex justify-between items-center"><h2 className="font-bold text-white">Recent venture activity</h2><button onClick={() => setShowHistoryDrawer(true)} className="text-xs text-cyan-300">Full trajectory →</button></div>{ventureHistory.slice(0, 3).length ? <div className="mt-3 grid md:grid-cols-3 gap-3">{ventureHistory.slice(0, 3).map(item => <div key={item.id} className="p-3 rounded-xl bg-slate-950/70"><div className="text-[10px] font-mono text-cyan-400">CYCLE #{item.cycleNumber} · {item.timestamp}</div><p className="text-xs text-slate-300 mt-2 line-clamp-3">{item.councilVerdict}</p></div>)}</div> : <p className="text-sm text-slate-500 mt-3">Your saved council cycles will appear here.</p>}</div>
              </div>
            )}

            {workspaceTab === 'checkIn' && (
              <section className="max-w-3xl mx-auto space-y-5">
                <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-bold">Voice Check-in</h2>
                    {languagePicker}
                  </div>
                  <p className="text-sm text-slate-400">What changed in your venture? Talk through progress, blockers, and what you plan to do next.</p>
                  <div className="relative">
                    <textarea rows={4} aria-label="Check-in update" value={checkInInput}
                      readOnly={checkInBusy || dictationTarget === 'checkIn'}
                      onChange={event => {
                        checkInTranscript.current = null;
                        setCheckInInput(event.target.value);
                        setCheckInAnswer('');
                        setCheckInDraft(null);
                        setCheckInStatus('');
                      }}
                      placeholder="We ran two pilots this week…"
                      className="w-full p-3 pr-14 rounded-xl bg-slate-950 border border-slate-700 text-sm" />
                    {dictationButton('checkIn')}
                  </div>
                  {dictationStatus}{dictationOptions}
                  <button type="button" disabled={!checkInInput.trim() || checkInBusy || Boolean(dictationTarget)}
                    onClick={() => void prepareCheckIn()}
                    className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold disabled:opacity-40">
                    {checkInBusy ? 'Preparing draft…' : 'Prepare check-in'}
                  </button>
                  {!checkInDraft && <button type="button" disabled={!checkInInput.trim() || Boolean(dictationTarget)}
                    onClick={() => void prepareCheckIn(true)} className="ml-3 text-sm text-cyan-300 disabled:opacity-40">
                    Review without AI
                  </button>}
                  {checkInStatus && <p role="status" className="text-sm text-emerald-300">{checkInStatus}</p>}
                </div>
                {checkInDraft && (
                  <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-4">
                    <div className="flex flex-wrap justify-between gap-3">
                      <h3 className="font-bold">Review before saving</h3>
                      <button type="button" className="text-sm text-cyan-300"
                        onClick={() => speakingThoughtId === 'check-in-review' ? stopSpeech() : void speakCouncilText('check-in-review', [checkInDraft.notes.question || checkInDraft.notes.summary, ...(!checkInDraft.notes.question ? checkInKeys.map(key => checkInDraft.notes[key]).filter(Boolean) : [])].join('. '), checkInDraft.language, 'jarvis')}>
                        {speakingThoughtId === 'check-in-review' ? 'Stop audio' : checkInDraft.notes.question ? 'Listen to follow-up' : 'Listen to draft'}
                      </button>
                    </div>
                    {speechNotice && <p role="status" className="text-xs text-cyan-200">{speechNotice}</p>}
                    {resumeSpeech}
                    {checkInDraft.manual && <p className="text-xs text-slate-400">Automatic suggestions are unavailable. You can save your notes and add any changes below.</p>}
                    {checkInDraft.notes.question && (
                      <div className="space-y-2 text-sm">
                        <p lang={getCouncilLanguage(checkInDraft.language).locale}>{checkInDraft.notes.question}</p>
                        <div className="relative">
                          <input aria-label="Optional follow-up answer" value={checkInAnswer}
                            readOnly={checkInBusy || dictationTarget === 'checkInAnswer'}
                            onChange={event => setCheckInAnswer(event.target.value)} placeholder="Optional follow-up answer"
                            className="w-full min-h-[52px] p-2 pr-14 rounded-lg bg-slate-950 border border-slate-700" />
                          {dictationButton('checkInAnswer')}
                        </div>
                        <button type="button" disabled={!checkInAnswer.trim() || checkInBusy || Boolean(dictationTarget)}
                          onClick={() => void prepareCheckIn()} className="text-xs text-cyan-300 disabled:opacity-40">Update draft with answer</button>
                      </div>
                    )}
                    <label className="block text-sm">Venture log summary
                      <textarea rows={3} value={checkInDraft.notes.summary} disabled={checkInBusy}
                        onChange={event => setCheckInDraft({ ...checkInDraft, notes: { ...checkInDraft.notes, summary: event.target.value } })}
                        className="mt-1 w-full p-2 rounded-lg bg-slate-950 border border-slate-700" />
                    </label>
                    {checkInKeys.map(key => (
                      <label key={key} className="block text-sm">{checkInFields[key]}
                        <span className="block text-xs text-slate-400">Current: {evalSheet[key] || 'None'}</span>
                        <input value={checkInDraft.notes[key]} placeholder="Leave blank to keep the current value" disabled={checkInBusy}
                          onChange={event => setCheckInDraft({ ...checkInDraft, notes: { ...checkInDraft.notes, [key]: event.target.value } })}
                          className="mt-1 w-full p-2 rounded-lg bg-slate-950 border border-slate-700" />
                      </label>
                    ))}
                    <button type="button" onClick={saveCheckIn} disabled={checkInBusy || Boolean(dictationTarget) || !checkInDraft.notes.summary.trim()}
                      className="px-4 py-2 rounded-lg bg-emerald-400 text-slate-950 font-semibold disabled:opacity-40">Confirm and save</button>
                  </div>
                )}
                <div className="space-y-3">
                  <h3 className="font-bold">Venture check-in log</h3>
                  {checkIns.filter(entry => entry.venture === ventureKey).map(entry => (
                    <article key={entry.id} className="rounded-xl bg-slate-900 border border-slate-800 p-4">
                      <time dateTime={entry.timestamp} className="text-xs text-slate-400">{new Date(entry.timestamp).toLocaleString()}</time>
                      <p className="mt-1 text-sm whitespace-pre-wrap">{entry.summary}</p>
                      {checkInKeys.filter(key => entry.updates[key]).map(key => (
                        <p key={key} className="mt-1 text-xs text-slate-300">{checkInFields[key]}: {entry.updates[key]}</p>
                      ))}
                    </article>
                  ))}
                  {!checkIns.some(entry => entry.venture === ventureKey) && <p className="text-sm text-slate-400">Your saved updates will appear here.</p>}
                </div>
              </section>
            )}

            {workspaceTab === 'roadmap' && (
              <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 sm:p-7">
                <span className="text-[10px] font-mono uppercase text-cyan-400">Venture roadmap</span><h2 className="text-2xl font-black text-white mt-1">The next chapters</h2><p className="text-sm text-slate-400 mt-1">A simple stage map. Update your current stage and milestone as the company moves.</p>
                <div className="mt-8 grid md:grid-cols-4 gap-3">{['Idea & Architecture', 'MVP Sprint', 'Closed Beta', 'Traction / Scaling'].map((roadmapStage, index) => { const current = roadmapStage === evalSheet.currentStage; const completed = ['Idea & Architecture', 'MVP Sprint', 'Closed Beta', 'Traction / Scaling'].indexOf(evalSheet.currentStage) > index; return <button key={roadmapStage} onClick={() => setEvalSheet(prev => ({ ...prev, currentStage: roadmapStage }))} className={`relative text-left p-4 rounded-xl border min-h-36 ${current ? 'border-cyan-500 bg-cyan-950/50 shadow-[0_0_25px_rgba(6,182,212,0.12)]' : completed ? 'border-emerald-800 bg-emerald-950/20' : 'border-slate-800 bg-slate-950/60'}`}><div className={`w-8 h-8 rounded-full grid place-items-center font-bold text-sm ${current ? 'bg-cyan-400 text-slate-950' : completed ? 'bg-emerald-900 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>{completed ? '✓' : index + 1}</div><h3 className="text-sm font-bold text-white mt-4">{roadmapStage}</h3><p className="text-[11px] text-slate-500 mt-1">{current ? 'Current chapter' : completed ? 'Previous chapter' : 'Up next'}</p>{index < 3 && <div className="hidden md:block absolute top-8 -right-3 w-3 h-px bg-slate-700"/>}</button>; })}</div>
                <div className="mt-5 p-4 rounded-xl bg-slate-950/80 border border-slate-800 grid sm:grid-cols-2 gap-4"><div><div className="text-[10px] uppercase font-mono text-cyan-400">Next milestone</div><p className="text-sm text-slate-200 mt-1">{evalSheet.nextMilestone}</p></div><div><div className="text-[10px] uppercase font-mono text-red-300">Current bottleneck</div><p className="text-sm text-slate-200 mt-1">{evalSheet.criticalBottleneck}</p></div></div>
                <button onClick={() => setStage('evaluation_sheet')} className="mt-4 px-4 py-2 rounded-lg border border-slate-700 text-xs text-slate-200 hover:border-cyan-500">Edit roadmap details</button>
              </section>
            )}

            {workspaceTab === 'council' && councilBriefing}
            {workspaceTab === 'council' && (
              <div className="space-y-4"><div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5"><h2 className="text-xl font-black text-white">Convene the council</h2><p className="text-sm text-slate-400 mt-1">Review or replace the idea before starting a new council session.</p><button onClick={handleStartNewLoop} className="mt-4 px-5 py-2.5 rounded-xl bg-cyan-500 text-slate-950 text-sm font-bold flex items-center gap-2"><Users className="w-4 h-4"/>Start a new council session</button></div><div className="grid sm:grid-cols-2 gap-3">{COUNCIL_PERSONAS.map(persona => <button key={persona.id} onClick={() => { setSelectedAdvisorId(persona.id); setWorkspaceTab('advisor'); }} className={`p-4 rounded-2xl text-left border ${persona.borderColor} ${persona.bgColor}`}><div className={`font-black ${persona.textColor}`}>{persona.name}</div><div className="text-xs text-slate-300 mt-1">{persona.role}</div><p className="text-xs text-slate-500 mt-2">{persona.tagline}</p><span className="inline-block text-[10px] text-cyan-300 mt-3">Talk one-on-one →</span></button>)}</div>{Boolean(briefingSource?.thoughts.length) && <div className="space-y-3"><h3 className="font-bold text-white">Latest council session</h3>{briefingSource?.thoughts.map(thought => <div key={thought.id} className="p-4 rounded-xl bg-slate-900 border border-slate-800"><div className="text-xs font-bold text-cyan-300">{thought.personaName}</div><p className="text-sm text-slate-300 mt-1">{thought.thought}</p></div>)}</div>}</div>
            )}

            {workspaceTab === 'advisor' && (() => {
              const advisor = COUNCIL_PERSONAS.find(persona => persona.id === selectedAdvisorId) || COUNCIL_PERSONAS[0];
              const messages = advisorChats[advisor.id] || [];
              return (
                <div className="max-w-3xl mx-auto rounded-2xl bg-slate-900/70 border border-slate-800 overflow-hidden">
                  <div className="p-4 border-b border-slate-800 flex flex-wrap items-center gap-3">
                    <div className={advisor.textColor}>
                      <h2 className="font-bold">Talk with {advisor.name}</h2>
                      <p className="text-[11px] text-slate-400">{advisor.role}</p>
                    </div>
                    <div className="ml-auto flex flex-wrap gap-2 items-center">
                      <button type="button" aria-pressed={liveAdvisor}
                        disabled={!liveAdvisor && Boolean(dictationTarget)}
                        onClick={() => {
                          if (liveAdvisor) {
                            liveAdvisorSession.current = null;
                            clearTimeout(liveTurnTimer.current);
                            const active = dictation.current;
                            dictation.current = null;
                            active?.cancel();
                            setDictationTarget(null);
                            setVoicePending(false);
                            setIsRecording(false);
                            setVoiceTranscriptionStatus('');
                            stopSpeech();
                          } else {
                            liveAdvisorSession.current = {};
                          }
                          setLiveAdvisor(!liveAdvisor);
                        }}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-40 ${liveAdvisor ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-cyan-200'}`}>
                        {liveAdvisor ? 'End live mode' : 'Start live mode'}
                      </button>
                      {languagePicker}
                      <select aria-label="Choose advisor" value={advisor.id}
                        onChange={event => { stopSpeech(); setSpeechNotice(''); setSelectedAdvisorId(event.target.value); }}
                        className="bg-slate-950 border border-slate-700 rounded-lg p-2 text-sm">
                        {COUNCIL_PERSONAS.map(persona => <option key={persona.id} value={persona.id}>{persona.name}</option>)}
                      </select>
                    </div>
                  </div>
                  {liveAdvisor && (
                    <p className="px-4 pt-3 text-xs text-cyan-200">
                      {(cloudVoiceTranscription && Boolean(geminiApiKey.trim())) || languageChoice === 'auto' || preferLocalSpeech
                        ? 'Click the mic to talk, then click again to send. Replies play aloud.'
                        : 'Click the mic to speak. Your words appear live. Pause to send, or click the mic again. Replies play aloud.'}
                      {' '}Click the mic during playback to interrupt and speak.
                    </p>
                  )}
                  <div className="min-h-80 max-h-[55vh] overflow-y-auto p-4 space-y-3">
                    {messages.length === 0 && (
                      <div className="text-center py-16">
                        <MessageCircle className={advisor.textColor + ' w-8 h-8 mx-auto'} />
                        <p className="text-sm text-white mt-3">What’s on your mind?</p>
                        <p className="text-xs text-slate-400 mt-1">Ask for a second opinion or help untangling a decision.</p>
                      </div>
                    )}
                    {messages.map((message, index) => {
                      const id = 'advisor-' + advisor.id + '-' + index;
                      const playing = speakingThoughtId === id;
                      return (
                        <div key={index} lang={message.language ? getCouncilLanguage(message.language).locale : undefined}
                          className={'max-w-[88%] p-3 rounded-xl text-sm whitespace-pre-wrap ' + (message.role === 'founder' ? 'ml-auto bg-cyan-950 text-cyan-50' : 'bg-slate-950 border border-slate-800 text-slate-200')}>
                          <p>{message.text}</p>
                          {message.role === 'advisor' && (
                            <button type="button" lang="en" className="mt-2 inline-flex items-center gap-1 text-xs text-cyan-200"
                              onClick={async () => {
                                if (playing) return stopSpeech();
                                const language = message.language || await detectCouncilLanguageAsync(message.text);
                                void speakCouncilText(id, message.text, language, advisor.id);
                              }}>
                              {playing ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                              {playing ? 'Stop' : 'Listen'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {advisorBusy && <p className="text-xs text-slate-400">{advisor.name} is thinking…</p>}
                  </div>
                  <p className="px-4 text-xs text-slate-400">{playbackDescription}</p>
                  {speechNotice && <p className="px-4 pt-2 text-xs text-cyan-200" role="status">{speechNotice}</p>}
                  {resumeSpeech}
                  <form onSubmit={event => {
                    event.preventDefault();
                    if (!dictationTarget) void sendAdvisorMessage(undefined, liveAdvisorSession.current || undefined);
                  }} className="p-3 flex gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input value={advisorInput} readOnly={dictationTarget === 'advisor'} aria-label="Message to advisor"
                        onChange={event => { advisorTranscript.current = null; setAdvisorInput(event.target.value); }}
                        placeholder={'Ask ' + advisor.name + ' anything about the venture…'}
                        className="w-full min-h-[52px] bg-slate-950 border border-slate-700 rounded-xl px-3 pr-14 py-3 text-sm" />
                      {dictationButton('advisor')}
                    </div>
                    <button aria-label="Send message" disabled={advisorBusy || Boolean(dictationTarget) || !advisorInput.trim()}
                      className="px-4 rounded-xl bg-cyan-500 text-slate-950 disabled:opacity-40"><Send className="w-4 h-4" /></button>
                  </form>
                  <div className="px-4 pb-3 space-y-2">{dictationStatus}{dictationOptions}</div>
                </div>
              );
            })()}
          </div>
        )}
      </main>

      {/* HISTORY DRAWER */}
      {showHistoryDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-md bg-[#090d16] border-l border-slate-800 h-full p-6 space-y-5 overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-cyan-400">
                <History className="w-5 h-5" />
                <h3 className="font-bold text-sm uppercase tracking-wider text-white">Venture Trajectory Log</h3>
              </div>
              <button onClick={() => setShowHistoryDrawer(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-4">
              {ventureHistory.map(item => {
                const { label, color } = getTierLabel(item.modelUsed);
                return (
                  <div key={item.id} className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-slate-400 font-mono text-[10px]">
                      <span className="text-cyan-400 font-bold">CYCLE #{item.cycleNumber}</span>
                      <span>{item.timestamp}</span>
                    </div>
                    <div className="text-slate-300 font-semibold">"{item.visionSnippet}"</div>
                    <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800/80 text-[11px] text-slate-300">
                      <span className="font-bold text-cyan-400 font-mono uppercase text-[9px] block">Verdict:</span>
                      {item.councilVerdict}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-400 font-mono pt-1">
                      <div>Stage: <strong className="text-slate-200">{item.evaluationSnapshot.currentStage}</strong></div>
                      <div>Morale: <strong className="text-yellow-400">{item.evaluationSnapshot.confidenceScore}/10</strong></div>
                      <div className={`col-span-2 ${color}`}>Cognitive Engine: <strong>{label}</strong></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* API KEY & MODEL CONFIGURATION MODAL */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-cyan-400">
                <Key className="w-5 h-5" />
                <h3 className="font-bold text-sm uppercase tracking-wider text-white">Dual Intelligence & Model Engine</h3>
              </div>
              <button onClick={() => setShowKeyModal(false)} className="text-slate-500 hover:text-slate-300">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 text-xs font-mono">
              {[
                { label: `Gemini Cloud: ${geminiModel === 'custom' && customModelId ? customModelId : geminiModel}`, active: !!geminiApiKey, status: geminiApiKey ? 'Always Active' : 'Key missing', c: 'text-cyan-400', d: geminiApiKey ? 'bg-cyan-400' : 'bg-slate-600' },
                { label: 'Gemma 2 2B: In-Browser SLM (WebGPU)', active: true, status: gemmaStatus === 'ready' ? 'Active & Ready' : gemmaStatus === 'loading' ? 'Loading...' : 'Ready to Warm', c: 'text-emerald-400', d: 'bg-emerald-400' },
                { label: 'Stark Engine: Context Safety Net', active: true, status: 'Standby Fallback Only', c: 'text-amber-400', d: 'bg-amber-500' }
              ].map((t, i) => (
                <div key={i} className="flex items-center justify-between">
                  <span className={`flex items-center space-x-1.5 ${t.c}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${t.d}`} />
                    <span>{t.label}</span>
                  </span>
                  <span className={t.active ? 'text-emerald-400' : 'text-slate-500'}>{t.status}</span>
                </div>
              ))}
            </div>

            {/* Preferred Engine Toggle */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 font-mono">
                Primary Intelligence Preference
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'auto', label: 'Auto (Dual)' },
                  { id: 'gemini', label: 'Gemini Cloud' },
                  { id: 'gemma', label: 'Gemma Local' }
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEnginePreference(opt.id as EnginePreference)}
                    className={`py-2 px-1 text-center text-xs font-mono rounded-lg border transition ${enginePreference === opt.id ? 'bg-cyan-950 border-cyan-500 text-cyan-300 font-bold' : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Model Selection Dropdown */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 font-mono flex items-center justify-between">
                <span>Gemini Model Endpoint</span>
                <span className="text-[10px] text-cyan-400 font-mono">Auto-Cascade Enabled</span>
              </label>
              <select
                value={geminiModel}
                onChange={e => setGeminiModel(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
              >
                <option value="gemini-3-flash-preview">Gemini 3 Flash</option>
                <option value="gemini-3.5-flash">Gemini 3.5 Flash</option>
                <option value="gemini-3.8-flash">Gemini 3.8 Flash</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 font-mono">Gemini API Key</label>
              <input
                type="password"
                placeholder="AQ.Ab8RN... or AIzaSy..."
                value={geminiApiKey}
                onChange={e => setGeminiApiKey(e.target.value)}
                className="w-full mt-1.5 bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
              />
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Stored locally in your browser (localStorage). Never bundled into git source code or transmitted to external third-party servers.
            </p>
            <div className="flex justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="px-4 py-2 text-xs text-slate-400 hover:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.setItem('GEMINI_API_KEY', geminiApiKey);
                    localStorage.setItem('GEMINI_MODEL', geminiModel);
                    localStorage.setItem('GEMINI_CUSTOM_MODEL_ID', customModelId);
                    localStorage.setItem('COUNCIL_ENGINE_PREF', enginePreference);
                  } catch (e) {
                    console.warn(e);
                  }
                  setShowKeyModal(false);
                }}
                className="px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs"
              >
                Save Configuration
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="relative z-10 border-t border-slate-900/80 py-4 text-center text-xs text-slate-600 font-mono">
        Venture Vision | Gemini 3 Family + In-Browser Gemma + Stark fallback | Built for Founders
      </footer>
    </div>
  );
}
