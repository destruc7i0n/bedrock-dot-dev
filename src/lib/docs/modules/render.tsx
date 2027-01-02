import { renderToStaticMarkup } from "react-dom/server";

import ModuleDoc from "@components/docs/module/doc";

import type { ProcessedDoc } from "../types";
import type { ModuleArticle } from "./model";

// Astro renders the pages. This is the same HTML, for checking it.
export const renderModuleHtml = ({ page, notices }: ModuleArticle) =>
  renderToStaticMarkup(<ModuleDoc page={page} notices={notices} />);

export const getHtml = ({ html = "", article }: ProcessedDoc) =>
  article ? renderModuleHtml(article) : html;
