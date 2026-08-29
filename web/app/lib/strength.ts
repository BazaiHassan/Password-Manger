/**
 * Password strength scoring with zxcvbn.
 *
 * Runs entirely in the browser against bundled dictionaries — no breach
 * database, no network call. That is a deliberate limitation: an offline tool
 * cannot know whether a password has appeared in a leak, and pretending
 * otherwise would mean contacting a third party.
 */

import { ZxcvbnFactory } from '@zxcvbn-ts/core'
import * as common from '@zxcvbn-ts/language-common'
import * as english from '@zxcvbn-ts/language-en'

let scorer: ZxcvbnFactory | null = null

function instance(): ZxcvbnFactory {
  scorer ??= new ZxcvbnFactory({
    dictionary: { ...common.dictionary, ...english.dictionary },
    graphs: common.adjacencyGraphs,
    translations: english.translations
  })
  return scorer
}

export interface StrengthResult {
  /** 0 (very weak) to 4 (excellent). */
  score: 0 | 1 | 2 | 3 | 4
  guessesLog10: number
}

export function scorePassword(password: string, userInputs: string[] = []): StrengthResult {
  if (!password) return { score: 0, guessesLog10: 0 }
  const result = instance().check(password, userInputs)
  return {
    score: result.score as 0 | 1 | 2 | 3 | 4,
    guessesLog10: result.guessesLog10
  }
}

/** The floor for a master password. Below this, registration is blocked. */
export const MINIMUM_MASTER_SCORE = 3
