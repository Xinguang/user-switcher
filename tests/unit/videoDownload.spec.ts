import { describe, expect, it } from 'vitest';
import { deriveSuggestedVideoFileName, isLikelyVideoUrl } from '../../src/main/utils/videoDownload.js';

describe('videoDownload helpers', () => {
  it('recognizes likely direct video urls', () => {
    expect(isLikelyVideoUrl('https://cdn.example.com/media/clip.mp4')).toBe(true);
    expect(isLikelyVideoUrl('https://cdn.example.com/play?id=1&type=video')).toBe(true);
    expect(isLikelyVideoUrl('blob:https://example.com/123')).toBe(false);
  });

  it('derives a safe save file name', () => {
    expect(deriveSuggestedVideoFileName('https://cdn.example.com/media/clip.mp4')).toBe('clip.mp4');
    expect(deriveSuggestedVideoFileName('https://cdn.example.com/download?id=1')).toBe('download.mp4');
  });
});
