import { HomeCard } from "./home-card";
import { PageCard, type PageCardProps } from "./page-card";

export const OgCard = (props: PageCardProps) => (
  <div
    tw="flex w-full h-full text-white"
    style={{ fontFamily: "Inter", backgroundColor: "#242526" }}
  >
    {props.file ? <PageCard {...props} /> : <HomeCard />}
  </div>
);
