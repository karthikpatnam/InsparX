import { FunctionDeclaration, GoogleGenAI, Type } from '@google/genai';
import crypto from 'crypto';
import { ClaimRecord } from '../models/schemas.js';
import { buildClaimMetrics } from './claimService.js';
import { dataStore } from './dataStore.js';
import { getSafeRiderStatusForUser } from './rewardsService.js';
import { getShiftSummary } from './shiftService.js';
import { getWalletBalance } from './walletService.js';
import { getWeatherForCity } from './weatherService.js';

export type AssistantLanguage = 'en' | 'hi' | 'te';

export interface PendingClaimDraft {
  title: string;
  category: ClaimRecord['category'];
  disruptionHours: number;
}

export interface AssistantReply {
  reply: string;
  language: AssistantLanguage;
  source: 'gemini' | 'faq';
  toolsCalled: Array<{ toolName: string; resultSummary: string }>;
  pendingClaimDraft?: PendingClaimDraft;
}

async function runScopedTool(
  userId: string,
  toolName: 'get_policy' | 'get_claims' | 'get_weather' | 'get_wallet',
  args: Record<string, unknown> = {}
): Promise<{ data: Record<string, unknown>; summary: string }> {
  const user = await dataStore.findUserById(userId);
  if (!user) {
    throw new Error('User not found');
  }

  let data: Record<string, unknown>;
  let summary: string;

  if (toolName === 'get_policy') {
    const [policy, shifts] = await Promise.all([
      dataStore.getPolicyByUserId(userId),
      getShiftSummary(userId),
    ]);
    const rewards = getSafeRiderStatusForUser(user);
    data = {
      policyNumber: policy?.policyNumber || null,
      tier: policy?.tier || 'Shield Plus',
      status: policy?.status || 'ACTIVE',
      billingMode: policy?.billingMode || 'weekly',
      hourlyRate: policy?.hourlyRate ?? 1.6,
      dynamicPremium: policy?.dynamicPremium ?? 45,
      coverageLimit: policy?.coverageLimit ?? 35000,
      addons: policy?.addons || [],
      onShift: Boolean(shifts.activeShift),
      coveredHoursThisWeek: shifts.coveredHoursThisWeek,
      safetyStreakWeeks: rewards.streakWeeks,
      safetyDiscount: rewards.discountInr,
      nominee: user.nominee || null,
    };
    summary = `Policy ${data.policyNumber || 'none'} (${data.tier}, ${data.status}, ₹${data.dynamicPremium}/wk)`;
  } else if (toolName === 'get_claims') {
    const [claims, policy] = await Promise.all([
      dataStore.getClaimsByUserId(userId),
      dataStore.getPolicyByUserId(userId),
    ]);
    const metrics = buildClaimMetrics(claims, policy?.coverageLimit ?? 35000);
    data = {
      totalClaims: claims.length,
      paidThisMonth: metrics.paidThisMonth,
      coverageRemaining: metrics.coverageRemaining,
      pendingCount: metrics.pendingCount,
      approvedReadyCount: metrics.approvedReadyCount,
      recentClaims: claims.slice(0, 5).map((c) => ({
        claimNumber: c.claimNumber,
        title: c.title,
        category: c.category,
        status: c.status,
        amount: c.amount,
      })),
    };
    summary = `${claims.length} claims, ${metrics.paidThisMonth} paid this month, ₹${metrics.coverageRemaining} left`;
  } else if (toolName === 'get_weather') {
    const weather = await getWeatherForCity(user.city || 'Mumbai');
    data = {
      city: weather.city,
      condition: weather.condition,
      temperatureC: weather.temperatureC,
      precipitationMmH: weather.precipitationMmH,
      windSpeedKmh: weather.windSpeedKmh,
      usAqi: weather.usAqi,
      source: weather.source,
    };
    summary = `${weather.city}: ${weather.condition}, ${weather.temperatureC}°C, ${weather.precipitationMmH} mm/h`;
  } else {
    const [balance, entries, policy] = await Promise.all([
      getWalletBalance(userId),
      dataStore.getWalletEntriesByUserId(userId),
      dataStore.getPolicyByUserId(userId),
    ]);
    data = {
      balance,
      unpaidPremiumBalance: policy?.unpaidPremiumBalance || 0,
      mandateStatus: policy?.autoPayMandate?.status || 'NONE',
      recentTransactions: entries.slice(0, 5).map((e) => ({
        type: e.type,
        amount: e.amount,
        description: e.description,
      })),
    };
    summary = `Balance ₹${balance}, ${entries.length} ledger entries`;
  }

  await dataStore.createAssistantToolLog({
    id: crypto.randomUUID(),
    userId,
    toolName,
    args,
    resultSummary: summary,
    createdAt: new Date().toISOString(),
  });

  return { data, summary };
}

function detectDraftClaimIntent(message: string): PendingClaimDraft | null {
  const lower = message.toLowerCase();
  const wantsToFile =
    /(file|submit|create|raise|open|claim|दावा|क्लेम|दर्ज|దాఖలు|క్లెయిమ్)/i.test(lower) &&
    /(rain|flood|storm|wind|heat|aqi|accident|crash|traffic|jam|claim|disruption|बारिश|दुर्घटना|गर्मी|వర్షం|ప్రమాదం)/i.test(
      lower
    );
  if (!wantsToFile) return null;

  let category: ClaimRecord['category'] = 'WEATHER';
  if (/accident|crash|slip|hospital|injury|दुर्घटना|ప్రమాదం/i.test(lower)) category = 'ACCIDENT';
  else if (/heat|aqi|smog|pollution|गर्मी|प्रदूषण|వేడి/i.test(lower)) category = 'HEALTH';
  else if (/traffic|jam|road|closure|जाम|ట్రాఫిక్/i.test(lower)) category = 'TRAFFIC';

  const hrsMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours|घंटे|గంట)/i);
  const hours = hrsMatch ? Math.min(12, Math.max(0.5, Number(hrsMatch[1]))) : 2;

  const titleByCat: Record<ClaimRecord['category'], string> = {
    WEATHER: 'Weather Disruption Claim',
    TRAFFIC: 'Route Closure / Traffic Disruption',
    HEALTH: 'Heat / Air Quality Disruption',
    ACCIDENT: 'On-Shift Road Accident Claim',
  };

  return {
    title: titleByCat[category],
    category,
    disruptionHours: hours,
  };
}

function buildMultilingualFaqReply(
  language: AssistantLanguage,
  message: string,
  toolsData: {
    policy?: Record<string, unknown>;
    claims?: Record<string, unknown>;
    weather?: Record<string, unknown>;
    wallet?: Record<string, unknown>;
  },
  draft: PendingClaimDraft | null
): string {
  const p = toolsData.policy;
  const c = toolsData.claims;
  const w = toolsData.weather;
  const wal = toolsData.wallet;

  if (draft) {
    if (language === 'hi') {
      return `मैंने आपके लिए "${draft.title}" (${draft.category}, ${draft.disruptionHours} घंटे) का दावा मसौदा तैयार किया है। कृपया नीचे दिए गए कार्ड पर "Confirm & File Claim" दबाकर इसे स्वयं दर्ज करें।`;
    }
    if (language === 'te') {
      return `మీ కోసం "${draft.title}" (${draft.category}, ${draft.disruptionHours} గంటలు) క్లెయిమ్ డ్రాఫ్ట్ సిద్ధం చేశాను. దయచేసి క్రింది కార్డుపై "Confirm & File Claim" నొక్కి సమర్పించండి.`;
    }
    return `I've prepared a claim draft for "${draft.title}" (${draft.category}, ${draft.disruptionHours} hrs). Tap "Confirm & File Claim" on the card below to submit it.`;
  }

  const lower = message.toLowerCase();
  if (/(wallet|balance|ledger|autopay|mandate|बैलेंस|वॉलेट|వాలెట్|బ్యాలెన్స్)/i.test(lower) && wal) {
    if (language === 'hi') {
      return `आपका वॉलेट बैलेंस ₹${wal.balance} है। बकाया प्रीमियम: ₹${wal.unpaidPremiumBalance}, AutoPay स्थिति: ${wal.mandateStatus}।`;
    }
    if (language === 'te') {
      return `మీ వాలెట్ బ్యాలెన్స్ ₹${wal.balance}. చెల్లించని ప్రీమియం: ₹${wal.unpaidPremiumBalance}, AutoPay స్థితి: ${wal.mandateStatus}.`;
    }
    return `Your InsparX Wallet balance is ₹${wal.balance}. Unpaid premium balance: ₹${wal.unpaidPremiumBalance}, AutoPay mandate: ${wal.mandateStatus}.`;
  }

  if (/(weather|rain|temp|aqi|storm|मौसम|बारिश|వాతావరణం|వర్షం)/i.test(lower) && w) {
    if (language === 'hi') {
      return `${w.city} का लाइव मौसम: ${w.condition}, तापमान ${w.temperatureC}°C, बारिश ${w.precipitationMmH} mm/h, हवा ${w.windSpeedKmh} km/h, US AQI ${w.usAqi}।`;
    }
    if (language === 'te') {
      return `${w.city} లైవ్ వాతావరణం: ${w.condition}, ఉష్ణోగ్రత ${w.temperatureC}°C, వర్షం ${w.precipitationMmH} mm/h, గాలి ${w.windSpeedKmh} km/h, US AQI ${w.usAqi}.`;
    }
    return `Live weather in ${w.city}: ${w.condition}, ${w.temperatureC}°C, rain ${w.precipitationMmH} mm/h, wind ${w.windSpeedKmh} km/h, US AQI ${w.usAqi}.`;
  }

  if (/(claim|payout|coverage|दावा|भुगतान|క్లెయిమ్|చెల్లింపు)/i.test(lower) && c) {
    if (language === 'hi') {
      return `आपके कुल ${c.totalClaims} दावे हैं। इस महीने भुगतान: ${c.paidThisMonth}। शेष कवरेज सीमा: ₹${c.coverageRemaining}।`;
    }
    if (language === 'te') {
      return `మీకు మొత్తం ${c.totalClaims} క్లెయిమ్స్ ఉన్నాయి. ఈ నెల చెల్లింపు: ${c.paidThisMonth}. మిగిలిన కవరేజ్: ₹${c.coverageRemaining}.`;
    }
    return `You have ${c.totalClaims} claim(s). Paid this month: ${c.paidThisMonth}. Remaining coverage limit: ₹${c.coverageRemaining} (${c.approvedReadyCount} ready for payout, ${c.pendingCount} active).`;
  }

  if (p) {
    if (language === 'hi') {
      return `आपकी पॉलिसी ${p.policyNumber || ''} (${p.tier}) अभी ${p.status} है। साप्ताहिक प्रीमियम ₹${p.dynamicPremium}/सप्ताह (या प्रति-घंटा ₹${p.hourlyRate}/घंटा) और शिफ्ट स्थिति: ${p.onShift ? 'ऑन शिफ्ट' : 'ऑफ शिफ्ट'}।`;
    }
    if (language === 'te') {
      return `మీ పాలసీ ${p.policyNumber || ''} (${p.tier}) ప్రస్తుతం ${p.status} లో ఉంది. వారపు ప్రీమియం ₹${p.dynamicPremium}/వారం (గంటకు ₹${p.hourlyRate}/గంట) మరియు షిఫ్ట్ స్థితి: ${p.onShift ? 'ఆన్ షిఫ్ట్' : 'ఆఫ్ షిఫ్ట్'}.`;
    }
    return `Your ${p.tier} policy (${p.policyNumber || 'active'}) is ${p.status} at ₹${p.dynamicPremium}/week (hourly option ₹${p.hourlyRate}/hr). Shift status: ${
      p.onShift ? 'On Shift' : 'Off Shift'
    } (${p.coveredHoursThisWeek} hrs covered this week).`;
  }

  return 'Ask me about your policy, shift cover, wallet balance, live city weather, or say "file a rain claim" to prepare a manual claim draft.';
}

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_policy',
    description: 'Get the authenticated worker’s own policy, tier, shift status, riders, and safety streak.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_claims',
    description: 'Get the authenticated worker’s own claims, payout totals, and remaining coverage.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_weather',
    description: 'Get live weather, wind, temperature, and AQI telemetry for the worker’s city.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_wallet',
    description: 'Get the authenticated worker’s wallet balance, AutoPay mandate, and recent ledger entries.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'propose_manual_claim',
    description:
      'Prepare a manual claim confirmation card for the worker to tap and confirm. Never submits automatically.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        category: { type: Type.STRING, enum: ['WEATHER', 'TRAFFIC', 'HEALTH', 'ACCIDENT'] },
        disruptionHours: { type: Type.NUMBER },
      },
      required: ['title', 'category', 'disruptionHours'],
    },
  },
];

export async function runAssistantChat(params: {
  userId: string;
  message: string;
  language: AssistantLanguage;
}): Promise<AssistantReply> {
  const { userId, message, language } = params;
  const toolsCalled: Array<{ toolName: string; resultSummary: string }> = [];
  let pendingClaimDraft: PendingClaimDraft | undefined;

  const langNames: Record<AssistantLanguage, string> = {
    en: 'English',
    hi: 'Hindi (हिन्दी)',
    te: 'Telugu (తెలుగు)',
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const systemPrompt = `You are InsparX Assistant, helping an Indian gig delivery worker with their own insurance policy, shift mode, claims, weather, and wallet.
Respond concisely in ${langNames[language]}.
Use ONLY the provided tools to read the user's own data. Never invent numbers or access other users' data.
If the worker wants to file a claim, ALWAYS call propose_manual_claim so they get a confirmation card; never claim it was filed automatically.`;

      const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [
        { role: 'user', parts: [{ text: message }] },
      ];

      for (let turn = 0; turn < 3; turn++) {
        const res = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: contents as never,
          config: {
            systemInstruction: systemPrompt,
            tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
          },
        });

        const calls = res.functionCalls || [];
        if (calls.length === 0) {
          const replyText = res.text?.trim();
          if (replyText) {
            return {
              reply: replyText,
              language,
              source: 'gemini',
              toolsCalled,
              pendingClaimDraft,
            };
          }
          break;
        }

        const modelParts: Array<Record<string, unknown>> = calls.map((c) => ({ functionCall: c }));
        contents.push({ role: 'model', parts: modelParts });

        const responseParts: Array<Record<string, unknown>> = [];
        for (const call of calls) {
          const name = call.name || '';
          const args = (call.args as Record<string, unknown>) || {};
          if (
            name === 'get_policy' ||
            name === 'get_claims' ||
            name === 'get_weather' ||
            name === 'get_wallet'
          ) {
            const out = await runScopedTool(userId, name, args);
            toolsCalled.push({ toolName: name, resultSummary: out.summary });
            responseParts.push({
              functionResponse: { name, response: out.data },
            });
          } else if (name === 'propose_manual_claim') {
            const cat = ['WEATHER', 'TRAFFIC', 'HEALTH', 'ACCIDENT'].includes(String(args.category))
              ? (String(args.category) as ClaimRecord['category'])
              : 'WEATHER';
            pendingClaimDraft = {
              title: String(args.title || 'Disruption Claim').slice(0, 120),
              category: cat,
              disruptionHours: Math.min(12, Math.max(0.5, Number(args.disruptionHours ?? 2))),
            };
            await dataStore.createAssistantToolLog({
              id: crypto.randomUUID(),
              userId,
              toolName: 'propose_manual_claim',
              args,
              resultSummary: `Prepared confirmation card: ${pendingClaimDraft.title}`,
              createdAt: new Date().toISOString(),
            });
            toolsCalled.push({
              toolName: 'propose_manual_claim',
              resultSummary: `Drafted ${pendingClaimDraft.title}`,
            });
            responseParts.push({
              functionResponse: {
                name,
                response: { drafted: true, requiresUserTapConfirmation: true, draft: pendingClaimDraft },
              },
            });
          }
        }
        contents.push({ role: 'user', parts: responseParts });
      }
    } catch (err) {
      console.warn('[Assistant] Gemini unavailable, using FAQ fallback:', (err as Error).message);
    }
  }

  // Deterministic FAQ fallback using the exact same user-scoped server tool layer
  const lower = message.toLowerCase();
  const draft = detectDraftClaimIntent(message);
  const toolsData: Record<string, Record<string, unknown>> = {};

  if (draft) {
    pendingClaimDraft = draft;
    await dataStore.createAssistantToolLog({
      id: crypto.randomUUID(),
      userId,
      toolName: 'propose_manual_claim',
      args: { ...draft },
      resultSummary: `Drafted ${draft.title} (${draft.category})`,
      createdAt: new Date().toISOString(),
    });
    toolsCalled.push({ toolName: 'propose_manual_claim', resultSummary: `Drafted ${draft.title}` });
  } else {
    const wantsWallet = /(wallet|balance|ledger|autopay|mandate|बैलेंस|वॉलेट|వాలెట్|బ్యాలెన్స్)/i.test(lower);
    const wantsWeather = /(weather|rain|temp|aqi|storm|मौसम|बारिश|వాతావరణం|వర్షం)/i.test(lower);
    const wantsClaims = /(claim|payout|coverage|दावा|भुगतान|క్లెయిమ్|చెల్లింపు)/i.test(lower);

    if (wantsWallet) {
      const res = await runScopedTool(userId, 'get_wallet');
      toolsData.wallet = res.data;
      toolsCalled.push({ toolName: 'get_wallet', resultSummary: res.summary });
    }
    if (wantsWeather) {
      const res = await runScopedTool(userId, 'get_weather');
      toolsData.weather = res.data;
      toolsCalled.push({ toolName: 'get_weather', resultSummary: res.summary });
    }
    if (wantsClaims) {
      const res = await runScopedTool(userId, 'get_claims');
      toolsData.claims = res.data;
      toolsCalled.push({ toolName: 'get_claims', resultSummary: res.summary });
    }
    if (!wantsWallet && !wantsWeather && !wantsClaims) {
      const res = await runScopedTool(userId, 'get_policy');
      toolsData.policy = res.data;
      toolsCalled.push({ toolName: 'get_policy', resultSummary: res.summary });
    }
  }

  return {
    reply: buildMultilingualFaqReply(language, message, toolsData, draft),
    language,
    source: 'faq',
    toolsCalled,
    pendingClaimDraft,
  };
}
