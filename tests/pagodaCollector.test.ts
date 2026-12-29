import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dynamicImport = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
const pagodaModUrl = pathToFileURL(
  path.resolve(process.cwd(), 'scripts/pagoda-mp3.mjs')
).href;

async function loadPagoda() {
  return dynamicImport(pagodaModUrl);
}

function buildFixtureZip(entryNameCp949Hex: string, contentBuffer: Buffer): Buffer {
  const nameBytes = Buffer.from(entryNameCp949Hex, 'hex');
  const data = Buffer.from(contentBuffer);
  const local = Buffer.alloc(30 + nameBytes.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(0, 8); // stored (method 0)
  local.writeUInt16LE(0, 10);
  local.writeUInt16LE(0, 12);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  local.writeUInt16LE(0, 28);
  nameBytes.copy(local, 30);
  const localOffset = 0;
  const cd = Buffer.alloc(46 + nameBytes.length);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4);
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(0, 8); // flags: no UTF-8 flag (CP949 name)
  cd.writeUInt16LE(0, 10); // stored
  cd.writeUInt16LE(0, 12);
  cd.writeUInt16LE(0, 14);
  cd.writeUInt32LE(data.length, 20);
  cd.writeUInt32LE(data.length, 24);
  cd.writeUInt16LE(nameBytes.length, 28);
  cd.writeUInt16LE(0, 30);
  cd.writeUInt16LE(0, 32);
  cd.writeUInt16LE(0, 34);
  cd.writeUInt16LE(0, 36);
  cd.writeUInt32LE(0, 38);
  cd.writeUInt32LE(localOffset, 42);
  nameBytes.copy(cd, 46);
  const cdOffset = local.length + data.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([local, data, cd, eocd]);
}

test('Pagoda Books input parsing and list/file JSON parsing', async () => {
  const {
    parsePagodaInput,
    parsePagodaListJson,
    parsePagodaFilesJson,
    buildPagodaCoverImageUrl,
  } = await loadPagoda();

  assert.deepEqual(
    parsePagodaInput(
      'https://www.pagodabook.com/pc/download/download?kind_code=002000&searchKeyword=jlpt'
    ),
    {
      mode: 'pagoda_list',
      kindCode: '002000',
      kindCodeList: '',
      searchKeyword: 'jlpt',
      categoryLabel: '일본어',
      nowPage: '1',
    }
  );
  assert.deepEqual(parsePagodaInput('https://www.pagodabook.com/pc/book/view?book_seq=6869'), {
    mode: 'pagoda_book',
    bookSeq: '6869',
  });
  assert.deepEqual(parsePagodaInput('PG7129'), { mode: 'pagoda_book', bookSeq: '7129' });
  assert.deepEqual(parsePagodaInput('book_seq=6829'), { mode: 'pagoda_book', bookSeq: '6829' });
  assert.equal(parsePagodaInput('https://example.com/book_seq=1'), null);

  const listPayload = [
    [
      {
        BOOK_SEQ: 6869,
        BOOK_NAME: '파고다 토익 고득점 완성 LC 4th Edition',
        AUTHOR_STR: '파고다 언어 교육 연구소,켈리정',
        PUBLISH_DATE: '2023-12-11',
        KIND_CODE: '001001',
        ZIP_CNT: 1,
        MP3_CNT: 48,
        BOOK_IMAGE_C: 'CxPAGODATOEIC900LC.png',
      },
      {
        BOOK_SEQ: 7949,
        BOOK_NAME: 'Winning TOEFL Writing Step 1',
        AUTHOR_STR: '파고다교육그룹 언어교육연구소',
        PUBLISH_DATE: '2026-10-16',
        KIND_CODE: '001002',
        ZIP_CNT: 0,
        MP3_CNT: 0,
        BOOK_IMAGE_C: 'CxWL2.png',
      },
    ],
    { totalCnt: 2, totalPage: 1, nowPage: 1, kind_code: '001000', searchKeyword: '' },
  ];
  const parsedList = parsePagodaListJson(listPayload, { kindCode: '001000' });
  assert.equal(parsedList.totalCount, 2);
  assert.equal(parsedList.maxPage, 1);
  assert.deepEqual(
    {
      bookSeq: parsedList.items[0].bookSeq,
      title: parsedList.items[0].title,
      author: parsedList.items[0].author,
      publishedDate: parsedList.items[0].publishedDate,
      kindLabel: parsedList.items[0].kindLabel,
      zipCount: parsedList.items[0].zipCount,
      mp3Count: parsedList.items[0].mp3Count,
      hasMp3: parsedList.items[0].hasMp3,
      coverImageUrl: parsedList.items[0].coverImageUrl,
    },
    {
      bookSeq: '6869',
      title: '파고다 토익 고득점 완성 LC 4th Edition',
      author: '파고다 언어 교육 연구소,켈리정',
      publishedDate: '2023-12-11',
      kindLabel: '영어',
      zipCount: 1,
      mp3Count: 48,
      hasMp3: true,
      coverImageUrl:
        'https://www.pagodabook.com/resources/pupload/book/6869/CxPAGODATOEIC900LC.png',
    }
  );
  assert.equal(parsedList.items[1].hasMp3, false);
  assert.equal(
    buildPagodaCoverImageUrl('7129', 'Cxgana.png'),
    'https://www.pagodabook.com/resources/pupload/book/7129/Cxgana.png'
  );

  const files = parsePagodaFilesJson([
    [
      {
        FILENAME: 'toeic_lc_4th_UNIT01.mp3',
        SUB_TITLE: 'UNIT01',
        FILE_SEQ: 23917,
        BOOK_SEQ: 6869,
        ROW_NUM: 2,
      },
      {
        FILENAME: '7129/GANANOTE_mp3.zip',
        SUB_TITLE: '히라가나 가타카나 쓰기노트 MP3',
        SAVEFROM: 'LG',
        FILE_SEQ: 24291,
        BOOK_SEQ: 7129,
        ROW_NUM: 1,
      },
    ],
    { file_seq: '', book_seq: '7129', totalCnt: 2, totalPage: 3, nowPage: 1 },
  ]);
  assert.equal(files.totalCount, 2);
  assert.equal(files.maxPage, 3);
  assert.equal(files.nowPage, 1);
  assert.equal(files.bookSeq, '7129');
  assert.equal(files.items[0].filename, 'toeic_lc_4th_UNIT01.mp3');
  assert.equal(files.items[0].subTitle, 'UNIT01');
  assert.equal(files.items[0].isZip, false);
  assert.equal(files.items[1].filename, '7129/GANANOTE_mp3.zip');
  assert.equal(files.items[1].saveFrom, 'LG');
  assert.equal(files.items[1].isZip, true);
});

test('Pagoda Books URL resolution encodes segments and handles plain zip bundles', async () => {
  const { buildPagodaMp3Url, buildPagodaZipUrl, resolvePagodaAudioUrl } = await loadPagoda();

  assert.equal(
    buildPagodaMp3Url('toeic_lc_4th_UNIT01.mp3'),
    'https://www.pagodabook.com/resources/pupload/book_mp3/toeic_lc_4th_UNIT01.mp3'
  );
  assert.equal(
    buildPagodaMp3Url('한글 파일.mp3'),
    'https://www.pagodabook.com/resources/pupload/book_mp3/%ED%95%9C%EA%B8%80%20%ED%8C%8C%EC%9D%BC.mp3'
  );
  assert.equal(
    buildPagodaZipUrl('7129/GANANOTE_mp3.zip'),
    'https://pds.pagodatalkool.com/pagodabook/book_mp3/7129/GANANOTE_mp3.zip'
  );
  assert.equal(
    buildPagodaZipUrl('1234/한글 폴더/a.zip'),
    'https://pds.pagodatalkool.com/pagodabook/book_mp3/1234/%ED%95%9C%EA%B8%80%20%ED%8F%B4%EB%8D%94/a.zip'
  );
  assert.equal(
    buildPagodaZipUrl('1_실전문제_N3.zip'),
    'https://www.pagodabook.com/resources/pupload/book_mp3/1_%EC%8B%A4%EC%A0%84%EB%AC%B8%EC%A0%9C_N3.zip'
  );
  assert.equal(
    resolvePagodaAudioUrl('NEW_N3_LC01_01.mp3'),
    'https://www.pagodabook.com/resources/pupload/book_mp3/NEW_N3_LC01_01.mp3'
  );
  assert.equal(
    resolvePagodaAudioUrl('7129/GANANOTE_mp3.zip'),
    'https://pds.pagodatalkool.com/pagodabook/book_mp3/7129/GANANOTE_mp3.zip'
  );
});

test('parsePagodaBookHtml extracts official book metadata', async () => {
  const { parsePagodaBookHtml } = await loadPagoda();
  const html = `
    <div class="book_detail_top">
      <div class="book_img_box">
        <span class="img"><img src="https://www.pagodabook.com/resources/pupload/book/6829/AxNEW_N3_book.png" alt="파고다 JLPT 일본어능력시험 N3 최신 개정판" /></span>
      </div>
      <div class="book_detail_info">
        <h2 class="book_tit">파고다 JLPT 일본어능력시험 N3 최신 개정판</h2>
        <strong class="price"><em>28,000</em>원</strong>
        <ul class="book_info_list">
          <li><span class="tit">저자</span><div class="cell"><p class="txt">이상옥(李相玉)</p></div></li>
          <li><span class="tit">ISBN</span><div class="cell"><p class="txt">978-89-6281-910-6 (13730)</p></div></li>
          <li><span class="tit">발행일</span><div class="cell"><p class="txt">2023-10-27</p></div></li>
          <li><span class="tit">페이지</span><div class="cell"><p class="txt">776 페이지</p></div></li>
        </ul>
      </div>
    </div>
    <div id="panel1" class="tab_cont"><div class="book_intro"><p>책 소개 본문</p></div></div>
    <div id="panel2" class="tab_cont"><div class="sec_box"><h3 class="sec_tit">목차</h3><div class="sec_box_cont"><p>01 문자</p><p>02 어휘</p></div></div></div>
    <div id="panel3" class="tab_cont"></div>
  `;
  const specs = parsePagodaBookHtml(html);
  assert.equal(specs.title, '파고다 JLPT 일본어능력시험 N3 최신 개정판');
  assert.equal(specs.author, '이상옥(李相玉)');
  assert.equal(specs.publishedDate, '2023-10-27');
  assert.equal(specs.isbn, '9788962819106');
  assert.equal(specs.price, '28,000원');
  assert.equal(specs.pageCount, '776페이지');
  assert.equal(specs.bookIntro, '책 소개 본문');
  assert.equal(specs.tableOfContents, '01 문자\n02 어휘');
  assert.equal(
    specs.coverImageUrl,
    'https://www.pagodabook.com/resources/pupload/book/6829/AxNEW_N3_book.png'
  );
});

test('fetchPagodaBookPublicAudio walks all file pages and mixes direct mp3 with CP949 zip tracks', async () => {
  const { fetchPagodaBookPublicAudio } = await loadPagoda();
  const originalFetch = globalThis.fetch;
  const zipBuffer = buildFixtureZip('c5d7bdbac6ae2e6d7033', Buffer.from('ID3-fixture-audio'));
  const filesByPage: Record<number, Record<string, unknown>[]> = {
    1: [
      {
        FILENAME: 'toeic_lc_4th_Am_Br.mp3',
        SUB_TITLE: '미국vs영국',
        FILE_SEQ: 23917,
        BOOK_SEQ: 6869,
        ROW_NUM: 1,
      },
      {
        FILENAME: 'toeic_lc_4th_UNIT01.mp3',
        SUB_TITLE: 'UNIT01',
        FILE_SEQ: 23917,
        BOOK_SEQ: 6869,
        ROW_NUM: 2,
      },
      {
        FILENAME: '7129/GANANOTE_mp3.zip',
        SUB_TITLE: '히라가나 가타카나 쓰기노트 MP3',
        FILE_SEQ: 24291,
        BOOK_SEQ: 6869,
        ROW_NUM: 3,
      },
      {
        FILENAME: 'toeic_lc_4th_UNIT02.mp3',
        SUB_TITLE: 'UNIT02',
        FILE_SEQ: 23917,
        BOOK_SEQ: 6869,
        ROW_NUM: 4,
      },
    ],
    2: [
      {
        FILENAME: 'toeic_lc_4th_UNIT03.mp3',
        SUB_TITLE: 'UNIT03',
        FILE_SEQ: 23917,
        BOOK_SEQ: 6869,
        ROW_NUM: 5,
      },
    ],
  };
  const bookHtml = `
    <h2 class="book_tit">파고다 토익 고득점 완성 LC 4th Edition</h2>
    <strong class="price"><em>20,000</em>원</strong>
    <ul class="book_info_list">
      <li><span class="tit">저자</span><div class="cell"><p class="txt">파고다 언어 교육 연구소,켈리정</p></div></li>
      <li><span class="tit">ISBN</span><div class="cell"><p class="txt">978-89-6281-908-3</p></div></li>
      <li><span class="tit">발행일</span><div class="cell"><p class="txt">2023-12-11</p></div></li>
    </ul>
    <div id="panel1" class="tab_cont"><div class="book_intro"><p>토익 LC 교재</p></div></div>
    <div id="panel2" class="tab_cont"><h3>목차</h3><p>UNIT 01</p></div>
    <div id="panel3" class="tab_cont"></div>
    <div class="book_img_box"><img src="https://www.pagodabook.com/resources/pupload/book/6869/Axcover.png" /></div>
  `;

  (globalThis as any).fetch = async (input: string | URL | Request, init: any = {}) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    if (url.pathname === '/pc/download/download_layer') {
      const page = Number(url.searchParams.get('nowPage') || '1');
      return new Response(
        JSON.stringify([
          filesByPage[page] || [],
          { totalCnt: 5, totalPage: 2, nowPage: page, book_seq: '6869', file_seq: '', type: 'mp3' },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.pathname === '/pc/book/view') {
      return new Response(bookHtml, { status: 200 });
    }
    if (url.pathname === '/pagodabook/book_mp3/7129/GANANOTE_mp3.zip') {
      if (String(init.method || 'GET').toUpperCase() === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: {
            'content-length': String(zipBuffer.length),
            'accept-ranges': 'bytes',
            'last-modified': 'Tue, 18 Mar 2025 04:43:11 GMT',
          },
        });
      }
      const headers = init.headers || {};
      const range = String(headers.Range || headers.range || '');
      const match = range.match(/bytes=(\d+)-(\d+)/);
      const start = match ? Number(match[1]) : 0;
      const end = match ? Number(match[2]) : zipBuffer.length - 1;
      const slice = zipBuffer.subarray(start, end + 1);
      const body = new Uint8Array(slice.length);
      body.set(slice);
      return new Response(body, {
        status: 206,
        headers: {
          'content-range': `bytes ${start}-${end}/${zipBuffer.length}`,
          'content-length': String(slice.length),
        },
      });
    }
    throw new Error(`Unexpected fetch: ${url.toString()}`);
  };

  try {
    const result = await fetchPagodaBookPublicAudio(
      { bookSeq: '6869' },
      { kindCode: '001000' }
    );
    assert.equal(result.title, '파고다 토익 고득점 완성 LC 4th Edition');
    assert.equal(result.author, '파고다 언어 교육 연구소,켈리정');
    assert.equal(result.publishedDate, '2023-12-11');
    assert.equal(result.categoryPath, '영어');
    assert.deepEqual(result.bookMeta, {
      isbn: '9788962819083',
      price: '20,000원',
      publicationDate: '2023-12-11',
      pageCount: '',
      author: '파고다 언어 교육 연구소,켈리정',
      bookLevelLabel: '',
      bookIntro: '토익 LC 교재',
      tableOfContents: 'UNIT 01',
    });
    assert.equal(result.reportedTrackCount, 5);
    assert.equal(result.trackCount, 5);
    assert.equal(result.zipTrackCount, 1);
    assert.equal(
      result.zipUrl,
      'https://pds.pagodatalkool.com/pagodabook/book_mp3/7129/GANANOTE_mp3.zip'
    );
    assert.equal(result.totalZipBytes, zipBuffer.length);
    assert.equal(result.gatedOrEmpty, false);
    assert.equal(result.tracks[0].title, '미국vs영국');
    assert.equal(result.tracks[0].filename, 'toeic_lc_4th_Am_Br.mp3');
    assert.equal(
      result.tracks[0].audioUri,
      'https://www.pagodabook.com/resources/pupload/book_mp3/toeic_lc_4th_Am_Br.mp3'
    );
    assert.equal(result.tracks[2].title, '테스트');
    assert.equal(result.tracks[2].filename, '테스트.mp3');
    assert.equal(result.tracks[2].groupLabel, '히라가나 가타카나 쓰기노트 MP3');
    assert.ok(
      result.tracks[2].audioUri.includes(
        'https://pds.pagodatalkool.com/pagodabook/book_mp3/7129/GANANOTE_mp3.zip#zip=offset:0,'
      )
    );
    assert.equal(result.tracks[3].title, 'UNIT02');
    assert.equal(result.tracks[4].title, 'UNIT03');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
