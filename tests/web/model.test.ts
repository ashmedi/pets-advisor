import { describe, expect, it } from 'vitest';
import { chatModel, modelSettings } from '../../lib/ai/model';

describe('model configuration', () => {
  it('defaults to Claude Haiku 5.5 with low effort and no thinking', () => {
    const chat = chatModel({ ANTHROPIC_API_KEY: 'key' });
    expect(chat.model).toMatchObject({ modelId: 'claude-haiku-5-5' });
    expect(chat.providerOptions).toEqual({ anthropic: { thinking: { type: 'disabled' }, effort: 'low' } });
    expect(chat.cacheOptions).toEqual({ anthropic: { cacheControl: { type: 'ephemeral' } } });
  });

  it.each([
    ['google', 'GOOGLE_GENERATIVE_AI_API_KEY'],
    ['openai', 'OPENAI_API_KEY'],
  ])('switches to %s by variables only', (provider, key) => {
    const env = { AI_PROVIDER: provider, AI_MODEL: 'some-model' };
    expect(() => chatModel(env)).toThrow(key);
    expect(chatModel({ ...env, [key]: 'key' }).model).toMatchObject({ modelId: 'some-model' });
  });

  it('names what is wrong', () => {
    expect(() => chatModel({})).toThrow('ANTHROPIC_API_KEY');
    expect(() => modelSettings({ AI_PROVIDER: 'other' })).toThrow('AI_PROVIDER');
    expect(() => modelSettings({ AI_PROVIDER: 'toString' })).toThrow('AI_PROVIDER');
    expect(() => modelSettings({ AI_PROVIDER: 'openai' })).toThrow('AI_MODEL');
  });
});
