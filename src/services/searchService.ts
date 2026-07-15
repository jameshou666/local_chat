export interface SearchProvider {
  name: string;
  search(query: string): Promise<SearchResult[]>;
  isAvailable(): Promise<boolean>;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export class PromptOnlySearchProvider implements SearchProvider {
  name = 'prompt-only';
  async search() { return []; }
  async isAvailable() { return true; }
}

export class SearXNGProvider implements SearchProvider {
  name = 'searxng';
  private baseUrl: string;
  constructor(baseUrl: string) { this.baseUrl = baseUrl; }
  async search(query: string): Promise<SearchResult[]> {
    const resp = await fetch(`${this.baseUrl}/search?q=${encodeURIComponent(query)}&format=json`);
    return resp.json();
  }
  async isAvailable(): Promise<boolean> {
    try { await fetch(this.baseUrl); return true; } catch { return false; }
  }
}

let currentProvider: SearchProvider = new PromptOnlySearchProvider();
export function setSearchProvider(provider: SearchProvider) { currentProvider = provider; }
export function getSearchProvider(): SearchProvider { return currentProvider; }
