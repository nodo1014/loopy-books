import { describe, expect, it } from 'vitest';
import {
  parseDarakwonBookSpecsHtml,
  parseDarakwonInput,
  parseDarakwonListHtml,
} from '../scripts/darakwon-mp3.mjs';

describe('Darakwon MP3 collector inputs', () => {
  it('recognizes the free textbook MP3 list URL', () => {
    expect(
      parseDarakwonInput(
        'https://www.darakwon.co.kr/mp3/default.asp?pc_id_2=19&pc_id_3=136&ptype=2&p_sfield=1&p_stype=1'
      )
    ).toMatchObject({ mode: 'mp3_list', pcId2: '19', pcId3: '136', ptype: '2', categoryLabel: '영어' });
  });

  it('deduplicates the thumbnail and title anchors for each whole-book card', () => {
    const html = `
      <li><a class="mp3_download" data-p_id="12591"><img src="/cover.jpg"></a>
      <h4><a class="mp3_download" data-p_id="12591">The Best TOEFL Junior Practice Test 2</a></h4></li>`;
    expect(parseDarakwonListHtml(html)).toEqual([
      expect.objectContaining({
        p_id: '12591',
        title: 'The Best TOEFL Junior Practice Test 2',
        coverImageUrl: 'https://www.darakwon.co.kr/cover.jpg',
      }),
    ]);
  });

  it('parses 등록 date with full day and metadata from Darakwon detailProduct HTML', () => {
    const html = `
      <ul>
        <li><span class="item_tit">저자</span> 김신한</li>
        <li><span class="item_tit">등록</span> 2005.04.15</li>
        <li><span class="item_tit">가격</span> <span class='preprice'>정가 14,500원</span></li>
        <li><span class="item_tit">ISBN</span> 9788972552468</li>
        <li><span class="item_tit">서지</span> 248쪽 | 600g</li>
      </ul>`;
    expect(parseDarakwonBookSpecsHtml(html)).toMatchObject({
      author: '김신한',
      publishedDate: '2005-04-15',
      price: '14,500원',
      isbn: '9788972552468',
      pageCount: '248쪽',
    });
  });
});
