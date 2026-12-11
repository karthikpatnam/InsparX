import { api } from './api';

export interface AIPricingResult {
  recommendedPremium: number;
  adjustmentReason: string;
  riskAnalysis: string;
  coverageSuggestions: string[];
  source?: 'gemini' | 'heuristic';
  updatedAt?: string;
}

export const geminiService = {
  async runRiskAssessment(): Promise<AIPricingResult> {
    const res = await api.assessRisk();
    const a = res.assessment;
    return {
      recommendedPremium: a.recommendedPremium,
      adjustmentReason: a.adjustmentReason,
      riskAnalysis: a.riskAnalysis,
      coverageSuggestions: a.coverageSuggestions,
      source: a.source,
      updatedAt: new Date().toISOString(),
    };
  },
};
