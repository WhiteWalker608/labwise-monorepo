import type { Capabilities, Capability } from './householdContracts.js';

export function capabilitiesForKey(hasKey: boolean): Capabilities {
  const local = (): Capability => ({ available: true, requiresKey: false, reason: null, message: null });
  const provider = (): Capability => ({
    available: hasKey, requiresKey: true,
    reason: hasKey ? null : 'API_KEY_NOT_SET', message: hasKey ? null : 'API key not set',
  });
  return {
    dataMode: 'demo',
    features: {
      household: local(), reportHistory: local(), demoAnswers: local(), doctorSummary: local(),
      extractReport: provider(), transcribeAudio: provider(), liveAnswers: provider(), synthesizeSpeech: provider(),
    },
  };
}
