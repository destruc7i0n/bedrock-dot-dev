import type { ModuleDoc } from "./modules/model";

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

export type MetadataFile = "blocks" | "schemas" | "vanilla" | "source";

export interface DocInput {
  html: string;
  module?: string;
  metadata?: Partial<Record<MetadataFile, string>>;
  fallbackReason?: string;
}

// Mojang's own HTML page, cleaned up. Older versions only have this.
interface HtmlContent {
  html: string;
  module?: undefined;
}

// The data from Mojang's JSON module, which our components render.
interface ModuleContent {
  module: ModuleDoc;
  html?: undefined;
}

export type ProcessedDoc = DocIdentity &
  (HtmlContent | ModuleContent) & {
    fallbackReason?: string;
    markdown?: string;
    headings: Heading[];
    sidebar: SidebarStructure;
    title: {
      title?: string;
      version?: string;
    };
  };
