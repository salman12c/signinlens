/** First-party application names (data/curated/apps.yaml, each ID verified in Microsoft docs). */
export interface AppInfo {
  id: string;
  name: string;
  category: string;
  sensitive: boolean;
  note?: string;
}

export class AppCatalog {
  private readonly byId = new Map<string, AppInfo>();
  constructor(apps: AppInfo[]) {
    for (const a of apps) this.byId.set(a.id.toLowerCase(), a);
  }
  lookup(id: string | null): AppInfo | null {
    return id ? (this.byId.get(id.toLowerCase()) ?? null) : null;
  }
}
