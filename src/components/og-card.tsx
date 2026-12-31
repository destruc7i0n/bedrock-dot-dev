import { t } from "@lib/i18n";
import { getOgIconName } from "@lib/og-image";
import { Tag } from "@lib/types";

export type OgCardProps = {
  file: string;
  taggedVersion: string | null;
  version: string | null;
  getIcon: (name: string) => string | undefined;
};

const homeIcons = ["Recipes", "Biomes", "Home", "Blocks", "Item"];

// Account for transparent padding in the source icons.
const iconSizes: Record<string, number> = {
  "404": 495,
  animations: 360,
  biomes: 378,
  entities: 360,
  entity_events: 429,
  home: 364,
  particles: 495,
  scripting: 465,
  ui: 364,
  volumes: 375,
  water: 470,
};

const iconSize = (name: string) => {
  const key = getOgIconName(name);
  return Object.hasOwn(iconSizes, key) ? iconSizes[key] : 388;
};

const HomeCard = ({ getIcon }: OgCardProps) => (
  <div tw="flex flex-col items-center justify-center w-full h-full">
    <div tw="flex items-center justify-center h-[220px]">
      {homeIcons.map((name, index) => {
        const icon = getIcon(name);
        if (!icon) return null;
        const distance = Math.abs(index - 2);
        const size = Math.round(
          ([220, 178, 152][distance] * iconSize(name)) / 360,
        );
        return (
          <div
            key={name}
            tw="flex items-center justify-center w-[206px]"
            style={{ opacity: [1, 0.94, 0.84][distance] }}
          >
            <img src={icon} width={size} height={size} alt="" />
          </div>
        );
      })}
    </div>
    <div tw="mt-6 text-[140px] font-bold" style={{ letterSpacing: "-6px" }}>
      bedrock.dev
    </div>
    <div tw="text-[40px] font-semibold text-gray-300">
      {t("page.home.subtitle")}
    </div>
  </div>
);

const getTitleLines = (file: string) => {
  const split = file.includes(" and ")
    ? file.indexOf(" and ")
    : file.indexOf(" ");
  if (file.length >= 12 && split > 0)
    return [file.slice(0, split), file.slice(split + 1)];
  return [file];
};

const Version = ({ file, taggedVersion, version }: OgCardProps) => {
  if (!version)
    return (
      <div tw="text-gray-300">
        {file === "404"
          ? t("page.not_found.message")
          : file === "Packs"
            ? t("page.packs.title")
            : t("page.docs.og_subtitle")}
      </div>
    );
  if (!taggedVersion) return <div tw="text-gray-300">{version}</div>;

  const preview = taggedVersion === Tag.Beta;
  const label = preview
    ? t("component.version_chooser.beta_string")
    : t("component.version_chooser.stable_string");
  return (
    <div tw="flex items-center">
      <div
        tw="px-5 py-2 rounded-[14px]"
        style={{
          backgroundColor: preview ? "#eab308" : "#2563eb",
          color: preview ? "#18191a" : "#fff",
        }}
      >
        {label}
      </div>
      <div tw="ml-5 text-gray-300">{version}</div>
    </div>
  );
};

const DocsCard = (props: OgCardProps) => {
  const { file, getIcon } = props;
  const icon = getIcon(file);
  const artworkSize = iconSize(file);
  const isPacks = file === "Packs";
  const title = isPacks
    ? t("page.packs.website_title")
    : t(`files.${getOgIconName(file)}`, { defaultValue: file });
  const lines = getTitleLines(title);
  const longest = Math.max(...lines.map((line) => line.length));
  const size = Math.min(
    lines.length > 1 ? 108 : 144,
    Math.floor((icon ? 1160 : 1720) / longest),
  );
  return (
    <div tw="flex relative w-full h-full">
      {icon && (
        <div
          tw="absolute right-0 top-[3px] h-[624px]"
          style={{
            width: "100%",
            backgroundImage: [
              "radial-gradient(ellipse 790px 340px at left center, #242526 52%, transparent 100%)",
              "linear-gradient(to right, #242526 27%, transparent 80%)",
              "radial-gradient(circle, #56585a 2px, transparent 2.5px)",
            ].join(", "),
            backgroundSize: "100% 100%, 100% 100%, 24px 24px",
          }}
        >
          <img
            src={icon}
            width={artworkSize}
            height={artworkSize}
            style={{
              position: "absolute",
              right: 256 - artworkSize / 2,
              top: 312 - artworkSize / 2,
              objectFit: "contain",
            }}
            alt=""
          />
        </div>
      )}
      <div tw="absolute left-[74px] top-[74px] flex items-baseline text-[43px] font-semibold">
        bedrock.dev
        {file !== "404" && (
          <div tw="flex text-gray-400">
            <span tw="ml-[14px] mr-3">/</span>
            <span>
              {isPacks
                ? t("component.header.packs_link")
                : t("component.header.docs_link")}
            </span>
          </div>
        )}
      </div>
      <div
        tw="absolute left-[67px] top-[145px] flex flex-col justify-center h-[302px] font-bold"
        style={{
          width: icon ? 668 : 1066,
          fontSize: size,
          letterSpacing: -size * 0.045,
          lineHeight: 1.02,
        }}
      >
        {lines.map((line, i) => (
          <div key={i}>{line}</div>
        ))}
      </div>
      <div tw="absolute left-[74px] top-[461px] flex text-[35px] font-semibold">
        <Version {...props} />
      </div>
    </div>
  );
};

export const OgCard = (props: OgCardProps) => (
  <div
    tw="flex w-full h-full text-white"
    style={{ fontFamily: "Inter", backgroundColor: "#242526" }}
  >
    {props.file ? <DocsCard {...props} /> : <HomeCard {...props} />}
  </div>
);
