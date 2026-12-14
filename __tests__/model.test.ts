import type {PhotoDetail} from '@/core/model';
import {
  buildFallbackImageUrl,
  buildImageUrl,
  createImageItem,
  synthImageItems,
} from '@/core/model';
import {parseImageList} from '@/core/api';

const photo: PhotoDetail = {
  photoId: 100200300,
  name: 'chapter-1',
  sort: 1,
  albumId: 100200,
  scrambleId: 400,
  pageArr: ['00001.webp', '00002.webp'],
  totalPics: 2,
  cdnBaseUrl: 'https://cdn-msp.jmapiproxy1.cc/media/photos/100200300/',
  queryParams: 'v=1699999999',
};

describe('model buildImageUrl', () => {
  it('appends file name and query params', () => {
    expect(buildImageUrl(photo, '00001.webp')).toBe(
      'https://cdn-msp.jmapiproxy1.cc/media/photos/100200300/00001.webp?v=1699999999'
    );
  });

  it('omits query when empty', () => {
    expect(buildImageUrl({...photo, queryParams: ''}, '00002.webp')).toBe(
      'https://cdn-msp.jmapiproxy1.cc/media/photos/100200300/00002.webp'
    );
  });
});

describe('model buildFallbackImageUrl', () => {
  it('pads index to 5 digits', () => {
    expect(buildFallbackImageUrl(100200300, 3)).toBe(
      'https://cdn-msp.jmapiproxy.cc/media/photos/100200300/00003.jpg'
    );
  });
});

describe('model createImageItem', () => {
  it('splits file name and suffix', () => {
    const item = createImageItem(photo, '00001.webp', 1);
    expect(item.fileName).toBe('00001');
    expect(item.suffix).toBe('webp');
    expect(item.aid).toBe(100200300);
    expect(item.scrambleId).toBe(400);
    expect(item.index).toBe(1);
  });
});

describe('parseImageList', () => {
  it('keeps array order', () => {
    expect(parseImageList(['00001.webp', '00002.webp'])).toEqual(['00001.webp', '00002.webp']);
  });

  it('splits delimited strings', () => {
    expect(parseImageList('00001.webp,00002.webp\n00003.webp')).toEqual([
      '00001.webp',
      '00002.webp',
      '00003.webp',
    ]);
  });

  it('orders object maps by numeric key', () => {
    expect(parseImageList({2: '00002.webp', 1: '00001.webp', 10: '00010.webp'})).toEqual([
      '00001.webp',
      '00002.webp',
      '00010.webp',
    ]);
  });

  it('returns empty for unusable payloads', () => {
    expect(parseImageList(undefined)).toEqual([]);
    expect(parseImageList(null)).toEqual([]);
    expect(parseImageList(0)).toEqual([]);
    expect(parseImageList({})).toEqual([]);
  });
});

describe('synthImageItems', () => {
  it('synthesises 5-digit jpg names when the page list is missing', () => {
    const items = synthImageItems({...photo, pageArr: [], totalPics: 3});
    expect(items.map((i) => i.fileName)).toEqual(['00001', '00002', '00003']);
    expect(items[0]!.url).toBe('https://cdn-msp.jmapiproxy1.cc/media/photos/100200300/00001.jpg');
    expect(items[0]!.suffix).toBe('jpg');
  });

  it('stays empty when the total is unknown', () => {
    expect(synthImageItems({...photo, pageArr: [], totalPics: 0})).toEqual([]);
  });
});
