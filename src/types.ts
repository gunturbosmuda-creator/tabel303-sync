export interface CategoryRow {
  [columnName: string]: string;
}

export interface CategoryData {
  label: string;
  columns: string[];
  rows: CategoryRow[];
}

export interface ResultsPayload {
  source: string;
  timezone: string;
  last_updated: string;
  last_updated_iso?: string;
  total_categories?: number;
  total_rows?: number;
  categories: Record<string, CategoryData>;
}

export type NavSection =
  | 'panel'
  | 'gaskan'
  | 'predix'
  | 'racik'
  | 'alur-logika'
  | 'erek-erek'
  | 'android'
  | 'files'
  | 'guide'
  | 'architecture';

export type DataSourceOrigin = 'snapshot' | 'github' | 'upload' | 'paste';

export interface RepoFile {
  path: string;
  fileName: string;
  description: string;
  language: 'python' | 'yaml' | 'json' | 'csv' | 'markdown' | 'text';
  content: string;
}
