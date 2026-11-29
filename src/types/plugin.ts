export interface PluginMetadata {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  urlPatterns: string[];
  enabled: boolean;
  builtin: boolean;
  dirPath: string;
  scriptPath: string;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  author?: string;
  description?: string;
  urlPatterns: string[];
  enabled?: boolean;
  builtin?: boolean;
}
