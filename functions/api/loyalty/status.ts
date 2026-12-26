import { getLoyaltyProviderReadiness, jsonResp, type LoyaltyPagesContext } from './_loyaltyShared.ts';

export function onRequestGet(context: LoyaltyPagesContext): Response {
  return jsonResp(getLoyaltyProviderReadiness(context.env));
}
