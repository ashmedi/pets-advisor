/**
 * The only file that imports AI provider packages. The provider and model come from
 * AI_PROVIDER and AI_MODEL; provider-specific options live here.
 */
import { createAnthropic, type AnthropicLanguageModelOptions } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import type { LanguageModel, SystemModelMessage } from 'ai';

const KEYS = {
  anthropic: 'ANTHROPIC_API_KEY',
  google: 'GOOGLE_GENERATIVE_AI_API_KEY',
  openai: 'OPENAI_API_KEY',
} as const;

type Env = Record<string, string | undefined>;
type ProviderOptions = NonNullable<SystemModelMessage['providerOptions']>;

export interface ChatModel {
  model: LanguageModel;
  /** Options for the whole request. */
  providerOptions: ProviderOptions;
  /** Options for the last system message that is identical on every call. */
  cacheOptions: ProviderOptions;
}

export function modelSettings(env: Env) {
  const provider = env.AI_PROVIDER?.trim() || 'anthropic';
  if (!Object.hasOwn(KEYS, provider)) {
    throw new Error(`Configuration error: AI_PROVIDER must be anthropic, google or openai, not "${provider}"`);
  }
  const modelId = env.AI_MODEL?.trim() || (provider === 'anthropic' ? 'claude-haiku-5-5' : '');
  if (!modelId) throw new Error(`Configuration error: AI_MODEL must be set for AI_PROVIDER=${provider}`);
  return { provider: provider as keyof typeof KEYS, modelId };
}

export function chatModel(env: Env): ChatModel {
  const { provider, modelId } = modelSettings(env);
  const apiKey = env[KEYS[provider]]?.trim();
  if (!apiKey) throw new Error(`Configuration error: ${KEYS[provider]} is not set (needed for AI_PROVIDER=${provider})`);

  if (provider === 'google') {
    return { model: createGoogleGenerativeAI({ apiKey })(modelId), providerOptions: {}, cacheOptions: {} };
  }
  if (provider === 'openai') {
    return { model: createOpenAI({ apiKey })(modelId), providerOptions: {}, cacheOptions: {} };
  }
  // Low effort and no extended thinking: this task is routing, not reasoning.
  const options: AnthropicLanguageModelOptions = {
    thinking: { type: 'disabled' },
    // Claude 4.5 Haiku and Sonnet reject the effort setting.
    ...(/-(haiku|sonnet)-4-5/.test(modelId) ? {} : { effort: 'low' }),
  };
  return {
    model: createAnthropic({ apiKey })(modelId),
    providerOptions: { anthropic: options as ProviderOptions[string] },
    cacheOptions: { anthropic: { cacheControl: { type: 'ephemeral' } } },
  };
}
