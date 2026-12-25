import { describe, expect, it } from 'vitest';
import * as german from './german';

describe('German texts', () => {
  it('never call a file fine or clean', () => {
    const all = JSON.stringify([german.germanAdvice, german.germanSteps]);
    expect(all).not.toMatch(/virenfrei|harmlos|ungefährlich|sauber|vertrauenswürdig|ist sicher\b/i);
  });
});
