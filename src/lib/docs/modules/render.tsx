import { renderToStaticMarkup } from "react-dom/server";

import ModulePage from "@components/docs/module/page";

import type { ProcessedDoc } from "../types";
import type { ModuleDoc } from "./model";

// Astro renders the pages. This is the same HTML, for checking it.
export const renderModuleHtml = ({ page, notices }: ModuleDoc) =>
  renderToStaticMarkup(<ModulePage page={page} notices={notices} />);

export const getHtml = ({ html, module }: ProcessedDoc) =>
  module ? renderModuleHtml(module) : html;
