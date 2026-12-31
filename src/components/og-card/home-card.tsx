import { t } from "@lib/i18n";

import { getIcon } from "./icons";

const homeIcons = [
  ["Recipes", "w-40 opacity-80"],
  ["Biomes", "w-48 opacity-95"],
  ["Home", "w-56"],
  ["Blocks", "w-48 opacity-95"],
  ["Item", "w-40 opacity-80"],
] as const;

export const HomeCard = () => (
  <div tw="flex flex-col items-center justify-center w-full h-full">
    <div tw="flex items-center justify-center">
      {homeIcons.map(([name, style]) => {
        const icon = getIcon(name);
        return (
          icon && (
            <div key={name} tw="flex items-center justify-center w-52">
              <img src={icon} tw={style} alt="" />
            </div>
          )
        );
      })}
    </div>
    <div tw="mt-6 text-[140px] tracking-tighter font-bold">bedrock.dev</div>
    <div tw="text-[40px] font-semibold text-gray-300">
      {t("page.home.subtitle")}
    </div>
  </div>
);
