# Podcast Books (`podcast_books`)

브라우징 방해 없이 **팟캐스트식 목적별·교재형 영어 학습 피드**, **출판사 MP3·PDF 학습지**, 그리고 `ytlooper`의 **정밀 구간 반복·쉐도잉 플레이어**를 결합한 영어 훈련 앱 프로젝트입니다.

## 문서
- [제품 기획서 (PRODUCT_PLAN.md)](./DOCS/PRODUCT_PLAN.md)
- [모듈 이식 체크리스트 (MIGRATION_CHECKLIST.md)](./DOCS/MIGRATION_CHECKLIST.md)

## 현재 스캐폴딩 구조
- `src/constants/taxonomy.ts` — 팟캐스트형 2단 분류 트리 (`FOUNDATIONS`, `SPEAKING`, `BUSINESS`, `TEST_PREP`, `NEWS_CULTURE`) 및 스킬·난이도 코드
- `src/types/feed.ts` — `Publisher`, `BookShow`, `BookEpisode`, `PdfAttachment`, `CuratedCatalogFeed` 스키마
- `App.tsx` — 초기 진입점 플레이스홀더
- `app.json` / `package.json` / `metro.config.js` — Expo 설정 (인앱 브라우저 빌드 스크립트 제거, `os.cpus().length` 동적 워커 적용)

## 개발 시작 (추후 의존성 설치 시)
```bash
cd /home/kang/react-native/podcast_books
npm install
npm start
```
