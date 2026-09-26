export interface ResourceFormat {
  id: string;
  label: string;
  container: string;
  sizeBytes: number;
  tag?: string;
  recommended?: boolean;
}

export interface ResourceInfo {
  title: string;
  filename: string;
  formats: ResourceFormat[];
}
