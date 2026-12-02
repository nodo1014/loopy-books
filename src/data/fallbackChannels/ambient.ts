import { PodcastChannel } from "../../types/podcast";

export const FALLBACK_AMBIENT_CHANNELS: PodcastChannel[] = [
  // --- Verified Non-Verbal Ambient & ASMR: study-focus ---
  {
    id: 'ambient-focus-brown-noise',
    title: '브라운 노이즈 · 깊은 집중',
    author: 'Brown Noise for Sleep',
    language: 'ambient',
    mood: 'study-focus',
    voiceTone: '깊은 브라운 노이즈',
    feedUrl: 'https://feeds.transistor.fm/brown-noise-for-sleep',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/00/11/72/001172cc-fc76-c512-64c2-ed78b8c67c0a/mza_17200084745414775606.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-focus-pink-noise',
    title: '핑크 · 그린 노이즈 포커스',
    author: 'pinknoiseforsleep',
    language: 'ambient',
    mood: 'study-focus',
    voiceTone: '부드러운 핑크 노이즈',
    feedUrl: 'https://feeds.transistor.fm/pink-noise-for-sleep',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/e7/b3/94/e7b394b0-05c4-67a6-dd23-1752e534dc8a/mza_14641680940687537028.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-focus-adhd-sounds',
    title: 'ADHD 딥워크 포커스 사운드',
    author: 'ADHD Focus Sounds',
    language: 'ambient',
    mood: 'study-focus',
    voiceTone: '균일한 집중 백색소음',
    feedUrl: 'https://feeds.transistor.fm/adhd-focus-sounds',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/62/5e/e2/625ee2b6-10c1-8c4d-c41f-b9b9acfbb1b9/mza_1248411632888693621.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-focus-auralmonic',
    title: '오럴모닉 브라운 & 바이노럴',
    author: 'Auralmonic',
    language: 'ambient',
    mood: 'study-focus',
    voiceTone: '바이노럴 · 브라운 노이즈',
    feedUrl: 'https://auralmonic.com/podcast/brown-noise-binaural/feed.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/5d/ae/9c/5dae9cbb-b18a-617a-a18c-e5c99c1c5a37/mza_7730981829214710458.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-focus-binaural-freq',
    title: '슬립 & 포커스 바이노럴 주파수',
    author: 'binauralbeats',
    language: 'ambient',
    mood: 'study-focus',
    voiceTone: '감마·알파 집중 주파수',
    feedUrl: 'https://feeds.transistor.fm/binaural-beats-and-frequencies',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/f8/07/90/f807907a-520d-5f39-7263-58e989bff384/mza_11900712424928241333.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-focus-slow-radio',
    title: '슬로우 라디오 · 빗소리 집중음',
    author: 'Slow Radio | Sleep Focus Sounds',
    language: 'ambient',
    mood: 'study-focus',
    voiceTone: '리얼 빗소리 · 현장 녹음',
    feedUrl: 'https://feeds.acast.com/public/shows/67aa0f173ef0b176eab56a54',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/02/ef/6e/02ef6e6e-90b5-a668-3e37-7bf756ce5264/mza_14107228269734153379.jpeg/600x600bb.jpg',
  },
  {
    id: 'ambient-focus-uncommon-ambience',
    title: '언커먼 앰비언스 · 팬 & 백색소음',
    author: 'the ambience gentlemen',
    language: 'ambient',
    mood: 'study-focus',
    voiceTone: '선풍기 · 실내 백색소음',
    feedUrl: 'https://anchor.fm/s/ef3e13b4/podcast/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/PodcastSource126/v4/6b/6f/0e/6b6f0e6a-4108-f43c-1602-79fcb7d5e47b/5e94d4a9-6242-4156-a365-7863b843445a.jpg/600x600bb.jpg',
  },
  // --- Verified Non-Verbal Ambient & ASMR: relax ---
  {
    id: 'ambient-relax-ocean-stereo',
    title: '스테레오 해변 파도 소리',
    author: 'Relaxing Podcasts',
    language: 'ambient',
    mood: 'relax',
    voiceTone: '잔잔한 해변 파도 소리',
    feedUrl: 'https://feeds.megaphone.fm/ocean-sounds-in-stereo',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/07/18/b6/0718b6eb-4b08-7337-5184-1d6ea802effb/mza_13189559060865120301.jpeg/600x600bb.jpg',
  },
  {
    id: 'ambient-relax-fireplace-cozy',
    title: '벽난로 장작 타는 소리',
    author: 'fireplacecozy',
    language: 'ambient',
    mood: 'relax',
    voiceTone: '따뜻한 장작 타닥거림',
    feedUrl: 'https://feeds.transistor.fm/fireplace-and-cozy-sounds',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/85/1e/b3/851eb30a-36cf-7e17-a336-5b06eb98bd6e/mza_7104568250146723785.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-relax-thunderstorm-stereo',
    title: '스테레오 천둥 · 빗소리',
    author: 'Natural Podcasts',
    language: 'ambient',
    mood: 'relax',
    voiceTone: '멀리 울리는 천둥 빗소리',
    feedUrl: 'https://feeds.megaphone.fm/thunderstorm-sounds-in-stereo',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/d3/42/12/d342127b-55d7-7d02-56c3-2820897f7407/mza_3359720374580995321.jpeg/600x600bb.jpg',
  },
  {
    id: 'ambient-relax-birdsong-stereo',
    title: '숲속 산새 지저귀는 소리',
    author: 'Natural Podcasts',
    language: 'ambient',
    mood: 'relax',
    voiceTone: '맑은 숲속 산새 소리',
    feedUrl: 'https://feeds.megaphone.fm/bird-sounds-in-stereo',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/6c/c9/09/6cc90986-44af-e8cd-b1ec-424c84702fb4/mza_18427429604688235868.jpeg/600x600bb.jpg',
  },
  {
    id: 'ambient-relax-singing-bowls',
    title: '파도 소리 & 티베트 싱잉볼',
    author: 'Podily',
    language: 'ambient',
    mood: 'relax',
    voiceTone: '파도 · 싱잉볼 사운드배스',
    feedUrl: 'https://feeds.megaphone.fm/ocean-sounds-tibetan-singing-bowls',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/24/40/6a/24406a70-56f3-c5e5-0a26-ec4321e4ca46/mza_4987982649435929829.jpeg/600x600bb.jpg',
  },
  {
    id: 'ambient-relax-rain-surfaces',
    title: '창가 · 함석지붕 빗소리',
    author: 'rainsoundsforsleep',
    language: 'ambient',
    mood: 'relax',
    voiceTone: '촉촉한 빗방울 앰비언스',
    feedUrl: 'https://feeds.transistor.fm/rain-sounds-for-sleep',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/a8/9e/10/a89e1024-5576-0f03-c994-bf8d018f29aa/mza_12269491398436493764.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-relax-nordic-nature',
    title: '북유럽 계곡물 · 자연의 소리',
    author: 'Ambience and Nature Sounds',
    language: 'ambient',
    mood: 'relax',
    voiceTone: '맑은 계곡물 · 숲 바람',
    feedUrl: 'https://ambience-and-nature-sounds.dk/index.php/feed/podcast/',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts122/v4/e0/57/5b/e0575b16-68a2-70aa-a381-521f8066751b/mza_16385794383949456617.jpg/600x600bb.jpg',
  },
  // --- Verified Non-Verbal Ambient & ASMR: cafe ---
  {
    id: 'ambient-cafe-shop-vibes',
    title: '커피숍 바이브 · 재즈 & 로파이',
    author: 'Euphoric Media',
    language: 'ambient',
    mood: 'cafe',
    voiceTone: '재즈 · 빗소리 카페 소음',
    feedUrl: 'https://feeds.megaphone.fm/DNS8230544449',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/76/d7/98/76d798b8-310d-75b7-b99b-8ddb5cee64aa/mza_4377704171698221098.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-cafe-shop-sounds',
    title: '커피숍 사운즈 · 리얼 카페 소음',
    author: 'Caffeinated Vibes',
    language: 'ambient',
    mood: 'cafe',
    voiceTone: '포근한 카페 백색소음',
    feedUrl: 'https://anchor.fm/s/a183358c/podcast/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts122/v4/48/56/d9/4856d9f8-4d62-e0c3-8b52-4a3e4dfb3afa/mza_1951572699135443257.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-cafe-rainy-study',
    title: '비 오는 날 카페 백색소음',
    author: 'Study Sounds',
    language: 'ambient',
    mood: 'cafe',
    voiceTone: '빗소리 · 카페 백색소음',
    feedUrl: 'https://media.rss.com/study-sounds/feed.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/aa/0d/94/aa0d944b-30e1-33c9-7542-b634da6ce55a/mza_6213029326589607683.png/600x600bb.jpg',
  },
  {
    id: 'ambient-cafe-aeropuerto-jazz',
    title: '아에로푸에르토 재즈 카페',
    author: 'José Nebot Sall',
    language: 'ambient',
    mood: 'cafe',
    voiceTone: '연주 중심 카페 재즈 믹스',
    feedUrl: 'https://feeds.ivoox.com/feed_fg_f1776008_filtro_1.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts115/v4/1f/9e/b0/1f9eb072-f021-10fb-864d-4dbe81d00789/mza_10297684077135232277.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-cafe-audio-retreats',
    title: '오디오 리트리트 · 리얼 카페 & 거리',
    author: 'Philipp from Berlin',
    language: 'ambient',
    mood: 'cafe',
    voiceTone: '리얼 카페 · 일상 현장음',
    feedUrl: 'https://anchor.fm/s/e5890d4c/podcast/rss',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts116/v4/c3/45/2c/c3452c2a-870e-816a-ebce-94d4fcd26af3/mza_18181595826280408000.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-cafe-mood-cozy',
    title: '무드 · 코지 카페 & 캐빈 앰비언스',
    author: 'Mood Ambient Videos',
    language: 'ambient',
    mood: 'cafe',
    voiceTone: '코지 카페 · 벽난로 소리',
    feedUrl: 'https://feeds.megaphone.fm/mood',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/8c/9c/33/8c9c33c1-fc9b-de55-84da-1a47e091f93b/mza_14826418867189109001.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-cafe-immersive-asmr',
    title: '이머시브 커피숍 · 브루잉 ASMR',
    author: 'Immersive Soundscapes',
    language: 'ambient',
    mood: 'cafe',
    voiceTone: '원두 분쇄 · 에스프레소음',
    feedUrl: 'https://media.podeo.co/rss/MTQxNzU',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/fe/b2/f2/feb2f2e9-845f-0dcd-a681-1f6b8fdddd19/mza_8925339330360989601.jpg/600x600bb.jpg',
  },
  // --- Verified Non-Verbal Ambient & ASMR: music ---
  {
    id: 'ambient-music-pueblo-vista',
    title: '푸에블로 비스타 · 로파이 믹스',
    author: 'Pueblo Vista',
    language: 'ambient',
    mood: 'music',
    voiceTone: '감성 로파이 비트 테이프',
    feedUrl: 'https://hearthis.at/set/26689-936067/podcast/rss/',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/f0/fe/10/f0fe10ef-ea40-b349-a0bf-5a77466ecf43/mza_7132476735235030216.jpg/600x600bb.jpg',
  },
  {
    id: 'ambient-music-lofi-hiphop',
    title: '로파이 힙합 비트 팟캐스트',
    author: 'SoundCasts',
    language: 'ambient',
    mood: 'music',
    voiceTone: '잔잔한 로파이 비트',
    feedUrl: 'https://feeds.megaphone.fm/ILQNN6455151511',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/8e/9a/d6/8e9ad69f-f7c0-e280-ebc9-31198cacbc6e/mza_5781379825509428392.jpeg/600x600bb.jpg',
  },
  {
    id: 'ambient-music-daily-operation',
    title: '데일리 오퍼레이션 · 칠합 비트',
    author: 'Lo-Fi Boom Bap Beats for Focus & Study Sessions',
    language: 'ambient',
    mood: 'music',
    voiceTone: '차분한 붐뱁 로파이 비트',
    feedUrl: 'https://feeds.redcircle.com/11d5aa5a-5880-4b69-a940-f8e15e13d9e1',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/40/fc/66/40fc6650-5313-7e7d-cb7f-5657d596c632/mza_16616419258104084102.jpeg/600x600bb.jpg',
  },
  {
    id: 'ambient-music-ambient-key',
    title: '디 앰비언트 키 · 솔로 피아노',
    author: 'Akhene Podcast',
    language: 'ambient',
    mood: 'music',
    voiceTone: '고요한 솔로 펠트 피아노',
    feedUrl: 'https://feeds.acast.com/public/shows/68f7346d80f2667740c155cd',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts211/v4/1c/6e/32/1c6e32d4-1c55-5d1e-4059-462648571735/mza_4996150238375899494.jpeg/600x600bb.jpg',
  },
  {
    id: 'ambient-music-contemporary-piano',
    title: '컨템포러리 네오클래식 피아노',
    author: 'Tandy Venice',
    language: 'ambient',
    mood: 'music',
    voiceTone: '서정적 네오클래식 피아노',
    feedUrl: 'https://feed.podcasts.com/rss_feed/86d241aec09806249b723c31e4788070',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/12/5c/66/125c661e-b05d-a783-4c25-021fbe8d3a0f/mza_1066615621005685510.png/600x600bb.jpg',
  },
  {
    id: 'ambient-music-modern-classical',
    title: '모던 클래식 인스트루멘탈',
    author: 'Tandy Venice',
    language: 'ambient',
    mood: 'music',
    voiceTone: '무언 현대 클래식 선율',
    feedUrl: 'https://feed.podcasts.com/rss_feed/9a19cc03c4bad9eb59a4ad62f2996f07',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/5f/9e/93/5f9e93a3-0d29-06fa-1de8-a64ab187c3b6/mza_8777762155346210717.png/600x600bb.jpg',
  },
  {
    id: 'ambient-music-atmos-ambient',
    title: '애트모스 · 앰비언트 피아노 & 기타',
    author: 'Atmos Music',
    language: 'ambient',
    mood: 'music',
    voiceTone: '앰비언트 피아노 · 기타',
    feedUrl:
      'https://media.rss.com/atmos-music-podcast-calming-ambient-background-music/feed.xml',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Podcasts221/v4/2c/8a/e9/2c8ae93b-8e49-d3ce-6cfc-fe3eee3b74a8/mza_6684028051000948350.png/600x600bb.jpg',
  },
];
