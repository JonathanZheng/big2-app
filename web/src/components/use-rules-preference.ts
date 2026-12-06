"use client";

import { useEffect, useState } from "react";
import { type Rules, STANDARD_RULES, readRulesPreference, saveRulesPreference } from "@/lib/engine/rules";

/** House rules for a setup screen: the last choice made on any setup screen, saved as it changes. */
export function useRulesPreference(): [Rules, (rules: Rules) => void] {
  const [rules, setRules] = useState<Rules>(STANDARD_RULES);

  useEffect(() => {
    // Storage is only available after mount, so this cannot be a lazy initializer.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRules(readRulesPreference());
  }, []);

  function choose(next: Rules) {
    setRules(next);
    saveRulesPreference(next);
  }

  return [rules, choose];
}
