import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE } from "./config";

// The interface language is fixed to English in Milestone 1. Per-learner
// language comes from learner_profiles.language once profiles exist (step 1.5).
export default getRequestConfig(async () => {
  const locale = DEFAULT_LOCALE;
  return {
    locale,
    messages: (await import(`./messages/${locale}.json`)).default,
  };
});
