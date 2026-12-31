import { t } from "@lib/i18n";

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

export const HomeCard = () => (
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
