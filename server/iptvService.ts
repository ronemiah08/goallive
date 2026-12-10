import { channelAggregator } from './iptv/channelAggregator.ts';
import type { PublicTvChannel } from './iptv/types.ts';

export type TvChannel = PublicTvChannel;

export interface PlaylistPack {
  id: string;
  name: string;
  source: string;
  type: 'builtin' | 'remote' | 'custom';
  channelCount: number;
  lastSynced: string | null;
  status: 'ready' | 'syncing' | 'upstream_unavailable';
  note?: string;
}

class IptvCatalogFacade {
  queryChannels(params: {
    q?: string;
    category?: string;
    country?: string;
    pack?: string;
    hlsOnly?: boolean;
    letter?: string;
    sort?: 'health' | 'az' | 'za';
    limit?: number;
    offset?: number;
  }) {
    return channelAggregator.queryChannels(params);
  }

  getChannelById(id: string): TvChannel | undefined {
    return channelAggregator.getPublicChannelById(id);
  }

  getChannelsForMatch(leagueSlug: string, leagueName: string): TvChannel[] {
    return channelAggregator.getChannelsForMatch(leagueSlug, leagueName);
  }

  async syncRemotePack(sourceId: string): Promise<PlaylistPack | null> {
    const repo = await channelAggregator.syncRepository(sourceId);
    if (!repo) return null;
    return {
      id: repo.id,
      name: repo.name,
      source: repo.url,
      type: repo.type === 'builtin' ? 'builtin' : 'remote',
      channelCount: repo.channelCount,
      lastSynced: repo.lastSynced,
      status: repo.status,
      note: repo.note,
    };
  }

  async syncAllRemotePacks(): Promise<PlaylistPack[]> {
    const repos = await channelAggregator.syncAllRemoteRepositories();
    return repos.map((repo) => ({
      id: repo.id,
      name: repo.name,
      source: repo.url,
      type: repo.type === 'builtin' ? 'builtin' : 'remote',
      channelCount: repo.channelCount,
      lastSynced: repo.lastSynced,
      status: repo.status,
      note: repo.note,
    }));
  }

  async syncJioTv(): Promise<PlaylistPack> {
    const res = await this.syncRemotePack('jiotv');
    return (
      res || {
        id: 'jiotv',
        name: 'JioTV Live Playlist API',
        source: 'https://m3u8playlistterminal-jiotv.lovable.app/api/playlist',
        type: 'remote',
        channelCount: 0,
        lastSynced: new Date().toISOString(),
        status: 'upstream_unavailable',
      }
    );
  }

  async importPlaylistUrl(url: string, label?: string): Promise<{ added: number; totalParsed: number; pack: PlaylistPack }> {
    const repo = await channelAggregator.addRepository({ url, name: label });
    return {
      added: repo.addedUrlsCount,
      totalParsed: repo.sourceCount,
      pack: {
        id: repo.id,
        name: repo.name,
        source: repo.url,
        type: 'remote',
        channelCount: repo.channelCount,
        lastSynced: repo.lastSynced,
        status: repo.status,
        note: repo.note,
      },
    };
  }

  async addSingleChannel(input: {
    name: string;
    stream_url: string;
    logo?: string;
    country?: string;
    group?: string;
  }): Promise<TvChannel> {
    return channelAggregator.addSingleChannel(input);
  }

  removeChannel(id: string): boolean {
    return channelAggregator.removeChannel(id);
  }

  async checkChannelStatus(id: string): Promise<TvChannel | null> {
    return channelAggregator.checkChannelHealth(id);
  }
}

export const iptvService = new IptvCatalogFacade();
