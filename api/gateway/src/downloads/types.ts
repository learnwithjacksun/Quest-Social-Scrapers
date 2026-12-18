import type { PlatformId } from "../unified/types.js";

/**
 * How to get one file's bytes. A quality lists several sources; they are
 * tried in order until one delivers.
 */
export type Source =
  /** A plain file URL, streamed through. `expect` rejects an answer of the wrong type (TikTok's HTML pages). */
  | { kind: "direct"; url: string; expect?: "video" | "audio" | "image"; ext?: string }
  /**
   * yt-dlp downloads the post page itself (keeps its own cookies and tokens).
   * "stdout" streams as it goes; "file" downloads and merges first (YouTube).
   */
  | {
      kind: "ytdlp";
      page: string;
      args: string[];
      ext: string;
      mode: "stdout" | "file";
      /** Use this platform's proxy and cookies, if the server has them configured (needs mode "file"). */
      via?: Via;
    };

/** Platforms whose yt-dlp runs go through the server's proxy and cookies for that platform. */
export type Via = "youtube";

export interface Quality {
  /** "720p", "1080p-h265", "original" */
  id: string;
  label: string;
  width: number | null;
  height: number | null;
  size_bytes: number | null;
  /** Video and audio are joined on the fly (ffmpeg). */
  merged: boolean;
  sources: Source[];
}

export interface MediaItem {
  index: number;
  kind: "video" | "image" | "audio";
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  thumbnail: string | null;
  qualities: Quality[];
  /** Id of the quality used when none is asked for. */
  default_quality: string;
}

export interface AudioTrack {
  /** m4a / mp3 / ... -> how to get it */
  formats: Record<string, Source[]>;
  default_format: string;
  size_bytes: number | null;
}

export interface Resolved {
  platform: PlatformId;
  post: { id: string; url: string | null; title: string | null; author: string | null; thumbnail: string | null };
  /** When the platform's links stop working, if it says. */
  expires_at: string | null;
  items: MediaItem[];
  audio: AudioTrack | null;
}

export interface Tools {
  ffmpeg: boolean;
  ytdlp: boolean;
}
