import { Sentence } from '../types';

/**
 * 기초 불용어 및 기능어 목록 (약 250개)
 * 관사, 대명사, 조동사, 기초 접속사, 전치사, 단순 인사말 등
 */
export const STOPWORDS = new Set<string>([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'aren\'t', 'as', 'at',
  'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by',
  'can', 'can\'t', 'cannot', 'could', 'couldn\'t',
  'did', 'didn\'t', 'do', 'does', 'doesn\'t', 'doing', 'don\'t', 'down', 'during',
  'each',
  'few', 'for', 'from', 'further',
  'had', 'hadn\'t', 'has', 'hasn\'t', 'have', 'haven\'t', 'having', 'he', 'he\'d', 'he\'ll', 'he\'s', 'her', 'here', 'here\'s', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'how\'s',
  'i', 'i\'d', 'i\'ll', 'i\'m', 'i\'ve', 'if', 'in', 'into', 'is', 'isn\'t', 'it', 'it\'s', 'its', 'itself',
  'just',
  'let\'s', 'like',
  'me', 'more', 'most', 'mustn\'t', 'my', 'myself',
  'no', 'nor', 'not', 'now',
  'of', 'off', 'on', 'once', 'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own',
  'same', 'shan\'t', 'she', 'she\'d', 'she\'ll', 'she\'s', 'should', 'shouldn\'t', 'so', 'some', 'such',
  'than', 'that', 'that\'s', 'the', 'their', 'theirs', 'them', 'themselves', 'then', 'there', 'there\'s', 'these', 'they', 'they\'d', 'they\'ll', 'they\'re', 'they\'ve', 'this', 'those', 'through', 'to', 'too',
  'under', 'until', 'up', 'us',
  'very',
  'was', 'wasn\'t', 'we', 'we\'d', 'we\'ll', 'we\'re', 'we\'ve', 'were', 'weren\'t', 'what', 'what\'s', 'when', 'when\'s', 'where', 'where\'s', 'which', 'while', 'who', 'who\'s', 'whom', 'why', 'why\'s', 'will', 'with', 'won\'t', 'would', 'wouldn\'t',
  'you', 'you\'d', 'you\'ll', 'you\'re', 'you\'ve', 'your', 'yours', 'yourself', 'yourselves',
  // 단순 인사, 필러, 구어체 감탄사
  'hello', 'hi', 'hey', 'yeah', 'yes', 'yep', 'nope', 'okay', 'ok', 'bye', 'goodbye', 'thanks', 'thank',
  'um', 'uh', 'ah', 'oh', 'wow', 'huh', 'gonna', 'wanna', 'gotta', 'dude', 'guys', 'welp', 'yay',
  'really', 'actually', 'basically', 'literally', 'maybe', 'thing', 'things', 'stuff'
]);

/**
 * 학술/고급 어휘 접미사 가중치
 */
const ADVANCED_SUFFIXES: [string, number][] = [
  ['tion', 4], ['sion', 4], ['ment', 3], ['ity', 4], ['able', 3], ['ible', 3],
  ['ance', 3], ['ence', 3], ['ness', 2], ['ship', 2], ['ism', 3], ['ist', 3],
  ['ive', 3], ['ous', 3], ['ate', 2], ['ize', 2], ['ise', 2], ['ify', 3],
  ['logy', 4], ['ical', 3], ['ial', 3], ['fully', 2], ['ally', 2]
];

/**
 * 접두사 가중치
 */
const ADVANCED_PREFIXES: [string, number][] = [
  ['trans', 3], ['inter', 3], ['intra', 3], ['super', 2], ['sub', 2],
  ['counter', 3], ['multi', 2], ['dis', 2], ['mis', 2], ['pre', 2], ['post', 2]
];

/**
 * 특수문자 및 구둣점 제거
 */
export function cleanPunctuation(word: string): string {
  return word.replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
}

/**
 * 문장의 학습 가치 판정 (지능형 쉐도잉 & 퀴즈 적격 여부)
 * 1. 4단어 이상 (단순 단답/인사 제외, 길이 상한선 없음 - 긴 문장도 학습 가치 있으므로 전면 포함)
 * 2. 14글자 이상
 * 3. 내용어(불용어 제외 실질 어휘) 2개 이상
 * 4. 단순 인사/감탄사/노이즈 배제
 */
export function isLearningWorthySentence(sentence: Sentence | null | undefined): boolean {
  if (!sentence || !sentence.text) return false;

  const rawText = sentence.text.trim();
  // 단순 인사 및 초단문 배제 (단, 긴 문장은 학습 가치 높으므로 상한선 두지 않음)
  if (rawText.length < 14) return false;

  // 음악 기호나 자막 효과음 태그 배제 ([Applause], ♪ 등)
  if (/^[\[(♪#].*[\])♪#]$/.test(rawText)) return false;

  const tokens = rawText.split(/\s+/).filter(Boolean);
  // 3단어 이하 단순 감탄사/단답 배제 (상한선 제한 제거)
  if (tokens.length < 4) return false;

  // 불용어를 제외한 실질 내용어(4글자 이상) 카운트
  let contentWordCount = 0;
  for (const token of tokens) {
    const cleaned = cleanPunctuation(token);
    if (cleaned.length >= 4 && !STOPWORDS.has(cleaned)) {
      contentWordCount++;
    }
  }

  // 내용어가 2개 이상 있어야 학습 가치 있는 문장으로 판정
  return contentWordCount >= 2;
}

/**
 * 단어의 어휘 난이도 점수 계산
 */
function calculateWordDifficulty(cleanWord: string): number {
  if (cleanWord.length < 4 || STOPWORDS.has(cleanWord)) return 0;

  let score = cleanWord.length; // 기본 글자 수 점수

  // 접미사 보너스
  for (const [suffix, bonus] of ADVANCED_SUFFIXES) {
    if (cleanWord.endsWith(suffix) && cleanWord.length >= suffix.length + 3) {
      score += bonus;
      break;
    }
  }

  // 접두사 보너스
  for (const [prefix, bonus] of ADVANCED_PREFIXES) {
    if (cleanWord.startsWith(prefix) && cleanWord.length >= prefix.length + 3) {
      score += bonus;
      break;
    }
  }

  return score;
}

/**
 * 문장 내에서 가장 어휘 수준이 높은 1개 핵심 단어 자동 선정
 */
export function pickHardestWord(sentenceText: string): {
  targetWord: string;
  targetWordClean: string;
  targetWordIndex: number;
  score: number;
} | null {
  if (!sentenceText) return null;

  const tokens = sentenceText.split(/\s+/);
  let bestToken = '';
  let bestClean = '';
  let bestIndex = -1;
  let maxScore = -1;

  tokens.forEach((token, index) => {
    const cleaned = cleanPunctuation(token);
    // 숫자나 기호 전용 배제
    if (!/^[a-z]{4,}$/.test(cleaned)) return;

    const score = calculateWordDifficulty(cleaned);
    if (score > maxScore) {
      maxScore = score;
      bestToken = token;
      bestClean = cleaned;
      bestIndex = index;
    }
  });

  if (bestIndex === -1 || maxScore <= 0) return null;

  return {
    targetWord: bestToken,
    targetWordClean: bestClean,
    targetWordIndex: bestIndex,
    score: maxScore
  };
}
