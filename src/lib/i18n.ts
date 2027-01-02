import i18next, { type ParseKeys, type TOptions } from "i18next";
import { initReactI18next } from "react-i18next";

import type { BedrockVersionsFile } from "@lib/versions/types";

import en from "../locales/en/common.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: { common: typeof en };
  }
}

export const i18n = i18next;

export enum Locale {
  English = "en",
}

export interface BedrockVersionsByLocale {
  [key: string]: Locale[];
}

export const groupVersionsByLocale = ({ versions }: BedrockVersionsFile) => {
  const byLocale: BedrockVersionsByLocale = {};
  for (const locale of Object.keys(versions) as Locale[]) {
    for (const major of Object.keys(versions[locale] ?? {})) {
      for (const minor of Object.keys(versions[locale]?.[major] ?? {})) {
        if (!byLocale[minor]) byLocale[minor] = [];
        byLocale[minor].push(locale);
      }
    }
  }
  return byLocale;
};

export const ensureI18n = () => {
  if (!i18n.isInitialized) {
    i18n.use(initReactI18next);
    i18n.init(
      {
        lng: Locale.English,
        fallbackLng: Locale.English,
        defaultNS: "common",
        resources: {
          [Locale.English]: {
            common: en,
          },
        },
        interpolation: {
          escapeValue: false,
        },
        react: {
          useSuspense: false,
        },
        initAsync: false,
      },
      (err) => {
        if (err) {
          console.error("i18next initialization error:", err);
        }
      },
    );
  }

  return i18n;
};

export const t = (key: ParseKeys, options: TOptions = {}) => {
  return ensureI18n().t(key, options);
};
