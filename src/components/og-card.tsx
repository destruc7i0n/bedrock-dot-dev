import { t } from "@lib/i18n";
import { Tag } from "@lib/types";

type OgCardProps = {
  file: string;
  taggedVersion: string | null;
  version: string | null;
};

const horizonRows = Array.from({ length: 9 }, (_, row) => {
  const spacing = 20 + row * 2.6;
  const radius = 1.55 + row * 0.15;
  return {
    top: row * (10 + 0.95 * row),
    opacity: 0.045 + row * 0.057,
    backgroundImage: `radial-gradient(circle, #65696e ${radius}px, transparent ${radius + 0.5}px)`,
    backgroundSize: `${spacing}px 100%`,
    backgroundPosition: "center",
  };
});

const DotHorizon = () => (
  <div tw="absolute bottom-0 w-full h-[159px]">
    {horizonRows.map((style) => (
      <div key={style.top} tw="absolute w-full h-2" style={style} />
    ))}
  </div>
);

const HomeCard = () => (
  <div tw="relative flex flex-col items-center justify-center w-full h-full">
    <DotHorizon />
    <div tw="flex flex-col items-center pb-3">
      <div tw="font-bold tracking-tighter leading-none text-[160px]">
        bedrock.dev
      </div>
      <div tw="text-gray-300 font-semibold text-[40px] mt-7">
        {t("page.home.subtitle")}
      </div>
    </div>
  </div>
);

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
        tw="px-5 py-2 rounded-xl"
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

const icons = import.meta.glob<string>("/assets/og/*.png", {
  eager: true,
  query: "?inline",
  import: "default",
});

const paddedIcons = new Set(["404", "particles", "scripting", "water"]);

const dotPattern = {
  backgroundImage: [
    "radial-gradient(ellipse 66% 54% at left center, #242526 52%, transparent 100%)",
    "linear-gradient(to right, #242526 27%, transparent 80%)",
    "radial-gradient(circle, #56585a 2px, transparent 2.5px)",
  ].join(", "),
  backgroundSize: "100% 100%, 100% 100%, 24px 24px",
  backgroundPosition: "center",
};

const PageCard = (props: OgCardProps) => {
  const { file } = props;
  const key = file.toLowerCase().replaceAll(" ", "_");
  const icon = icons[`/assets/og/${key}.png`];
  const isPacks = file === "Packs";
  const title = isPacks
    ? t("page.packs.website_title")
    : t(`files.${key}`, { defaultValue: file });
  const heading = title.includes(" and ")
    ? title.replace(" and ", "\nand ")
    : title.replace(" ", "\n");

  return (
    <div
      tw="flex items-center w-full h-full pl-18"
      style={icon ? dotPattern : undefined}
    >
      <div tw="flex flex-1 min-w-0 flex-col h-full pt-18 pb-28">
        <div tw="flex items-baseline text-[42px] font-semibold">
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
        <div tw="flex flex-1 flex-col justify-center">
          <div
            tw={`w-full font-bold tracking-tighter leading-none ${heading.includes("\n") ? "text-[108px]" : "text-[144px]"}`}
            style={{ textFit: "shrink", whiteSpace: "pre" }}
          >
            {heading}
          </div>
        </div>
        <div tw="flex items-center h-14 text-4xl font-semibold">
          <Version {...props} />
        </div>
      </div>
      {icon && (
        <div tw="flex items-center justify-center shrink-0 w-[45%]">
          <img
            src={icon}
            tw={`object-contain ${paddedIcons.has(key) ? "size-120" : "size-96"}`}
            alt=""
          />
        </div>
      )}
    </div>
  );
};

export const OgCard = (props: OgCardProps) => (
  <div
    tw="flex w-full h-full text-white"
    style={{ fontFamily: "Inter", backgroundColor: "#242526" }}
  >
    {props.file ? <PageCard {...props} /> : <HomeCard />}
  </div>
);
