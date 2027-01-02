import type { ModuleArticle } from "./modules/model";

export type Heading = { level: number; title: string };

export interface SidebarStructureElement {
  title: string;
  id: string;
  fields?: { title: string; id: string }[];
}

export interface SidebarStructureGroup {
  header: SidebarStructureElement;
  elements: SidebarStructureElement[];
}

export type SidebarStructure = SidebarStructureGroup[];

export interface DocIdentity {
  major: string;
  minor: string;
  file: string;
}

export interface DocInput {
  html: string;
  module?: string;
  metadata?: (string | undefined)[];
  fallbackReason?: string;
}

export interface ProcessedDoc extends DocIdentity {
  fallbackReason?: string;
  // Pages from modules have an article instead of HTML.
  html?: string;
  article?: ModuleArticle;
  markdown?: string;
  headings: Heading[];
  sidebar: SidebarStructure;
  title: {
    title?: string;
    version?: string;
  };
}
